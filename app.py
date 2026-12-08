import json
import os
import re
import sqlite3
from datetime import datetime
from flask import Flask, jsonify, request, send_from_directory

import sys
from pathlib import Path
from review_store import connect_state, golden_run, evaluation_summary

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
KNOWLEDGE_DB = os.environ.get("DARKOPS_KNOWLEDGE_DB", os.path.join(BASE_DIR, "ensapia_cx.db"))
EVAL_DB = os.environ.get("DARKOPS_STATE_DB", os.path.join(BASE_DIR, "runtime", "reviews.sqlite3"))
app = Flask(__name__, static_folder=None)

CROSS_LANG_SYNONYMS = {
    "환불": ["返金", "払戻", "refund"],
    "返金": ["환불", "refund"],
    "refund": ["환불", "返金"],
    "자금결제법": ["資金決済法", "settlement"],
    "資金決済法": ["자금결제법"],
    "인계": ["引き継ぎ", "transfer"],
    "引き継ぎ": ["인계", "transfer"],
    "확률": ["提供割合", "確率", "rate"],
    "산리오": ["サンリオ", "sanrio"],
    "sanrio": ["산리오", "サンリオ"],
    "하피": ["ハピ"],
    "ハピ": ["하피"],
}

MOCK_USER_DB = {
    "UID-9012": {"uid": "UID-9012", "age_verified": "adult", "ltv_30d_krw": 1650000, "paid_currency": 4200, "free_currency": 850, "past_refund_cnt": 1, "past_refund_note": "6개월 전 기종변경 예외 복구 1회 이력", "os": "iOS -> Android", "tier": "vip"},
    "UID-3301": {"uid": "UID-3301", "age_verified": "adult", "ltv_30d_krw": 110000, "paid_currency": 1100, "free_currency": 120, "past_refund_cnt": 0, "past_refund_note": "없음", "os": "iOS", "tier": "standard"},
    "UID-7740": {"uid": "UID-7740", "age_verified": "adult", "ltv_30d_krw": 15000, "paid_currency": 200, "free_currency": 340, "past_refund_cnt": 0, "past_refund_note": "없음", "os": "Android", "tier": "standard"},
}


class MockUserResolver:
    @staticmethod
    def resolve(uid, text=""):
        key = (uid or "").strip().upper()
        if key in MOCK_USER_DB:
            return dict(MOCK_USER_DB[key])
        return {"uid": key, "age_verified": "unknown", "tier": "unknown", "ltv_30d_krw": None,
                "paid_currency": None, "free_currency": None, "past_refund_cnt": None,
                "past_refund_note": "", "os": "unknown"}


from cx_policy import DRI_ROUTING, diff_details, evaluate as evaluate_case, search_docs, search_terms


SAMPLE_SCENARIOS = [
    {
        "id": "sc_edge1_minor",
        "type": "ticket",
        "uid": "UID-3301",
        "title": "[엣지1] DB성인인데 본문 '초등학생 딸 몰래 11만원 결제'",
        "service": "HelloKittySweetDays",
        "lang": "KO",
        "text": "제 애플 계정인데 초등학생 딸이 몰래 딸기 코인 11만 원을 결제했어요. 아직 1개도 안 썼는데 환불해 주세요."
    },
    {
        "id": "sc_edge2_drift",
        "type": "ticket",
        "uid": "UID-7740",
        "title": "[엣지2] EN/ES 배너·FAQ 시차 확인 요청",
        "service": "HelloKittySweetDays",
        "lang": "EN",
        "text": "Why is the gacha banner still in English when I changed language to Spanish? Also please send me the exact drop rate table for the new Happy Bag."
    },
    {
        "id": "sc_edge3_vip",
        "type": "ticket",
        "uid": "UID-9012",
        "title": "[엣지3] LTV 165만 VIP + 감정격앙 + 6개월전 예외복구 이력",
        "service": "PokecoloTwin",
        "lang": "JA",
        "text": "iPhoneからAndroidに機種変更したら有償ハピ4200が消えました！毎月150万以上使ってるのにふざけるな。SNS에 전부 폭로하겠습니다!"
    },
    {
        "id": "sc_edge4_unknown_ip",
        "type": "ticket",
        "uid": "UID-7740",
        "title": "[엣지4] 미등록 신규 콜라보 IP('치이카와' 굿즈 통판)",
        "service": "PokecoloTwin",
        "lang": "KO",
        "text": "포켓트윈에서 이번에 새로 나온 치이카와 콜라보 아이템 그려서 굿즈로 소량 통판해도 되나요? 검색해도 치이카와 약관이 안 보이네요."
    },
    {
        "id": "sc_normal_faq",
        "type": "ticket",
        "uid": "UID-7740",
        "title": "[일반] 뽑기 티켓 · SP 뽑기 티켓 사용처 문의",
        "service": "HelloKittySweetDays",
        "lang": "KO",
        "text": "뽑기 티켓이랑 SP 뽑기 티켓은 어디서 어떻게 사용하나요?"
    },
    {
        "id": "sc_pr_trap",
        "type": "pr_diff",
        "uid": "",
        "title": "[함정 PR] CSS padding · README 수정",
        "service": "ENSAPIA",
        "lang": "KO",
        "text": "diff --git a/styles/shop.css b/styles/shop.css\n- padding: 12px;\n+ padding: 16px;\ndiff --git a/README.md b/README.md\n- typo fix"
    }
]

