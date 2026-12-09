"""Local Gemini JSON requests for the CX model connection check."""

import argparse
import json
import os
import re
import sys
from dataclasses import dataclass, field
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, Request, build_opener


CONFIG_PATH = Path(__file__).resolve().with_name(".env.local")
GEMINI_KEY = "GEMINI_API_KEY"
DEFAULT_MODEL = "gemini-3.5-flash-lite"
CONFIG_NAMES = {"DARKOPS_LLM_PROVIDER", "DARKOPS_LLM_MODEL", GEMINI_KEY}
CHECK_PROMPT = 'Connection check. Return exactly this JSON object: {"ok":true}.'
MAX_RESPONSE_BYTES = 1_048_576


class LlmError(RuntimeError):
    """A connection or configuration error whose message can be shown locally."""


class _NoRedirects(HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, msg, headers, newurl):
        return None


OPENER = build_opener(_NoRedirects())


@dataclass(frozen=True)
class Settings:
    provider: str
    model: str
    api_key: str = field(repr=False)


def _read_local_env(path):
    try:
        lines = path.read_text(encoding="utf-8-sig").splitlines()
    except FileNotFoundError:
        return {}
    except (OSError, UnicodeError):
        raise LlmError("설정 파일을 UTF-8 텍스트로 읽을 수 없습니다.") from None
    values = {}
    for line in lines:
        name, sep, value = line.partition("=")
        name = name.strip()
        if sep and name in CONFIG_NAMES:
            value = value.strip()
            if len(value) >= 2 and value[0] in "'\"" and value[-1] == value[0]:
                value = value[1:-1]
            values[name] = value
    return values


def load_settings(path=CONFIG_PATH, env=None, *, provider=None, model=None):
    process_env = os.environ if env is None else env
    values = _read_local_env(path)
    values.update({name: process_env[name] for name in CONFIG_NAMES if name in process_env})
    configured_provider = values.get("DARKOPS_LLM_PROVIDER", "gemini").strip().lower()
    selected = provider or configured_provider
    if selected != "gemini":
        raise LlmError("DARKOPS_LLM_PROVIDER에는 gemini를 지정하세요.")
    configured_model = values.get("DARKOPS_LLM_MODEL", "").strip() if configured_provider == selected else ""
    chosen_model = model or configured_model or DEFAULT_MODEL
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,99}", chosen_model):
        raise LlmError("모델 ID 형식이 올바르지 않습니다.")
    return Settings(selected, chosen_model, values.get(GEMINI_KEY, "").strip())


def generate_content(settings, payload):
    if settings.provider != "gemini":
        raise LlmError("지원하는 제공자는 gemini입니다.")
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,99}", settings.model):
        raise LlmError("모델 ID 형식이 올바르지 않습니다.")
    if not settings.api_key:
        raise LlmError(f".env.local에 {GEMINI_KEY} 값을 입력하세요.")
    if not re.fullmatch(r"[!-~]+", settings.api_key):
        raise LlmError(f"{GEMINI_KEY} 값에 공백이나 사용할 수 없는 문자가 있습니다.")

    url = f"https://generativelanguage.googleapis.com/v1beta/models/{settings.model}:generateContent"
    auth = {"x-goog-api-key": settings.api_key}
    request = Request(url, data=json.dumps(payload).encode("utf-8"),
                      headers={"Content-Type": "application/json", **auth}, method="POST")
    try:
        with OPENER.open(request, timeout=20) as response:
            data = response.read(MAX_RESPONSE_BYTES + 1)
    except HTTPError as error:
        error.close()
        raise LlmError(f"{settings.provider} 요청 실패 (HTTP {error.code}).") from None
    except (URLError, OSError):
        raise LlmError(f"{settings.provider} 연결에 실패했습니다.") from None
    if len(data) > MAX_RESPONSE_BYTES:
        raise LlmError("모델 응답이 연결 확인 크기 제한을 넘었습니다.")
    try:
        result = json.loads(data)
    except (UnicodeError, ValueError):
        raise LlmError("모델에서 유효한 JSON을 받지 못했습니다.") from None
    if not isinstance(result, dict):
        raise LlmError("모델 응답은 JSON 객체여야 합니다.")
    return result


def generate_json(settings, prompt):
    response = generate_content(settings, {
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {"responseMimeType": "application/json", "maxOutputTokens": 1024},
    })
    try:
        parts = response["candidates"][0]["content"]["parts"]
        content = "".join(part.get("text", "") for part in parts if not part.get("thought"))
        result = json.loads(content)
    except (KeyError, IndexError, AttributeError, TypeError, ValueError):
        raise LlmError("모델에서 유효한 JSON을 받지 못했습니다.") from None
    if not isinstance(result, dict):
        raise LlmError("모델 응답은 JSON 객체여야 합니다.")
    return result


def main():
    parser = argparse.ArgumentParser(description="Gemini 연결 확인")
    parser.add_argument("--provider", choices=("gemini",), help="이 실행에서 사용할 제공자")
    parser.add_argument("--model", help="이 실행에서 사용할 모델 ID")
    parser.add_argument("--config-only", action="store_true", help="네트워크 요청 없이 설정 상태 확인")
    args = parser.parse_args()
    try:
        settings = load_settings(provider=args.provider, model=args.model)
        if args.config_only:
            key_status = "입력됨" if settings.api_key else "미입력"
            print(f"{settings.provider} · {settings.model} · API 키 {key_status}")
            return 0
        if generate_json(settings, CHECK_PROMPT).get("ok") is not True:
            raise LlmError("연결 확인용 JSON 응답이 기대값과 다릅니다.")
        print(f"{settings.provider} · {settings.model} · JSON 연결 확인 성공")
        return 0
    except LlmError as error:
        print(str(error), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
