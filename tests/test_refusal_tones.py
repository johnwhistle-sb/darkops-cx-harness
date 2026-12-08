import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

import app as domain
from memo_generator import draft_handoff


class RefusalAndTones(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        scoped_db = patch.object(domain, "EVAL_DB", str(Path(directory.name) / "reviews.sqlite3"))
        scoped_db.start()
        self.addCleanup(scoped_db.stop)
        self.client = domain.app.test_client()

    def analyze(self, text, service="HelloKittySweetDays", lang="KO", uid=""):
        response = self.client.post("/api/analyze", json=dict(text=text, service=service, lang=lang, uid=uid))
        self.assertEqual(response.status_code, 200)
        return response.json

    def test_unrelated_input_has_no_customer_draft_or_review_owner(self):
        inputs = [
            ("없는정책999", "KO"),
            ("오늘 파스타를 몇 분 삶아야 하나요?", "KO"),
            ("화성에서 SP 뽑기 티켓으로 우주선을 어떻게 사용하나요?", "KO"),
            ("스윗파티와 리블리에서 화성의 평균 자전 주기는?", "KO"),
            ("Tell me the winner of the next lunar cooking contest.", "EN"),
            ("今日の火星の天気を教えてください。", "JA"),
            ("§§¿¿??", "ES"),
        ]
        with patch("memo_generator._call", side_effect=AssertionError("refusals must not use the model")):
            for inquiry, lang in inputs:
                with self.subTest(inquiry=inquiry):
                    row = self.analyze(inquiry, lang=lang)
                    self.assertEqual((row["decision"], row["workflow_state"], row["owner_code"]),
                                     ("NO_EVIDENCE", "refused", ""))
                    self.assertFalse(row["public_reply"])
                    self.assertEqual(row["evidence"], [])
                    self.assertEqual(row["tone_options"], {})
                    self.assertTrue(row["copy_lock"] and row["tone_locked"])
                    self.assertEqual(draft_handoff(row, lang), {"text":"", "mode":"refused", "reason_code":"NO_EVIDENCE"})
                    case_url = "/api/cases/" + row["review_id"]
                    self.assertEqual(self.client.post(case_url+"/copy", json={}).status_code, 409)
                    with patch.dict(domain.app.config, DESK_ROLE="hq"):
                        hq = domain.app.test_client()
                        with hq.session_transaction() as session:
                            session["desk_role"] = "hq"
                        self.assertEqual(hq.post(case_url+"/memo", json={}).status_code, 409)

    def test_empty_input_is_invalid_and_account_investigation_is_still_reviewable(self):
        self.assertEqual(self.client.post("/api/analyze",json={"text":" "}).status_code, 400)
        account = self.analyze("계정 연동 오류가 뜨고 접속이 안 됩니다.")
        self.assertEqual((account["decision"], account["workflow_state"]), ("HUMAN_REVIEW_DRAFT", "pending"))
        risk = self.analyze("외계인의 캐릭터 초상으로 만든 굿즈를 통판해도 돼요?")
        self.assertEqual((risk["decision"],risk["risk_code"]), ("ABSTAIN_LOCKED","IP_LICENSE"))
        self.assertEqual(risk["tone_options"], {})

    def test_three_reviewed_sp_tones_keep_entitlements_and_citation(self):
        case = next(s for s in domain.SAMPLE_SCENARIOS if s["id"] == "sc_normal_faq")
        result = self.analyze(case["text"])
        self.assertEqual(result["decision"], "AUTO_DRAFT_READY")
        self.assertFalse(result["tone_locked"])
        options = result["tone_options"]
        self.assertEqual(set(options), {"easy", "standard", "polite"})
        self.assertEqual(len(set(options.values())), 3)
        self.assertEqual(result["public_reply"], options["standard"])
        link = result["evidence"][0]["url"]
        endpoint = "/api/cases/" + result["review_id"] + "/copy"
        for tone, reply in options.items():
            with self.subTest(tone=tone):
                self.assertEqual(reply.splitlines()[-1], link)
                for anchor in ("한 장", "한 번", "SP 뽑기 티켓", "레어 이상"):
                    self.assertIn(anchor, reply)
                self.assertEqual(self.client.post(endpoint,json={"tone":tone}).json,
                                 {"text":reply,"kind":"draft","tone":tone})
        self.assertEqual(self.client.post(endpoint,json={"tone":"custom"}).status_code,400)
        self.assertEqual(self.client.post(endpoint,json={"tone":["easy"]}).status_code,400)
        with closing(domain.get_eval_conn()) as db, db:
            db.execute("INSERT INTO stale_overrides VALUES (?,1,'test','2026-12-09')",(result["evidence"][0]["id"],))
        self.assertEqual(self.client.post(endpoint,json={"tone":"polite"}).status_code,409)

    def test_tones_are_localized_and_match_the_claim_not_just_the_article(self):
        cases = [
            ("일반 뽑기 티켓은 어디서 사용하나요?", "HelloKittySweetDays", "KO", "해피백"),
            ("SP 뽑기 티켓 어떻게 사용해요?", "HelloKittySweetDays", "KO", "레어 이상"),
            ("SP티켓 쓰는 법 알려주세요.", "HelloKittySweetDays", "KO", "레어 이상"),
            ("친구에게 선물을 보내는 방법이 궁금합니다.", "HelloKittySweetDays", "KO", "서로 팔로우"),
            ("木の実の収穫方法を教えてください。", "LivlyIsland", "JA", "24時間"),
            ("機種変更の前の準備は？", "Pokecolo", "JA", "アカウント設定"),
            ("How do I change my character name in the profile menu?", "HelloKittySweetDays", "EN", "Confirm"),
        ]
        for inquiry, service, lang, fact in cases:
            with self.subTest(inquiry=inquiry):
                r = self.analyze(inquiry, service, lang)
                self.assertEqual(len(r["tone_options"]),3)
                for copy in r["tone_options"].values():
                    self.assertTrue(copy.endswith(r["evidence"][0]["url"]))
                    self.assertIn(fact,copy)
                    if inquiry.startswith("일반"):
                        self.assertNotIn("레어",copy)

    def test_approved_interim_has_one_copy_and_all_tone_controls_remain_locked(self):
        case = next(s for s in domain.SAMPLE_SCENARIOS if s["id"]=="sc_edge1_minor")
        r=self.analyze(case["text"],uid=case["uid"])
        base="/api/cases/"+r["review_id"]
        self.assertTrue(r["tone_locked"])
        self.assertEqual(self.client.post(base+"/copy",json={"tone":"easy"}).status_code,409)
        with patch.dict(domain.app.config, DESK_ROLE="ops", DESK_OWNER="REGIONAL_LAW"):
            ops=domain.app.test_client()
            with ops.session_transaction() as session:
                session["desk_role"]="ops"
            approved=ops.post(base+"/decision",json=dict(action="approve_interim",reason="합성 근거 확인",unused_confirmed=True))
        self.assertTrue(approved.json["tone_locked"])
        self.assertEqual(approved.json["tone_options"],{})
        for tone in ("easy","standard","polite"):
            self.assertEqual(self.client.post(base+"/copy",json={"tone":tone}).status_code,409)
        actual=self.client.post(base+"/copy",json={}).json
        self.assertEqual(actual,{"text":approved.json["public_reply"],"kind":"interim"})


if __name__ == "__main__":
    unittest.main()
