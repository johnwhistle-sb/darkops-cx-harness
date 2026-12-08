"""Operator workflows through Flask's ordinary entry points, with synthetic tickets only."""

import base64
import contextlib
import hashlib
import hmac
import json
import os
from pathlib import Path
import tempfile
import time
import unittest
from unittest.mock import patch

import app as domain
from review_store import now


class WorkflowTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        state = patch.object(domain,"EVAL_DB",str(Path(folder.name)/"state.sqlite3"))
        state.start()
        self.addCleanup(state.stop)
        self.bpo = domain.app.test_client()
        self.ops = domain.app.test_client()
        self.hq = domain.app.test_client()
        self.samples = {s["id"]:s for s in domain.SAMPLE_SCENARIOS}

    @contextlib.contextmanager
    def desk(self, role, owner=""):
        client = {"hq":self.hq,"ops":self.ops}[role]
        with patch.dict(domain.app.config,DESK_ROLE=role,DESK_OWNER=owner,
                        LAUNCH_TICKET="local-test-ticket",LAUNCH_UNTIL=time.monotonic()+10):
            r = client.post("/api/session",json={"ticket":"local-test-ticket"})
            self.assertEqual(r.status_code,200)
            yield client

    def analyze(self, key):
        s = self.samples[key]
        r = self.bpo.post("/api/analyze",json={**s,"input_type":s["type"]})
        self.assertEqual(r.status_code,200)
        return r.json

    def test_bpo_receives_minimized_senior_review(self):
        result = self.analyze("sc_edge3_vip")
        self.assertEqual(result["risk_code"],"SENIOR_REVIEW")
        self.assertEqual(result["public_reply"],"")
        for value in ("ltv_30d","paid_currency","past_refund","vip_masked","1650000","#legal-"):
            self.assertNotIn(value,json.dumps(result,ensure_ascii=False))
        self.assertEqual(self.bpo.get("/api/load").json["role"],"bpo")
        self.assertEqual(self.bpo.get("/api/evals").status_code,403)
        self.assertFalse(self.bpo.get("/api/load").json["capabilities"]["approve"])

    def test_minor_interim_requires_owner_and_confirmation_and_survives_reload(self):
        r = self.analyze("sc_edge1_minor")
        base = "/api/cases/"+r["review_id"]
        self.assertTrue(r["minor_override"])
        self.assertEqual(self.bpo.post("/api/evals",json=dict(review_id=r["review_id"],human_verdict="ABSTAINED")).status_code,200)
        self.assertEqual(self.bpo.post(base+"/copy",json={}).status_code,409)
        data = dict(action="approve_interim",reason="합성 거래 내역 확인",unused_confirmed=True)
        with self.desk("ops","REGIONAL_LAW") as ops:
            self.assertEqual(ops.get("/api/cases").json["items"][0]["review_id"],r["review_id"])
            self.assertEqual(ops.post(base+"/decision",json={**data,"unused_confirmed":False}).status_code,422)
            approved = ops.post(base+"/decision",json=data)
            self.assertEqual(approved.json["copy_kind"],"interim")
            self.assertEqual(ops.post(base+"/decision",json=data).json["resolved_at"],approved.json["resolved_at"])
            self.assertEqual(ops.post(base+"/decision",json={**data,"action":"reject"}).status_code,409)
        latest = self.bpo.get(base).json
        self.assertEqual(latest["workflow_state"],"interim_approved")
        copied = self.bpo.post(base+"/copy",json={}).json
        self.assertEqual(copied,{"text":latest["public_reply"],"kind":"interim"})
        self.assertTrue(copied["text"])
        self.assertNotIn("환불 승인",copied["text"])
        self.assertEqual(self.bpo.post("/api/evals",json=dict(review_id=r["review_id"],human_verdict="APPROVED")).status_code,200)
        with self.desk("hq") as hq:
            actions=hq.get("/api/evals").json["evals"]
            self.assertEqual([x["human_verdict"] for x in actions],["APPROVED","ABSTAINED"])

    def test_queue_scoped_to_assigned_owner_and_rejected_case_stays_locked(self):
        minor = self.analyze("sc_edge1_minor")
        ip = self.analyze("sc_edge4_unknown_ip")
        with self.desk("ops","IP_LICENSE") as ops:
            self.assertEqual([r["review_id"] for r in ops.get("/api/cases").json["items"]],[ip["review_id"]])
            self.assertEqual(ops.get("/api/cases/"+minor["review_id"]).status_code,404)
            refused = ops.post("/api/cases/"+ip["review_id"]+"/decision",json=dict(action="reject",reason="계약 근거 미확인"))
            self.assertEqual(refused.json["workflow_state"],"rejected")
        self.assertEqual(self.bpo.post("/api/cases/"+ip["review_id"]+"/copy",json={}).status_code,409)

    def test_quarantine_invalidates_previously_prepared_copy(self):
        r = self.analyze("sc_normal_faq")
        copy_url="/api/cases/"+r["review_id"]+"/copy"
        self.assertEqual(self.bpo.post(copy_url,json={}).json["kind"],"draft")
        doc_id = r["evidence"][0]["id"]
        with self.desk("hq") as hq:
            self.assertEqual(hq.post("/api/stale",json={"doc_id":doc_id,"is_stale":True,"reason":"담당자 재검토"}).status_code,200)
            self.assertIn(doc_id,[d["id"] for d in hq.get("/api/search?stale_only=1").json["items"]])
        self.assertEqual(self.bpo.post(copy_url,json={}).status_code,409)
        self.assertTrue(self.analyze("sc_normal_faq")["copy_lock"])

    def test_regression_runs_do_not_become_or_erase_operator_actions(self):
        self.assertEqual(self.bpo.get("/api/load").json["eval_kpi"]["auto_pass_rate"],None)
        r = self.analyze("sc_normal_faq")
        entry=dict(review_id=r["review_id"],human_verdict="APPROVED")
        self.assertEqual(self.bpo.post("/api/evals",json=entry).status_code,200)
        self.assertEqual(self.bpo.post("/api/evals",json=entry).status_code,200)
        with self.desk("hq") as hq:
            for _ in range(2):
                out = hq.post("/api/evals/run",json={}).json
                self.assertEqual(out["kpi"]["total"],1)
                self.assertEqual(out["kpi"]["approval_rate"],100)
                self.assertEqual(out["golden"]["total"],len(domain.GOLDEN_REGRESSION_SUITE))
                self.assertEqual(out["golden"]["failed"],0)
                self.assertEqual(len(out["evals"]),1)

    def test_inbound_adapter_acknowledges_one_review_across_retries(self):
        body=json.dumps({"ticket_id":"SYNTH-1","description":"환불 문의","lang":"KO","service":"HelloKittySweetDays"}).encode()
        stamp, secret = now(), "synthetic-test-secret"
        signature=base64.b64encode(hmac.digest(secret.encode(),stamp.encode()+body,"sha256")).decode()
        headers={"X-Zendesk-Webhook-Signature":signature,"X-Zendesk-Webhook-Signature-Timestamp":stamp}
        with patch.dict(os.environ,DARKOPS_ZENDESK_SECRET=secret):
            first=self.bpo.post("/api/webhook/zendesk",data=body,content_type="application/json",headers=headers)
            second=self.bpo.post("/api/webhook/zendesk",data=body,content_type="application/json",headers=headers)
            self.assertEqual(first.status_code,200)
            self.assertEqual(first.json["review_id"],second.json["review_id"])
            self.assertEqual(first.json["result"]["rbac_mode"],"bpo_server_masked")

    def test_signed_policy_diff_returns_a_reviewer_decision_without_side_effects(self):
        diff="diff --git a/config/billing.yaml b/config/billing.yaml\n+ refund_limit: 20\n"
        body=json.dumps({"diff":diff,"lang":"EN"}).encode()
        secret="synthetic-git-test"
        headers={"X-Hub-Signature-256":"sha256="+hmac.new(secret.encode(),body,hashlib.sha256).hexdigest()}
        with patch.dict(os.environ,DARKOPS_GITHUB_SECRET=secret):
            r=self.bpo.post("/api/webhook/github",data=body,content_type="application/json",headers=headers)
        self.assertEqual(r.status_code,200)
        self.assertTrue(r.json["block_merge"])

    def test_browse_public_doc_and_keep_empty_query_out_of_workflow(self):
        self.assertEqual(self.bpo.post("/api/analyze",json={"text":" "}).status_code,400)
        r=self.analyze("sc_normal_faq")
        doc=self.bpo.get("/api/doc/"+str(r["evidence"][0]["id"])).json
        self.assertTrue(doc["doc"]["body"])
        self.assertTrue(all(x["id"]!=doc["doc"]["id"] for x in doc["siblings"]))


if __name__=="__main__":
    unittest.main()
