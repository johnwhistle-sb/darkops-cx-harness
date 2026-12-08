import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

import app as domain
from evidence_handoff import DEMO_DEFAULT, DEMO_GRANT, compare_scope, demo_check


class RightsScopeTests(unittest.TestCase):
    def test_sale_in_a_different_market_is_not_covered_by_banner_scope(self):
        result=demo_check(DEMO_DEFAULT)
        self.assertEqual(result["status"],"outside")
        self.assertEqual([c["field"] for c in result["checks"] if c["status"]=="mismatch"],["market","use","channel"])
        self.assertFalse(result["changes_case"])

    def test_exact_scope_starts_and_ends_on_the_stated_day(self):
        match={**DEMO_DEFAULT,"market":"JP","use":"in_app_display","channel":"game_banner"}
        for date,status in [("2026-11-30","outside"),("2026-12-01","within"),
                            ("2026-12-31","within"),("2027-01-01","outside"),("","incomplete")]:
            with self.subTest(date=date):
                self.assertEqual(demo_check({**match,"date":date})["status"],status)
        self.assertEqual(demo_check({**match,"asset":"different-work"})["status"],"outside")
        self.assertEqual(compare_scope(match,[{**DEMO_GRANT,"ref":""}])["status"],"incomplete")
        self.assertEqual(demo_check({**match,"market":""})["status"],"incomplete")
        for invalid in ["2026-02-30","2026-1-1","20261209"]:
            with self.assertRaises(ValueError):
                demo_check({**match,"date":invalid})

    def test_different_records_cannot_supply_each_others_missing_permissions(self):
        first={**DEMO_GRANT,"market":"KR","ref":"A"}
        second={**DEMO_GRANT,"use":"sale","channel":"online_shop","ref":"B"}
        res=compare_scope(DEMO_DEFAULT,[first,second])
        self.assertEqual(res["status"],"outside")
        self.assertEqual([row["status"] for row in res["rows"]],["outside","outside"])
        allowed=compare_scope(DEMO_DEFAULT,[first,second,{**second,"market":"KR","ref":"C"}])
        self.assertEqual((allowed["status"],allowed["grant"]["ref"]),("within","C"))

    def test_case_stays_locked_even_after_an_exact_synthetic_comparison(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(domain,"EVAL_DB",str(Path(tmp)/"state.sqlite3")):
            c=domain.app.test_client()
            sample=next(s for s in domain.SAMPLE_SCENARIOS if s["id"]=="sc_edge4_unknown_ip")
            detail=c.post("/api/analyze",json=sample).get_json()
            packet=detail["evidence_request"]
            self.assertEqual((packet["reference"],packet["owner_code"],packet["next_action"]),
                             (detail["review_id"],"IP_LICENSE","confirm_rights"))
            self.assertIn("market",packet["missing"])
            self.assertNotIn("market",[k["field"] for k in packet["known"]])
            self.assertEqual(c.get("/api/rights/check?market=JP&use=in_app_display&channel=game_banner").json["status"],"within")
            self.assertTrue(c.get("/api/cases/"+detail["review_id"]).json["copy_lock"])
            self.assertEqual(c.post("/api/rights/check",json={"request":DEMO_DEFAULT,"grants":[DEMO_GRANT]}).status_code,403)
            self.assertEqual(c.get("/api/rights/check?date=bad").status_code,400)
            sample=next(s for s in domain.SAMPLE_SCENARIOS if s["id"]=="sc_edge2_drift")
            event=c.post("/api/analyze",json=sample).json
            self.assertTrue(event["copy_lock"])
            self.assertEqual(event["evidence_request"]["source"]["usage"],"reference_only")
            self.assertEqual(event["evidence_request"]["source"]["article_id"],"28787283282969")

    def test_local_reviewer_can_compare_metadata_without_creating_a_case(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(domain,"EVAL_DB",str(Path(tmp)/"state.sqlite3")):
            grants=[{**DEMO_GRANT,"ref":"local-record","market":"KR","use":"sale","channel":"online_shop"}]
            for owner,expected in [("REGIONAL_LAW",403),("IP_LICENSE",200)]:
                with patch.dict(domain.app.config,DESK_ROLE="ops",DESK_OWNER=owner,
                                LAUNCH_TICKET="rights-qa",LAUNCH_UNTIL=time.monotonic()+10):
                    client=domain.app.test_client()
                    self.assertEqual(client.post("/api/session",json={"ticket":"rights-qa"}).status_code,200)
                    result=client.post("/api/rights/check",json={"request":DEMO_DEFAULT,"grants":grants})
                    self.assertEqual(result.status_code,expected)
                    if expected==200:
                        self.assertEqual(result.json["status"],"within")
                        self.assertEqual(result.json["provenance"],"operator_supplied_metadata")
                        self.assertEqual(client.get("/api/cases").json["items"],[])
