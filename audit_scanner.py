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


def containing_line(body, anchor):
    return next((line.strip() for line in body.splitlines() if anchor in line), "")


def compare_livly(db, excluded=()):
    """Report a review candidate only when all three comparable clauses can be read."""
    sources, fingerprints, controls = [], [], []
    for lang, (_, pattern, anchor, control) in LOCALES.items():
        row = public_article(db, ARTICLE_ID, lang, excluded)
        if row is None:
            continue
        paragraph = containing_line(row["body"], anchor)
        if not paragraph:
            continue
        # The anchor scopes the check to the established advice on the gift feature.
        position = row["body"].index(paragraph)
        nearby = row["body"][max(0, position - 210):position + len(paragraph) + 210]
        recommendation = re.search(pattern, nearby, re.IGNORECASE)
        quote = recommendation.group(0) if recommendation else paragraph
        sources.append({**evidence(row, quote), "has_recommendation": bool(recommendation)})
        controls.append(control in row["body"])
        fingerprints.extend((row["lang"], row["url"], row["body"]))

    guide = public_article(db, GUIDE_ID, "JA", excluded)
    guide_quote = containing_line(guide["body"], "交換可能条件") if guide else ""
    reference = evidence(guide, guide_quote) if guide_quote else None
    control_match = len(controls) == len(LOCALES) and all(controls)
    ready = len(sources) == len(LOCALES) and reference is not None and control_match
    recommendations = [row["has_recommendation"] for row in sources]
    candidate = ready and recommendations == [False, True, True]
    aligned = ready and len(set(recommendations)) == 1
    state = "candidate" if candidate else "aligned" if aligned else "unavailable"
    if reference:
        fingerprints.extend((guide["url"], guide["body"]))
    review_id = sha256("\0".join(fingerprints).encode("utf-8")).hexdigest()[:16]
    return dict(id=review_id, state=state, article_id=ARTICLE_ID, service=SERVICE,
                sources=sources, reference=reference, control_match=control_match,
                candidate_text=JA_DRAFT if candidate else "")
