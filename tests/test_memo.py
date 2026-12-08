import copy
import json
import unittest
from unittest.mock import patch

from memo_generator import MODEL, draft_handoff


class MemoTests(unittest.TestCase):
    def setUp(self):
        self.result = {"risk_code":"UNCONFIRMED_POLICY", "decision":"ABSTAIN_LOCKED", "copy_lock":True,
                       "detected_service":"HelloKittySweetDays", "drift":{"state":"unverified"},
                       "user_ctx":{"uid":"UID-SYNTHETIC-PRIVATE", "ltv_30d_krw":123456},
                       "owner":{"channel":"#synthetic-private"}, "internal_note":"private operator note"}
        self.health = {"status":"ok","model":MODEL,"runtime":"openvino-genai"}

    @staticmethod
    def model_output(plan):
        return {"model":MODEL,"choices":[{"message":{"content":json.dumps(plan)}}]}

    def test_only_approved_context_and_two_valid_outputs(self):
        original = copy.deepcopy(self.result)
        with patch("memo_generator._call", side_effect=[self.health, self.model_output({"priority":"market","wording":"direct"})]) as call:
            memo = draft_handoff(self.result, "EN")
        self.assertEqual(memo["mode"], "local_ai")
        self.assertTrue(memo["text"].startswith("Please check the applicable market first."))
        self.assertEqual(original, self.result)
        prompt = call.call_args_list[1].args[2]
        info = json.loads(prompt["messages"][1]["content"])
        self.assertEqual(set(info), {"service","verification_topic","memo_language","has_verified_public_evidence","comparison","permitted_checks"})
        for private in ("UID-SYNTHETIC-PRIVATE","123456","#synthetic-private","private operator note"):
            self.assertNotIn(private, json.dumps(prompt))

    def test_unavailable_uses_labelled_offline_checklist(self):
        with patch("memo_generator._call", side_effect=ConnectionRefusedError):
            result = draft_handoff(self.result, "JA")
        self.assertEqual((result["mode"],result["reason_code"]), ("offline_template","MODEL_UNAVAILABLE"))
        self.assertIn("適用市場", result["text"])
        self.assertEqual(result["template_id"], "MEMO-UNCONFIRMED_POLICY")

    def test_unrecognized_output_is_never_written_as_a_memo(self):
        for bad in ({"priority":"other","wording":"direct"}, {"priority":"market","wording":"direct","decision":"approved"}):
            with patch("memo_generator._call", side_effect=[self.health,self.model_output(bad)]):
                memo = draft_handoff(self.result, "KO")
            self.assertEqual(memo["reason_code"], "MODEL_INVALID")
            self.assertNotIn("approved", memo["text"])

    def test_unknown_runtime_and_silent_change_never_send_inference(self):
        with patch("memo_generator._call", return_value={"model":"unrecognized"}) as call:
            self.assertEqual(draft_handoff(self.result, "KO")["reason_code"], "MODEL_UNAVAILABLE")
            self.assertEqual(call.call_count, 1)
        with patch("memo_generator._call") as call:
            self.assertEqual(draft_handoff({"decision":"SILENT_NOOP"}, "KO")["text"], "")
            call.assert_not_called()
