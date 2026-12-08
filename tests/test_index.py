import hashlib
import json
import sqlite3
import tempfile
import unittest
from pathlib import Path
from contextlib import closing

from build_db import DB_PATH, build_database, write_public_catalog


class KnowledgeSnapshot(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.work = tempfile.TemporaryDirectory()
        cls.addClassCleanup(cls.work.cleanup)
        cls.folder = Path(cls.work.name)
        cls.path = cls.folder / "fresh.db"
        cls.fallback = cls.folder / "catalog.js"
        build_database(db_path=cls.path)
        write_public_catalog(cls.path, cls.fallback)
        cls.db = sqlite3.connect(cls.path.as_uri() + "?mode=ro&immutable=1", uri=True)
        cls.addClassCleanup(cls.db.close)

    def test_packaged_database_rebuilds_with_same_records_and_order(self):
        with closing(sqlite3.connect(DB_PATH.resolve().as_uri() + "?mode=ro&immutable=1", uri=True)) as packaged:
            fields = "id,doc_type,article_id,url,lang,body_sha256,has_body,tenant,source_kind,drift_flags,source_ref"
            query = f"SELECT {fields} FROM docs ORDER BY id"
            self.assertEqual(packaged.execute(query).fetchall(), self.db.execute(query).fetchall())
        counts = dict(self.db.execute("SELECT doc_type,count(*) FROM docs GROUP BY doc_type"))
        self.assertEqual(counts, {"faq": 708, "legal": 30, "internal_sop": 4, "offline_template": 5})
        self.assertEqual(self.db.execute("SELECT count(*) FROM docs WHERE lang='ES'").fetchone()[0], 0)

    def test_jp_source_identity_and_all_bodies_restored(self):
        rows = self.db.execute("""SELECT title,url,article_id,body_sha256,body,drift_flags,source_ref
            FROM docs WHERE doc_type='faq' AND tenant='sweetdays.zendesk.com' AND lang='JA'""").fetchall()
        self.assertEqual(len(rows), 57)
        for title, url, article, digest, body, flags, source in rows:
            self.assertTrue(body.strip() and title.strip())
            self.assertEqual(hashlib.sha256(body.encode()).hexdigest(), digest)
            self.assertIn(f"/hc/ja/articles/{article}", url)
            self.assertTrue(source.startswith("data/hsd_ja_articles.jsonl#line="))
            self.assertFalse(any(f.startswith("MISSING_LOCALE:") for f in json.loads(flags)))
        self.assertTrue(any(row[2] == "24135355768205" for row in rows))

    def test_global_missing_locale_flag_does_not_require_separate_japan_tenant(self):
        rows = self.db.execute("""SELECT lang,tenant,drift_flags FROM docs
            WHERE doc_type='faq' AND article_id='28787283282969'""").fetchall()
        self.assertEqual({r[0] for r in rows}, {"KO", "EN", "ZH-TW"})
        self.assertEqual({r[1] for r in rows}, {"sweetdaysgl.zendesk.com"})
        self.assertTrue(all("MISSING_LOCALE" not in r[2] for r in rows))

    def test_reference_reports_not_promoted_to_searchable_policy_text(self):
        rows = self.db.execute("""SELECT url,body,has_body FROM docs WHERE doc_type='legal'
            AND (url LIKE 'https://pokecolotwin.jp/ebizrule/%' OR url LIKE 'https://pokecolotwin.jp/settlement/%')""").fetchall()
        self.assertEqual(len(rows), 4)
        self.assertTrue(all(body == "" and not has_body for _, body, has_body in rows))
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM docs WHERE is_stale").fetchone()[0], 0)

    def test_demo_assets_are_searchable_but_distinct_from_public_evidence(self):
        row = self.db.execute("""SELECT d.article_id,d.url,d.source_kind FROM docs_fts JOIN docs d ON d.id=docs_fts.rowid
            WHERE docs_fts MATCH 'banner' AND d.doc_type='offline_template' AND d.service='HelloKittySweetDays'
            AND d.lang='EN'""").fetchone()
        self.assertEqual(row, ("TPL-GACHA-02", "", "demo_template"))
        n = self.db.execute("""SELECT COUNT(*) FROM docs WHERE doc_type IN ('offline_template','internal_sop')
            AND source_kind IN ('demo_template','demo_sop') AND url=''""").fetchone()[0]
        self.assertEqual(n, 9)

    def test_static_index_contains_only_public_metadata(self):
        raw = self.fallback.read_text(encoding="utf-8")
        payload = json.loads(raw.split("=", 1)[1].split(";\n", 1)[0])
        self.assertEqual(payload["stats"], {"total": 738, "faq": 708, "legal": 30})
        self.assertEqual(len(payload["docs"]), 738)
        fields = {"id", "doc_type", "service", "lang", "article_id", "title", "tenant", "url", "has_body"}
        for doc in payload["docs"]:
            self.assertEqual(set(doc), fields)
            self.assertIn(doc["doc_type"], {"faq", "legal"})
            self.assertTrue(doc["url"].startswith("https://"))
        self.assertEqual(raw, (DB_PATH.parent / "fallback_index.js").read_text(encoding="utf-8"))

    def test_bad_input_does_not_replace_previous_database(self):
        existing = self.folder / "preserved.db"
        existing.write_bytes(b"previous snapshot")
        with self.assertRaises(FileNotFoundError):
            build_database(faq_csv=self.folder / "missing.csv", db_path=existing)
        self.assertEqual(existing.read_bytes(), b"previous snapshot")


if __name__ == "__main__":
    unittest.main()
