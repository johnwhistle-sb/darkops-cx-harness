from contextlib import closing
import json
import sqlite3
import tempfile
import unittest
from pathlib import Path

import audit_batch
from llm_client import LlmError
from snapshot_mirror import export_snapshot


def group(article_id="900005457946"):
    return {
        "id": "LivlyIsland/livly.zendesk.com/" + article_id,
        "fingerprint": "example-" + article_id,
        "service": "LivlyIsland",
        "tenant": "livly.zendesk.com",
        "article_id": article_id,
        "versions": [
            {"locale": "JA", "body": "プレゼント機能は、送り手の善意でアイテムをフレンドへ送るための機能です。", "title": "禁止事項"},
            {"locale": "EN", "body": "If you would like to trade items safely, please use the Trade function instead.", "title": "Prohibited actions"},
            {"locale": "ZH-TW", "body": "若欲安全地交換道具，請使用交換功能。", "title": "禁止事項"},
        ],
    }


def finding(item, kind="guidance_gap"):
    return {
        "id": item["id"], "finding": kind, "scope": "same", "topic": "safe_item_trade",
        "missing_locale": "JA", "reason": "The Japanese gift warning lacks a safer trade instruction.",
        "evidence": [{"locale": row["locale"], "quote": row["body"]} for row in item["versions"][:2]],
    }


def gemini_response(rows, finish="STOP"):
    return {"candidates": [{"finishReason": finish, "content": {"parts": [{"text": json.dumps({"results": rows})}]}}]}


