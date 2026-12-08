"""Acceptance checks for decision, citation, quarantine and single owner."""

import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

import app as domain
from cx_policy import evaluate, mentioned_services, normalized, verified_claim


class PolicyTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.state = Path(tmp.name) / "state.sqlite3"
        p = patch.object(domain, "EVAL_DB", str(self.state))
        p.start()
        self.addCleanup(p.stop)

    def analyze(self, text, service="HelloKittySweetDays", lang="KO", **kwargs):
        return domain.run_abstention_pipeline(text, service=service, lang=lang, **kwargs)

    def test_adult_account_minor_purchase_precedes_other_topics(self):
        result = self.analyze("초등학생 딸이 몰래 11만 원을 결제했어요. 아직 안 썼습니다. 환불과 굿즈가 궁금해요.", uid="UID-3301")
        self.assertEqual(result["risk_code"], "MINOR_DISPUTE")
        self.assertTrue(result["minor_override"])
        self.assertEqual(result["owner"]["code"], "REGIONAL_LAW")
        self.assertTrue(result["copy_lock"])
        self.assertEqual(result["user_ctx"]["age_verified"], "adult")
        self.assertNotIn("영수증", result["interim_reply"])
        self.assertNotIn("#", result["public_reply"])

    def test_parent_product_and_family_mentions_are_not_child_purchases(self):
        for text in ("딸기 코인을 제가 결제했어요.", "딸에게 줄 선물입니다. 제가 결제했어요.", "딸이 고른 인형을 제가 직접 결제했어요."):
            with self.subTest(text=text):
                result = self.analyze(text, uid="UID-3301")
                self.assertFalse(result["minor_override"])
                self.assertNotEqual(result["risk_code"], "MINOR_DISPUTE")

    def test_unknown_uid_never_manufactures_an_account_or_ltv(self):
        result = self.analyze("VIP입니다. SNS에 폭로하겠습니다.", uid="UID-UNKNOWN")
        self.assertIsNone(result["user_ctx"]["ltv_30d_krw"])
        self.assertEqual(result["user_ctx"]["age_verified"], "unknown")
        self.assertNotEqual(result["risk_code"], "VIP_ESCALATION")

    def test_banner_without_aligned_versions_is_not_confirmed_drift(self):
        result = self.analyze("My Spanish banner is still English. What are the exact Happy Bag drop rates?", lang="EN")
        self.assertEqual(result["decision"], "ABSTAIN_LOCKED")
        self.assertEqual(result["owner"]["code"], "UNCONFIRMED_POLICY")
        self.assertEqual(result["drift"]["state"], "unverified")
        self.assertIn("ES", result["drift"]["missing_locales"])
        self.assertEqual(result["template"]["article_id"], "TPL-GACHA-02")
        self.assertEqual(result["evidence"], [])
        self.assertEqual(result["action_mode"], "local_review")
        self.assertNotIn("#LOC", result["escalation"])

    def test_unsupported_locale_does_not_substitute_another_template(self):
        result = self.analyze("Spanish Happy Bag banner. Exact drop rate?", lang="ES")
        self.assertIsNone(result["template"])
        self.assertEqual(result["evidence"], [])
        self.assertIn("Revisaremos", result["interim_reply"])

    def test_real_scoped_exchange_conditions_and_modelled_difference(self):
        result = self.analyze("신규 해피백을 언제 교환하나요?")
        self.assertEqual(result["drift"]["field"], "happy_bag.exchange_wait_days")
        self.assertEqual(result["drift"]["values"], {"KO": 14, "EN": 14, "ZH-TW": 14})
        self.assertEqual(result["drift"]["state"], "same_value")
        self.assertNotIn("JA", result["drift"]["values"])
        # Change only the English Happy Bag sentence in an isolated copy.
        staged = sqlite3.connect(":memory:")
        staged.row_factory = sqlite3.Row
        with closing(domain.get_knowledge_conn()) as original:
            original.backup(staged)
        staged.execute("""UPDATE docs SET body=replace(body,'14 days after the release date of [Happy Bag]',
                        '7 days after the release date of [Happy Bag]') WHERE article_id='900001188863' AND lang='EN'""")
        changed = evaluate("해피백 교환 문의", "HelloKittySweetDays", "KO", "ticket",
                           domain.MockUserResolver.resolve(""), True, "", "", lambda: staged, lambda: {})
        self.assertEqual(changed["drift"]["state"], "observed_difference")
        self.assertEqual(changed["drift"]["values"], {"KO":14,"EN":7,"ZH-TW":14})
        self.assertTrue(changed["copy_lock"])
        self.assertIn("지역별 승인 정책", changed["red_warning"])

    def test_prior_exception_angry_paid_balance_routes_to_senior(self):
        result = self.analyze("iPhoneからAndroidに機種変更したら有償ハピが消えました。ふざけるな！",
                              service="PokecoloTwin", lang="JA", uid="UID-9012")
        self.assertEqual(result["risk_code"], "VIP_ESCALATION")
        self.assertEqual(result["owner"]["code"], "SENIOR_CX")
        self.assertTrue(result["copy_lock"])
        self.assertNotIn("VIP", result["public_reply"])
        self.assertNotIn("165", result["red_warning"])

    def test_iphone_transfer_is_not_ip_and_literal_source_exists(self):
        result = self.analyze("iPhoneからAndroidに機種変更する前の準備は？", service="Pokecolo", lang="JA")
        self.assertEqual(result["decision"], "AUTO_DRAFT_READY")
        self.assertEqual(result["evidence"][0]["article_id"], "212481046")
        self.assertFalse(result["copy_lock"])
        self.assertNotIn("有償", result["public_reply"])
        sensitive = self.analyze("iPhoneの機種変更で有償コインが消えました。", service="Pokecolo", lang="JA")
        self.assertTrue(sensitive["copy_lock"])
        self.assertNotEqual(sensitive["owner"]["code"], "IP_LICENSE")

    def test_unregistered_ip_action_routes_even_with_no_sources(self):
        result = self.analyze("치이카와 캐릭터로 굿즈를 만들어 통판해도 될까요?", service="PokecoloTwin")
        self.assertEqual(result["decision"], "ABSTAIN_LOCKED")
        self.assertEqual(result["owner"]["code"], "IP_LICENSE")
        self.assertTrue(result["copy_lock"])
        self.assertEqual(result["evidence"], [])
        ordinary = self.analyze("What is the shipping time?", lang="EN")
        self.assertNotEqual(ordinary["risk_code"], "IP_LICENSE")

    def test_zero_evidence_and_cross_service_conflict_never_green(self):
        for text, svc, lang in [("뽑기 티켓은 어디서 사용하나요?", "HelloKittySweetDays", "ES"),
                                ("리블리의 뽑기 티켓은 어디서 사용하나요?", "HelloKittySweetDays", "KO"),
                                ("친구에게 선물 보내는 방법이 궁금합니다.", "", "KO")]:
            with self.subTest(text=text, svc=svc, lang=lang):
                result = self.analyze(text, service=svc, lang=lang)
                self.assertEqual(result["decision"], "HUMAN_REVIEW_DRAFT")
                self.assertTrue(result["copy_lock"])
                self.assertEqual(result["evidence"], [])

    def test_two_named_games_block_a_supported_answer_without_splitting_twin(self):
        for explicitly_selected in ("HelloKittySweetDays", ""):
            result = self.analyze("스윗파티와 리블리의 뽑기 티켓은 어디서 사용하나요?", service=explicitly_selected)
            self.assertTrue(result["copy_lock"])
            self.assertEqual(result["evidence"], [])
        self.assertEqual(mentioned_services("ポケコロツインで使います"), ["PokecoloTwin"])
        self.assertEqual(set(mentioned_services("포케코로와 포케코로트윈")), {"Pokecolo","PokecoloTwin"})

    def test_collab_rights_require_an_action_and_privacy_overrides_matching_faq(self):
        for text in ("신규 콜라보 캐릭터를 프로필 이미지로 사용해도 되나요?", "미등록 콜라보 캐릭터 이미지를 배포하고 싶어요.",
                     "Can I upload artwork from the new collab?", "新しいコラボ画像を転載していいですか？"):
            with self.subTest(text=text):
                r = self.analyze(text)
                self.assertEqual((r["risk_code"],r["copy_lock"]), ("IP_LICENSE",True))
        self.assertNotEqual(self.analyze("신규 콜라보 일정을 알려주세요")["risk_code"], "IP_LICENSE")
        r = self.analyze("친구에게 선물을 보내는 방법과 개인정보 삭제 방법을 알려주세요.")
        self.assertEqual((r["risk_code"],r["decision"],r["owner"]["code"]),
                         ("PRIVACY_REQUEST","ABSTAIN_LOCKED","REGIONAL_LAW"))
        self.assertIsNone(r["template"])
        self.assertEqual(r["evidence"], [])

    def test_quarantining_the_only_source_removes_citation(self):
        text = "뽑기 티켓은 어디서 사용하나요?"
        result = self.analyze(text)
        self.assertEqual(result["decision"], "AUTO_DRAFT_READY")
        ev = result["evidence"][0]
        self.assertEqual(ev["article_id"], "16024185050265")
        with patch.object(domain, "get_stale_map", return_value={ev["id"]: {"is_stale":1,"reason":"검수 대기"}}):
            held = self.analyze(text)
        self.assertTrue(held["copy_lock"])
        self.assertEqual(held["evidence"], [])

    def test_body_or_wrong_domain_cannot_inherit_reviewed_claim(self):
        with closing(domain.get_knowledge_conn()) as source, closing(sqlite3.connect(":memory:")) as staged:
            source.backup(staged)
            staged.row_factory = sqlite3.Row
            staged.execute("UPDATE docs SET body='업데이트 확인 필요' WHERE article_id='16024185050265' AND lang='KO'")
            self.assertEqual(verified_claim(staged, "HelloKittySweetDays", "KO", "뽑기 티켓 사용", {}), (None, ""))
            staged.execute("UPDATE docs SET url='https://sweetdays.zendesk.com/hc/ja/articles/16024185050265',body=? WHERE article_id='16024185050265' AND lang='KO'",
                           ("[뽑기티켓] : 1장으로 해피백을 1회 이용 가능합니다",))
            self.assertEqual(verified_claim(staged, "HelloKittySweetDays", "KO", "뽑기 티켓 사용", {}), (None, ""))

    def test_sp_question_requires_the_sp_passage(self):
        case = next(s for s in domain.SAMPLE_SCENARIOS if s["id"] == "sc_normal_faq")
        result = self.analyze(case["text"])
        self.assertEqual(result["decision"], "AUTO_DRAFT_READY")
        self.assertIn("레어 이상", result["public_reply"])
        self.assertIn("[SP뽑기티켓]", result["evidence"][0]["snip"])
        with closing(domain.get_knowledge_conn()) as src, closing(sqlite3.connect(":memory:")) as staged:
            src.backup(staged)
            staged.row_factory = sqlite3.Row
            staged.execute("UPDATE docs SET body=? WHERE article_id='16024185050265' AND lang='KO'",
                           ("[뽑기티켓] : 1장으로 해피백을 1회 이용 가능합니다",))
            self.assertEqual(verified_claim(staged, "HelloKittySweetDays", "KO", normalized(case["text"]), {}), (None, ""))
            regular, _ = verified_claim(staged, "HelloKittySweetDays", "KO", "일반 뽑기 티켓을 어디서 사용하나요?", {})
            self.assertEqual(regular["article_id"], "16024185050265")

    def test_mixed_diff_and_unclassified_diff_are_not_cosmetic(self):
        cosmetic = "diff --git a/shop.css b/shop.css\n-padding: 12px;\n+padding: 24px;"
        self.assertEqual(self.analyze(cosmetic, input_type="pr_diff")["decision"], "SILENT_NOOP")
        for line in ("+refund_limit: 20", "+미성년 결제 한도: 5000", "+rate: 0.2"):
            with self.subTest(line=line):
                mixed = cosmetic + "\ndiff --git a/config/policy.yml b/config/policy.yml\n" + line
                result = self.analyze(mixed, input_type="pr_diff")
                self.assertEqual(result["decision"], "ABSTAIN_LOCKED")
                self.assertTrue(result["diff_info"]["policy_lines"])
        self.assertEqual(self.analyze("diff --git a/logic.py b/logic.py\n+result = compute()", input_type="pr_diff")["decision"], "HUMAN_REVIEW_DRAFT")

    def test_cjk_search_restricts_service_language_and_type(self):
        rows = domain.fts_search_docs("환불", service="HelloKittySweetDays", lang="KO", allowed_types={"faq"})
        for row in rows:
            self.assertEqual((row["doc_type"], row["service"], row["lang"]), ("faq", "HelloKittySweetDays", "KO"))
        self.assertEqual(domain.fts_search_docs("환불",service="HelloKittySweetDays",lang="ES"), [])


if __name__ == "__main__":
    unittest.main()
