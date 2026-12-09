import contextlib
from pathlib import Path
import sqlite3
import tempfile
import time
import unittest
from unittest.mock import patch

import app as domain


class AuditWorkflowTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        state = patch.object(domain, "EVAL_DB", str(Path(tmp.name) / "audit.sqlite3"))
        state.start()
        self.addCleanup(state.stop)
        self.bpo = domain.app.test_client()
        self.ops = domain.app.test_client()

    @contextlib.contextmanager
    def approver(self):
        with patch.dict(domain.app.config, DESK_ROLE="ops", DESK_OWNER="CX_REVIEW",
                        LAUNCH_TICKET="audit-test", LAUNCH_UNTIL=time.monotonic() + 10):
            response = self.ops.post("/api/session", json={"ticket": "audit-test"})
            self.assertEqual(response.status_code, 200)
            yield self.ops

    def test_one_snapshot_creates_one_case_and_requires_approval_before_reply(self):
        initial = self.bpo.get("/api/audit")
        self.assertEqual(initial.status_code, 200)
        self.assertIsNone(initial.json["review"])
        first = self.bpo.post("/api/audit/scan", json={}).json
        snapshot, review = first["snapshot"], first["review"]
        identity = {"id": review["id"]}
        self.assertEqual(snapshot["state"], "candidate")
        self.assertEqual([s["has_recommendation"] for s in snapshot["sources"]], [False, True, True])
        self.assertTrue(snapshot["control_match"])
        self.assertTrue(snapshot["reference"]["url"].endswith("5080628022681"))
        self.assertEqual(self.bpo.post("/api/audit/scan", json={}).json["review"], review)
        decision = {**identity, "decision": "revise", "reason": "Add the existing Japanese guide."}
        self.assertEqual(self.bpo.post("/api/audit/decision", json=decision).status_code, 403)
        self.assertEqual(self.bpo.post("/api/audit/reply", json=identity).status_code, 409)
        with self.approver() as ops:
            self.assertEqual(ops.post("/api/audit/apply", json=identity).status_code, 409)
            rejected = ops.post("/api/audit/decision", json={**decision, "reason": " "})
            self.assertEqual(rejected.status_code, 422)
            result = ops.post("/api/audit/decision", json=decision).json["review"]
            self.assertEqual(result["status"], "revise")
            self.assertEqual(ops.post("/api/audit/reply", json=identity).status_code, 409)
            applied = ops.post("/api/audit/apply", json=identity).json["review"]
            self.assertEqual([row["action"] for row in applied["history"]], ["opened", "revise", "applied"])
            self.assertEqual(ops.post("/api/audit/apply", json=identity).json["review"], applied)
        reply = self.bpo.post("/api/audit/reply", json=identity)
        self.assertEqual(reply.status_code, 200)
        self.assertIn(snapshot["reference"]["url"], reply.json["text"])
        with contextlib.closing(domain.get_knowledge_conn()) as knowledge:
            guide_id = knowledge.execute(
                "SELECT id FROM docs WHERE article_id='5080628022681' AND lang='JA' AND tenant='livly.zendesk.com'"
            ).fetchone()["id"]
        hq = domain.app.test_client()
        with patch.dict(domain.app.config, DESK_ROLE="hq", DESK_OWNER="",
                        LAUNCH_TICKET="audit-hq-test", LAUNCH_UNTIL=time.monotonic() + 10):
            self.assertEqual(hq.post("/api/session", json={"ticket": "audit-hq-test"}).status_code, 200)
            changed = hq.post("/api/stale", json={"doc_id": guide_id, "is_stale": True,
                                                   "reason": "Guide review in progress."})
            self.assertEqual(changed.status_code, 200)
        self.assertEqual(self.bpo.post("/api/audit/reply", json=identity).status_code, 409)

    def test_missing_language_does_not_create_a_finding(self):
        from audit_scanner import compare_livly

        with contextlib.closing(domain.get_knowledge_conn()) as original, contextlib.closing(sqlite3.connect(":memory:")) as staged:
            original.backup(staged)
            staged.row_factory = sqlite3.Row
            staged.execute("DELETE FROM docs WHERE tenant='livly.zendesk.com' AND article_id='900005457946' AND lang='JA'")
            snapshot = compare_livly(staged)
        self.assertEqual(snapshot["state"], "unavailable")
        self.assertEqual(snapshot["candidate_text"], "")


if __name__ == "__main__":
    unittest.main()
