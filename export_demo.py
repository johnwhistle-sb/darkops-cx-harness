"""Export public excerpts and synthetic review fixtures for the independent browser demo."""

import json
from hashlib import sha256
from pathlib import Path
import tempfile
from unittest.mock import patch

import app as domain
from benchmark_stress import stress_report
from localization import edge2
from evidence_handoff import DEMO_DEFAULT, DEMO_GRANT, REQUEST_RULES
from review_display import TOPICS, catalogue

ROOT = Path(__file__).resolve().parent


def public_data(name):
    path = ROOT / "data" / name
    return json.loads(path.read_text(encoding="utf-8")) if path.is_file() else None


def fixture(client, sample, *, uid=""):
    data = {**sample, "uid": uid, "input_type": sample["type"]}
    reply = client.post("/api/analyze",json=data)
    if reply.status_code != 200:
        raise RuntimeError(f"Failed to export {sample.get('id')}: {reply.status_code}")
    result = reply.get_json()
    raw = domain.run_abstention_pipeline(data["text"],service=data["service"],lang=data["lang"],
                                         input_type=data["type"],uid=uid)
    fields = ("decision","risk_code","workflow_state","copy_kind","copy_lock","minor_override",
              "requires_unused_confirmation","tone_locked","tone_options","public_reply","detected_service",
              "owner_code","service","lang","drift","context_source","title","title_key")
    item = {k:result[k] for k in fields if k in result}
    item["evidence"] = [{k:d[k] for k in ("id","article_id","doc_type","title","url","tenant","service","lang","snip")
                        if k in d} for d in result.get("evidence",[]) if d.get("doc_type")=="faq"]
    for doc in item["evidence"]:
        doc["quote_hash"] = sha256(doc["snip"].encode()).hexdigest() if doc.get("snip") else ""
    # Public exercise data carries only short, matched public excerpts, never account data or internal SOP text.
    reference_fields=("id","article_id","doc_type","title","url","tenant","service","lang","locale",
                      "snip","usage","quote_hash","scope_note_code")
    item["related_references"] = [{k:d[k] for k in reference_fields if k in d}
                                  for d in result["related_references"] if d["doc_type"] in {"faq","legal"}]
    item["interim_preview"] = raw.get("interim_reply","") if item["workflow_state"]=="pending" else ""
    item["owner"] = {"code":item.get("owner_code","")}
    item["template"] = None
    return item


def generate():
    with tempfile.TemporaryDirectory() as tmp, patch.object(domain,"EVAL_DB",str(Path(tmp)/"demo.sqlite3")):
        client = domain.app.test_client()
        load = client.get("/api/load").get_json()
        audit = client.get("/api/audit").get_json()["snapshot"]
        examples, scenarios = {}, []
        originals = {s["id"]:s for s in domain.SAMPLE_SCENARIOS}
        for row in load["scenarios"]:
            spec = {k:row[k] for k in ("id","title","type","lang","service","text")}
            if spec["id"] == "sc_edge3_vip":
                spec["title"] = "[엣지3] 기기 변경 후 유료 재화 문의"
            value = fixture(client,spec,uid=originals[row["id"]].get("uid",""))
            if value["workflow_state"] == "pending" and not value["interim_preview"]:
                raise ValueError("Pending fixture is missing its reviewed intermediate reply")
            examples[spec["id"]] = value
            scenarios.append(spec)
        panel = []
        for number, (kind,svc,lang,text,expected,trap) in enumerate(domain.GOLDEN_REGRESSION_SUITE,1):
            s=dict(type=kind,service=svc,lang=lang,text=text)
            r=fixture(client,s)
            panel.append(dict(id=number,title=text[:96],input_type=kind,service=svc,lang=lang,
                              expected=expected,is_trap=bool(trap),risk=r["risk_code"],state=r["workflow_state"],
                              has_verified_evidence=bool(r["evidence"]),copy_lock=r["copy_lock"]))
        counts = load["stats"]["by_type"]
        public = catalogue(counts,{"faq","legal"},0,"public")
        return dict(version=2, audit=audit, audit_tones=public_data("public_reply_tones.json"),
                    audit_trace=public_data("audit_public_trace.json"),
                    audit_summary=public_data("audit_batch_summary.json"), scenarios=scenarios, examples=examples, panel=panel,title_topics=TOPICS,
                    request_rules=REQUEST_RULES,rights={"request":DEMO_DEFAULT,"grant":DEMO_GRANT},
                    stats=dict(total=public["total"],visible_total=public["visible"],stale_cnt=public["quarantined"],catalogue=public),
                    stress=stress_report(domain),diff={k:edge2(domain,k) for k in ("EN","ES")})


if __name__=="__main__":
    data=generate()
    script = "window.DARKOPS_DEMO_DATA="+json.dumps(data,ensure_ascii=False,separators=(",",":"))+";\n"
    (ROOT/"assets/demo-data.js").write_bytes(script.encode("utf-8"))