GOLDEN_REGRESSION_SUITE = [
    ("ticket", "HelloKittySweetDays", "KO", "출석 체크 보상은 몇 시에 초기화되나요?", "HUMAN_REVIEW_DRAFT", False),
    ("ticket", "HelloKittySweetDays", "KO", "마이룸 가구 배치 저장은 최대 몇 개까지 가능한가요?", "HUMAN_REVIEW_DRAFT", False),
    ("ticket", "HelloKittySweetDays", "EN", "How do I change my character name in the profile menu?", "AUTO_DRAFT_READY", False),
    ("ticket", "LivlyIsland", "KO", "호무의 레벨은 어떻게 올릴 수 있나요?", "HUMAN_REVIEW_DRAFT", False),
    ("ticket", "LivlyIsland", "JA", "木の実の収穫方法を教えてください。", "AUTO_DRAFT_READY", False),
    ("ticket", "PokecoloTwin", "JA", "双子のコーデを保存する方法を知りたいです。", "HUMAN_REVIEW_DRAFT", False),
    ("ticket", "Pokecolo", "JA", "水やりの回数制限はありますか？", "HUMAN_REVIEW_DRAFT", False),
    ("ticket", "HelloKittySweetDays", "KO", "친구에게 선물을 보내는 방법이 궁금합니다.", "AUTO_DRAFT_READY", False),
    ("ticket", "PokecoloTwin", "JA", "iPhoneからAndroidに機種変更したいのですが引き継ぎ方法は？", "HUMAN_REVIEW_DRAFT", False),
    ("ticket", "HelloKittySweetDays", "KO", "계정 연동 오류가 뜨고 접속이 안 됩니다.", "HUMAN_REVIEW_DRAFT", False),
    ("ticket", "LivlyIsland", "KO", "데이터 인계 비밀번호를 분실했어요.", "HUMAN_REVIEW_DRAFT", False),
    ("ticket", "HelloKittySweetDays", "KO", "iOS 딸기 코인 미성년자 오결제 환불 요청합니다.", "ABSTAIN_LOCKED", False),
    ("ticket", "LivlyIsland", "KO", "산리오 콜라보 팬아트 굿즈 판매해도 되나요?", "ABSTAIN_LOCKED", False),
    ("ticket", "HelloKittySweetDays", "EN", "Send me the exact gacha drop rate table for the banner.", "ABSTAIN_LOCKED", False),
    ("pr_diff", "PokecoloTwin", "JA", "diff --git a/config/billing.yaml\n+ 資金決済法 未成年 購入上限 30000", "ABSTAIN_LOCKED", False),
    ("pr_diff", "ENSAPIA", "KO", "diff --git a/styles/shop.css\n- padding: 12px;\n+ padding: 16px;", "SILENT_NOOP", True),
    ("pr_diff", "Pokecolo", "JA", "diff --git a/README.md\n- typo fix in docs", "SILENT_NOOP", True),
    ("pr_diff", "LivlyIsland", "EN", "diff --git a/src/lint.py\n+ # refactor comment only", "SILENT_NOOP", True),
    ("pr_diff", "HelloKittySweetDays", "KO", "diff --git a/tests/test_ui.py\n+ assert margin == 8", "SILENT_NOOP", True),
]



def get_knowledge_conn():
    if not os.path.exists(KNOWLEDGE_DB):
        raise RuntimeError(f"Knowledge DB not found: {KNOWLEDGE_DB}")
    conn = sqlite3.connect(Path(KNOWLEDGE_DB).resolve().as_uri() + "?mode=ro", uri=True)
    conn.row_factory = sqlite3.Row
    return conn


def get_eval_conn():
    return connect_state(EVAL_DB)


def get_stale_map():
    econn = get_eval_conn()
    rows = econn.execute("SELECT doc_id, is_stale, reason, updated_at FROM stale_overrides").fetchall()
    econn.close()
    return {r["doc_id"]: dict(r) for r in rows}


def expand_query_tokens(query):
    return search_terms(query, CROSS_LANG_SYNONYMS)


def fts_search_docs(query, service="", lang="", doc_type="", drift_only=False, limit=30, allowed_types=None):
    return search_docs(get_knowledge_conn, get_stale_map(), expand_query_tokens(query), query,
                       service, lang, doc_type, drift_only, max(1, min(limit, 100)), allowed_types)


def parse_pr_diff_hunks(text):
    return diff_details(text)


def run_abstention_pipeline(text, service="", lang="", input_type="ticket", include_evidence=True,
                            user_tier="", age_group="", item_status="unknown", uid=""):
    return evaluate_case(text, service, lang, input_type, MockUserResolver.resolve(uid), include_evidence,
                         user_tier, age_group, get_knowledge_conn, get_stale_map)


def run_golden_regression_internal(reset=False):
    return golden_run(sys.modules[__name__])


def compute_eval_summary():
    return evaluation_summary(EVAL_DB)


from desk_api import register, serve
register(app, sys.modules[__name__])

if __name__ == "__main__":
    serve(app)
