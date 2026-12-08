"""Safe list labels and consistent document counts for the app and the public exercise."""

from collections import Counter


PRESET_TITLES = {
    "sc_edge1_minor": "보호자 명의 · 미성년 결제 문의",
    "sc_edge2_drift": "글로벌 배너 번역·확률표",
    "sc_edge3_vip": "기기 변경 후 유료 재화 문의",
    "sc_edge4_unknown_ip": "신규 협업 굿즈 판매 문의",
    "sc_normal_faq": "뽑기 티켓 · SP 뽑기 티켓",
    "sc_pr_trap": "스타일·문서 변경 PR",
}
SENIOR_BPO_TEXT = "iPhoneからAndroidに機種変更したら有償ハピが消えました。ふざけるな。SNS에 폭로하겠습니다."
TOPICS = {
    "MINOR_DISPUTE": ("queue.topic.minor","미성년 결제 확인"),
    "IP_LICENSE": ("queue.topic.rights","IP 사용 범위 문의"),
    "REGIONAL_LAW": ("queue.topic.payment","결제·환불 기준 문의"),
    "PRIVACY_REQUEST": ("queue.topic.privacy","개인정보 처리 문의"),
    "UNCONFIRMED_POLICY": ("queue.topic.policy","현지 운영 조건 확인"),
    "VIP_ESCALATION": ("queue.topic.account","계정·이용 상황 확인"),
    "SENIOR_REVIEW": ("queue.topic.account","계정·이용 상황 확인"),
    "ACCOUNT_REVIEW": ("queue.topic.account","계정·이용 상황 확인"),
    "PR_REVIEW": ("queue.topic.change","운영 변경 검토"),
    "NO_EVIDENCE": ("queue.topic.source","관련 근거 확인 요청"),
    "AUTO_DRAFT_READY": ("queue.topic.faq","공식 FAQ 안내"),
    "SILENT_NOOP": ("queue.topic.change","운영 변경 검토"),
    "default": ("queue.topic.source","관련 근거 확인 요청"),
}


def case_label(result, service, lang, scenarios):
    # A customer may type account details into the intake form. Keep that text out of the list.
    text = " ".join((result.get("case_text") or "").split()).casefold()
    for item in scenarios:
        if item["service"] != service or item["lang"] != lang:
            continue
        texts = [item["text"]]
        if item["id"] == "sc_edge3_vip":
            texts.append(SENIOR_BPO_TEXT)
        if any(text == " ".join(v.split()).casefold() for v in texts):
            return {"title_key":item["id"], "title":PRESET_TITLES[item["id"]]}
    key,title = TOPICS.get(result.get("risk_code"), TOPICS.get(result.get("decision"), TOPICS["default"]))
    return {"title_key":key, "title":title}


def catalogue(counts, visible_types, quarantined, scope):
    total=sum(counts.values())
    sop,templates=counts.get("internal_sop",0),counts.get("offline_template",0)
    return dict(total=total, public_refs=counts.get("faq",0)+counts.get("legal",0),
                internal_sop=sop, offline_template=templates, visible=sum(counts.get(k,0) for k in visible_types),
                excluded_internal_sop=0 if "internal_sop" in visible_types else sop,
                excluded_offline_template=0 if "offline_template" in visible_types else templates,
                quarantined=quarantined,scope=scope)


def catalogue_stats(rows, visible_types, overrides, scope):
    counts=Counter()
    quarantined=0
    for row in rows:
        counts[row["doc_type"]]+=1
        quarantined+=int(bool(overrides.get(row["id"],{}).get("is_stale",row["is_stale"])))
    info=catalogue(counts,visible_types,quarantined,scope)
    return dict(total=info["total"], by_type=dict(counts), visible_total=info["visible"],
                stale_cnt=quarantined, catalogue=info)
