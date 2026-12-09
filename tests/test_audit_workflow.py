import contextlib
from datetime import datetime, timedelta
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
        self.assertEqual(snapshot["severity"], "P1")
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

    def test_stale_approval_returns_the_saved_reason_and_actual_excerpt_diff(self):
        with tempfile.TemporaryDirectory() as tmp:
            copy_path = Path(tmp) / "source.sqlite3"
            with contextlib.closing(domain.get_knowledge_conn()) as source, contextlib.closing(sqlite3.connect(copy_path)) as copy:
                source.backup(copy)
            with patch.object(domain, "KNOWLEDGE_DB", str(copy_path)), self.approver() as ops:
                original = self.bpo.post("/api/audit/scan", json={}).json["review"]
                identity = {"id": original["id"]}
                picked = ops.post("/api/audit/decision", json={
                    **identity, "decision": "revise", "reason": "Use the reviewed Japanese guide."
                })
                self.assertEqual(picked.status_code, 200)
                with contextlib.closing(sqlite3.connect(copy_path)) as copy, copy:
                    copy.execute(
                        "UPDATE docs SET body=replace(body, ?, ?) WHERE article_id=? AND lang='JA' AND tenant='livly.zendesk.com'",
                        ("皆様で楽しく安全にご利用ください。", "利用前に手順をご確認ください。", "900005457946"),
                    )
                rejected = ops.post("/api/audit/apply", json=identity)
                self.assertEqual(rejected.status_code, 409)
                data = rejected.json["reverify"]
                self.assertEqual(data["status"], "stale")
                self.assertEqual(data["previous"]["reason"], "Use the reviewed Japanese guide.")
                self.assertTrue(data["before_available"])
                self.assertNotEqual(data["current_id"], original["id"])
                self.assertTrue(any("利用前に手順をご確認ください。" in item["unified_diff"] for item in data["changes"]))
                self.assertNotIn("reverify", self.bpo.post("/api/audit/reply", json=identity).json)
                with contextlib.closing(domain.get_eval_conn()) as state:
                    row = state.execute("SELECT status, history FROM audit_reviews WHERE review_id=?", (original["id"],)).fetchone()
                    self.assertEqual(row["status"], "stale")
                    self.assertNotIn('"action":"applied"', row["history"])

    @contextlib.contextmanager
    def staged_knowledge(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "source.sqlite3"
            with contextlib.closing(domain.get_knowledge_conn()) as source, contextlib.closing(sqlite3.connect(path)) as copy:
                source.backup(copy)
            with patch.object(domain, "KNOWLEDGE_DB", str(path)):
                yield path

    def change_audit_text(self, path, lang, before, after, article="900005457946"):
        with contextlib.closing(sqlite3.connect(path)) as copy, copy:
            self.assertEqual(copy.execute(
                """UPDATE docs SET body=replace(body, ?, ?) WHERE article_id=? AND lang=?
                   AND tenant='livly.zendesk.com' AND instr(body, ?) > 0""",
                (before, after, article, lang, before),
            ).rowcount, 1)

    def test_dispatch_records_durable_receipts_without_faking_live_delivery(self):
        previous_reason = "Retain the Japanese guide reference."
        # The first dispatch against a database created before delivery events must preserve this review.
        with contextlib.closing(sqlite3.connect(domain.EVAL_DB)) as db, db:
            db.execute("""CREATE TABLE audit_reviews (
                review_id TEXT PRIMARY KEY, status TEXT NOT NULL, reason TEXT NOT NULL,
                actor TEXT NOT NULL, history TEXT NOT NULL)""")
            db.execute("INSERT INTO audit_reviews VALUES(?, 'applied', ?, 'hq', '[]')",
                       ("c3274b5cea2c0d41", previous_reason))

        envelope = self.bpo.get("/api/audit").json
        self.assertEqual(envelope["review"]["reason"], previous_reason)
        self.assertEqual(envelope["delivery_events"], [])
        identity = {"id": envelope["snapshot"]["id"]}
        dry = {**identity, "channel": "slack", "mode": "dry_run", "actor": "override"}
        self.assertEqual(self.bpo.post("/api/audit/dispatch", json=dry).status_code, 403)
        with self.approver() as ops:
            rejected = ops.post("/api/audit/dispatch", json={**dry, "channel": "custom"})
            self.assertEqual(rejected.status_code, 400)
            self.assertEqual(ops.post("/api/audit/dispatch", json={**dry, "mode": ""}).status_code, 400)
            response = ops.post("/api/audit/dispatch", json=dry)
            self.assertEqual(response.status_code, 200)
            saved = response.json["delivery_event"]
            self.assertEqual(ops.post("/api/audit/dispatch", json=dry).json["delivery_event"], saved)
            self.assertEqual(saved["status"], "dry_run_recorded")
            self.assertEqual(saved["source_id"], identity["id"])
            self.assertEqual(saved["source_hash"], envelope["snapshot"]["source_hash"])
            self.assertTrue(saved["source_hash"].startswith(identity["id"]))
            self.assertEqual(len(saved["source_hash"]), 64)
            self.assertEqual(saved["reason"], previous_reason)
            self.assertEqual(saved["actor"], "CX_REVIEW")
            self.assertEqual(saved["target"], "slack")
            self.assertEqual(saved["mode"], "dry_run")
            self.assertEqual(saved["channel"], "slack")
            self.assertEqual(datetime.fromisoformat(saved["at"]).utcoffset(), timedelta(hours=9))
            self.assertFalse(saved["sent"])
            live = ops.post("/api/audit/dispatch", json={**dry, "channel": "github", "mode": "live",
                                                        "destination": "caller-picked-destination"})
            self.assertEqual(live.status_code, 200)
            unavailable = live.json["delivery_event"]
            self.assertEqual(unavailable["status"], "unavailable")
            self.assertEqual(unavailable["mode"], "live")
            self.assertEqual(unavailable["target"], "github")
            self.assertFalse(unavailable["sent"])
        persisted = domain.app.test_client().get("/api/audit").json
        self.assertEqual(persisted["delivery_events"], [saved, unavailable])
        self.assertEqual(persisted["review"]["status"], "applied")

    def test_dispatch_rejects_pending_and_stale_approval(self):
        with self.staged_knowledge() as path, self.approver() as ops:
            case = ops.post("/api/audit/scan", json={}).json["review"]
            request = {"id": case["id"], "mode": "dry_run", "channel": "slack"}
            self.assertEqual(ops.post("/api/audit/dispatch", json=request).status_code, 409)
            self.assertEqual(ops.post("/api/audit/decision", json={
                "id": case["id"], "decision": "revise", "reason": "Review approved.",
            }).status_code, 200)
            self.assertEqual(ops.post("/api/audit/apply", json={"id": case["id"]}).status_code, 200)
            self.change_audit_text(path, "JA", "皆様で楽しく安全にご利用ください。", "利用前に手順をご確認ください。")
            stale = ops.post("/api/audit/dispatch", json=request)
            self.assertEqual(stale.status_code, 409)
            self.assertEqual(stale.json["reverify"]["previous"]["reason"], "Review approved.")
            self.assertEqual(ops.get("/api/audit").json["delivery_events"], [])

    def test_exception_survives_formatting_and_unrelated_edits_without_duplicate_review(self):
        with self.staged_knowledge() as path, self.approver() as ops:
            original = ops.post("/api/audit/scan", json={}).json["review"]
            reason = "Japanese players receive the linked guidance elsewhere."
            post = {"id": original["id"], "decision": "exception", "reason": reason}
            self.assertEqual(self.bpo.post("/api/audit/decision", json=post).status_code, 403)
            self.assertEqual(ops.post("/api/audit/decision", json={**post, "reason": ""}).status_code, 422)
            self.assertEqual(ops.post("/api/audit/decision", json=post).json["review"]["status"], "exception")
            self.change_audit_text(path, "JA", "プレゼント機能は、送り手", "プレゼント機能は、\n\n送り手")
            self.change_audit_text(path, "EN", "please use the Trade function instead", "please use\n\n the Trade function instead")
            self.change_audit_text(path, "ZH-TW", "請使用交換功能。禮物功能為", "請使用交換功能。\n\n禮物功能為")
            self.change_audit_text(path, "JA", "他のユーザーを不快にする行動・言動は控えてください。",
                                   "他のユーザーのアカウント名をからかわないでください。")
            self.change_audit_text(path, "JA", "■交換の承認・キャンセル\nプレゼントボックス",
                                   "■交換の承認・キャンセル\n\nプレゼントボックス", "5080628022681")
            current = ops.post("/api/audit/scan", json={}).json
            self.assertNotEqual(current["snapshot"]["id"], original["id"])
            self.assertEqual(current["review"]["id"], current["snapshot"]["id"])
            self.assertEqual(current["review"]["source_id"], original["id"])
            self.assertEqual(current["review"]["status"], "exception")
            self.assertEqual(current["review"]["reason"], reason)
            self.assertEqual(ops.get("/api/audit").json["review"], current["review"])
            outdated = ops.post("/api/audit/decision", json=post)
            self.assertEqual(outdated.status_code, 409)
            self.assertEqual(outdated.json["reverify"]["previous"]["reason"], reason)
            self.assertEqual(ops.get("/api/audit").json["review"]["status"], "exception")
            with contextlib.closing(domain.get_eval_conn()) as db:
                self.assertEqual(db.execute("SELECT count(*) FROM audit_reviews").fetchone()[0], 1)

    def test_exception_reopens_for_material_policy_and_guide_scope_changes(self):
        for lang, before, after, article in (
            ("EN", "to trade items safely, please use", "to trade eligible items only, please use", "900005457946"),
            ("JA", "・Lv10以上", "・Lv15以上", "5080628022681"),
        ):
            with self.subTest(before=before), self.staged_knowledge() as path, self.approver() as ops:
                original = ops.post("/api/audit/scan", json={}).json["review"]
                first = ops.post("/api/audit/decision", json={
                    "id": original["id"], "decision": "exception", "reason": "Locale-specific exception.",
                })
                self.assertEqual(first.status_code, 200)
                self.change_audit_text(path, lang, before, after, article)
                stale = ops.post("/api/audit/decision", json={
                    "id": original["id"], "decision": "exception", "reason": "Locale-specific exception.",
                })
                self.assertEqual(stale.status_code, 409)
                self.assertTrue(any(after in change["unified_diff"] for change in stale.json["reverify"]["changes"]))
                result = ops.post("/api/audit/scan", json={}).json
                self.assertEqual(result["snapshot"]["state"], "candidate")
                self.assertEqual(result["review"]["status"], "pending")
                self.assertNotEqual(result["review"]["id"], original["id"])

    def test_plain_keep_does_not_suppress_later_source_versions(self):
        with self.staged_knowledge() as path, self.approver() as ops:
            original = ops.post("/api/audit/scan", json={}).json["review"]
            response = ops.post("/api/audit/decision", json={
                "id": original["id"], "decision": "keep", "reason": "Retain current wording for this version.",
            })
            self.assertEqual(response.status_code, 200)
            self.change_audit_text(path, "JA", "皆様で楽しく安全にご利用ください。",
                                   "皆様で楽しく安全にご利用ください。\n")
            self.assertEqual(ops.post("/api/audit/scan", json={}).json["review"]["status"], "pending")

    def test_an_existing_hold_can_record_a_new_explicit_exception(self):
        with self.staged_knowledge() as path, self.approver() as ops:
            old_body = "皆様で楽しく安全にご利用ください。"
            reformatted = old_body + "\n"
            first = ops.post("/api/audit/scan", json={}).json["review"]
            self.change_audit_text(path, "JA", old_body, reformatted)
            second = ops.post("/api/audit/scan", json={}).json["review"]
            self.assertEqual(ops.post("/api/audit/decision", json={
                "id": second["id"], "decision": "hold", "reason": "Await locale review.",
            }).status_code, 200)
            self.change_audit_text(path, "JA", reformatted, old_body)
            self.assertEqual(ops.post("/api/audit/decision", json={
                "id": first["id"], "decision": "exception", "reason": "Initial locale rationale.",
            }).status_code, 200)
            self.change_audit_text(path, "JA", old_body, reformatted)
            reason = "Locale owner confirmed permanent variance."
            updated = ops.post("/api/audit/decision", json={
                "id": second["id"], "decision": "exception", "reason": reason,
            })
            self.assertEqual(updated.status_code, 200)
            self.change_audit_text(path, "JA", reformatted, old_body + "\n\n\n")
            inherited = ops.post("/api/audit/scan", json={}).json["review"]
            self.assertEqual(inherited["source_id"], second["id"])
            self.assertEqual(inherited["reason"], reason)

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
