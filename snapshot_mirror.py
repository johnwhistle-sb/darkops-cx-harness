"""Export public FAQ snapshots and diff their versioned bodies without model calls."""

import argparse
from collections import defaultdict
from contextlib import closing
from datetime import datetime, timezone
from difflib import unified_diff
from hashlib import sha256
import json
from pathlib import Path
import re
import sqlite3
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit


ROOT = Path(__file__).resolve().parent
DEFAULT_DATABASE = ROOT / "ensapia_cx.db"
DEFAULT_OUTPUT = ROOT / "runtime" / "knowledge_snapshots"
IDENTITY = ("service", "tenant", "article_id", "locale")
COUNTS = ("added", "removed", "body_changed", "formatting_only", "metadata_only", "unchanged")
PUBLIC_ARTICLES = """
SELECT service, tenant, article_id, lang, title, url, updated_at, body
FROM docs
WHERE source_kind='public_faq' AND has_body=1
ORDER BY service, tenant, article_id, lang
"""


class SnapshotError(RuntimeError):
    """A snapshot could not be read, written, or verified."""


def _identity(doc):
    key = tuple(doc[field] for field in IDENTITY)
    if not all(isinstance(part, str) and re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]*", part)
               for part in key):
        raise SnapshotError("Invalid document identity for snapshot path.")
    return key


def _document_path(key):
    service, tenant, article, locale = key
    return Path("documents", service, tenant, article, locale.lower() + ".md")


def _body_hash(body):
    return sha256(body.encode("utf-8")).hexdigest()


def _locales(documents):
    groups = defaultdict(set)
    for service, tenant, article, locale in documents:
        groups[(service, tenant, article)].add(locale)
    return groups


