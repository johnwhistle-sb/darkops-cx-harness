from contextlib import closing
from pathlib import Path
import sqlite3
import tempfile
import unittest

from snapshot_mirror import SnapshotError, compare_snapshots, export_snapshot


class SnapshotMirrorTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.database = self.root / "source.db"
        self.update(
            """CREATE TABLE docs (service TEXT, tenant TEXT, article_id TEXT, lang TEXT, title TEXT,
            url TEXT, updated_at TEXT, body TEXT, source_kind TEXT, has_body INTEGER)"""
        )
        self.add_article("900001", "JA", "交換機能を使います。")
        self.add_article("900001", "EN", "Use the Trade feature.")
        self.add_article("900002", "JA", "保管する単一言語の記事です。")
        self.add_article("900003", "KO", "시연 내부 문구", "demo_sop")

    def update(self, statement, values=()):
        with closing(sqlite3.connect(self.database)) as connection, connection:
            connection.execute(statement, values)

    def add_article(self, article_id, locale, body, kind="public_faq", site="livly.zendesk.com"):
        url = f"https://{site}/hc/{locale.lower()}/articles/{article_id}"
        self.update("INSERT INTO docs VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    ("LivlyIsland", site, article_id, locale, "Article", url, "", body, kind, 1))

    def export(self, label):
        return export_snapshot(self.database, self.root / label)

    def test_exports_public_documents_and_reports_the_multilingual_subset(self):
        manifest = self.export("a")
        self.assertEqual(manifest["counts"], {
            "snapshots": 3, "document_groups": 2,
            "comparable_groups": 1, "comparable_locales": 2,
        })
        article = next(d for d in manifest["documents"] if d["locale"] == "JA")
        rendered = (self.root / "a" / article["path"]).read_text(encoding="utf-8")
        self.assertIn('source_url: "https://livly.zendesk.com/hc/ja/articles/900001"', rendered)
        self.assertIn("source_updated_at: null", rendered)
        self.assertIn("交換機能を使います。", rendered)
        self.assertNotIn("batch_fetched_at", rendered)
        with self.assertRaisesRegex(SnapshotError, "already exists"):
            self.export("a")

    def test_only_body_changes_queue_a_comparable_group_and_render_a_diff(self):
        self.export("a")
        self.update("UPDATE docs SET body=? WHERE article_id='900001' AND lang='JA'",
                    ("安全のため交換機能を使います。",))
        self.update("UPDATE docs SET updated_at='2026-12-09T00:00:00Z' WHERE lang='EN'")
        self.export("b")
        report = compare_snapshots(self.root / "a", self.root / "b", article_id="900001", locale="JA")
        self.assertEqual(report["counts"], {
            "added": 0, "removed": 0, "body_changed": 1, "metadata_only": 1, "formatting_only": 0, "unchanged": 1,
        })
        self.assertEqual(len(report["comparison_queue"]), 1)
        self.assertEqual(report["comparison_queue"][0]["status"], "ready")
        self.assertIn("+安全のため交換機能を使います。", report["diffs"][0]["unified_diff"])
        self.assertNotIn("content_sha256:", report["diffs"][0]["unified_diff"])

    def test_identical_batches_have_no_queue_and_lost_translation_is_visible(self):
        self.export("a")
        self.export("b")
        unchanged = compare_snapshots(self.root / "a", self.root / "b")
        self.assertEqual(unchanged["counts"]["unchanged"], 3)
        self.assertEqual(unchanged["comparison_queue"], [])
        self.update("DELETE FROM docs WHERE article_id='900001' AND lang='EN'")
        self.export("c")
        lost = compare_snapshots(self.root / "b", self.root / "c")
        self.assertEqual(lost["counts"]["removed"], 1)
        self.assertEqual(lost["comparison_queue"][0]["status"], "insufficient_sources")
        self.assertEqual(lost["comparison_queue"][0]["current_locales"], ["JA"])

    def test_whitespace_only_has_no_review_job_but_deadline_text_changes_do(self):
        self.export("a")
        self.update("UPDATE docs SET body=? WHERE article_id='900001' AND lang='EN'",
                    ("Use   the Trade feature.",))
        self.export("b")
        formatting = compare_snapshots(self.root / "a", self.root / "b")
        self.assertEqual(formatting["counts"]["formatting_only"], 1)
        self.assertEqual(formatting["changes"][0]["severity"], "P2")
        self.assertEqual(formatting["comparison_queue"], [])

        self.update("UPDATE docs SET body=? WHERE article_id='900001' AND lang='EN'",
                    ("Use the Trade feature within 3 business days.",))
        self.export("c")
        deadline = compare_snapshots(self.root / "b", self.root / "c")
        self.assertEqual(deadline["counts"]["body_changed"], 1)
        self.assertEqual(len(deadline["comparison_queue"]), 1)

    def test_same_numeric_id_across_hosts_does_not_create_a_language_pair(self):
        self.add_article("900002", "EN", "An unrelated customer's help site.", site="another.zendesk.com")
        manifest = self.export("a")
        self.assertEqual(manifest["counts"]["document_groups"], 3)
        self.assertEqual(manifest["counts"]["comparable_groups"], 1)

    def test_diff_checks_snapshot_body_hash(self):
        manifest = self.export("a")
        target = self.root / "a" / manifest["documents"][0]["path"]
        with target.open("a", encoding="utf-8") as stream:
            stream.write("local edit\n")
        self.export("b")
        with self.assertRaisesRegex(SnapshotError, "hash mismatch"):
            compare_snapshots(self.root / "a", self.root / "b")
