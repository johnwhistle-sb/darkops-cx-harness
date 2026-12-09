import io
import json
from pathlib import Path
import tempfile
import unittest
from urllib.error import HTTPError
from unittest.mock import patch

from llm_client import LlmError, Settings, generate_json, load_settings


class ModelConnectionTests(unittest.TestCase):
    def setUp(self):
        root = tempfile.TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.config = Path(root.name) / ".env.local"

    def test_environment_overrides_local_gemini_key_without_exposing_it(self):
        self.config.write_text(
            'DARKOPS_LLM_PROVIDER=gemini\nGEMINI_API_KEY="example-file"\n',
            encoding="utf-8-sig",
        )
        settings = load_settings(self.config, {"GEMINI_API_KEY": "example-environment"})
        self.assertEqual(settings.provider, "gemini")
        self.assertEqual(settings.model, "gemini-3.5-flash-lite")
        self.assertEqual(settings.api_key, "example-environment")
        self.assertNotIn("example-environment", repr(settings))

    def test_removed_provider_is_rejected_before_http(self):
        with patch("llm_client.OPENER.open") as outbound:
            with self.assertRaises(LlmError):
                load_settings(self.config, {"DARKOPS_LLM_PROVIDER": "deepseek"})
            with self.assertRaises(LlmError):
                generate_json(Settings("deepseek", "deepseek-flash", "example-key"), "Return JSON.")
            outbound.assert_not_called()

    def test_default_reports_missing_key_as_configuration_status(self):
        settings = load_settings(self.config, {})
        self.assertEqual(settings.provider, "gemini")
        self.assertEqual(settings.model, "gemini-3.5-flash-lite")
        self.assertEqual(settings.api_key, "")
        with patch("llm_client.OPENER.open") as outbound:
            with self.assertRaisesRegex(LlmError, "GEMINI_API_KEY"):
                generate_json(settings, "Test")
            outbound.assert_not_called()

    def test_gemini_auth_header_path_and_json_response(self):
        google = {"candidates": [{"content": {"parts": [
            {"text": "hidden thought", "thought": True}, {"text": '{"ok":true}'}
        ]}}]}
        with patch("llm_client.OPENER.open", return_value=io.BytesIO(json.dumps(google).encode())) as outbound:
            result = generate_json(Settings("gemini", "gemini-3.5-flash-lite", "example-key"), "Return JSON.")
        request = outbound.call_args[0][0]
        self.assertEqual(result, {"ok": True})
        self.assertEqual(request.host, "generativelanguage.googleapis.com")
        self.assertNotIn("example-key", request.full_url)
        self.assertEqual(dict(request.header_items())["X-goog-api-key"], "example-key")
        self.assertEqual(json.loads(request.data)["generationConfig"]["responseMimeType"], "application/json")

    def test_empty_service_response_is_a_json_validation_failure(self):
        invalid = {"candidates": [{"content": {"parts": [{"text": "   "}]}}]}
        with patch("llm_client.OPENER.open", return_value=io.BytesIO(json.dumps(invalid).encode())):
            with self.assertRaisesRegex(LlmError, "JSON"):
                generate_json(Settings("gemini", "gemini-3.5-flash-lite", "example-key"), "Return JSON.")

    def test_error_body_is_never_exposed(self):
        error = HTTPError("https://generativelanguage.googleapis.com/v1beta/models/mock:generateContent", 401,
                          "provider body can contain protected data", {}, io.BytesIO(b"example-private-value"))
        with patch("llm_client.OPENER.open", side_effect=error):
            with self.assertRaises(LlmError) as raised:
                generate_json(Settings("gemini", "gemini-3.5-flash-lite", "example-private-value"), "Return JSON.")
        self.assertIn("401", str(raised.exception))
        self.assertNotIn("example-private-value", str(raised.exception))


if __name__ == "__main__":
    unittest.main()
