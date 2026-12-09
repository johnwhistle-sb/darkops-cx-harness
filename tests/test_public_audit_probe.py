import json
import unittest
from unittest.mock import patch

from llm_client import LlmError, Settings
from public_audit_probe import investigate


class PublicAuditProbeTests(unittest.TestCase):
    def setUp(self):
        self.settings = Settings("gemini", "gemini-3.5-flash-lite", "test-key")
        self.audit = {
            "article_id": "900005457946",
            "state": "candidate",
            "severity": "P1",
            "sources": [
                {"lang": "JA", "quote": "プレゼント機能は、送り手の善意で利用します。"},
                {"lang": "EN", "quote": "please use the Trade function instead"},
                {"lang": "ZH-TW", "quote": "請使用交換功能"},
            ],
            "reference": {"url": "https://livly.zendesk.com/hc/ja/articles/5080628022681"},
        }
        self.reference = {"article_id":"5080628022681","title":"交換機能について",
                          "url":self.audit["reference"]["url"]}

    def response(self, part):
        return {"candidates": [{"content": {"role": "model", "parts": [part]}}]}

    def test_real_call_metadata_is_carried_forward_and_verified_before_proposal(self):
        history = {"functionCall":{"name":"lookup_review_history","args":{},"id":"history"},
                   "thoughtSignature":"opaque-provider-field"}
        search = {"functionCall":{"name":"search_related_faq","args":{"query":"交換機能"}}}
        final = dict(finding="guidance_gap", source_quotes=[dict(lang="JA", quote="送り手の善意"),
                       dict(lang="EN", quote="Trade function")], related_article_id=self.reference["article_id"])
        with patch("public_audit_probe.generate_content",
                   side_effect=[self.response(history), self.response(search),
                                self.response({"text":json.dumps(final)})]) as model:
            result = investigate(self.settings, self.audit, [], lambda query: [self.reference])
        self.assertEqual(result["status"], "verified_review_candidate")
        self.assertEqual(result["severity"], "P1")
        self.assertEqual([event["tool"] for event in result["events"] if "tool" in event],
                         ["lookup_review_history", "search_related_faq"])
        self.assertNotIn("opaque-provider-field", json.dumps(result))
        self.assertEqual(model.call_args.args[1]["contents"][1]["parts"][0]["thoughtSignature"],
                         "opaque-provider-field")

    def test_exact_quotes_are_not_enough_if_the_related_guide_is_unverified(self):
        history = {"functionCall":{"name":"lookup_review_history","args":{}}}
        search = {"functionCall":{"name":"search_related_faq","args":{"query":"交換機能"}}}
        final = dict(finding="guidance_gap", source_quotes=[dict(lang="JA", quote="送り手の善意"),
                       dict(lang="EN", quote="Trade function")], related_article_id="9504985271833")
        with patch("public_audit_probe.generate_content",
                   side_effect=[self.response(history), self.response(search),
                                self.response({"text":json.dumps(final)})]):
            result = investigate(self.settings, self.audit, [], lambda query: [self.reference])
        self.assertTrue(result["events"][-1]["citation_match"])
        self.assertEqual(result["events"][-1]["guide_check"], "not_in_search_results")
        self.assertEqual(result["status"], "needs_review")
        self.assertIsNone(result["severity"])

    def test_undeclared_tool_is_not_executed(self):
        injected = self.response({"functionCall":{"name":"publish_policy","args":{}}})
        with patch("public_audit_probe.generate_content", return_value=injected):
            with self.assertRaisesRegex(LlmError,"허용"):
                investigate(self.settings, self.audit, [], lambda query: self.fail("search executed"))
