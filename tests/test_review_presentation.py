import json
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

import app as domain
from review_display import catalogue, case_label
from review_store import connect_state


class OperatorPresentation(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        swap=patch.object(domain,"EVAL_DB",str(Path(temp.name)/"activity.sqlite3"))
        swap.start()
        self.addCleanup(swap.stop)
        self.bpo=domain.app.test_client()

    def test_public_and_role_catalogues_explain_all_rows_separately_from_quarantine(self):
        stats=self.bpo.get("/api/load").json["stats"]
        public=catalogue(stats["by_type"],{"faq","legal"},0,"public")
        full=catalogue(stats["by_type"],{"faq","legal","internal_sop","offline_template"},0,"full")
        for catalog, visible in ((public,738),(stats["catalogue"],743),(full,747)):
            self.assertEqual(catalog["visible"],visible)
            self.assertEqual(catalog["public_refs"]+catalog["internal_sop"]+catalog["offline_template"],747)
            self.assertEqual(visible+catalog["excluded_offline_template"]+catalog["excluded_internal_sop"],747)
            self.assertEqual(catalog["quarantined"],0)
        with closing(connect_state(domain.EVAL_DB)) as db, db:
            db.execute("INSERT INTO stale_overrides VALUES(?,1,?,?)",(1,"검증용","2026-12-09"))
        changed=self.bpo.get("/api/load").json["stats"]["catalogue"]
        self.assertEqual((changed["visible"],changed["quarantined"]),(743,1))

    def test_reference_rechecked_on_reopen_never_authorizes_the_customer_text(self):
        preset=domain.SAMPLE_SCENARIOS[0]
        ticket=self.bpo.post("/api/analyze",json={**preset,"input_type":preset["type"]}).json
        route="/api/cases/"+ticket["review_id"]
        self.assertEqual(ticket["evidence"],[])
        ref=ticket["related_references"][0]
        self.assertEqual(ref["article_id"],"900001189943")
        self.assertEqual(ticket["evidence_request"]["source"]["usage"],"reference_only")
        self.assertTrue(ticket["tone_locked"])
        self.assertEqual(self.bpo.post(route+"/copy",json={}).status_code,409)
        with closing(connect_state(domain.EVAL_DB)) as db, db:
            db.execute("INSERT INTO stale_overrides VALUES(?,1,?,?)",(ref["id"],"검증용","2026-12-09"))
        updated=self.bpo.get(route).json
        self.assertEqual(updated["review_id"],ticket["review_id"])
        self.assertEqual(updated["related_references"],[])
        self.assertIsNone(updated["evidence_request"]["source"])
        self.assertTrue(updated["copy_lock"])

    def test_safe_queue_title_for_legacy_receipt_and_non_preset(self):
        s=next(s for s in domain.SAMPLE_SCENARIOS if s["id"]=="sc_edge4_unknown_ip")
        item=self.bpo.post("/api/analyze",json=s).json
        self.assertEqual(item["title"],"신규 협업 굿즈 판매 문의")
        raw={"risk_code":"IP_LICENSE","decision":"ABSTAIN_LOCKED","case_text":"고객의 개인 식별정보를 포함한 자유 문의"}
        tag=case_label(raw,s["service"],s["lang"],domain.SAMPLE_SCENARIOS)
        self.assertEqual(tag["title_key"],"queue.topic.rights")
        self.assertNotIn(raw["case_text"],str(tag))
        # Historical records have only the original input, risk and scope. No database migration is required.
        with closing(connect_state(domain.EVAL_DB)) as db, db:
            raw["case_text"]=s["text"]
            db.execute("UPDATE reviews SET result=? WHERE review_id=?",(json.dumps(raw),item["review_id"]))
        with patch.dict(domain.app.config,DESK_ROLE="hq"):
            hq=domain.app.test_client()
            with hq.session_transaction() as session: session["desk_role"]="hq"
            queue=hq.get("/api/cases").json["items"]
            self.assertEqual((queue[0]["title_key"],queue[0]["review_id"]),(s["id"],item["review_id"]))
            self.assertNotIn("case_text",queue[0])
            self.assertNotIn("user_ctx",queue[0])
