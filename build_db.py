"""Build the local FTS5 snapshot and its public, metadata-only browser catalogue."""

import csv
import hashlib
import json
import os
import re
import sqlite3
import tempfile
from collections import Counter, defaultdict
from contextlib import closing
from pathlib import Path
from urllib.parse import urlsplit


BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "ensapia_cx.db"
DEFAULT_FAQ_CSV = BASE_DIR / "data/faqs.csv"
DEFAULT_LEGAL_DIR = BASE_DIR / "data/legal"
DEMO_FILE = BASE_DIR / "data/demo_guidance.json"
LANG_CODES = {"KO": "ko", "EN": "en-us", "JA": "ja", "ZH-TW": "zh-tw", "ES": "es"}
FAQ_TENANTS = {
    "HelloKittySweetDays": {"sweetdaysgl.zendesk.com", "sweetdays.zendesk.com"},
    "LivlyIsland": {"livly.zendesk.com"},
    "Pokecolo": {"pokecolo.cocone.co.jp"},
    "PokecoloTwin": {"pokecolotwin.zendesk.com"},
}
LEGAL_SERVICES = {"pokecolotwin": "PokecoloTwin", "pokecolo": "Pokecolo", "livlyisland": "LivlyIsland",
                  "hellokitty": "HelloKittySweetDays", "hellosweetdays": "HelloKittySweetDays"}

SCHEMA = """
CREATE TABLE docs (
    id INTEGER PRIMARY KEY,
    doc_type TEXT NOT NULL, service TEXT NOT NULL, lang TEXT NOT NULL, article_id TEXT NOT NULL,
    title TEXT NOT NULL, url TEXT NOT NULL, updated_at TEXT NOT NULL, body TEXT NOT NULL,
    is_stale INTEGER NOT NULL DEFAULT 0, drift_flags TEXT NOT NULL,
    tenant TEXT NOT NULL, source_kind TEXT NOT NULL, source_ref TEXT NOT NULL,
    has_body INTEGER NOT NULL, body_sha256 TEXT NOT NULL
);
CREATE INDEX docs_scope ON docs(service,lang,doc_type);
CREATE UNIQUE INDEX docs_locator ON docs(doc_type,service,tenant,lang,article_id);
CREATE VIRTUAL TABLE docs_fts USING fts5(
    title, body, service, lang, doc_type, content='docs', content_rowid='id', tokenize='unicode61'
);
"""

INSERT_DOC = """
INSERT INTO docs(doc_type,service,lang,article_id,title,url,updated_at,body,drift_flags,
                 tenant,source_kind,source_ref,has_body,body_sha256)
VALUES (:doc_type,:service,:lang,:article_id,:title,:url,:updated_at,:body,:drift_flags,
        :tenant,:source_kind,:source_ref,:has_body,:body_sha256)
"""


def sha(data):
    return hashlib.sha256(data).hexdigest()


def supplement(data_dir):
    path = data_dir / "hsd_ja_articles.jsonl"
    meta = json.loads((data_dir / "hsd_ja_provenance.json").read_text(encoding="utf-8"))
    raw = path.read_bytes()
    if sha(raw) != meta["member_sha256"]:
        raise ValueError("일본어 보완 자료의 체크섬이 출처 기록과 다릅니다.")
    rows = {}
    for line, value in enumerate(raw.decode("utf-8-sig").splitlines(), 1):
        item = json.loads(value)
        key = str(item["id"])
        if key in rows or item["source"] != "sweetdays.zendesk.com" or item["locale"] != "ja":
            raise ValueError(f"일본어 보완 자료의 서비스·언어·ID 확인 필요: {key}")
        rows[key] = (line, item)
    if len(rows) != meta["rows"]:
        raise ValueError("일본어 보완 자료의 건수가 출처 기록과 다릅니다.")
    return rows


