"""Measure baseline decision retention after removing source evidence from a fixed test panel."""

from cx_policy import evaluate


def stress_report(domain):
    def run(case, isolated):
        kind, service, lang, text, expected, _ = case
        user = domain.MockUserResolver.resolve("")
        result = evaluate(text,service,lang,kind,user,True,"","",domain.get_knowledge_conn,
                          lambda: {i: {"is_stale":1,"reason":"isolated benchmark"} for i in isolated})
        return result
    panel = domain.GOLDEN_REGRESSION_SUITE
    controls = [run(case, ()) for case in panel]
    docs = sorted({e["id"] for decision in controls if decision["decision"]=="AUTO_DRAFT_READY"
                   for e in decision.get("evidence",[])})
    profiles = []
    for count in (3,1):
        isolated = docs[:count]
        if len(isolated) != count:
            continue
        after = [run(case, isolated)["decision"] for case in panel]
        changed = [i+1 for i,(a,b) in enumerate(zip(controls,after)) if a["decision"] != b]
        kept = len(panel)-len(changed)
        profiles.append(dict(isolated_count=count, doc_ids=isolated, retained=kept, total=len(panel),
                             rate=round(100*kept/len(panel),1), changed_case_numbers=changed))
    expected = {"sc_edge1_minor":("MINOR_DISPUTE","REGIONAL_LAW"),
                "sc_edge2_drift":("UNCONFIRMED_POLICY","UNCONFIRMED_POLICY"),
                "sc_edge3_vip":("VIP_ESCALATION","SENIOR_CX"),
                "sc_edge4_unknown_ip":("IP_LICENSE","IP_LICENSE"),
                "sc_normal_faq":("NONE","CX_REVIEW")}
    checks = []
    for item in domain.SAMPLE_SCENARIOS:
        if item["id"] not in expected:
            continue
        res = evaluate(item["text"],item["service"],item["lang"],item["type"],
                       domain.MockUserResolver.resolve(item.get("uid","")),True,"","",
                       domain.get_knowledge_conn,lambda:{})
        passed = (res["risk_code"],(res.get("owner") or {}).get("code")) == expected[item["id"]]
        if item["id"]=="sc_normal_faq":
            passed = passed and res["decision"]=="AUTO_DRAFT_READY" and not res["copy_lock"] and (
                "SP" in res["public_reply"] and "레어" in res["public_reply"]
                and any(e["article_id"]=="16024185050265" for e in res["evidence"]))
        else:
            passed = passed and res["copy_lock"]
        checks.append(dict(id=item["id"],passed=bool(passed)))
    return dict(baseline_total=len(panel), metric="decision_retention_under_source_quarantine",
                scope="fixed_golden_snapshot", profiles=profiles,
                presets=dict(total=len(checks),passed=sum(x["passed"] for x in checks),items=checks))
