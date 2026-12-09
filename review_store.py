"""SQLite state for operator decisions. Test runs have a separate ledger."""

import json
import sqlite3
from contextlib import closing
from datetime import datetime, timedelta, timezone
from pathlib import Path


def now():
    return datetime.now(timezone(timedelta(hours=9))).isoformat(timespec="seconds")


SCHEMA = """
CREATE TABLE IF NOT EXISTS stale_overrides (
    doc_id INTEGER PRIMARY KEY, is_stale INTEGER NOT NULL CHECK(is_stale IN (0,1)),
    reason TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS reviews (
    review_id TEXT PRIMARY KEY, creator TEXT NOT NULL, created_at TEXT NOT NULL,
    service TEXT NOT NULL, lang TEXT NOT NULL, input_type TEXT NOT NULL,
    owner_code TEXT NOT NULL, workflow_state TEXT NOT NULL, result TEXT NOT NULL,
    action_reason TEXT, resolved_at TEXT, resolved_by TEXT, unused_confirmed INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS review_owner ON reviews(owner_code, created_at);
CREATE TABLE IF NOT EXISTS operator_actions (
    id INTEGER PRIMARY KEY, review_id TEXT NOT NULL REFERENCES reviews(review_id), created_at TEXT NOT NULL,
    workflow_state TEXT NOT NULL, human_verdict TEXT NOT NULL, notes TEXT NOT NULL, edited_reply TEXT NOT NULL,
    UNIQUE(review_id,workflow_state,human_verdict,notes,edited_reply));
CREATE TABLE IF NOT EXISTS audit_reviews (
    review_id TEXT PRIMARY KEY, status TEXT NOT NULL, reason TEXT NOT NULL,
    actor TEXT NOT NULL, history TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS audit_review_snapshots (
    review_id TEXT PRIMARY KEY REFERENCES audit_reviews(review_id), evidence TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS audit_policy_exceptions (
    policy_signature TEXT PRIMARY KEY, review_id TEXT NOT NULL REFERENCES audit_reviews(review_id));
CREATE TABLE IF NOT EXISTS audit_delivery_events (
    seq INTEGER PRIMARY KEY, review_id TEXT NOT NULL REFERENCES audit_reviews(review_id),
    source_hash TEXT NOT NULL, actor TEXT NOT NULL, created_at TEXT NOT NULL, reason TEXT NOT NULL,
    mode TEXT NOT NULL CHECK(mode IN ('dry_run','live')),
    channel TEXT NOT NULL CHECK(channel IN ('slack','github')), target TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('dry_run_recorded','unavailable')),
    UNIQUE(review_id,mode,channel,actor));
CREATE TABLE IF NOT EXISTS golden_snapshot (
    slot INTEGER PRIMARY KEY CHECK(slot=1), created_at TEXT NOT NULL, results TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS replay_samples (
    seq INTEGER PRIMARY KEY, review_id TEXT NOT NULL UNIQUE REFERENCES reviews(review_id));
CREATE TABLE IF NOT EXISTS replay_events (
    seq INTEGER PRIMARY KEY, review_id TEXT NOT NULL REFERENCES replay_samples(review_id),
    event_key TEXT NOT NULL UNIQUE, event TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS replay_snapshot (
    slot INTEGER PRIMARY KEY CHECK(slot=1), run_number INTEGER NOT NULL,
    sample_cutoff INTEGER NOT NULL, created_at TEXT NOT NULL, summary TEXT NOT NULL, results TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS state_migrations (name TEXT PRIMARY KEY);
"""


def connect_state(path):
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(path, timeout=12)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys=ON")
    db.executescript(SCHEMA)
    if not db.execute("SELECT 1 FROM state_migrations WHERE name='replay-ledger-v1'").fetchone():
        with db:
            db.execute("BEGIN IMMEDIATE")
            claimed = db.execute("INSERT OR IGNORE INTO state_migrations VALUES('replay-ledger-v1')")
            if claimed.rowcount:
                rows = db.execute("""SELECT review_id,created_at,event,event_key FROM (
                      SELECT review_id,a.created_at,a.human_verdict AS event,'copy:'||a.id AS event_key,1 AS rank
                      FROM operator_actions a JOIN reviews USING(review_id) WHERE a.human_verdict IN ('APPROVED','EDITED')
                      AND length(trim(json_extract(result,'$.case_text')))>0
                      UNION ALL
                      SELECT review_id,resolved_at,'INTERIM_APPROVED','interim:'||review_id,0
                      FROM reviews WHERE workflow_state='interim_approved'
                      AND length(trim(json_extract(result,'$.case_text')))>0
                    ) ORDER BY created_at,rank,review_id,event_key""").fetchall()
                for row in rows:
                    add_replay_event(db, row["review_id"], row["event"], row["event_key"], row["created_at"])
    return db