def faq_documents(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        rows = list(csv.DictReader(stream))
    if not rows:
        raise ValueError("FAQ 입력이 비어 있습니다.")
    langs_by_tenant = defaultdict(set)
    langs_by_article = defaultdict(set)
    for row in rows:
        service, lang, article = row["서비스명"], row["언어"], row["문서ID"]
        url = urlsplit(row["원문URL"])
        if url.scheme != "https" or url.hostname not in FAQ_TENANTS.get(service, set()):
            raise ValueError(f"서비스와 Zendesk 테넌트를 확인하세요: {article}")
        article_path = rf"/hc/{re.escape(LANG_CODES[lang])}/articles/{re.escape(article)}(?:-|/|$)"
        if not re.match(article_path, url.path):
            raise ValueError(f"원문 URL과 언어·문서 ID가 일치하지 않습니다: {article}")
        langs_by_tenant[service, url.hostname].add(lang)
        langs_by_article[service, url.hostname, article].add(lang)

    additions = supplement(path.parent) if (path.parent / "hsd_ja_articles.jsonl").exists() else {}
    for row_no, row in enumerate(rows, 2):
        service, language, article = row["서비스명"], row["언어"], row["문서ID"]
        title, url, updated, body = row["제목"], row["원문URL"], row["최종수정일"], row["본문"]
        tenant = urlsplit(url).hostname
        source = f"data/{path.name}#row={row_no}"
        if service == "HelloKittySweetDays" and tenant == "sweetdays.zendesk.com" and language == "JA" and not body.strip():
            if article in additions:
                line, extra = additions[article]
                # A similar JP title or a translation of an EN article is insufficient.
                if extra["url"] != url or extra["title"] != title or not extra["text"].strip():
                    raise ValueError(f"원문 ID·테넌트·제목 대조에 실패했습니다: {article}")
                body, updated = extra["text"], extra["updated_at"]
                source = f"data/hsd_ja_articles.jsonl#line={line}"
        flags = []
        missing = langs_by_tenant[service, tenant] - langs_by_article[service, tenant, article]
        if missing:
            flags.append("MISSING_LOCALE:" + ",".join(sorted(missing)))
        if tenant == "sweetdays.zendesk.com":
            flags.append("SERVER_SPLIT:" + tenant)
        if any(word in body for word in ("画像", "イメージ", "이미지", "Text inside images", "アイテム一覧", "가챠 배너")):
            flags.append("INAPP_IMAGE_OR_RATE_REF")
        if not body.strip():
            flags.append("SOURCE_BODY_MISSING")
        yield dict(doc_type="faq", service=service, lang=language, article_id=article, title=title,
                   url=url, tenant=tenant, updated_at=updated, body=body, drift_flags=flags,
                   source_kind="public_faq", source_ref=source)


def legal_documents(folder):
    files = sorted(folder.glob("*/*.md"), key=lambda p: p.relative_to(folder).as_posix())
    if not files:
        raise ValueError("법률·지원 참고 자료를 찾지 못했습니다.")
    for path in files:
        text = path.read_text(encoding="utf-8-sig")
        title = text.splitlines()[0].lstrip("# ").strip()
        url_line = re.search(r"(?m)^- 원문 출처 URL:\s*(https://\S+)", text)
        if not url_line:
            raise ValueError(f"참고 자료의 원문 URL을 확인하세요: {path.name}")
        url = url_line[1]
        service = next((s for prefix, s in LEGAL_SERVICES.items() if path.name.lower().startswith(prefix)), "ENSAPIA")
        raw_section = text.partition("## 원문 전문")[2].strip()
        # Several attachments are collection reports: dead link, empty app shell, or a
        # researcher-authored note with a different source URL. Preserve the locator
        # while keeping those notes out of searchable official-language evidence.
        report_only = not raw_section or raw_section.startswith(("#", ">")) or re.search(
            r"(?m)^- 상태:.*(?:404|본문 미확보|본문 없음)", text)
        body = "" if report_only else re.split(r"(?m)^## (?:한국어 핵심 요약|수집 메모)", raw_section, 1)[0].strip()
        flags = ["SOURCE_VERIFICATION_REQUIRED"] if not body else []
        entities = {"ENSAPIA Tokyo", "ココネ株式会社", "エンセイピア株式会社"}
        if sum(name in body for name in entities) > 1:
            flags.append("MULTI_ENTITY_MENTION")
        yield dict(doc_type="legal", service=service, lang=path.parent.name, article_id=path.stem,
                   title=title, url=url, tenant=urlsplit(url).hostname, updated_at="", body=body,
                   drift_flags=flags, source_kind="public_reference",
                   source_ref="data/legal/" + path.relative_to(folder).as_posix())


def demo_documents(path):
    for entry in json.loads(path.read_text(encoding="utf-8")):
        kind = {"internal_sop": "demo_sop", "offline_template": "demo_template"}[entry["doc_type"]]
        yield dict(**entry, url="", tenant="", updated_at="", drift_flags=[],
                   source_kind=kind, source_ref="data/demo_guidance.json#" + entry["article_id"])


def build_database(faq_csv=DEFAULT_FAQ_CSV, legal_dir=DEFAULT_LEGAL_DIR, db_path=DB_PATH, demo_file=DEMO_FILE):
    target = Path(db_path)
    sources = (faq_documents(Path(faq_csv)), legal_documents(Path(legal_dir)), demo_documents(Path(demo_file)))
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=target.parent, prefix=".darkops-build-", suffix=".db", delete=False) as tmp:
        temp = Path(tmp.name)
    counts = Counter()
    try:
        with closing(sqlite3.connect(temp)) as db, db:
            db.executescript(SCHEMA)
            for documents in sources:
                for doc in documents:
                    doc["has_body"] = int(bool(doc["body"].strip()))
                    doc["body_sha256"] = sha(doc["body"].encode()) if doc["has_body"] else ""
                    doc["drift_flags"] = json.dumps(doc["drift_flags"], ensure_ascii=False)
                    db.execute(INSERT_DOC, doc)
                    counts[doc["doc_type"]] += 1
            db.execute("INSERT INTO docs_fts(docs_fts) VALUES('rebuild')")
            db.execute("INSERT INTO docs_fts(docs_fts,rank) VALUES('integrity-check',1)")
            if db.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                raise ValueError("SQLite 색인 무결성 확인 실패")
            hits = db.execute("SELECT count(*) FROM docs_fts WHERE docs_fts MATCH '환불 OR 返金 OR refund'").fetchone()[0]
        os.replace(temp, target)
    finally:
        temp.unlink(missing_ok=True)
    return sum(counts.values()), counts["faq"], counts["legal"], hits


