"""Prepare a minimal handoff and compare rights metadata without granting a licence."""

from datetime import date
from hashlib import sha256
import re


# Keys are localized by the UI. No account profile or free-form ticket enters the packet.
REQUEST_RULES = {
    "IP_LICENSE": ["confirm_rights", ["asset", "market", "use", "channel", "period", "policy_version"]],
    "MINOR_DISPUTE": ["confirm_payment", ["market", "store", "purchase_status", "policy_version"]],
    "REGIONAL_LAW": ["confirm_payment", ["market", "store", "purchase_status", "policy_version"]],
    "PRIVACY_REQUEST": ["confirm_account", ["market", "policy_version"]],
    "UNCONFIRMED_POLICY": ["confirm_event", ["market", "period", "policy_version"]],
    "SENIOR_REVIEW": ["confirm_account", ["incident_context", "policy_version"]],
    "VIP_ESCALATION": ["confirm_account", ["incident_context", "policy_version"]],
    "ACCOUNT_REVIEW": ["confirm_account", ["incident_context"]],
    "PR_REVIEW": ["confirm_event", ["market", "period", "policy_version"]],
    "AUTO_DRAFT_READY": ["review_faq", []],
    "SILENT_NOOP": ["none", []],
    "NO_EVIDENCE": ["locate_source", ["source"]],
    "default": ["locate_source", ["source", "policy_version"]],
}

RIGHTS_FIELDS = ("asset", "market", "use", "channel", "date")
# A fictional single grant, never attached to the real collaboration IP in a ticket.
DEMO_GRANT = dict(ref="DEMO-RIBBON-JP-202612-v1", asset="ribbon-fox", market="JP",
                  use="in_app_display", channel="game_banner", start="2026-12-01", end="2026-12-31")
DEMO_DEFAULT = dict(asset="ribbon-fox", market="KR", use="sale", channel="online_shop", date="2026-12-09")


def evidence_request(view):
    decision, risk = view.get("decision"), view.get("risk_code")
    action, missing = REQUEST_RULES.get(risk, REQUEST_RULES.get(decision, REQUEST_RULES["default"]))
    known = [{"field": k, "value": v} for k, v in (("service",view.get("service")), ("language",view.get("lang"))) if v]
    source = next((d for d in view.get("evidence", []) if d.get("doc_type") in ("faq", "legal") and d.get("url")), None)
    public = ({**{k:source.get(k,"") for k in ("title","url","article_id","tenant")},
               "usage":"verified_claim","quote_hash":sha256(source["snip"].encode()).hexdigest() if source.get("snip") else ""} if source else view.get("context_source"))
    if public:
        known.append({"field":"source", "value":public["title"]})
    return dict(owner_code=view.get("owner_code") or "", known=known, missing=list(missing), next_action=action,
                source=public, reference=view.get("review_id") or "")


def _fields(obj, names):
    if not isinstance(obj,dict) or set(obj) - set(names):
        raise ValueError("invalid_scope_fields")
    result = {}
    for name in names:
        value = obj.get(name,"")
        if not isinstance(value,str) or len(value)>160:
            raise ValueError("invalid_scope_value")
        value = value.strip()
        if value and name in ("date","start","end"):
            if not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}",value):
                raise ValueError("invalid_date")
            date.fromisoformat(value)
        result[name] = value
    return result


def _one_row(requested, grant):
    if grant["start"] and grant["end"] and grant["start"] > grant["end"]:
        raise ValueError("invalid_period")
    checks = []
    for field in RIGHTS_FIELDS:
        value = requested[field]
        if field=="date":
            permitted = grant["start"]+" / "+grant["end"]
            available = value and grant["start"] and grant["end"]
            match = available and grant["start"]<=value<=grant["end"]
        else:
            permitted = grant[field]
            available = value and permitted
            match = available and value == permitted
        checks.append({"field":field, "status":"missing" if not available else "match" if match else "mismatch",
                       "requested":value,"permitted":permitted})
    status = ("outside" if any(c["status"]=="mismatch" for c in checks) else
              "incomplete" if not grant["ref"] or any(c["status"]=="missing" for c in checks) else "within")
    return {"status":status,"grant":grant,"checks":checks,"missing_record_fields":[] if grant["ref"] else ["ref"]}


def compare_scope(requested, grants, *, fixture=False):
    requested = _fields(requested, RIGHTS_FIELDS)
    if not isinstance(grants,list) or not 1<=len(grants)<=12:
        raise ValueError("supply_one_to_twelve_scope_rows")
    rows = [_one_row(requested,_fields(row,DEMO_GRANT.keys())) for row in grants]
    # One complete authorization must cover every coordinate. Never combine permissions from different rows.
    order = {"within":0, "incomplete":1, "outside":2}
    best = min(rows,key=lambda r:(order[r["status"]],sum(c["status"]!="match" for c in r["checks"])))
    return {**best, "request":requested,"fixture":fixture,"changes_case":False,
            "provenance":"synthetic_fixture" if fixture else "operator_supplied_metadata","rows":rows}


def demo_check(query):
    if set(query)-set(RIGHTS_FIELDS):
        raise ValueError("invalid_scope_fields")
    return compare_scope({**DEMO_DEFAULT, **query},[DEMO_GRANT],fixture=True)
