"""Loopback demo API. Role grants originate in the local launcher."""

import argparse
import base64
import hashlib
import hmac
import json
import os
import secrets
import threading
import time
import uuid
import webbrowser
from contextlib import closing
from datetime import datetime, timezone
from difflib import unified_diff
from pathlib import Path
from urllib.parse import urlsplit

from flask import abort, jsonify, request, send_from_directory, session
from cx_policy import reply_tones
from functools import lru_cache
from benchmark_stress import stress_report
from localization import edge2
from audit_scanner import compare_livly
from evidence_handoff import compare_scope, demo_check, evidence_request
from review_display import case_label, catalogue_stats, SENIOR_BPO_TEXT
from risk_references import retrieve as related_guidance
from review_store import add_replay_event, connect_state, evaluation_summary, live_summary, now, read_golden, replay_run


OWNERS = ("REGIONAL_LAW", "IP_LICENSE", "UNCONFIRMED_POLICY", "SENIOR_CX", "CX_REVIEW")
TYPES = {"faq", "legal", "internal_sop", "offline_template"}
SERVICES = {"HelloKittySweetDays", "Pokecolo", "PokecoloTwin", "LivlyIsland", "ENSAPIA"}
LANGS = {"KO", "JA", "EN", "ES", "ZH-TW"}
SAFE_TYPE = {"faq", "legal", "offline_template"}
VERDICTS = {"APPROVED", "EDITED", "ABSTAINED", "REJECTED_FALSE_POSITIVE"}


def string(data, name, maximum, required=False):
    value = data.get(name, "")
    if not isinstance(value, str) or len(value) > maximum or (required and not value.strip()):
        abort(400, description=f"invalid_{name}")
    return value.strip()


def payload():
    if not request.is_json:
        abort(415, description="json_required")
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        abort(400, description="invalid_json")
    return data