def write_public_catalog(db_path=DB_PATH, destination=BASE_DIR / "fallback_index.js"):
    source = Path(db_path).resolve().as_uri() + "?mode=ro&immutable=1"
    with closing(sqlite3.connect(source, uri=True)) as conn:
        conn.row_factory = sqlite3.Row
        rows = [dict(row) for row in conn.execute("""SELECT id,doc_type,service,lang,article_id,title,
            tenant,url,has_body FROM docs WHERE source_kind IN ('public_faq','public_reference') ORDER BY id""")]
    counts = Counter(d["doc_type"] for d in rows)
    payload = {"docs": rows, "stats": {"total": len(rows), "faq": counts["faq"], "legal": counts["legal"]},
               "source": "공개 문서 제목·원문 링크 스냅샷"}
    js = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
    text = "window.ENSAPIA_PUBLIC_INDEX=" + js + ";\nwindow.FULL_CLIENT_INDEX=window.ENSAPIA_PUBLIC_INDEX.docs;\n"
    output = Path(destination)
    with tempfile.NamedTemporaryFile(dir=output.parent, prefix=".catalog-", delete=False) as handle:
        temp = Path(handle.name)
    try:
        temp.write_bytes(text.encode("utf-8"))
        os.replace(temp, output)
    finally:
        temp.unlink(missing_ok=True)


if __name__ == "__main__":
    total, faq, legal, hits = build_database()
    write_public_catalog()
    print(f"Indexed {total}: FAQ {faq}, legal/support references {legal}, demo guidance {total-faq-legal}. FTS hits: {hits}.")
