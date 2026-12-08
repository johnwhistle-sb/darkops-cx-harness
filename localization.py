"""Compare the archived Happy Bag paragraphs; a tenant is part of the document identity."""

from contextlib import closing
from hashlib import sha256


SOURCES = {
    "JA": ("sweetdays.zendesk.com", "24135355768205", "R以上確率UP：", "・カスタムハッピーバッグの購入はショッピングクエスト"),
    "EN": ("sweetdaysgl.zendesk.com", "28787283282969", "R or higher Probability UP:", "・The Custom Happy Bag will not count towards the August interior quest"),
}


def _excerpt(domain, locale):
    service = "HelloKittySweetDays"
    out = dict(locale=locale, available=False, title="", quote="", url="", tenant="", article_id="",
               field="happy_bag.rarity_option", context_quote="", source_kind="missing")
    if locale not in SOURCES:
        return out
    tenant, article, prefix, context = SOURCES[locale]
    with closing(domain.get_knowledge_conn()) as db:
        row = db.execute("""SELECT id,title,url,body,updated_at FROM docs WHERE service=? AND lang=?
                            AND tenant=? AND article_id=? AND doc_type='faq' AND has_body=1""",
                         (service, locale, tenant, article)).fetchone()
    if not row:
        return out
    lines = [line.strip() for line in row["body"].splitlines()]
    quote = next((line for line in lines if line.startswith(prefix)), "")
    return dict(out, available=bool(quote), title=row["title"], quote=quote,
                context_quote=next((line for line in lines if line.startswith(context)), ""),
                url=row["url"], tenant=tenant, article_id=article, updated_at=row["updated_at"] or None,
                paragraph_hash=sha256(quote.encode()).hexdigest() if quote else None,
                source_kind="public_faq_snapshot")


def edge2(domain, target):
    if target not in ("ES", "EN"):
        raise ValueError("target must be EN or ES")
    left, right = _excerpt(domain, "JA"), _excerpt(domain, target)
    pair = left["available"] and right["available"]
    state = "related_text_only" if pair else "missing_target" if not right["available"] else "missing_source"
    note = ("두 도움말은 R 이상 확률 상승 옵션을 설명합니다. 이 발췌에는 해당 배너의 정확한 제공 비율이 없습니다."
            if pair else "이 스냅샷에서 대상 언어의 해당 문단을 대조할 수 없습니다.")
    key = "LOC-EDGE2-" + target
    refs = "\n".join(f"{row['locale']} · {row['tenant']} / {row['article_id']} · {row['url']}"
                     if row["available"] else f"{row['locale']} · 대조할 원문 미확보" for row in (left,right))
    ask = "해피백·이벤트 ID, 대상 시장, 배너 언어, 확률표 버전과 효력 시각을 확인하고 같은 참조번호로 회신해 주세요."
    return dict(source=left, target=right, comparison=dict(state=state, field="happy_bag.rarity_option",
                note=note, numeric_rate_verified=False, approved_policy_verified=False),
                ticket=dict(key=key, owner="라이브 정책·현지화", channel="Slack / Jira", draft_only=True,
                            slack=f"[{key}] 해피백 배너·확률표 확인 요청 · JA / {target}\n{note}\n{ask}\n{refs}",
                            jira=f"[{key}] {target} 배너 적용 근거 확인\n담당: 라이브 정책·현지화\n상태: 검토 대기\n관찰: {note}\n완료 조건: {ask}\n원문:\n{refs}"))
