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


if __name__ == "__main__":
    unittest.main()
