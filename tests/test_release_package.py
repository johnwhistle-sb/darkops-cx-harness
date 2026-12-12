import hashlib
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from zipfile import ZipFile

from release_package import build, PUBLIC_FILES, WINDOWS_ROOT


class ReleasePackageTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.directory = Path(temp.name)
        self.repo = self.directory / "repo"
        self.repo.mkdir()
        self.git("init", "--initial-branch=main")
        self.git("config", "user.name", "Fixture")
        self.git("config", "user.email", "fixture@example.invalid")
        self.git("config", "core.autocrlf", "false")
        for name in (*PUBLIC_FILES, "app.py", "data/fixtures.txt"):
            f = self.repo / name
            f.parent.mkdir(parents=True, exist_ok=True)
            f.write_bytes(f"fixture {name}\n".encode())
        self.git("add", ".")
        self.git("commit", "-m", "Baseline fixture")
        self.commit = self.git("rev-parse", "HEAD")
        self.git("tag", "-a", "v1.0.0", "-m", "Baseline fixture")

    def git(self, *args):
        result = subprocess.run(["git", "-C", str(self.repo), *args], check=True, capture_output=True)
        return result.stdout.decode().strip()

    def test_public_and_windows_archives_use_only_commit_bytes(self):
        first = self.directory / "first"
        second = self.directory / "second"
        original = build(self.repo, "v1.0.0", self.commit, first)
        (self.repo / "index.html").write_bytes(b"dirty working tree")
        (self.repo / "notes.txt").write_bytes(b"untracked")
        rebuilt = build(self.repo, "v1.0.0", self.commit, second)
        self.assertEqual(original, rebuilt)
        self.assertEqual((first / "SHA256SUMS").read_bytes(), (second / "SHA256SUMS").read_bytes())
        for name, digest in original["sha256"].items():
            self.assertEqual(hashlib.sha256((second / name).read_bytes()).hexdigest(), digest)
        with ZipFile(first / "darkops-cx-v1.0.0-public.zip") as z:
            self.assertEqual(set(z.namelist()), {*PUBLIC_FILES, "release.json"})
            self.assertEqual(z.read("index.html"), b"fixture index.html\n")
            self.assertEqual(json.loads(z.read("release.json")), {"version": "v1.0.0", "commit": self.commit})
        with ZipFile(first / "darkops-cx-v1.0.0-windows.zip") as z:
            self.assertIn(WINDOWS_ROOT + "data/fixtures.txt", z.namelist())
            self.assertNotIn(WINDOWS_ROOT + "notes.txt", z.namelist())
            self.assertEqual(z.read(WINDOWS_ROOT + "index.html"), b"fixture index.html\n")

    def test_wrong_tag_or_tracked_runtime_file_stops_packaging(self):
        folder = self.repo / "runtime"
        folder.mkdir()
        (folder / "reviews.sqlite3").write_bytes(b"synthetic runtime record")
        self.git("add", "runtime")
        self.git("commit", "-m", "Tracked runtime fixture")
        other = self.git("rev-parse", "HEAD")
        out = self.directory / "never-created"
        with self.assertRaisesRegex(ValueError, "tag points to another commit"):
            build(self.repo, "v1.0.0", other, out)
        with self.assertRaisesRegex(ValueError, "runtime"):
            build(self.repo, "v1.1.0", other, out)
        self.assertFalse(out.exists())

    def add_public_desk(self, files=PUBLIC_FILES):
        for name in files:
            path = self.repo / "public-desk" / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(f"public desk {name}\r\n".encode())
        (self.repo / "public-desk/notes.txt").write_text("excluded fixture", encoding="utf-8")
        self.git("add", "public-desk")
        self.git("commit", "-m", "Public client")
        return self.git("rev-parse", "HEAD")

    def test_public_rc_contains_only_versioned_web_blobs(self):
        version = "v2.2.0-rc.9"
        commit = self.add_public_desk()
        self.git("tag", "-a", version, "-m", "Web fixture")
        (self.repo / "public-desk/index.html").write_bytes(b"uncommitted working tree")
        out = self.directory / "web"
        result = build(self.repo, version, commit, out, public_desk=True)
        name = f"darkops-cx-{version}-public.zip"
        self.assertEqual({f.name for f in out.iterdir()}, {name, "SHA256SUMS"})
        digest = hashlib.sha256((out / name).read_bytes()).hexdigest()
        self.assertEqual(result["sha256"], {name: digest})
        self.assertEqual((out / "SHA256SUMS").read_bytes(), f"{digest}  {name}\n".encode())
        with ZipFile(out / name) as archive:
            self.assertEqual(sorted(archive.namelist()), sorted([*PUBLIC_FILES, "release.json"]))
            self.assertEqual(json.loads(archive.read("release.json")), {"version":version, "commit":commit})
            for entry in PUBLIC_FILES:
                self.assertEqual(archive.read(entry), f"public desk {entry}\r\n".encode())
        with self.assertRaisesRegex(ValueError, "tag points to another commit"):
            build(self.repo, version, self.commit, out, public_desk=True)

    def test_public_rc_never_falls_back_to_legacy_assets_or_windows(self):
        out = self.directory / "web"
        partial = self.add_public_desk(PUBLIC_FILES[1:])
        version = "v2.2.0-rc.9"
        with self.assertRaisesRegex(ValueError, "Missing public assets: index.html"):
            build(self.repo, version, partial, out, public_desk=True)
        with self.assertRaisesRegex(ValueError, "public-desk"):
            build(self.repo, version, partial, out)
        with self.assertRaisesRegex(ValueError, "standalone web build"):
            build(self.repo, "v1.1.2", partial, out, public_desk=True)
        self.assertFalse(out.exists())

    def test_public_rc_rejects_credential_shaped_content_before_writing(self):
        self.add_public_desk()
        (self.repo / "public-desk/assets/desk.js").write_bytes(b"ghp_" + b"x"*40)
        self.git("add", "public-desk")
        self.git("commit", "-m", "Credential detector fixture")
        out = self.directory / "web"
        with self.assertRaisesRegex(ValueError, "Credential-shaped material"):
            build(self.repo, "v2.2.0-rc.9", self.git("rev-parse","HEAD"), out, public_desk=True)
        self.assertFalse(out.exists())


if __name__ == "__main__":
    unittest.main()