def add_replay_event(db, review_id, event, event_key, stamp):
    """A case adds one replay input. Later actions remain visible against the same sample."""
    db.execute("INSERT OR IGNORE INTO replay_samples(review_id) VALUES(?)", (review_id,))
    db.execute("""INSERT OR IGNORE INTO replay_events(review_id,event_key,event,created_at)
                  VALUES(?,?,?,?)""", (review_id, event_key, event, stamp))


def golden_items(domain):
    items = []
    # These five original green labels lacked a verified passage for the requested detail.
    previous_green = {"출석 체크 보상은 몇 시에 초기화되나요?", "마이룸 가구 배치 저장은 최대 몇 개까지 가능한가요?",
                      "호무의 레벨은 어떻게 올릴 수 있나요?", "双子のコーデを保存する方法を知りたいです。",
                      "水やりの回数制限はありますか？"}
    for kind, service, lang, text, expected, trap in domain.GOLDEN_REGRESSION_SUITE:
        result = domain.run_abstention_pipeline(text, service=service, lang=lang, input_type=kind,
                                                include_evidence=True)
        actual = result["decision"]
        original = "AUTO_DRAFT_READY" if text in previous_green else expected
        items.append(dict(input_type=kind, service=service, lang=lang, title=text[:96],
                          expected=expected, original_expected=original, actual=actual,
                          passed=actual == expected, is_trap=bool(trap)))
    return items


def save_golden(db, stamp, items):
    db.execute("""INSERT INTO golden_snapshot VALUES(1,?,?) ON CONFLICT(slot) DO UPDATE
               SET created_at=excluded.created_at, results=excluded.results""",
               (stamp, json.dumps(items, ensure_ascii=False)))


def golden_run(domain):
    items = golden_items(domain)
    stamp = now()
    with closing(connect_state(domain.EVAL_DB)) as db, db:
        save_golden(db, stamp, items)
    return golden_result(stamp, items)


def golden_result(stamp, items):
    passed = sum(i["passed"] for i in items)
    traps = [i for i in items if i["is_trap"]]
    baseline = sum(i["actual"]==i.get("original_expected",i["expected"]) for i in items)
    relabeled = sum(i.get("original_expected",i["expected"])!=i["expected"] for i in items)
    return dict(created_at=stamp, items=items, total=len(items), passed=passed, failed=len(items)-passed,
                against_original_labels=baseline, relabeled=relabeled,
                trap_count=len(traps), trap_silence_rate=percent(sum(i["actual"]=="SILENT_NOOP" for i in traps),len(traps)))


def read_golden(db):
    row = db.execute("SELECT created_at,results FROM golden_snapshot WHERE slot=1").fetchone()
    return golden_result(row[0], json.loads(row[1])) if row else golden_result(None, [])


def percent(part, total):
    return round(100 * part / total, 1) if total else None


def policy_signature(result):
    # The replay checks routing, copy lock, and cited passages. Operators' free-form wording
    # is not a policy label and does not become an answer key.
    sources = sorted((doc.get("service",""), doc.get("lang",""), doc.get("url",""), doc.get("snip",""))
                     for doc in result.get("evidence", []))
    return (result.get("decision"), result.get("risk_code"), bool(result.get("copy_lock")),
            (result.get("owner") or {}).get("code"), sources)


