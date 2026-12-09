"""Bounded clause checks against the bundled, public Livly Help Center snapshot."""

from hashlib import sha256
import re
from urllib.parse import urlsplit


SERVICE = "LivlyIsland"
TENANT = "livly.zendesk.com"
ARTICLE_ID = "900005457946"
GUIDE_ID = "5080628022681"
LOCALES = {
    "JA": ("ja", r"交換機能.{0,28}(?:利用|使用|ご活用)", "プレゼント機能は、送り手の善意",
           "アカウントを第三者に譲渡"),
    "EN": ("en-us", r"please use the Trade function instead", "The Gift function is for sending items",
           "Transferring, exchanging, or selling your account"),
    "ZH-TW": ("zh-tw", r"請使用交換功能", "禮物功能為", "禁止將帳號轉讓"),
}
JA_DRAFT = "アイテムを安全に交換する場合は、プレゼント機能ではなく交換機能をご利用ください。詳しくは公式の交換機能ガイドをご確認ください。"


def public_article(db, article_id, lang, excluded):
    row = db.execute(
        """SELECT id, lang, title, body, url, updated_at FROM docs
           WHERE service=? AND tenant=? AND article_id=? AND lang=?
             AND source_kind='public_faq' AND has_body=1 AND is_stale=0""",
        (SERVICE, TENANT, article_id, lang),
    ).fetchone()
    if row is None or row["id"] in excluded or not row["url"] or not row["body"]:
        return None
    locale = LOCALES[lang][0]
    url = urlsplit(row["url"])
    if (url.scheme != "https" or url.netloc != TENANT or
            not re.fullmatch(rf"/hc/{locale}/articles/{article_id}(?:-[^/]*)?/?", url.path)):
        return None
    return row


def evidence(row, quote):
    return {**{key: row[key] for key in ("lang", "title", "url", "updated_at")}, "quote": quote}


def policy_text(body, lang):
    return (" " if lang == "EN" else "").join(body.split())


def policy_clause(body, start, end):
    start = max(body.rfind(mark, 0, start) for mark in "。！？.!?") + 1
    stop = re.search(r"[。！？.!?]", body[end:])
    end = end + stop.end() if stop else len(body)
    return body[start:end].strip()


def original_excerpt(body, normalized, lang):
    words = normalized.split() if lang == "EN" else normalized
    separator = r"\s+" if lang == "EN" else r"\s*"
    match = re.search(separator.join(map(re.escape, words)), body)
    return match.group(0) if match else ""


def compare_livly(db, excluded=()):
    """Report a review candidate only when all three comparable clauses can be read."""
    sources, fingerprints, controls = [], [], []
    policy = ["livly-gift-guidance-v1", SERVICE, TENANT, ARTICLE_ID, GUIDE_ID]
    for lang, (_, pattern, anchor, control) in LOCALES.items():
        row = public_article(db, ARTICLE_ID, lang, excluded)
        if row is None:
            continue
        body = policy_text(row["body"], lang)
        anchor, control = policy_text(anchor, lang), policy_text(control, lang)
        position = body.find(anchor)
        if position < 0:
            continue
        gift = policy_clause(body, position, position + len(anchor))
        # Match the recommendation in the section that governs gift use.
        start = body.rfind("◆", 0, position) + 1
        end = body.find("◆", position)
        recommendation = re.search(pattern, body[start:end if end >= 0 else len(body)], re.IGNORECASE)
        advice = (policy_clause(body, start + recommendation.start(), start + recommendation.end())
                  if recommendation else "")
        control_position = body.find(control)
        transfer = policy_clause(body, control_position, control_position + len(control)) if control_position >= 0 else ""
        sources.append({**evidence(row, original_excerpt(row["body"], advice or gift, lang)),
                        "has_recommendation": bool(recommendation)})
        controls.append(bool(transfer))
        policy.extend((lang, gift, advice, transfer))
        fingerprints.extend((row["lang"], row["url"], row["body"]))

    guide = public_article(db, GUIDE_ID, "JA", excluded)
    reference = None
    if guide:
        guide_body = policy_text(guide["body"], "JA")
        sections = re.findall(r"交換(?:可能条件|個数制限)[^■]*", guide_body)
        heading = re.search(r"■?交換可能条件", guide_body)
        if heading:
            reference = evidence(guide, original_excerpt(guide["body"], heading.group(0), "JA"))
            reference["scope_quote"] = "\n".join(original_excerpt(guide["body"], part, "JA") for part in sections)
            policy.extend(sections)
            fingerprints.extend((guide["url"], guide["body"]))
    control_match = len(controls) == len(LOCALES) and all(controls)
    ready = len(sources) == len(LOCALES) and reference is not None and control_match
    recommendations = [row["has_recommendation"] for row in sources]
    candidate = ready and recommendations == [False, True, True]
    aligned = ready and len(set(recommendations)) == 1
    state = "candidate" if candidate else "aligned" if aligned else "unavailable"
    source_hash = sha256("\0".join(fingerprints).encode("utf-8")).hexdigest()
    policy_signature = sha256("\0".join([*policy, JA_DRAFT]).encode("utf-8")).hexdigest() if candidate else None
    return dict(id=source_hash[:16], source_hash=source_hash, policy_signature=policy_signature,
                state=state, article_id=ARTICLE_ID, service=SERVICE,
                sources=sources, reference=reference, control_match=control_match,
                severity="P1" if candidate else None,
                candidate_text=JA_DRAFT if candidate else "")
