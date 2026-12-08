"""Optional loopback Qwen helper. A memo cannot approve or send a customer reply."""

import http.client
import json
from contextlib import closing


MODEL = "cx-local-qwen3"
SERVICES = {"HelloKittySweetDays", "Pokecolo", "PokecoloTwin", "LivlyIsland", "ENSAPIA"}
LANGS = ("KO", "JA", "EN")
FIELDS = {
    "market": ("적용 시장", "適用市場", "applicable market"),
    "period": ("효력 기간", "適用期間", "effective period"),
    "event": ("이벤트 승인 사양", "イベントの承認仕様", "approved event specification"),
    "guardian": ("보호자 확인 절차", "保護者確認の手続き", "guardian verification procedure"),
    "purchase": ("결제 경로", "決済経路", "purchase channel"),
    "usage": ("재화 사용 기록", "通貨の利用記録", "currency usage record"),
    "work": ("대상 작품", "対象作品", "work concerned"),
    "use": ("이용 목적·매체", "利用目的と媒体", "intended use and medium"),
    "rights": ("권리자의 승인 범위", "権利者の許諾範囲", "scope of the rights holder's permission"),
    "account": ("계정 상태", "アカウントの状態", "account status"),
    "change": ("변경 전후 기록", "変更前後の記録", "records before and after the change"),
    "recovery": ("복구 절차", "復元の手続き", "recovery procedure"),
    "primary": ("원문 출처", "原文の出典", "primary source"),
    "scope": ("답변의 적용 범위", "案内の適用範囲", "scope of the guidance"),
    "version": ("현재 문서 버전", "現在の文書版", "current document version"),
}
CHECKS = {
    "MINOR_DISPUTE": ("guardian", "purchase", "usage"),
    "REGIONAL_LAW": ("market", "purchase", "usage"),
    "IP_LICENSE": ("work", "use", "rights"),
    "UNCONFIRMED_POLICY": ("event", "market", "period"),
    "ACCOUNT_REVIEW": ("account", "change", "recovery"),
    "PR_REVIEW": ("change", "scope", "version"),
    "EVIDENCE_MISSING": ("primary", "market", "scope"),
    "NONE": ("primary", "scope", "version"),
}
REQUESTS = {
    "KO": ("우선 {first} 항목을 확인해 주세요. 함께 대조할 항목은 {rest}입니다.",
           "검토 요청 항목은 {all}입니다. {first}부터 확인 부탁드립니다."),
    "JA": ("まず{first}をご確認ください。併せて{rest}をご照合ください。",
           "確認をお願いしたい項目は{all}です。まず{first}をご確認ください。"),
    "EN": ("Please check the {first} first. Also verify the {rest}.",
           "Please review the following: {all}. Start with the {first}."),
}


def _call(method, path, payload=None, timeout=2):
    # A literal loopback target, no proxy discovery, and no redirect handling.
    with closing(http.client.HTTPConnection("127.0.0.1", 18765, timeout=timeout)) as client:
        body = None if payload is None else json.dumps(payload, ensure_ascii=False).encode("utf-8")
        client.request(method, path, body=body, headers={"Content-Type": "application/json"})
        response = client.getresponse()
        if response.status != 200:
            raise ConnectionError("local model unavailable")
        data = response.read(32769)
        if len(data) > 32768:
            raise ValueError("unexpected model response")
        return json.loads(data)


def _render(first, fields, lang, style):
    idx = LANGS.index(lang)
    order = [first] + [key for key in fields if key != first]
    names = [FIELDS[key][idx] for key in order]
    separator = {"KO":" 및 ", "JA":"・", "EN":" and the "}[lang]
    return REQUESTS[lang][style].format(first=names[0], rest=separator.join(names[1:]), all=", ".join(names))


def draft_handoff(result, lang):
    """Choose the highest-priority verification step and wording; return a review-only memo."""
    if result.get("decision") == "NO_EVIDENCE":
        return {"text":"", "mode":"refused", "reason_code":"NO_EVIDENCE"}
    language = str(lang).upper()
    if language not in LANGS:
        language = "KO"
    code = result.get("risk_code", "")
    # The operational consideration suffices; disclosure of a spending tier is unnecessary.
    if code in {"SENIOR_REVIEW", "VIP_ESCALATION"}:
        code = "ACCOUNT_REVIEW"
    if code not in CHECKS:
        code = "EVIDENCE_MISSING"
    if result.get("decision") == "SILENT_NOOP":
        return {"text": "", "mode": "offline_template", "reason_code": "SILENT_NOOP"}
    checks = CHECKS[code]
    service = result.get("detected_service", "")
    drift = (result.get("drift") or {}).get("state", "")
    context = {
        "service": service if service in SERVICES else "unspecified",
        "verification_topic": code, "memo_language": language,
        "has_verified_public_evidence": bool(result.get("evidence")),
        "comparison": drift if drift in {"unverified", "observed_difference", "same_value"} else "not_applicable",
        "permitted_checks": {key: FIELDS[key][2] for key in checks},
    }
    spec = {"type": "object", "additionalProperties": False,
            "properties": {"priority": {"type": "string", "enum": list(checks)},
                           "wording": {"type": "string", "enum": ["direct", "checklist"]}},
            "required": ["priority", "wording"]}
    try:
        health = _call("GET", "/health")
        if health.get("model") != MODEL or health.get("runtime") != "openvino-genai" or health.get("status") != "ok":
            raise ConnectionError("unexpected model service")
        response = _call("POST", "/v1/chat/completions", {
            "model": MODEL, "messages": [
                {"role":"system","content":"Prepare an internal verification request. Choose the first check that would resolve the uncertainty in this case. Choose direct wording for a clear next step or checklist wording for verification across several conditions. Return only priority and wording as JSON."},
                {"role":"user","content":json.dumps(context, ensure_ascii=False)},
            ], "temperature":0, "max_tokens":80,
            "response_format":{"type":"json_schema","json_schema":{"name":"handoff_request","schema":spec}}
        }, timeout=45)
        if response.get("model") != MODEL:
            raise ValueError("unexpected model identity")
        plan = json.loads(response["choices"][0]["message"]["content"])
        if not isinstance(plan, dict) or set(plan) != {"priority","wording"} or plan["priority"] not in checks or plan["wording"] not in ("direct","checklist"):
            raise ValueError("unvalidated memo plan")
        return {"text":_render(plan["priority"], checks, language, int(plan["wording"] == "checklist")),
                "mode":"local_ai", "reason_code":"LOCAL_QWEN3"}
    except (OSError, http.client.HTTPException):
        reason = "MODEL_UNAVAILABLE"
    except (ValueError, KeyError, IndexError, TypeError, AttributeError):
        reason = "MODEL_INVALID"
    return {"text":_render(checks[0], checks, language, 1), "mode":"offline_template",
            "reason_code":reason, "template_id":"MEMO-" + code}
