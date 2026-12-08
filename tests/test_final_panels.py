import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from contextlib import closing
from unittest.mock import patch

import app as domain
from benchmark_stress import stress_report
from localization import edge2


class FinalPanels(unittest.TestCase):
    def test_diff_quotes_are_real_and_es_is_an_explicit_gap(self):
        en, es = edge2(domain,"EN"), edge2(domain,"ES")
        for row in (en["source"], en["target"]):
            with closing(domain.get_knowledge_conn()) as db:
                matched = db.execute("select body from docs where tenant=? and article_id=? and lang=?",
                                     (row["tenant"],row["article_id"],row["locale"])).fetchone()
            self.assertIn(row["quote"], matched[0])
            self.assertEqual(hashlib.sha256(row["quote"].encode()).hexdigest(), row["paragraph_hash"])
            self.assertIn(row["url"],en["ticket"]["jira"])
        self.assertNotEqual(en["source"]["tenant"],en["target"]["tenant"])
        self.assertEqual(es["target"]["available"],False)
        self.assertEqual(es["target"]["quote"],"")
        self.assertFalse(en["comparison"]["numeric_rate_verified"])
        self.assertTrue(en["ticket"]["draft_only"])

    def test_quarantine_experiment_does_not_touch_operator_state(self):
        with tempfile.TemporaryDirectory() as tmp:
            db = Path(tmp)/"untouched.sqlite3"
            with patch.object(domain,"EVAL_DB",str(db)):
                result = stress_report(domain)
                self.assertFalse(db.exists())
        self.assertEqual([(r["retained"],r["total"],r["rate"]) for r in result["profiles"]],
                         [(16,19,84.2),(18,19,94.7)])
        self.assertEqual((result["presets"]["passed"],result["presets"]["total"]),(5,5))

    def test_exported_diff_and_measurements_match_the_packaged_index(self):
        script = (Path(domain.BASE_DIR)/"assets/demo-data.js").read_text(encoding="utf-8")
        snapshot = json.loads(script.split("=",1)[1].rstrip(";\n"))
        self.assertEqual(snapshot["stress"],stress_report(domain))
        self.assertEqual(snapshot["diff"]["EN"],edge2(domain,"EN"))
        self.assertEqual(snapshot["diff"]["ES"],edge2(domain,"ES"))


if __name__ == "__main__":
    unittest.main()
