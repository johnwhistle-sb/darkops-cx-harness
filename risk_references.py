"""Retrieve vetted FAQ passages that inform an investigation without authorizing a reply."""

from contextlib import closing
from dataclasses import dataclass
from hashlib import sha256
import re
import unicodedata
from urllib.parse import urlsplit

from cx_policy import mentioned_services, normalized


@dataclass(frozen=True)
class Reference:
    service: str
    language: str
    locale: str
    risks: tuple
    topics: tuple
    query: str
    host: str
    article: str
    excerpt: str
    line_hash: str
    scope_note: str


# Audited against the official Help Center responses. The line digest covers the
# complete surrounding sentence, including qualifiers outside the short display excerpt.
REFERENCES = (
    Reference("HelloKittySweetDays", "KO", "ko", ("MINOR_DISPUTE",),
              (r"(?:딸기\s*)?코인|앱\s*내\s*(?:구매|결제)", r"자녀|초등|중학생|고등학생|미성년|아들|딸(?!기)|보호자"),
              "미성년자 보호자 딸기 코인", "sweetdaysgl.zendesk.com", "900001189943",
              "미성년자인 경우 반드시 보호자께서도 함께 확인하시어 구매절차를 밟아 주시기 바랍니다.",
              "b4e79a4884ae359bc82aefa0e57e43b9b7d7aa71e9f3025056cd1a3139062f0e",
              "guardian_purchase_process"),
    Reference("PokecoloTwin", "JA", "ja", ("VIP_ESCALATION","SENIOR_REVIEW","ACCOUNT_REVIEW"),
              (r"ハピ|キララ", r"機種変|引き継|引継|データ移行|(?:ios|iphone).{0,18}android|android.{0,18}(?:ios|iphone)"),
              "機種変更 ハピ キララ 引き継ぎ", "pokecolotwin.zendesk.com", "360037728531",
              "同じOS間での引き継ぎの場合のみ、ハピとキララを引き継ぐことができます。",
              "93499cb4b18d530f6fcc47aef1ffbc9311dda6f3d9dc47995ac28da3c9a22ab2",
              "same_os_currency_rule"),
    Reference("HelloKittySweetDays", "EN", "en-us", ("UNCONFIRMED_POLICY",),
              (r"\bhappy\s+bag\b", r"\b(?:banner|drop\s+rates?|odds|probabilit(?:y|ies))\b"),
              "Custom Happy Bag Probability", "sweetdaysgl.zendesk.com", "28787283282969",
              "R or higher Probability UP: Happy Bag with increased chances for R or higher rarity items",
              "b3aa83cb4235de0892aaf1b70efa2e6f7a2c2c7f7d11ab21e6b5a7609a748523",
              "rarity_option_description"),
)


def _vetted_passage(row, ref):
    url = urlsplit(row["url"])
    if (url.scheme != "https" or url.netloc != ref.host or url.query or url.fragment or
            not re.fullmatch(rf"/hc/{ref.locale}/articles/{ref.article}(?:-[^/]*)?/?", url.path) or
            row["source_kind"] != "public_faq" or not row["has_body"] or row["is_stale"]):
        return False
    for raw in row["body"].splitlines():
        line = " ".join(unicodedata.normalize("NFC", raw).split())
        if ref.excerpt in line and sha256(line.encode("utf-8")).hexdigest() == ref.line_hash:
            return True
    return False


def retrieve(domain, result, text, service, lang):
    """Read active, same-service and same-language context; never change a decision."""
    if result.get("decision") not in {"ABSTAIN_LOCKED","HUMAN_REVIEW_DRAFT"} or result.get("diff_info"):
        return []
    service = service or result.get("detected_service", "")
    language = (lang or result.get("detected_lang", "")).upper()
    if (result.get("detected_service", service) != service or
            result.get("detected_lang", language) != language or
            any(name != service for name in mentioned_services(text))):
        return []
    question = normalized(text)
    for ref in REFERENCES:
        if (service != ref.service or language != ref.language or result.get("risk_code") not in ref.risks
                or not all(re.search(topic, question) for topic in ref.topics)):
            continue
        # Topic hints improve CJK recall in the supplied unicode61 FTS index. The
        # actual candidate must still be retrieved and satisfy its source/paragraph contract.
        candidates = domain.fts_search_docs(ref.query + " " + text, service=service, lang=language,
                                           doc_type="faq", allowed_types=("faq",), limit=12)
        with closing(domain.get_knowledge_conn()) as db:
            rows = db.execute("""SELECT id, doc_type, service, lang, title, url, article_id, tenant,
                                      source_kind, has_body, is_stale, body FROM docs
                                  WHERE service=? AND lang=? AND tenant=? AND article_id=? AND doc_type='faq'""",
                              (service, language, ref.host, ref.article)).fetchall()
        if len(rows) != 1:
            return []
        row = rows[0]
        if not any(c["id"] == row["id"] and not c["is_stale"] for c in candidates) or not _vetted_passage(row,ref):
            return []
        return [{**{field:row[field] for field in ("id","doc_type","service","lang","title","url","article_id","tenant")},
                 "locale":ref.locale,"snip":ref.excerpt,"usage":"reference_only",
                 "quote_hash":sha256(ref.excerpt.encode("utf-8")).hexdigest(),"scope_note_code":ref.scope_note}]
    return []
