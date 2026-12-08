import contextlib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import tempfile
import time
import unittest
from unittest.mock import patch

import app as domain
from review_store import connect_state


class LiveEvalTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.db = str(Path(tmp.name) / "live.sqlite3")
        scoped = patch.object(domain, "EVAL_DB", self.db)
        scoped.start()
        self.addCleanup(scoped.stop)
        self.cs = domain.app.test_client()
        self.viewer = domain.app.test_client()
        self.base = len(domain.GOLDEN_REGRESSION_SUITE)
        self.assertEqual(self.base, 19)

    def create_review(self, preset):
        sample = next(s for s in domain.SAMPLE_SCENARIOS if s["id"] == preset)
        response = self.cs.post("/api/analyze", json={**sample, "input_type":sample["type"]})
        self.assertEqual(response.status_code, 200)
        return response.json

    @contextlib.contextmanager
    def granted(self, role, owner=""):
        with patch.dict(domain.app.config, DESK_ROLE=role, DESK_OWNER=owner,
                        LAUNCH_TICKET="test-local-eval", LAUNCH_UNTIL=time.monotonic()+30):
            client = domain.app.test_client()
            self.assertEqual(client.post("/api/session",json={"ticket":"test-local-eval"}).status_code, 200)
            yield client

    def live(self):
        response = self.viewer.get("/api/evals/live")
        self.assertEqual(response.status_code, 200)
        return response.json

    def test_distinct_copy_retries_and_rerun_show_correct_cohort(self):
        self.assertEqual((self.live()["sample_count"],self.live()["last_run_count"]),(19,0))
        r = self.create_review("sc_normal_faq")
        self.assertEqual(self.live()["sample_count"],19)
        self.assertEqual(self.cs.post("/api/cases/"+r["review_id"]+"/copy",json={}).status_code,200)
        self.assertEqual(self.live()["sample_count"],19)  # Clipboard authorization alone did not copy.
        event = {"review_id":r["review_id"],"human_verdict":"APPROVED"}
        self.assertEqual(self.cs.post("/api/evals",json=event).status_code,200)
        self.assertEqual(self.cs.post("/api/evals",json=event).status_code,200)
        received = self.live()
        self.assertEqual((received["sample_count"],received["added_count"],received["event_count"]),(20,1,1))
        self.assertEqual(set(received["events"][0]),{"sample_no","service","lang","event","created_at"})
        self.assertEqual(received["events"][0]["sample_no"],20)
        self.assertNotIn(r["review_id"],str(received))
        self.assertNotIn("results",received)
        self.assertEqual(self.viewer.post("/api/evals/run",json={}).status_code,403)
        with self.granted("hq") as hq:
            after = hq.post("/api/evals/run",json={}).json
            self.assertEqual(after["golden"]["total"],19)
            self.assertEqual(after["live"]["last_run_count"],20)
            self.assertEqual(after["live"]["last_run"]["replay_matched"],1)
            self.assertEqual(after["live"]["results"][0]["sample_no"],20)
        self.assertEqual(self.live()["last_run"]["total"],20)

    def test_interim_approval_and_later_copy_history_is_not_a_new_policy_label(self):
        r = self.create_review("sc_edge1_minor")
        base = "/api/cases/"+r["review_id"]
        self.assertEqual(self.cs.post("/api/evals",json={"review_id":r["review_id"],"human_verdict":"APPROVED"}).status_code,409)
        self.assertEqual(self.live()["sample_count"],19)
        action = {"action":"approve_interim","reason":"합성 근거 확인","unused_confirmed":True}
        with self.granted("ops","REGIONAL_LAW") as ops:
            self.assertEqual(ops.post(base+"/decision",json=action).status_code,200)
            self.assertEqual(ops.post(base+"/decision",json=action).status_code,200)
        self.assertEqual(self.live()["events"][0]["event"],"INTERIM_APPROVED")
        self.assertEqual(self.cs.post(base+"/copy",json={}).json["kind"],"interim")
        self.assertEqual(self.cs.post("/api/evals",json={"review_id":r["review_id"],"human_verdict":"EDITED",
                                                        "edited_reply":"임시 안내 수정 시도"}).status_code,409)
        self.assertEqual(self.cs.post("/api/evals",json={"review_id":r["review_id"],"human_verdict":"APPROVED"}).status_code,200)
        live = self.live()
        self.assertEqual(live["sample_count"],20)
        self.assertEqual([(x["event"],x["sample_no"]) for x in live["events"]],
                         [("APPROVED",20),("INTERIM_APPROVED",20)])
        with self.granted("hq") as hq:
            result = hq.post("/api/evals/run",json={}).json["live"]["results"][0]
            self.assertEqual((result["expected"],result["actual"],result["matched"]),
                             ("ABSTAIN_LOCKED","ABSTAIN_LOCKED",True))

    def test_replay_uses_current_quarantine_and_does_not_relabel_edits_as_model_truth(self):
        r = self.create_review("sc_normal_faq")
        edit = {"review_id":r["review_id"],"human_verdict":"EDITED","edited_reply":"상담원이 확인한 합성 초안입니다."}
        self.assertEqual(self.cs.post("/api/evals",json=edit).status_code,200)
        with self.granted("hq") as hq:
            first = hq.post("/api/evals/run",json={}).json
            self.assertEqual(first["live"]["last_run"]["replay_matched"],1)
            self.assertEqual(hq.post("/api/stale",json={"doc_id":r["evidence"][0]["id"],"is_stale":True,
                                                       "reason":"회귀 검증 격리"}).status_code,200)
            changed = hq.post("/api/evals/run",json={}).json
            self.assertFalse(changed["live"]["results"][0]["matched"])
            self.assertEqual(changed["live"]["results"][0]["expected"],"AUTO_DRAFT_READY")
            self.assertEqual(changed["kpi"]["edited_count"],1)
            self.assertEqual(changed["live"]["sample_count"],20)

    def test_concurrent_retry_admits_only_one_sample(self):
        r = self.create_review("sc_normal_faq")
        cookie = self.cs.get_cookie(domain.app.config.get("SESSION_COOKIE_NAME","session"))
        def copy_receipt(_):
            c = domain.app.test_client()
            c.set_cookie(cookie.key,cookie.value)
            return c.post("/api/evals",json={"review_id":r["review_id"],"human_verdict":"APPROVED"}).status_code
        with ThreadPoolExecutor(max_workers=4) as pool:
            self.assertEqual(list(pool.map(copy_receipt, range(4))),[200]*4)
        self.assertEqual((self.live()["sample_count"],self.live()["event_count"]),(20,1))

    def test_upgrade_derives_samples_from_existing_operator_actions(self):
        r = self.create_review("sc_normal_faq")
        self.assertEqual(self.cs.post("/api/evals",json={"review_id":r["review_id"],"human_verdict":"APPROVED"}).status_code,200)
        with contextlib.closing(connect_state(self.db)) as db, db:
            # Simulate a previous release, whose existing operator action is kept.
            db.execute("DROP TABLE replay_events")
            db.execute("DROP TABLE replay_samples")
            db.execute("DROP TABLE replay_snapshot")
            db.execute("DROP TABLE state_migrations")
        self.assertEqual((self.live()["sample_count"],self.live()["event_count"]),(20,1))
        self.assertEqual((self.live()["sample_count"],self.live()["event_count"]),(20,1))