class AuditBatchTests(unittest.TestCase):
    def test_only_bundled_public_versions_are_admitted(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            database = root / "bundle.db"
            with closing(sqlite3.connect(database)) as db, db:
                db.execute("""CREATE TABLE docs (
                    service TEXT, tenant TEXT, article_id TEXT, lang TEXT, title TEXT,
                    url TEXT, updated_at TEXT, body TEXT, source_kind TEXT, has_body INTEGER)""")
                for lang, slug in [("JA", "ja"), ("EN", "en-us")]:
                    db.execute("INSERT INTO docs VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                               ("LivlyIsland", "livly.zendesk.com", "9000", lang, "Public gift",
                                f"https://livly.zendesk.com/hc/{slug}/articles/9000", None,
                                "A public help article.", "public_faq", 1))
                db.execute("INSERT INTO docs VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                           ("LivlyIsland", "livly.zendesk.com", "9000", "KO", "Private document",
                            "https://livly.zendesk.com/hc/ko/articles/9000", None,
                            "Private test content.", "internal", 1))
            snapshot = root / "public"
            export_snapshot(database, snapshot)
            _, groups = audit_batch.load_groups(snapshot, database)
            self.assertEqual([row["locale"] for row in groups[0]["versions"]], ["EN", "JA"])
            with closing(sqlite3.connect(database)) as db, db:
                db.execute("UPDATE docs SET source_kind='internal' WHERE lang='JA'")
            with self.assertRaises(audit_batch.AuditError):
                audit_batch.load_groups(snapshot, database)

    def test_issue_without_a_verified_scope_rule_stays_in_manual_review(self):
        item = group()
        proposal = finding(item)
        proposal["topic"] = "account_ownership"
        result = audit_batch.classify(item, proposal, livly_gap=True)
        self.assertTrue(result["initial_alert"])
        self.assertFalse(result["post_filter_alert"])
        self.assertEqual(result["validation"], "no_matching_evidence_rule")

    def test_a_known_gap_requires_the_right_scope_and_quotes(self):
        item = group()
        proposal = finding(item)
        result = audit_batch.classify(item, proposal, livly_gap=True)
        self.assertEqual(result["severity"], "P1")
        self.assertTrue(result["post_filter_alert"])
        for changes, expected in (
            ({"scope": "different"}, "scope_unverified"),
            ({"evidence": [{"locale": "JA", "quote": "プレゼント機能は、送り手の善意で"}] * 2}, "invalid_citations"),
            ({"evidence": [{"locale": "JA", "quote": "プレゼント機能は、送り手の善意で"},
                           {"locale": "EN", "quote": "If you would like to trade items safely"}]}, "no_matching_evidence_rule"),
        ):
            with self.subTest(expected=expected):
                result = audit_batch.classify(item, {**proposal, **changes}, livly_gap=True)
                self.assertTrue(result["initial_alert"])
                self.assertFalse(result["post_filter_alert"])
                self.assertEqual(result["validation"], expected)
        self.assertFalse(audit_batch.classify(item, proposal, livly_gap=False)["post_filter_alert"])

    def test_explicit_gp_expiry_conflict_is_checked_against_whole_version(self):
        item = group("900006394823")
        item["versions"] = [
            {"locale": "EN", "title": "Is there an expiration date for GP?", "body": "GP expires after 90 days.\n"},
            {"locale": "JA", "title": "GPに有効期限はありますか？", "body": "有効期限はありません。\n"},
        ]
        proposal = {"id": item["id"], "finding": "contradiction", "topic": "gp_expiry", "scope": "same",
                    "evidence": [{"locale": row["locale"], "quote": row["body"].strip()} for row in item["versions"]]}
        self.assertEqual(audit_batch.classify(item, proposal)["severity"], "P0")
        item["versions"][0]["body"] = "On iOS only, GP expires after 90 days.\n"
        self.assertFalse(audit_batch.classify(item, proposal)["post_filter_alert"])

    def test_missing_and_duplicate_model_rows_remain_incomplete(self):
        first, second, third = [group(str(i)) for i in range(3)]
        response = gemini_response([
            {"id": first["id"], "finding": "aligned"},
            {"id": second["id"], "finding": "aligned"},
            {"id": second["id"], "finding": "aligned"},
            {"id": "unexpected/group", "finding": "aligned"},
        ])
        rows = audit_batch.screen_batch([first, second, third], lambda payload: response)
        self.assertEqual([(row["status"], row["validation"]) for row in rows], [
            ("complete", "no_alert"), ("incomplete", "duplicate_model_result"),
            ("incomplete", "missing_model_result"),
        ])

    def test_response_limit_and_request_failure_preserve_every_group(self):
        item = group()
        rows = audit_batch.screen_batch([item], lambda payload: gemini_response([], "MAX_TOKENS"))
        self.assertEqual(rows[0]["validation"], "model_response_incomplete")
        def unavailable(payload):
            raise LlmError("gemini 요청 실패 (HTTP 503).")
        rows = audit_batch.screen_batch([item], unavailable)
        self.assertEqual(rows[0]["status"], "incomplete")
        self.assertEqual(rows[0]["validation"], "request_http_503")
        self.assertIsNone(rows[0]["initial_alert"])

    def test_batch_boundary_copies_only_whitelisted_public_fields(self):
        item = group()
        item["operator_notes"] = "private-notes"
        item["versions"][0]["secret"] = "private-secret"
        payload = audit_batch.request_payload([item])
        message = json.dumps(payload)
        self.assertIn(item["id"], message)
        self.assertNotIn("private-notes", message)
        self.assertNotIn("private-secret", message)
        self.assertNotIn("tools", payload)

    def test_119_groups_are_preserved_through_the_request_budget(self):
        groups = [group(str(i)) for i in range(119)]
        calls = []
        def aligned(payload):
            text = payload["contents"][0]["parts"][0]["text"]
            sent = json.loads(text)
            calls.append(payload)
            return gemini_response([{"id": item["id"], "finding": "aligned"} for item in sent])
        result = audit_batch.run_screen(groups, aligned)
        self.assertEqual(result["summary"]["complete_groups"], 119)
        self.assertEqual(len(calls), result["summary"]["requests"])
        self.assertLessEqual(len(calls), 24)
        self.assertGreater(len(calls), 1)

    def test_benchmark_distinguishes_false_positive_rate_from_false_alert_share(self):
        rows, labels = [], []
        for i, (truth, initial, filtered) in enumerate([
            (True, True, True), (True, False, False), (False, True, False),
            (False, False, False), (False, False, False), (None, True, True),
            (False, None, None),
        ]):
            item = group(str(i))
            rows.append({"id": item["id"], "fingerprint": item["fingerprint"],
                         "status": "complete" if initial is not None else "incomplete",
                         "initial_alert": initial, "post_filter_alert": filtered})
            if truth is not None:
                labels.append({"id": item["id"], "fingerprint": item["fingerprint"],
                               "is_alert": truth, "reason": "Reviewed"})
        labels = {"reviewer": "Independent reviewer", "independent": True, "labels": labels}
        report = audit_batch.evaluate(rows, labels)
        initial, post = report["stages"]["initial"], report["stages"]["post_filter"]
        self.assertEqual((initial["tp"], initial["fp"], initial["tn"], initial["fn"]), (1, 1, 2, 1))
        self.assertEqual(initial["false_positive_rate"], {"numerator": 1, "denominator": 3, "value": 1/3})
        self.assertEqual(initial["false_alert_share"], {"numerator": 1, "denominator": 2, "value": .5})
        self.assertEqual((post["tp"], post["fp"], post["tn"], post["fn"]), (1, 0, 3, 1))
        self.assertEqual(initial["unlabeled_alerts"], 1)
        self.assertEqual(report["missing_labels"], 1)
        self.assertEqual(report["labeled_incomplete"], 1)
        self.assertIsNone(audit_batch.evaluate(rows)["stages"]["initial"]["false_positive_rate"]["value"])
        self.assertIsNone(audit_batch.evaluate(rows, {**labels, "independent": False})["stages"]["initial"]["false_positive_rate"]["value"])


    def test_score_rejects_a_nonboolean_prediction(self):
        item = group()
        row = {"id": item["id"], "fingerprint": item["fingerprint"], "status": "complete",
               "initial_alert": 1, "post_filter_alert": False}
        review = {"reviewer": "Independent reviewer", "independent": True, "labels": [
            {"id": item["id"], "fingerprint": item["fingerprint"],
             "is_alert": False, "reason": "Reviewed"}]}
        with self.assertRaises(audit_batch.AuditError):
            audit_batch.evaluate([row], review)

    def test_score_rejects_labels_from_a_different_body_version(self):
        item = group()
        row = {"id": item["id"], "fingerprint": item["fingerprint"], "status": "complete",
               "initial_alert": False, "post_filter_alert": False}
        review = {"reviewer": "Independent reviewer", "independent": True, "labels": [
            {"id": item["id"], "fingerprint": "older-source-version",
             "is_alert": False, "reason": "Reviewed"}]}
        with self.assertRaises(audit_batch.AuditError):
            audit_batch.evaluate([row], review)

if __name__ == "__main__":
    unittest.main()