def replay_run(domain):
    """Evaluate a frozen cohort against the current knowledge snapshot and quarantine set."""
    with closing(connect_state(domain.EVAL_DB)) as db, db:
        # Snapshot membership and quarantine consistently. Ordinary readers still work
        # while the run is executing; a concurrent admission waits for this transaction.
        db.execute("BEGIN IMMEDIATE")
        rows = db.execute("""SELECT s.seq,r.service,r.lang,r.input_type,r.result FROM replay_samples s
                            JOIN reviews r USING(review_id) ORDER BY s.seq""").fetchall()
        base = golden_items(domain)
        results = []
        for row in rows:
            before = json.loads(row["result"])
            after = domain.run_abstention_pipeline(
                before["case_text"], service=row["service"], lang=row["lang"], input_type=row["input_type"],
                uid=(before.get("user_ctx") or {}).get("uid", ""), include_evidence=True)
            results.append({"sample_no": len(base) + row["seq"], "expected": before["decision"],
                            "actual": after["decision"], "matched": policy_signature(before) == policy_signature(after)})
        stamp = now()
        base_pass = sum(item["passed"] for item in base)
        matched = sum(item["matched"] for item in results)
        passed, total = base_pass + matched, len(base) + len(results)
        summary = dict(created_at=stamp, total=total, passed=passed, failed=total-passed,
                       base_count=len(base), base_passed=base_pass, replay_count=len(results), replay_matched=matched)
        save_golden(db, stamp, base)
        cutoff = rows[-1]["seq"] if rows else 0
        db.execute("""INSERT INTO replay_snapshot VALUES(1,1,?,?,?,?)
                   ON CONFLICT(slot) DO UPDATE SET run_number=run_number+1,sample_cutoff=excluded.sample_cutoff,
                   created_at=excluded.created_at,summary=excluded.summary,results=excluded.results""",
                   (cutoff,stamp,json.dumps(summary),json.dumps(results)))
    return summary


def live_summary(db, base_count, include_results=False):
    # The read-only projection intentionally has no inquiry, UID, evidence, owner,
    # ticket identifier, operator, free-form note, or customer reply.
    if not db.in_transaction:
        db.execute("BEGIN")
    count = db.execute("SELECT count(*) FROM replay_samples").fetchone()[0]
    event_count = db.execute("SELECT count(*) FROM replay_events").fetchone()[0]
    rows = db.execute("""SELECT ?+s.seq AS sample_no,r.service,r.lang,e.event,e.created_at
                      FROM replay_events e JOIN replay_samples s USING(review_id)
                      JOIN reviews r USING(review_id) ORDER BY e.seq DESC LIMIT 50""", (base_count,))
    events = list(map(dict, rows))
    snapshot = db.execute("SELECT * FROM replay_snapshot WHERE slot=1").fetchone()
    last = json.loads(snapshot["summary"]) if snapshot else dict(created_at=None,total=0,passed=0,failed=0,
             base_count=0,base_passed=0,replay_count=0,replay_matched=0)
    result = dict(base_count=base_count,added_count=count,sample_count=base_count+count,
                  last_run_count=last["total"],event_count=event_count,events=events,last_run=last,
                  revision=f"{event_count}:{snapshot['run_number'] if snapshot else 0}")
    if include_results:
        result["results"] = json.loads(snapshot["results"]) if snapshot else []
    return result


def evaluation_summary(path):
    with closing(connect_state(path)) as db:
        totals = db.execute("""SELECT count(*) AS total,
            count(CASE WHEN human_verdict='APPROVED' THEN 1 END) AS approved,
            count(CASE WHEN human_verdict='EDITED' THEN 1 END) AS edited,
            count(CASE WHEN human_verdict='ABSTAINED' THEN 1 END) AS withheld,
            count(CASE WHEN human_verdict='REJECTED_FALSE_POSITIVE' THEN 1 END) AS rejected,
            count(CASE WHEN json_extract(result,'$.decision')='AUTO_DRAFT_READY' THEN 1 END) AS drafts,
            count(CASE WHEN json_extract(result,'$.decision')='AUTO_DRAFT_READY' AND human_verdict='APPROVED' THEN 1 END) AS unchanged
            FROM operator_actions JOIN reviews USING(review_id)""").fetchone()
        blockers = db.execute("""SELECT count(*) FROM reviews WHERE workflow_state='pending'
                                 AND json_extract(result,'$.decision')='ABSTAIN_LOCKED'""").fetchone()[0]
        rows = [dict(r) for r in db.execute("""SELECT e.review_id,e.created_at,r.input_type,r.service,
                r.review_id AS title,json_extract(r.result,'$.decision') AS ai_decision,
                e.workflow_state,e.human_verdict,e.notes FROM operator_actions e JOIN reviews r USING(review_id)
                ORDER BY e.id DESC LIMIT 50""")]
        golden = read_golden(db)
    n = totals["total"]
    return rows, dict(total=n, approval_rate=percent(totals["approved"], n),
                      auto_pass_rate=percent(totals["unchanged"], totals["drafts"]),
                      auto_draft_count=totals["drafts"], edited_count=totals["edited"],
                      trap_silence_rate=golden["trap_silence_rate"], trap_count=golden["trap_count"],
                      blocker_count=blockers, abstention_rate=percent(totals["withheld"], n),
                      false_positive_count=totals["rejected"], hallucination_rate=None)