def export_snapshot(database, destination):
    destination = destination.resolve()
    if destination.exists():
        raise SnapshotError(f"Snapshot already exists: {destination.name}")
    destination.parent.mkdir(parents=True, exist_ok=True)
    created_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
    documents = {}
    database_uri = database.resolve().as_uri() + "?mode=ro"
    with closing(sqlite3.connect(database_uri, uri=True)) as db, TemporaryDirectory(
            prefix=".snapshot-", dir=destination.parent) as temp:
        db.row_factory = sqlite3.Row
        staging = Path(temp) / "batch"
        staging.mkdir()
        for row in db.execute(PUBLIC_ARTICLES):
            if not row["body"].strip():
                raise SnapshotError("A public FAQ marked as available has an empty body.")
            url = urlsplit(row["url"])
            if url.scheme != "https" or url.hostname != row["tenant"]:
                raise SnapshotError("A public FAQ URL does not match its source host.")
            body = row["body"].replace("\r\n", "\n").replace("\r", "\n").rstrip("\n") + "\n"
            entry = dict(service=row["service"], tenant=row["tenant"], article_id=row["article_id"],
                         locale=row["lang"], title=row["title"], source_url=row["url"],
                         source_updated_at=row["updated_at"] or None, content_sha256=_body_hash(body))
            key = _identity(entry)
            path = _document_path(key)
            file = staging / path
            if key in documents or file.exists():
                raise SnapshotError(f"Duplicate snapshot document: {path.as_posix()}")
            file.parent.mkdir(parents=True, exist_ok=True)
            metadata = {**entry, "snapshot_created_at": created_at}
            frontmatter = "".join(f"{k}: {json.dumps(v, ensure_ascii=False)}\n" for k, v in metadata.items())
            file.write_bytes(("---\n" + frontmatter + "---\n\n" + body).encode("utf-8"))
            documents[key] = {**entry, "path": path.as_posix()}

        groups = _locales(documents)
        if not groups:
            raise SnapshotError("No public FAQs with a body are available.")
        comparable = [locales for locales in groups.values() if len(locales) > 1]
        counts = dict(snapshots=len(documents), document_groups=len(groups),
                      comparable_groups=len(comparable), comparable_locales=sum(map(len, comparable)))
        manifest = dict(schema=1, source="bundled_sqlite", snapshot_created_at=created_at,
                        counts=counts, documents=list(documents.values()))
        (staging / "manifest.json").write_bytes(
            (json.dumps(manifest, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
        )
        if destination.exists():
            raise SnapshotError(f"Snapshot already exists: {destination.name}")
        staging.rename(destination)
    return manifest


def _read_manifest(root):
    try:
        manifest = json.loads((root / "manifest.json").read_text(encoding="utf-8"))
        if manifest["schema"] != 1 or not isinstance(manifest["documents"], list):
            raise ValueError("unsupported schema")
        documents = {}
        for entry in manifest["documents"]:
            key = _identity(entry)
            digest = entry["content_sha256"]
            if (key in documents or entry["path"] != _document_path(key).as_posix()
                    or not re.fullmatch(r"[a-f0-9]{64}", digest)):
                raise ValueError("invalid document entry")
            _read_body(root, entry)
            documents[key] = entry
        return documents
    except (KeyError, TypeError, ValueError) as error:
        raise SnapshotError(f"Invalid snapshot manifest: {root.name}") from error


def _read_body(root, entry):
    if entry is None:
        return ""
    path = (root / entry["path"]).resolve()
    if not path.is_relative_to(root.resolve()):
        raise SnapshotError("Snapshot document is outside its batch directory.")
    text = path.read_bytes().decode("utf-8")
    _, delimiter, body = text.partition("\n---\n\n")
    if not text.startswith("---\n") or not delimiter or _body_hash(body) != entry["content_sha256"]:
        raise SnapshotError(f"Snapshot body hash mismatch: {entry['path']}")
    return body


def _readable_spacing(body):
    # Fold horizontal spacing inside existing lines, preserving punctuation, line boundaries, and indentation.
    return re.sub(r"(?<=\S)[ \t]+(?=\S)", " ", body)


def compare_snapshots(previous, current, *, article_id=None, locale=None):
    before, after = _read_manifest(previous), _read_manifest(current)
    counts = dict.fromkeys(COUNTS, 0)
    changes, diffs, changed_groups = [], [], set()
    for key in sorted(before.keys() | after.keys()):
        old, new = before.get(key), after.get(key)
        if old is None:
            status = "added"
        elif new is None:
            status = "removed"
        elif old["content_sha256"] != new["content_sha256"]:
            old_body = _read_body(previous, old)
            new_body = _read_body(current, new)
            same_source = (old["source_url"], old["title"]) == (new["source_url"], new["title"])
            formatting_only = same_source and _readable_spacing(old_body) == _readable_spacing(new_body)
            status = "formatting_only" if formatting_only else "body_changed"
        elif old != new:
            status = "metadata_only"
        else:
            status = "unchanged"
        counts[status] += 1
        identity = dict(zip(IDENTITY, key))
        if status != "unchanged":
            change = {**identity, "status": status}
            if status == "formatting_only":
                change["severity"] = "P2"
            changes.append(change)
        if status in {"added", "removed", "body_changed"}:
            changed_groups.add(key[:3])
        if article_id == key[2] and (not locale or locale.upper() == key[3]):
            old_body = _read_body(previous, old)
            new_body = _read_body(current, new)
            if old_body != new_body:
                path = _document_path(key).as_posix()
                patch = "".join(unified_diff(old_body.splitlines(keepends=True),
                                             new_body.splitlines(keepends=True),
                                             fromfile=f"{previous.name}/{path}",
                                             tofile=f"{current.name}/{path}", n=2))
                diffs.append({**identity, "unified_diff": patch})

    before_groups, after_groups = _locales(before), _locales(after)
    queue = []
    for key in sorted(changed_groups):
        old_locales = before_groups.get(key, set())
        new_locales = after_groups.get(key, set())
        if max(len(old_locales), len(new_locales)) < 2:
            continue
        queue.append(dict(service=key[0], tenant=key[1], article_id=key[2],
                          previous_locales=sorted(old_locales), current_locales=sorted(new_locales),
                          status="ready" if len(new_locales) > 1 else "insufficient_sources"))
    return dict(previous=previous.name, current=current.name, counts=counts,
                comparison_queue=queue, changes=changes, diffs=diffs)


def main():
    parser = argparse.ArgumentParser(description="Export and compare public FAQ snapshots.")
    sub = parser.add_subparsers(dest="command", required=True)
    export = sub.add_parser("export", help="Write a new snapshot directory.")
    export.add_argument("batch", type=Path)
    export.add_argument("--db", type=Path, default=DEFAULT_DATABASE)
    diff = sub.add_parser("diff", help="List changed language versions and comparison jobs.")
    diff.add_argument("previous", type=Path)
    diff.add_argument("current", type=Path)
    diff.add_argument("--article-id", help="Include body diffs for this document ID.")
    diff.add_argument("--locale", help="Limit the body diff to one language.")
    args = parser.parse_args()
    try:
        if args.command == "export":
            batch = args.batch if args.batch.is_absolute() or args.batch.parent != Path(".") else DEFAULT_OUTPUT / args.batch
            manifest = export_snapshot(args.db, batch)
            result = {"batch": str(batch.resolve()), **manifest["counts"]}
        else:
            result = compare_snapshots(args.previous, args.current, article_id=args.article_id, locale=args.locale)
        print(json.dumps(result, ensure_ascii=False, indent=2))
        return 0
    except (SnapshotError, OSError, UnicodeError, sqlite3.Error) as error:
        parser.exit(1, f"Snapshot mirror: {error}\n")


if __name__ == "__main__":
    raise SystemExit(main())
