"""Package a tagged Windows release or the standalone public desk from Git blobs."""

import argparse
import hashlib
import io
import json
import os
from pathlib import Path, PurePosixPath
import re
import subprocess
import tempfile
from zipfile import ZIP_STORED, ZipFile, ZipInfo


PUBLIC_FILES = (
    "index.html", "fallback_index.js", "assets/desk.css", "assets/desk.js",
    "assets/i18n.js", "assets/demo-data.js", "assets/demo.js",
)
DESK_PREFIX = "public-desk/"
PUBLIC_RC = re.compile(r"v2\.2\.0-rc\.(?:0|[1-9][0-9]*)")
WINDOWS_ROOT = "ensapia-darkops-cx/"
EXCLUDED_DIRS = {
    ".git", ".venv", ".wrangler", ".sites-runtime", ".ssh", ".codex", "node_modules",
    "runtime", "dist", "outputs", "__pycache__", ".pytest_cache",
}
SECRET_PATTERN = re.compile(
    rb"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|gh[pousr]_[A-Za-z0-9]{35,}"
    rb"|github_pat_[A-Za-z0-9_]{65,}|sk-proj-[A-Za-z0-9_-]{60,}"
)


def git(repo, *args, data=None):
    command = ["git", "-C", str(repo), *args]
    return subprocess.run(command, input=data, capture_output=True, check=True).stdout


def sha256_file(path):
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def validate_name(name):
    path = PurePosixPath(name)
    if path.is_absolute() or ".." in path.parts or any(c in name for c in "\\:\r\n"):
        raise ValueError(f"Unsupported archive path: {name!r}")
    lowered = [part.casefold() for part in path.parts]
    leaf = lowered[-1]
    if (any(part in EXCLUDED_DIRS or part.startswith(".env") for part in lowered)
            or leaf in {"release.json", "credentials.json", "wrangler.jsonc", ".netrc"}
            or leaf.endswith((".pem", ".key", ".pfx", ".p12", ".pyc", ".log", ".db-wal", ".db-shm", ".db-journal"))
            or (leaf.endswith((".sqlite", ".sqlite3", ".db")) and name != "ensapia_cx.db")):
        raise ValueError(f"Remove this private runtime or reserved path from the release commit: {name}")


def tracked_files(repo, commit, *, public_desk=False):
    paths = [DESK_PREFIX + name for name in PUBLIC_FILES] if public_desk else []
    listing = git(repo, "ls-tree", "-r", "-z", "--full-tree", commit, "--", *paths)
    rows = []
    for entry in listing.split(b"\0"):
        if not entry:
            continue
        header, raw_name = entry.split(b"\t", 1)
        mode, kind, oid = header.split()
        name = raw_name.decode("utf-8")
        if public_desk:
            if name not in paths:
                raise ValueError(f"Unexpected public release input: {name}")
            name = name.removeprefix(DESK_PREFIX)
        validate_name(name)
        if kind != b"blob" or mode not in {b"100644", b"100755"}:
            raise ValueError(f"Release inputs must be regular tracked files: {name}")
        rows.append((name, oid, int(mode, 8)))
    objects = io.BytesIO(git(repo, "cat-file", "--batch", data=b"".join(oid + b"\n" for _, oid, _ in rows)))
    files = {}
    for name, oid, mode in rows:
        actual, kind, length = objects.readline().split()
        content = objects.read(int(length))
        if actual != oid or kind != b"blob" or len(content) != int(length) or objects.read(1) != b"\n":
            raise ValueError(f"Could not read tracked blob: {name}")
        if SECRET_PATTERN.search(content):
            raise ValueError(f"Credential-shaped material detected in {name}")
        files[name] = (mode, content)
    return files


def write_zip(path, files, prefix=""):
    # A fixed timestamp and uncompressed entries give identical bytes across OS/zlib versions.
    with ZipFile(path, "w") as archive:
        for name in sorted(files):
            mode, content = files[name]
            info = ZipInfo(prefix + name, (1980, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = mode << 16
            info.compress_type = ZIP_STORED
            archive.writestr(info, content)


def build(repo, version, commit, out, *, public_desk=False):
    if not re.fullmatch(r"v(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?", version):
        raise ValueError("Use a release version such as v1.1.0.")
    if not re.fullmatch(r"[0-9a-f]{40}|[0-9a-f]{64}", commit):
        raise ValueError("Use the full lowercase commit SHA.")
    if public_desk and not PUBLIC_RC.fullmatch(version):
        raise ValueError("The standalone web build requires a v2.2.0-rc.N tag.")
    if not public_desk and PUBLIC_RC.fullmatch(version):
        raise ValueError("Use --public-desk for v2.2.0-rc.N tags.")
    resolved = git(repo, "rev-parse", "--verify", commit + "^{commit}").decode().strip()
    if resolved != commit:
        raise ValueError("The supplied SHA must identify a commit.")
    tags = git(repo, "tag", "--list", version).decode().splitlines()
    if tags and git(repo, "rev-parse", f"refs/tags/{version}^{{commit}}").decode().strip() != commit:
        raise ValueError("The existing release tag points to another commit.")
    source = tracked_files(repo, commit, public_desk=public_desk)
    missing = set(PUBLIC_FILES) - source.keys()
    if missing:
        raise ValueError("Missing public assets: " + ", ".join(sorted(missing)))
    manifest = {"version": version, "commit": commit}
    stamp = (0o100644, (json.dumps(manifest, sort_keys=True, separators=(",", ":")) + "\n").encode())
    public = {name: source[name] for name in PUBLIC_FILES}
    if public_desk and (out / f"darkops-cx-{version}-windows.zip").exists():
        raise ValueError("Choose a public release directory without a Windows artifact.")
    out.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=out) as directory:
        staging = Path(directory)
        win = staging / f"darkops-cx-{version}-windows.zip"
        web = staging / f"darkops-cx-{version}-public.zip"
        write_zip(web, {**public, "release.json": stamp})
        archives = [web]
        if not public_desk:
            write_zip(win, {**source, "release.json": stamp}, WINDOWS_ROOT)
            archives.append(win)
        sums = staging / "SHA256SUMS"
        checks = {p.name: sha256_file(p) for p in archives}
        sums.write_bytes("".join(f"{value}  {key}\n" for key, value in checks.items()).encode())
        for src in (*archives, sums):
            dest = out / src.name
            if dest.exists() and sha256_file(dest) != sha256_file(src):
                raise ValueError(f"Existing release output differs: {dest}")
        for src in (*archives, sums):
            os.replace(src, out / src.name)
    return {"release": manifest, "sha256": checks}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--version", required=True)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--public-desk", action="store_true",
                        help="Package only the seven public-desk/ assets and their source manifest.")
    args = parser.parse_args()
    try:
        result = build(Path(__file__).resolve().parent, args.version, args.commit, args.out.resolve(),
                       public_desk=args.public_desk)
    except (ValueError, OSError, subprocess.CalledProcessError) as error:
        parser.exit(1, f"Release build failed: {error}\n")
    print(json.dumps(result, sort_keys=True))


if __name__ == "__main__":
    main()