def fingerprint(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def packed(data):
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"))


def register(app, domain):
    app.secret_key = secrets.token_bytes(32)
    app.config.update(DESK_ROLE="bpo", DESK_OWNER="", MAX_CONTENT_LENGTH=700_000,
                      SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="Strict")
    claim_lock = threading.Lock()

    def role():
        configured = app.config["DESK_ROLE"]
        return configured if session.get("desk_role") == configured else "bpo"

    def creator():
        if "visitor" not in session:
            session["visitor"] = secrets.token_hex(16)
        return session["visitor"]

    def types():
        return TYPES if role() in {"ops", "hq"} else SAFE_TYPE

    def state_db():
        return connect_state(domain.EVAL_DB)

    def live_view(db):
        return live_summary(db, len(domain.GOLDEN_REGRESSION_SUITE), include_results=role()=="hq")

    def guard(*roles):
        if role() not in roles:
            abort(403, description="role_required")

    @app.before_request
    def local_origin():
        if request.host.split(":")[0].lower() not in {"localhost", "127.0.0.1"}:
            abort(403, description="loopback_only")
        if request.method == "POST" and request.headers.get("Origin") not in (None, request.host_url.rstrip("/")):
            abort(403, description="same_origin_required")

    @app.after_request
    def headers(response):
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["X-Frame-Options"] = "DENY"
        return response

    for status in (400, 403, 404, 409, 413, 415, 422, 503):
        app.register_error_handler(status, lambda e: (jsonify(error=e.description), e.code))

    @app.get("/")
    def index():
        return send_from_directory(domain.BASE_DIR, "index.html")

    @app.get("/assets/<path:name>")
    def assets(name):
        return send_from_directory(Path(domain.BASE_DIR) / "assets", name)

    @app.get("/fallback_index.js")
    def fallback():
        return send_from_directory(domain.BASE_DIR, "fallback_index.js")

    def audit_snapshot(db):
        excluded = {row["doc_id"] for row in db.execute("SELECT doc_id FROM stale_overrides WHERE is_stale=1")}
        with closing(domain.get_knowledge_conn()) as knowledge:
            knowledge.execute("BEGIN")
            return compare_livly(knowledge, excluded)

    def audit_review(db, review_id, signature=None):
        row = db.execute(
            "SELECT review_id, status, reason, actor, history FROM audit_reviews WHERE review_id=?", (review_id,),
        ).fetchone()
        if signature and (row is None or row["status"] in {"pending", "stale"}):
            exception = db.execute("""SELECT r.review_id,r.status,r.reason,r.actor,r.history
                                       FROM audit_policy_exceptions e JOIN audit_reviews r USING(review_id)
                                       WHERE e.policy_signature=? AND r.status='exception'""", (signature,)).fetchone()
            if exception is not None:
                row = exception
        if row is None:
            return None
        result = dict(id=review_id, status=row["status"], reason=row["reason"],
                      actor=row["actor"], history=json.loads(row["history"]))
        if row["status"] == "exception":
            result["source_id"] = row["review_id"]
        return result

    def audit_envelope(db, snapshot):
        events = db.execute("""SELECT mode,channel,target,actor,created_at AS at,review_id AS source_id,
                              source_hash,reason,status FROM audit_delivery_events WHERE review_id=? ORDER BY seq""",
                            (snapshot["id"],))
        return dict(snapshot=snapshot, review=audit_review(db, snapshot["id"], snapshot["policy_signature"]),
                    delivery_events=[dict(row, sent=False) for row in events],
                    can_review=role() in {"ops", "hq"}, practice=False)

    def audit_event(action, actor):
        return dict(action=action, actor=actor, at=now())

    def audit_evidence_versions(snapshot):
        parts = {row["lang"]: "\n".join((row["url"], row["quote"])) for row in snapshot["sources"]}
        if snapshot["reference"]:
            reference = snapshot["reference"]
            parts["related_faq"] = "\n".join((reference["url"], reference["scope_quote"]))
        parts["candidate_reply"] = snapshot["candidate_text"]
        return parts

    def audit_stale_result(db, review_id, snapshot):
        review = audit_review(db, review_id)
        if review is None:
            abort(409, description="audit_snapshot_changed")
        saved = db.execute("SELECT evidence FROM audit_review_snapshots WHERE review_id=?", (review_id,)).fetchone()
        changes = []
        if saved is not None:
            before, current = json.loads(saved["evidence"]), audit_evidence_versions(snapshot)
            for scope in sorted(before.keys() | current.keys()):
                old_text, new_text = before.get(scope, ""), current.get(scope, "")
                if old_text != new_text:
                    patch = unified_diff(old_text.splitlines(), new_text.splitlines(),
                                         fromfile="before", tofile="current", lineterm="", n=1)
                    changes.append(dict(scope=scope, unified_diff="\n".join(patch)))

        previous_status = review["status"]
        if previous_status == "stale":
            previous_status = review["history"][-1].get("from_status", "stale")
        elif previous_status not in {"applied", "exception"}:
            actor = app.config["DESK_OWNER"] or role()
            event = audit_event("stale", actor)
            event["from_status"] = previous_status
            db.execute("UPDATE audit_reviews SET status='stale', history=? WHERE review_id=?",
                       (packed(review["history"] + [event]), review_id))
        return jsonify(error="audit_snapshot_changed", reverify=dict(
            status="stale", current_id=snapshot["id"], current_state=snapshot["state"],
            previous=dict(id=review_id, status=previous_status, reason=review["reason"]),
            before_available=saved is not None, changes=changes,
        )), 409

    @app.get("/api/audit")
    def audit_state():
        with closing(state_db()) as db:
            return jsonify(audit_envelope(db, audit_snapshot(db)))

    @app.post("/api/audit/scan")
    def scan_audit():
        with closing(state_db()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            snapshot = audit_snapshot(db)
            review = audit_review(db, snapshot["id"], snapshot["policy_signature"])
            inherited = review and review.get("source_id", snapshot["id"]) != snapshot["id"]
            if snapshot["state"] == "candidate" and not inherited:
                actor = role()
                db.execute(
                    "INSERT OR IGNORE INTO audit_reviews VALUES(?, 'pending', '', ?, ?)",
                    (snapshot["id"], actor, packed([audit_event("opened", actor)])),
                )
                db.execute("INSERT OR IGNORE INTO audit_review_snapshots(review_id,evidence) VALUES(?,?)",
                           (snapshot["id"], packed(audit_evidence_versions(snapshot))))
            return jsonify(audit_envelope(db, snapshot))

    @app.post("/api/audit/dispatch")
    def dispatch_audit():
        guard("ops", "hq")
        data = payload()
        review_id = string(data, "id", 32, True)
        mode = string(data, "mode", 12, True)
        channel = string(data, "channel", 12, True)
        if mode not in {"dry_run", "live"}:
            abort(400, description="invalid_audit_mode")
        if channel not in {"slack", "github"}:
            abort(400, description="invalid_audit_channel")
        with closing(state_db()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            snapshot = audit_snapshot(db)
            if snapshot["state"] != "candidate" or snapshot["id"] != review_id:
                return audit_stale_result(db, review_id, snapshot)
            review = audit_review(db, review_id)
            if review is None or review["status"] != "applied":
                abort(409, description="audit_dispatch_not_applied")
            actor = app.config["DESK_OWNER"] or role()
            status = "dry_run_recorded" if mode == "dry_run" else "unavailable"
            db.execute("""INSERT INTO audit_delivery_events
                          (review_id,source_hash,actor,created_at,reason,mode,channel,target,status)
                          VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(review_id,mode,channel,actor) DO NOTHING""",
                       (review_id, snapshot["source_hash"], actor, now(), review["reason"], mode, channel, channel, status))
            envelope = audit_envelope(db, snapshot)
            event = next(row for row in envelope["delivery_events"]
                         if (row["mode"], row["channel"], row["actor"]) == (mode, channel, actor))
            return jsonify(**envelope, delivery_event=event)

    @app.post("/api/audit/<action>")
    def act_on_audit(action):
        if action not in {"decision", "apply", "reply"}:
            abort(404)
        if action != "reply":
            guard("ops", "hq")
        data = payload()
        review_id = string(data, "id", 32, True)
        with closing(state_db()) as db, db:
            db.execute("BEGIN" if action == "reply" else "BEGIN IMMEDIATE")
            snapshot = audit_snapshot(db)
            if snapshot["state"] != "candidate" or snapshot["id"] != review_id:
                if action == "reply":
                    abort(409, description="audit_snapshot_changed")
                return audit_stale_result(db, review_id, snapshot)
            review = audit_review(db, review_id, snapshot["policy_signature"])
            if review is None:
                abort(409, description="audit_not_started")
            status = review["status"]
            if action == "reply":
                if status != "applied":
                    abort(409, description="audit_reply_locked")
                return jsonify(text=snapshot["candidate_text"] + "\n" + snapshot["reference"]["url"])

            if action == "decision":
                target = string(data, "decision", 12, True)
                if target not in {"keep", "revise", "hold", "exception"}:
                    abort(400, description="invalid_audit_decision")
                reason = string(data, "reason", 800)
                if not reason:
                    abort(422, description="audit_reason_required")
                if status == target and review["reason"] == reason:
                    return jsonify(audit_envelope(db, snapshot))
                if status not in {"pending", "hold"}:
                    abort(409, description="audit_already_decided")
            else:
                if status == "applied":
                    return jsonify(audit_envelope(db, snapshot))
                if status != "revise":
                    abort(409, description="audit_revision_not_approved")
                target, reason = "applied", review["reason"]

            actor = app.config["DESK_OWNER"] or role()
            history = review["history"] + [audit_event(target, actor)]
            db.execute("UPDATE audit_reviews SET status=?, reason=?, actor=?, history=? WHERE review_id=?",
                       (target, reason, actor, packed(history), review_id))
            if target == "exception":
                db.execute("""INSERT INTO audit_policy_exceptions(policy_signature,review_id) VALUES(?,?)
                              ON CONFLICT(policy_signature) DO UPDATE SET review_id=excluded.review_id""",
                           (snapshot["policy_signature"], review_id))
            return jsonify(audit_envelope(db, snapshot))

    @app.get("/api/localization/edge2")
    def localization_comparison():
        target = request.args.get("target","ES")
        if target not in ("EN","ES"):
            abort(400,description="invalid_comparison_locale")
        return jsonify(edge2(domain,target))

    @app.route("/api/rights/check", methods=["GET","POST"])
    def check_rights():
        # GET uses only the published fictional grant. A local designated reviewer may compare
        # their own normalized scope rows without persisting them or unlocking a ticket.
        if request.method=="POST":
            guard("ops","hq")
            if role()=="ops" and app.config["DESK_OWNER"]!="IP_LICENSE":
                abort(403,description="role_required")
            data = payload()
        try:
            if request.method=="GET":
                return jsonify(demo_check(request.args.to_dict()))
            return jsonify(compare_scope(data.get("request"), data.get("grants")))
        except ValueError:
            abort(400,description="invalid_rights_scope")

    @lru_cache(maxsize=1)
    def reference_stress(path, snapshot_time):
        return stress_report(domain)

    @app.get("/api/evals/stress")
    def evidence_stress():
        path = Path(domain.KNOWLEDGE_DB)
        return jsonify(reference_stress(str(path),path.stat().st_mtime_ns))

    @app.get("/local-login")
    def launcher_login():
        return """<!doctype html><meta charset=utf-8><title>Dark-Ops</title><p id="s">로컬 역할 연결 중…</p>
<script>const ticket=location.hash.slice(1);history.replaceState(null,'','/local-login');
fetch('/api/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ticket})})
.then(r=>{if(r.ok)location.replace('/');else document.querySelector('#s').textContent='역할 연결이 만료됐습니다. 로컬 실행 창을 다시 열어 주세요.'})
.catch(()=>document.querySelector('#s').textContent='로컬 서버 연결을 확인하세요.')</script>"""

    @app.post("/api/session")
    def claim():
        data = payload()
        given = string(data, "ticket", 128, True)
        with claim_lock:
            ticket = app.config.get("LAUNCH_TICKET")
            if not ticket or not secrets.compare_digest(ticket.encode(), given.encode()) or time.monotonic() > app.config["LAUNCH_UNTIL"]:
                abort(403, description="invalid_launch")
            app.config.pop("LAUNCH_TICKET", None)
        session.clear()
        session["desk_role"] = app.config["DESK_ROLE"]
        creator()
        return jsonify(role=role())

    def scoped_query(data):
        service = string(data, "service", 48)
        lang = string(data, "lang", 12).upper()
        if service and service not in SERVICES or lang and lang not in LANGS:
            abort(400, description="invalid_scope")
        return service, lang

    def verify_sources(db, evidence):
        with closing(domain.get_knowledge_conn()) as knowledge:
            for doc in evidence:
                row = knowledge.execute("SELECT body,is_stale,has_body,service,lang,article_id,url FROM docs WHERE id=?", (doc["id"],)).fetchone()
                override = db.execute("SELECT is_stale FROM stale_overrides WHERE doc_id=?", (doc["id"],)).fetchone()
                if not row or not row["has_body"] or not row["body"].strip() or (override[0] if override else row["is_stale"]):
                    return False
                if any(row[k]!=doc.get(k) for k in ("service","lang","article_id","url")):
                    return False
                if fingerprint(row["body"]) != doc.get("body_hash"):
                    return False
        return bool(evidence)

    def record(result, service, lang, kind, visitor, review_id=None):
        review_id = review_id or uuid.uuid4().hex
        decision = result["decision"]
        owner = "" if decision == "NO_EVIDENCE" else ((result.get("owner") or {}).get("code") or "CX_REVIEW")
        workflow = ("silent" if decision == "SILENT_NOOP" else
                    "refused" if decision == "NO_EVIDENCE" else
                    "ready" if decision == "AUTO_DRAFT_READY" and not result.get("copy_lock") else "pending")
        with closing(domain.get_knowledge_conn()) as k:
            for doc in result.get("evidence", []):
                r = k.execute("SELECT body FROM docs WHERE id=?", (doc.get("id"),)).fetchone()
                if r:
                    doc["body_hash"] = fingerprint(r["body"])
        with closing(state_db()) as db, db:
            if workflow == "ready" and not verify_sources(db, result.get("evidence", [])):
                workflow = "pending"
                result.update(decision="HUMAN_REVIEW_DRAFT", risk_code="EVIDENCE_MISSING", copy_lock=True)
            db.execute("""INSERT OR IGNORE INTO reviews(review_id,creator,created_at,service,lang,input_type,
                       owner_code,workflow_state,result) VALUES(?,?,?,?,?,?,?,?,?)""",
                       (review_id, visitor, now(), service or result.get("detected_service",""), lang or result.get("detected_lang",""), kind,
                        owner, workflow, packed(result)))
            return db.execute("SELECT * FROM reviews WHERE review_id=?", (review_id,)).fetchone()

    def lookup(db, review_id):
        row = db.execute("SELECT * FROM reviews WHERE review_id=?", (review_id,)).fetchone()
        if (not row or role() == "bpo" and row["creator"] != creator()
                or role() == "ops" and row["owner_code"] != app.config["DESK_OWNER"]):
            abort(404, description="case_not_found")
        return row

    def result_view(row, viewer=None):
        viewer = role() if viewer is None else viewer
        raw = json.loads(row["result"])
        state = row["workflow_state"]
        label = case_label(raw,row["service"],row["lang"],domain.SAMPLE_SCENARIOS)
        related = related_guidance(domain,raw,raw.get("case_text",""),row["service"],row["lang"])
        # Keep related reading out of the decision/evidence snapshot used by copy and replay.
        # Recheck current scope and quarantine on each detail view, including pre-upgrade receipts.
        raw.pop("context_source",None)
        if viewer != "hq":
            # Project explicit fields. Privileged summaries and mock profiles never enter this response.
            safe = {k: raw[k] for k in ("decision","minor_override","detected_service","evidence",
                                       "public_reply","risk_code","drift","template","context_source") if k in raw}
            safe["evidence"] = [d for d in safe.get("evidence",[]) if d.get("doc_type") in SAFE_TYPE]
            safe["triggered_rules"] = [{"code": r.get("code","")} for r in raw.get("triggered_rules",[])]
            if viewer == "bpo":
                if safe.get("risk_code") in ("VIP_ESCALATION","VIP_CHURN_RISK","VIP_EXCEPTION"):
                    safe["risk_code"] = "SENIOR_REVIEW"
                safe["triggered_rules"] = [r for r in safe["triggered_rules"] if "VIP" not in r["code"]]
                safe["owner"] = {"code": row["owner_code"]} if row["owner_code"] else None
            else:
                safe["owner"] = raw.get("owner")
                safe["case_text"] = raw.get("case_text","")
            safe["red_warning"] = "확인 근거와 담당자 검토가 필요합니다." if state == "pending" else ""
            safe["rbac_mode"] = "bpo_server_masked" if viewer == "bpo" else "assigned_owner"
            safe["internal_note"] = ""
            safe["escalation"] = ""
            raw = {**safe, "interim_reply":raw.get("interim_reply", "")}
        else:
            raw["rbac_mode"] = "hq_local_session"
        if viewer in ("hq","ops"):
            raw.update(action_reason=row["action_reason"],resolved_by=row["resolved_by"])
        kind = "draft" if state == "ready" else "interim" if state == "interim_approved" else "none"
        if kind == "interim":
            raw["public_reply"] = raw.get("interim_reply","")
        if kind == "none":
            raw["public_reply"] = ""
        if viewer == "ops" and state == "pending":
            raw["interim_preview"] = raw.get("interim_reply","")
        raw.pop("interim_reply", None)
        raw.update(review_id=row["review_id"], service=row["service"], lang=row["lang"], owner_code=row["owner_code"],
                   created_at=row["created_at"], workflow_state=state, copy_kind=kind, copy_lock=kind=="none",
                   requires_unused_confirmation=raw.get("risk_code")=="MINOR_DISPUTE" or bool(raw.get("minor_override")),
                   resolved_at=row["resolved_at"], decision_label=raw.get("decision_label",raw["decision"]))
        options = reply_tones(raw) if kind == "draft" else {}
        raw.update(tone_options=options, tone_locked=not bool(options))
        raw.update(label,related_references=related)
        if related:
            first=related[0]
            raw["context_source"]={k:first[k] for k in ("title","url","article_id","tenant","usage","quote_hash")}
        raw["evidence_request"] = evidence_request(raw)
        return raw

    def run_input(data, kind):
        svc, lang = scoped_query(data)
        text = string(data,"text",120000 if kind=="pr_diff" else 12000,True)
        res = domain.run_abstention_pipeline(text, service=svc, lang=lang, input_type=kind,
                                             uid=string(data,"uid",64), include_evidence=True)
        res["case_text"] = text
        return res, svc, lang

    @app.get("/api/load")
    def load():
        audience = role()
        creator()
        stale = domain.get_stale_map()
        with closing(domain.get_knowledge_conn()) as k:
            stats = catalogue_stats(k.execute("SELECT id,doc_type,is_stale FROM docs"),types(),stale,
                                    "bpo" if audience=="bpo" else "full")
        with closing(state_db()) as db:
            golden = read_golden(db)
            live = live_view(db)
        _, kpi = evaluation_summary(domain.EVAL_DB)
        scenarios = [dict(s) for s in domain.SAMPLE_SCENARIOS]
        for s in scenarios:
            if s["id"] == "sc_edge3_vip" and audience != "hq":
                s.update(title="유료 재화 기기 변경 문의",text=SENIOR_BPO_TEXT)
        return jsonify(role=audience,owner_code=app.config["DESK_OWNER"] if audience=="ops" else "",
                       capabilities=dict(analyze=True,approve=audience=="ops",eval=audience=="hq",quarantine=audience=="hq"),
                       stats=stats,
                       eval_kpi=kpi, golden={k:v for k,v in golden.items() if k!="items"},live=live,
                       scenarios=scenarios, initial_docs=[], evals=[],
                       dri_routing=list(domain.DRI_ROUTING.values()) if audience=="hq" else [])

    @app.get("/api/search")
    def search():
        svc, lang = scoped_query(request.args)
        doc_type = string(request.args,"doc_type",32)
        if doc_type and doc_type not in types():
            abort(403, description="document_scope")
        stale_only = request.args.get("stale_only") == "1"
        q = string(request.args,"q",500)
        if stale_only:
            ids = [i for i,r in domain.get_stale_map().items() if r["is_stale"]]
            items = []
            with closing(domain.get_knowledge_conn()) as conn:
                for doc_id in sorted(ids):
                    row = conn.execute("SELECT id,doc_type,service,lang,title,url,drift_flags,substr(body,1,140) AS snip FROM docs WHERE id=?", (doc_id,)).fetchone()
                    if row and row["doc_type"] in types() and (not svc or svc==row["service"]) and (not lang or lang==row["lang"]) and (not doc_type or doc_type==row["doc_type"]):
                        item = dict(row)
                        if not q or q.casefold() in (item["title"]+" "+item["snip"]).casefold():
                            item.update(is_stale=1,drift_flags=json.loads(item["drift_flags"] or "[]"))
                            items.append(item)
                    if len(items)>=40:
                        break
        else:
            items = domain.fts_search_docs(q,service=svc,lang=lang,doc_type=doc_type,
                                           drift_only=request.args.get("drift_only")=="1",limit=40,allowed_types=types())
        if role()=="bpo":
            for item in items:
                item.pop("stale_reason", None)
        return jsonify(items=items,count=len(items))

    @app.get("/api/doc/<int:doc_id>")
    def doc_view(doc_id):
        with closing(domain.get_knowledge_conn()) as k:
            row = k.execute("SELECT * FROM docs WHERE id=?", (doc_id,)).fetchone()
            if not row or row["doc_type"] not in types():
                abort(404, description="doc_not_found")
            doc = dict(row)
            doc["drift_flags"] = json.loads(doc.get("drift_flags") or "[]")
            override = domain.get_stale_map().get(doc_id) or {}
            doc["is_stale"] = override.get("is_stale",doc["is_stale"])
            doc["stale_reason"] = override.get("reason","") if role()!="bpo" else ""
            host = urlsplit(doc["url"] or "").hostname
            siblings = []
            if host and doc["article_id"]:
                rows = k.execute("""SELECT id,doc_type,lang,title,url FROM docs WHERE service=?
                                  AND article_id=? AND id!=?""", (doc["service"],doc["article_id"],doc_id))
                siblings = [dict(r) for r in rows if r["doc_type"] in types() and urlsplit(r["url"] or "").hostname == host]
        return jsonify(doc=doc,siblings=siblings)

    @app.post("/api/stale")
    def stale():
        guard("hq")
        data = payload()
        doc_id, flag = data.get("doc_id"),data.get("is_stale")
        if type(doc_id) is not int or type(flag) is not bool:
            abort(400, description="invalid_quarantine")
        reason = string(data,"reason",1000,True)
        with closing(domain.get_knowledge_conn()) as k:
            if not k.execute("SELECT 1 FROM docs WHERE id=?",(doc_id,)).fetchone():
                abort(404, description="doc_not_found")
        with closing(state_db()) as db, db:
            db.execute("""INSERT INTO stale_overrides VALUES(?,?,?,?) ON CONFLICT(doc_id) DO UPDATE
                       SET is_stale=excluded.is_stale,reason=excluded.reason,updated_at=excluded.updated_at""",
                       (doc_id,int(flag),reason,now()))
        return jsonify(ok=True,doc_id=doc_id,is_stale=flag)

    @app.post("/api/analyze")
    def analyze():
        data = payload()
        kind = data.get("input_type","ticket")
        if kind not in ("ticket","pr_diff"):
            abort(400, description="invalid_input_type")
        result, svc, lang = run_input(data,kind)
        return jsonify(result_view(record(result,svc,lang,kind,creator())))

    @app.get("/api/cases")
    def cases():
        guard("ops","hq")
        where, args = (" WHERE owner_code=?", (app.config["DESK_OWNER"],)) if role()=="ops" else ("", ())
        with closing(state_db()) as db:
            rows = db.execute("SELECT * FROM reviews"+where+" ORDER BY rowid DESC LIMIT 100",args)
            items = []
            for row in rows:
                raw=json.loads(row["result"])
                item={k:row[k] for k in ("review_id","service","lang","owner_code","workflow_state","created_at")}
                item.update({k:raw.get(k) for k in ("risk_code","decision","minor_override")})
                item["requires_unused_confirmation"]=raw.get("risk_code")=="MINOR_DISPUTE" or bool(raw.get("minor_override"))
                item.update(case_label(raw,row["service"],row["lang"],domain.SAMPLE_SCENARIOS))
                items.append(item)
        return jsonify(items=items)

    @app.get("/api/cases/<review_id>")
    def case_get(review_id):
        with closing(state_db()) as db:
            return jsonify(result_view(lookup(db,review_id)))

    @app.post("/api/cases/<review_id>/decision")
    def decide(review_id):
        guard("ops")
        data = payload()
        action = data.get("action")
        if action not in ("approve_interim","reject"):
            abort(400, description="invalid_action")
        reason = string(data,"reason",1000,True)
        confirm = data.get("unused_confirmed") is True
        next_state = "interim_approved" if action=="approve_interim" else "rejected"
        with closing(state_db()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            r = lookup(db, review_id)
            raw = json.loads(r["result"])
            if r["workflow_state"] != "pending":
                if (r["workflow_state"],r["action_reason"],bool(r["unused_confirmed"])) == (next_state,reason,confirm):
                    return jsonify(result_view(r))
                abort(409, description="case_already_decided")
            if action == "approve_interim":
                if (raw.get("minor_override") or raw.get("risk_code")=="MINOR_DISPUTE") and not confirm:
                    abort(422, description="unused_confirmation_required")
                if not raw.get("interim_reply"):
                    abort(422, description="interim_text_unavailable")
            db.execute("""UPDATE reviews SET workflow_state=?,action_reason=?,resolved_at=?,resolved_by=?,unused_confirmed=?
                       WHERE review_id=?""",(next_state,reason,now(),app.config["DESK_OWNER"],confirm,review_id))
            updated = lookup(db,review_id)
            if action=="approve_interim":
                add_replay_event(db,review_id,"INTERIM_APPROVED","interim:"+review_id,updated["resolved_at"])
            return jsonify(result_view(updated))

    @app.post("/api/cases/<review_id>/memo")
    def handoff_memo(review_id):
        guard("ops","hq")
        payload()
        with closing(state_db()) as db:
            r = lookup(db,review_id)
            if r["workflow_state"] == "refused":
                abort(409,description="no_matching_evidence")
            original = json.loads(r["result"])
        from memo_generator import draft_handoff
        return jsonify(draft_handoff(original,r["lang"]))

    @app.post("/api/cases/<review_id>/copy")
    def copy(review_id):
        data = payload()
        with closing(state_db()) as db:
            row = lookup(db,review_id)
            view = result_view(row)
            if view["copy_lock"]:
                abort(409, description="copy_locked")
            if view["copy_kind"] == "draft" and not verify_sources(db,view.get("evidence",[])):
                abort(409, description="evidence_changed_reanalyze")
            if "tone" in data:
                tone = data["tone"]
                if view["tone_locked"]:
                    abort(409, description="tone_locked")
                if not isinstance(tone, str) or tone not in view["tone_options"]:
                    abort(400, description="invalid_tone")
                return jsonify(text=view["tone_options"][tone],kind=view["copy_kind"],tone=tone)
            return jsonify(text=view["public_reply"],kind=view["copy_kind"])

    def metrics():
        rows,kpi = evaluation_summary(domain.EVAL_DB)
        with closing(state_db()) as db:
            return jsonify(evals=rows,kpi=kpi,golden=read_golden(db),live=live_view(db))

    @app.get("/api/evals/live")
    def read_live():
        """Authorized desks share a count and sanitized event feed across roles."""
        with closing(state_db()) as db:
            db.execute("BEGIN")
            return jsonify(live_view(db))

    @app.get("/api/evals")
    def list_evals():
        guard("hq")
        return metrics()

    @app.post("/api/evals/run")
    def run_evals():
        guard("hq")
        payload()
        replay_run(domain)
        return metrics()

    @app.post("/api/evals")
    def log_eval():
        guard("hq","bpo")
        data = payload()
        review_id = string(data,"review_id",64,True)
        verdict = data.get("human_verdict")
        if not isinstance(verdict,str) or verdict not in VERDICTS:
            abort(400, description="invalid_verdict")
        note, edit = string(data,"notes",1000), string(data,"edited_reply",4000)
        with closing(state_db()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            row = lookup(db,review_id)
            view = result_view(row)
            if verdict in ("APPROVED","EDITED") and view["copy_lock"]:
                abort(409, description="copy_locked")
            if verdict in ("APPROVED","EDITED") and view["copy_kind"]=="draft" and not verify_sources(db,view.get("evidence",[])):
                abort(409, description="evidence_changed_reanalyze")
            public_reply = view["public_reply"]
            if "tone" in data:
                tone = string(data,"tone",16,True)
                if view["copy_kind"]!="draft" or tone not in (view.get("tone_options") or {}):
                    abort(409,description="tone_locked")
                public_reply = view["tone_options"][tone]
            if verdict == "EDITED" and view["copy_kind"] != "draft":
                abort(409, description="interim_text_fixed")
            if verdict == "EDITED" and (not edit or edit == public_reply):
                abort(422, description="edited_text_required")
            if verdict != "EDITED" and edit:
                abort(400, description="unexpected_edited_text")
            stamp = now()
            action = db.execute("""INSERT OR IGNORE INTO operator_actions
                          (review_id,created_at,workflow_state,human_verdict,notes,edited_reply) VALUES(?,?,?,?,?,?)""",
                       (review_id,stamp,row["workflow_state"],verdict,note,edit))
            if action.rowcount and verdict in ("APPROVED","EDITED"):
                add_replay_event(db,review_id,verdict,"copy:"+str(action.lastrowid),stamp)
        return metrics() if role()=="hq" else jsonify(ok=True,review_id=review_id)

    @app.post("/api/webhook/<provider>")
    def webhook(provider):
        if provider not in ("zendesk","github"):
            abort(404,description="unknown_adapter")
        secret = os.environ.get("DARKOPS_"+provider.upper()+"_SECRET")
        if not secret:
            abort(503,description="adapter_not_configured")
        body = request.get_data(cache=True)
        if provider == "github":
            sig = "sha256=" + hmac.new(secret.encode(),body,hashlib.sha256).hexdigest()
            actual = request.headers.get("X-Hub-Signature-256","")
        else:
            stamp = request.headers.get("X-Zendesk-Webhook-Signature-Timestamp","")
            try:
                dt = datetime.fromisoformat(stamp.replace("Z","+00:00"))
                fresh = dt.tzinfo is not None and abs((datetime.now(timezone.utc)-dt).total_seconds()) <= 300
            except (ValueError,OverflowError):
                fresh = False
            if not fresh:
                abort(403,description="invalid_delivery")
            sig = base64.b64encode(hmac.digest(secret.encode(),stamp.encode()+body,"sha256")).decode()
            actual = request.headers.get("X-Zendesk-Webhook-Signature","")
        if not hmac.compare_digest(actual.encode(),sig.encode()):
            abort(403,description="invalid_delivery")
        data = payload()
        key,kind = ("diff","pr_diff") if provider=="github" else ("description","ticket")
        data = {**data,"text":data.get(key) or data.get("text")}
        if provider=="github" and not any(line.startswith("diff --git ") for line in string(data,"text",120000,True).splitlines()):
            abort(422,description="unified_diff_required")
        res,svc,lang = run_input(data,kind)
        rid = hmac.new(secret.encode(), provider.encode()+b"\0"+body,hashlib.sha256).hexdigest()[:32]
        row = record(res,svc,lang,kind,"adapter:"+provider,rid)
        reply = result_view(row,viewer="bpo")
        return jsonify(webhook=provider,review_id=rid,result=reply,
                       block_merge=reply["decision"] not in ("SILENT_NOOP","AUTO_DRAFT_READY") if provider=="github" else None)


def serve(app):
    parser = argparse.ArgumentParser(description="ENSAPIA Dark-Ops local review")
    parser.add_argument("--role",choices=["bpo","ops","hq"],default="bpo")
    parser.add_argument("--owner",choices=OWNERS)
    parser.add_argument("--port",type=int)
    parser.add_argument("--open",action="store_true")
    args = parser.parse_args()
    if args.role=="ops" and not args.owner:
        parser.error("--role ops requires --owner")
    if args.owner and args.role!="ops":
        parser.error("--owner is for --role ops")
    port = args.port or {"bpo":5050,"ops":5051,"hq":5052}[args.role]
    app.config.update(DESK_ROLE=args.role, DESK_OWNER=args.owner or "", SESSION_COOKIE_NAME=f"darkops_{port}")
    url = f"http://127.0.0.1:{port}/"
    if args.role!="bpo":
        ticket = secrets.token_urlsafe(32)
        app.config.update(LAUNCH_TICKET=ticket, LAUNCH_UNTIL=time.monotonic()+300)
        url += "local-login#" + ticket
    from werkzeug.serving import make_server
    with make_server("127.0.0.1",port,app,threaded=True) as server:
        if args.open:
            print(f"Dark-Ops {args.role} · http://127.0.0.1:{port}/",flush=True)
            threading.Timer(.2,lambda:webbrowser.open(url)).start()
        else:
            print(url,flush=True)
        server.serve_forever()
