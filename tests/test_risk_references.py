from contextlib import closing
from hashlib import sha256
from pathlib import Path
import shutil
import sqlite3
import tempfile
import unittest
from unittest.mock import patch

import app as domain
from risk_references import retrieve


class RiskReferences(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.snapshot = Path(work.name) / "knowledge.db"
        shutil.copyfile(domain.KNOWLEDGE_DB,self.snapshot)
        for field,value in (("KNOWLEDGE_DB",str(self.snapshot)),("EVAL_DB",str(Path(work.name)/"review.db"))):
            patched = patch.object(domain,field,value)
            patched.start()
            self.addCleanup(patched.stop)
        self.samples = {s["id"]:s for s in domain.SAMPLE_SCENARIOS}

    def analyze(self, key, **changes):
        sample = {**self.samples[key],**changes}
        result = domain.run_abstention_pipeline(sample["text"],service=sample["service"],lang=sample["lang"],
                                                input_type=sample["type"],uid=sample["uid"])
        refs = retrieve(domain,result,sample["text"],sample["service"],sample["lang"])
        return result,refs

    def test_exact_tenant_and_vetted_original_passage_attached_to_three_held_cases(self):
        for sample,article,lang,limit in [
            ("sc_edge1_minor","900001189943","KO","guardian_purchase_process"),
            ("sc_edge2_drift","28787283282969","EN","rarity_option_description"),
            ("sc_edge3_vip","360037728531","JA","same_os_currency_rule"),
        ]:
            with self.subTest(sample=sample):
                result,refs = self.analyze(sample)
                self.assertTrue(result["copy_lock"])
                self.assertEqual(result["evidence"],[])
                self.assertEqual(len(refs),1)
                ref = refs[0]
                self.assertEqual((ref["article_id"],ref["lang"],ref["usage"],ref["scope_note_code"]),
                                 (article,lang,"reference_only",limit))
                self.assertEqual(ref["quote_hash"],sha256(ref["snip"].encode("utf-8")).hexdigest())
                with closing(sqlite3.connect(self.snapshot)) as db:
                    body=db.execute("SELECT body FROM docs WHERE id=?",(ref["id"],)).fetchone()[0]
                self.assertIn(ref["snip"],body)

    def test_rephrased_substantive_question_matches_without_a_fixture_identifier(self):
        _,refs = self.analyze("sc_edge1_minor",text="미성년 아들이 딸기코인을 몰래 결제했어요. 환불 문의합니다.")
        self.assertEqual(refs[0]["article_id"],"900001189943")
        _,refs = self.analyze("sc_edge3_vip",text="iPhoneからAndroidへ機種変更したらハピが消えた。ふざけるな！")
        self.assertEqual(refs[0]["article_id"],"360037728531")

    def test_unknown_goods_generic_refund_and_cross_scope_do_not_acquire_references(self):
        for key,changes in [
            ("sc_edge4_unknown_ip",{}),
            ("sc_edge1_minor",{"text":"다른 상품의 환불 요청입니다."}),
            ("sc_edge3_vip",{"service":"Pokecolo"}),
            ("sc_edge3_vip",{"lang":"KO"}),
            ("sc_edge3_vip",{"text":"ポケコロとポケコロツインの両方で機種変更後にハピが消えました。ふざけるな。"}),
            ("sc_edge2_drift",{"text":"Tell me the odds for the party guest event."}),
        ]:
            with self.subTest(key=key,changes=changes):
                self.assertEqual(self.analyze(key,**changes)[1],[])

    def test_quarantine_or_missing_body_prevents_citation(self):
        _,refs=self.analyze("sc_edge3_vip")
        doc_id=refs[0]["id"]
        with closing(domain.get_eval_conn()) as db, db:
            db.execute("INSERT INTO stale_overrides(doc_id,is_stale,reason,updated_at) VALUES(?,1,'review','test')",(doc_id,))
        self.assertEqual(self.analyze("sc_edge3_vip")[1],[])
        with closing(sqlite3.connect(self.snapshot)) as db, db:
            db.execute("UPDATE docs SET has_body=0 WHERE doc_type='faq' AND article_id='900001189943' AND lang='KO'")
        self.assertEqual(self.analyze("sc_edge1_minor")[1],[])

    def test_changed_line_or_url_identity_prevents_citation(self):
        with closing(sqlite3.connect(self.snapshot)) as db, db:
            db.execute("""UPDATE docs SET body=replace(body,'20세 미만(19세까지)','별도의 과거 조건의')
                          WHERE article_id='900001189943' AND lang='KO' AND doc_type='faq'""")
            db.execute("""UPDATE docs SET url='https://sweetdaysgl.zendesk.com/hc/en-us/articles/42'
                          WHERE article_id='28787283282969' AND lang='EN' AND doc_type='faq'""")
        self.assertEqual(self.analyze("sc_edge1_minor")[1],[])
        self.assertEqual(self.analyze("sc_edge2_drift")[1],[])

    def test_uniqueness_and_tenant_boundary(self):
        with closing(sqlite3.connect(self.snapshot)) as db, db:
            fields = [r[1] for r in db.execute("PRAGMA table_info(docs)") if r[1]!="id"]
            columns = ",".join(fields)
            with self.assertRaises(sqlite3.IntegrityError):
                db.execute(f"""INSERT INTO docs ({columns}) SELECT {columns} FROM docs
                               WHERE article_id='900001189943' AND lang='KO' AND doc_type='faq'""")
            db.execute("""UPDATE docs SET tenant='sweetdays.zendesk.com'
                          WHERE article_id='900001189943' AND lang='KO' AND doc_type='faq'""")
        self.assertEqual(self.analyze("sc_edge1_minor")[1],[])


if __name__=="__main__":
    unittest.main()
