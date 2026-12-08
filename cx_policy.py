"""Deterministic review policy for the offline demonstration."""

import json
import re
import unicodedata
from contextlib import closing
from urllib.parse import urlsplit


def normalized(text):
    return unicodedata.normalize("NFKC", text or "").casefold()


def owner(code, title, channel="", sla="담당자 확인"):
    return {"code": code, "dri": title, "channel": channel, "sla": sla,
            "pingpong_prevention": "선행 결정 번호를 인용해 담당자가 회신", "demo": True}


DRI_ROUTING = {
    "REGIONAL_LAW": owner("REGIONAL_LAW", "지역 법무·결제 정산 담당", "#legal-jp-billing", "시연 목표 4h"),
    "IP_LICENSE": owner("IP_LICENSE", "IP 사업·라이선스 담당", "#ip-collab-license", "시연 목표 24h"),
    "UNCONFIRMED_POLICY": owner("UNCONFIRMED_POLICY", "라이브 정책·현지화 담당", "#loc-gacha-ops", "시연 목표 2h"),
    "SENIOR_CX": owner("SENIOR_CX", "시니어 고객지원 담당"),
    "CX_REVIEW": owner("CX_REVIEW", "고객지원 담당"),
}

# A locale is the answer language, never a substitute for the user's billing market.
ACK = {
    "KO": "문의 내용을 확인하고 있습니다. 해당 서비스와 상황에 적용할 근거를 검토한 뒤 안내드리겠습니다.",
    "JA": "お問い合わせありがとうございます。対象のサービスと状況に適用される案内を確認いたします。",
    "EN": "Thank you for contacting us. We will check the guidance that applies to your service and situation.",
    "ES": "Gracias por contactarnos. Revisaremos la información aplicable a tu servicio y situación.",
    "ZH-TW": "感謝您的來信。我們會確認適用於此服務及您所述情況的說明。",
}
INTERIM = {
    ("MINOR_DISPUTE", "KO"): "담당자가 해당 거래의 재화 사용 기록과 보호자 확인 절차를 검토하겠습니다. 이 단계에서는 환불 가능 여부가 미확정입니다.",
    ("MINOR_DISPUTE", "JA"): "担当者が購入・利用の記録と保護者確認の手続きを確認いたします。返金の可否は確認中です。",
    ("MINOR_DISPUTE", "EN"): "We will check the transaction and the guardian verification procedure. Refund eligibility is still under review.",
    ("VIP_ESCALATION", "JA"): "お問い合わせの状況について、担当者がアカウントと保有アイテムの記録を確認いたします。対応内容は確認中です。",
    ("VIP_ESCALATION", "KO"): "문의하신 상황에 해당하는 계정과 재화 기록을 담당자가 확인하겠습니다. 조치 가능 범위는 확인 중입니다.",
    ("IP_LICENSE", "KO"): "문의하신 작품과 이용 방식에 적용되는 권리 범위를 확인하겠습니다. 대상 작품과 이용 목적을 알려주세요.",
    ("IP_LICENSE", "JA"): "ご希望の利用方法に適用される権利の範囲を確認いたします。対象の作品と利用目的をお知らせください。",
    ("UNCONFIRMED_POLICY", "EN"): "We will check the guidance for your event, market and language before confirming the displayed information.",
    ("UNCONFIRMED_POLICY", "ES"): "Revisaremos la información del evento, el mercado y el idioma antes de confirmar los datos mostrados.",
}

REASONS = {
    "MINOR_DISPUTE": "결제한 사람이 미성년자일 수 있다는 신고입니다. 보호자 확인 절차와 결제·소비 기록을 확인하세요.",
    "REGIONAL_LAW": "거래 시장과 결제 경로, 해당 거래에 적용되는 기준을 확인하세요.",
    "PRIVACY_REQUEST": "해당 서비스의 공식 개인정보 접수 창구, 적용 지역과 본인 확인 절차를 담당자가 확인하세요.",
    "IP_LICENSE": "요청한 캐릭터·이용 목적·매체에 적용할 권리자의 허가 범위를 확인하세요.",
    "UNCONFIRMED_POLICY": "같은 이벤트·시장·효력 기간의 승인 사양, 앱 화면과 현지어 문구를 대조하세요.",
    "VIP_ESCALATION": "개별 재화·계정 이관 기록을 확인하고 담당자가 응대 문구를 직접 검토하세요.",
    "ACCOUNT_REVIEW": "사용 환경과 해당 계정의 처리 상태를 확인하세요.",
    "EVIDENCE_MISSING": "같은 서비스·언어에서 이 질문을 직접 뒷받침하는 활성 근거를 확보하세요.",
    "NO_EVIDENCE": "이 질문에 일치하는 활성 근거를 찾지 못해 고객 문안 생성을 중단했습니다.",
    "PR_REVIEW": "변경한 설정이 운영 조건에 영향을 주는지 담당자가 확인하세요.",
}
PAYMENT = r"결제|청구|과금|환불|청약철회|구매\s*상한|현금거래|영수증|자금결제법|특정상거래법|資金決済法|特定商取引法|購入上限|課金|決済|返金|払戻|退款|付款|充值|支付|\b(?:refunds?|chargeback|billing|gdpr|rmt)\b"
LICENSE = r"2\s*차\s*창작|이차창작|저작권|판권|라이선스|굿즈|통판|팬아트|상업적\s*(?:이용|사용)|캐릭터.{0,20}(?:제작.{0,7}판매|유료로\s*판매)|二次創作|グッズ|通販|著作権|版權|著作權|二創|\b(?:copyright|fan\s*art|merchandise|licen[cs](?:e|ing)|ip\s+rights|commercial\s+use)\b"
COLLAB = r"콜라보|협업\s*캐릭터|コラボ|聯名|\bcollab(?:oration)?\b"
RIGHTS_ACTION = (r"프로필\s*(?:이미지|사진|아이콘)|배포|업로드|재게시|사용\s*(?:허가|허락)|(?:이용|사용)해도\s*(?:되|됩|돼)"
                 r"|プロフィール(?:画像|アイコン)|配布|転載|使用許可|頭像|轉載|上傳"
                 r"|\b(?:profile (?:image|picture|icon)|redistribut\w*|upload\w*|permission to use)\b")
PRIVACY = r"개인\s*정보|정보\s*주체.{0,12}권리|잊힐\s*권리|個人情報|個人資料|\b(?:privacy|gdpr|data subject|personal (?:data|information)|datos personales)\b"
UNCONFIRMED = r"확률|제공\s*비율|배너.{0,20}(?:미번역|번역되지|언어)|미번역.{0,15}배너|미확정.{0,20}정책|提供割合|確率|バナー.{0,14}(?:未翻訳|翻訳)|機率|未翻譯|\b(?:gacha\s+rates?|drop\s+rates?|odds|untranslated\s+banner|banner.{0,38}(?:spanish|english))\b"
ACCOUNT = r"기종\s*변경|기기\s*변경|데이터\s*인계|재화|계정|접속|오류|機種変更|引き継ぎ|引継ぎ|有償ハピ|アクセス|ログイン|帳號|\b(?:transfer|account|crash|login)\b"
# These operator workflows can be investigated even without an approved public answer.
# A selected service, a generic question word or a weak FTS hit is insufficient by itself.
GAME_REVIEW = (r"출석\s*(?:체크|보상)|마이룸.{0,18}(?:가구|저장)|호무.{0,12}레벨|"
               r"双子.{0,14}コーデ|水やり.{0,14}(?:回数|制限)|"
               r"해피백.{0,20}교환|happy bag.{0,24}exchange|快樂包.{0,12}交換")
ANGRY = r"폭로|화가\s*납|분노|고발|ふざけるな|晒す|爆料|\b(?:furious|outraged|expose)\b"
CURRENCY = r"하피|재화|코인|有償|ハピ|貨幣|餘額|\b(?:coins?|paid\s+currency|balance)\b"
POLICY_FIELD = r"\b(?:price|rate|policy|limit|refund|odds|quota|currency|billing|payment|exchange|age_limit)(?:_[a-z]+)*\b|가격|한도|발효|교환\s*기한|규정|規約|規則|販売価格"
SERVICE_NAMES = {
    "PokecoloTwin": ("pokecolo twin", "pokecolotwin", "포켓트윈", "포케코로 트윈", "포케코로트윈", "ポケコロツイン"),
    "Pokecolo": ("pokecolo", "포케코로", "포켓코로", "ポケコロ"),
    "LivlyIsland": ("livly", "리블리", "リヴリー"),
    "HelloKittySweetDays": ("sweet days", "sweetdays", "sweet party", "스윗파티", "스윗데이즈", "スイートデイズ"),
}


def mentioned_services(text):
    # Remove specific names first so Pokecolo Twin cannot also identify Pokecolo.
    found = []
    rest = normalized(text)
    for service, names in SERVICE_NAMES.items():
        if any(name in rest for name in names):
            found.append(service)
            for name in names:
                rest = rest.replace(name, " ")
    return found


def minor_payment(text, declared_minor=False):
    billing = bool(re.search(PAYMENT + r"|bought|purchased?|paid|charged|買った|購入", text))
    if declared_minor and billing:
        return True
    # Check the reported payer and purchase within a clause. 딸기 코인 alone is a product name.
    actor = (r"(?:초등학생|중학생|고등학생|미성년자?|자녀|아들|딸(?!기))(?:이|가|의|자녀)?"
             r"|未成年|小学生|子ども|子供|未成年者|孩子|\b(?:my child|my daughter|my son|minor)\b")
    for clause in re.split(r"[.!?。！？\n]", text):
        match = re.search(actor, clause)
        if not match or not re.search(PAYMENT + r"|購入|買っ|bought|purchase|charged|paid", clause):
            continue
        if re.search(r"제가.{0,10}결제|내가.{0,10}결제|i (?:paid|purchased)|決済したのは私", clause):
            continue
        if re.search(r"미성년|未成年|minors?\b|몰래|무단|허락\s*없이|without.{0,12}(?:permission|consent)|無断|勝手|親のカード", clause):
            return True
        if re.search(r"(?:딸|아들|초등학생|자녀)(?:이|가).{0,22}(?:결제(?:했|한|하)|구매(?:했|한|하))|(?:my child|my daughter|my son) (?:bought|paid|purchased|charged)|(?:小学生|子供|子ども)が.{0,20}(?:課金|購入)", clause):
            return True
    return False


def diff_details(text):
    files, changes = [], []
    current = ""
    for line in text.splitlines():
        if line.startswith("diff --git "):
            current = line.split()[-1].removeprefix("b/")
            files.append(current)
        elif line.startswith(("+", "-")) and not line.startswith(("+++", "---")):
            changes.append((current, line))
    policy = []
    for path, line in changes:
        if (re.search(f"{PAYMENT}|{LICENSE}|{PRIVACY}|{UNCONFIRMED}|{POLICY_FIELD}", normalized(line)) or
                re.search(COLLAB, normalized(line)) and re.search(RIGHTS_ACTION, normalized(line)) or
                re.search(r"(?:^|/)(?:billing|polic(?:y|ies)|gacha|pricing|refund)(?:[/_.-]|$)", normalized(path))):
            policy.append(line)
    def cosmetic(path, line):
        part = normalized(line[1:]).strip()
        if not part or part in {"{", "}"}:
            return True
        if path.endswith((".css", ".scss")) and re.match(r"^(padding|margin|color|font-size|line-height|border)(?:[-:]|\s*:)", part):
            return True
        return bool(re.search(r"\b(?:typo|whitespace|refactor comment only)\b|오타\s*수정|^\#\s*refactor", part)
                    or ("/test" in ("/" + path) and re.fullmatch(r"assert\s+(margin|padding)\s*==\s*\d+", part)))
    return {"files_touched": files[:10], "policy_lines": policy[:10],
            "numeric_changes": [line for _, line in changes if re.search(r"\d", line)][:6],
            "cosmetic_only": bool(changes) and not policy and all(cosmetic(*change) for change in changes)}


QUERY_STOP = {"the","is","how","can","and","are","you","my","what","to","do","for","i","on","a","an",
              "방법","어떻게","있나요","해주세요","궁금합니다","대해서","어디서","어떤","알려주세요","です","ください"}


def search_terms(query, synonyms):
    tokens = re.findall(r"[a-z0-9]+|[가-힣]+|[一-龯]+|[ぁ-ゖ]+|[ァ-ヺー]+", normalized(query))
    result = []
    for token in tokens:
        if re.fullmatch("[가-힣]{3,}", token):
            token = re.sub(r"(에서는|에서|으로|에게|이랑|을|를|은|는|이|가|에|로|의)$", "", token)
        if len(token) < 2 or token in QUERY_STOP:
            continue
        for word in (token, *synonyms.get(token, [])):
            if word not in result:
                result.append(word)
        if len(result) >= 12:
            break
    return result[:12]


def search_docs(connection, stale_map, terms, query, service, lang, doc_type, drift_only, limit, allowed_types):
    filters, args = [], []
    for column, value in (("service",service),("lang",lang),("doc_type",doc_type)):
        if value:
            filters.append("d." + column + "=?")
            args.append(value)
    if allowed_types is not None:
        types = tuple(allowed_types)
        if not types:
            return []
        filters.append("d.doc_type IN (" + ",".join("?" for _ in types) + ")")
        args.extend(types)
    if drift_only:
        filters.append("d.drift_flags != '[]'")
    where = " AND ".join(filters) or "1=1"
    columns = "d.id,d.doc_type,d.service,d.lang,d.article_id,d.title,d.url,d.updated_at,d.drift_flags,d.is_stale,substr(d.body,1,180) AS snip"
    with closing(connection()) as db:
        if terms:
            expr = " OR ".join('"' + t.replace('"','""') + '"*' for t in terms)
            rows = db.execute(f"SELECT {columns} FROM docs_fts JOIN docs d ON d.id=docs_fts.rowid WHERE docs_fts MATCH ? AND {where} ORDER BY bm25(docs_fts,6,1,0,0,0),d.id LIMIT ?",
                              [expr, *args, limit]).fetchall()
            if not rows:
                # A CJK compound can occupy a single unicode61 token.
                fragments = " OR ".join("instr(lower(d.title),?)>0 OR instr(lower(d.body),?)>0" for _ in terms)
                weights = "+".join("(instr(lower(d.title),?)>0)" for _ in terms)
                rows = db.execute(f"SELECT {columns} FROM docs d WHERE {where} AND ({fragments}) ORDER BY ({weights}) DESC,d.id LIMIT ?",
                                  [*args, *(v for t in terms for v in (t,t)), *terms, limit]).fetchall()
        elif query.strip():
            return []
        else:
            rows = db.execute(f"SELECT {columns} FROM docs d WHERE {where} ORDER BY d.id LIMIT ?", [*args,limit]).fetchall()
    return [present_doc(row, stale_map) for row in rows]


def present_doc(row, stale_map):
    doc = dict(row)
    override = stale_map.get(doc["id"])
    doc["is_stale"] = int(bool(override["is_stale"] if override else doc.get("is_stale", 0)))
    doc["stale_reason"] = override["reason"] if override else ""
    doc["drift_flags"] = json.loads(doc.get("drift_flags") or "[]")
    return doc


# Reviewed claims bind the question, specific public source, and literal supporting passage.
# Updated or quarantined passages require human review even if their title still matches.
CLAIMS = [
    ("HelloKittySweetDays", "KO", "sweetdaysgl.zendesk.com", "16024185050265", r"sp\s*(?:뽑기\s*)?티켓", r"사용|어디|이용|쓰는|써요|차이",
     "[뽑기티켓] : 1장으로 해피백을 1회 이용 가능합니다\n[SP뽑기티켓] : 1장으로 해피백을 1회 이용 가능하며, 레어 이상의 아이템을 반드시 받을 수 있는 특별한 티켓입니다",
     "일반 뽑기 티켓과 SP 뽑기 티켓은 모두 한 장으로 해피백을 한 번 이용할 수 있습니다. SP 뽑기 티켓으로는 레어 이상 아이템을 받을 수 있습니다."),
    ("HelloKittySweetDays", "KO", "sweetdaysgl.zendesk.com", "16024185050265", r"^(?!.*sp\s*(?:뽑기\s*)?티켓).*뽑기\s*티켓", r"사용|어디|이용|쓰는|써요",
     "[뽑기티켓] : 1장으로 해피백을 1회 이용 가능합니다", "일반 뽑기 티켓은 한 장으로 해피백을 한 번 이용할 수 있습니다."),
    ("HelloKittySweetDays", "KO", "sweetdaysgl.zendesk.com", "11223137322137", r"선물.{0,12}보내|누구.{0,12}선물", r"친구|누구",
     "서로 팔로우를 하고있는 친구에게만 보낼수 있습니다.", "선물은 서로 팔로우하는 친구에게 보낼 수 있습니다. 아래 공식 안내에서 아이템별 선물 조건과 보내는 방법을 확인하세요."),
    ("LivlyIsland", "JA", "livly.zendesk.com", "57241003023897", r"木の実", r"収穫",
     "ツリーの持ち主が最初の収穫をすることで、フレンドも24時間のあいだ収穫が可能となります。", "ツリーの持ち主が最初に収穫すると、フレンドも24時間収穫できます。詳しい手順は公式ヘルプをご確認ください。"),
    ("Pokecolo", "JA", "pokecolo.cocone.co.jp", "212481046", r"機種変更|引き継ぎ", r"準備|方法|設定",
     "事前に「ポケコロ」アプリ内でアカウント設定をしていただくことで、別端末へデータを移行することができます。", "機種変更の前に、現在の端末の「ポケコロ」アプリでアカウント設定を行ってください。"),
    ("HelloKittySweetDays", "EN", "sweetdaysgl.zendesk.com", "900001183766", r"\bnickname\b|character name", r"\b(change|edit|rename|update)\b",
     "3) When cherry trees appear, tap the nickname text box.\n4) Enter your nickname\n5) Tap the [Confirm] button",
     "Open Menu → Profile and tap the arrow beside your nickname. Tap the nickname text box, enter the new name, then tap Confirm."),
]

# Each pair restates the same approved claim, with the evidence URL appended unchanged.
# Keys distinguish both ticket rules in the same article.
TONE_COPY = {
    ("16024185050265", True): (
        "일반 뽑기 티켓도 SP 뽑기 티켓도 한 장이면 해피백을 한 번 쓸 수 있어요. SP 뽑기 티켓을 쓰면 레어 이상 아이템을 받아요.",
        "일반 뽑기 티켓과 SP 뽑기 티켓은 각각 한 장으로 해피백을 한 번 이용하실 수 있습니다. SP 뽑기 티켓을 이용하시면 레어 이상 아이템을 받으실 수 있습니다."),
    ("16024185050265", False): (
        "일반 뽑기 티켓 한 장으로 해피백을 한 번 쓸 수 있어요.",
        "일반 뽑기 티켓은 한 장으로 해피백을 한 번 이용하실 수 있습니다."),
    ("11223137322137", False): (
        "서로 팔로우하는 친구에게 선물을 보낼 수 있어요. 아이템별 조건과 보내는 방법은 아래 공식 안내에서 확인해 주세요.",
        "서로 팔로우하는 친구에게 선물을 보내실 수 있습니다. 아이템별 선물 조건과 보내는 방법은 아래 공식 안내를 확인해 주시기 바랍니다."),
    ("57241003023897", False): (
        "ツリーの持ち主が最初に収穫すると、フレンドも24時間収穫できます。やり方は公式ヘルプを見てください。",
        "ツリーの持ち主が最初に収穫された後、フレンドも24時間収穫していただけます。詳しい手順は公式ヘルプをご覧ください。"),
    ("212481046", False): (
        "機種変更をする前に、今使っている端末の「ポケコロ」アプリでアカウント設定をしてください。",
        "機種変更の前に、現在お使いの端末の「ポケコロ」アプリにてアカウント設定をお願いいたします。"),
    ("900001183766", False): (
        "Open Menu, then Profile. Tap the arrow next to your nickname. Tap the nickname box, type your new name, then tap Confirm.",
        "Please open Menu, then Profile, and tap the arrow beside your nickname. Select the nickname text box, enter your new name, and tap Confirm."),
}


def reply_tones(result):
    """Offer only reviewed text for the exact claim recorded with this review."""
    docs = result.get("evidence", [])
    if result.get("decision") != "AUTO_DRAFT_READY" or result.get("copy_lock") or len(docs) != 1:
        return {}
    doc = docs[0]
    if doc.get("usage") != "verified_claim":
        return {}
    for svc, loc, tenant, aid, _, _, passage, standard in CLAIMS:
        url = doc.get("url") or ""
        if (doc.get("service"), doc.get("lang"), urlsplit(url).hostname, doc.get("article_id"), doc.get("snip")) != (
                svc, loc, tenant, aid, passage):
            continue
        if result.get("public_reply") != standard + "\n" + url:
            continue
        pair = TONE_COPY.get((aid, "[SP뽑기티켓]" in passage))
        if pair:
            return {"easy":pair[0] + "\n" + url, "standard":result["public_reply"], "polite":pair[1] + "\n" + url}
    return {}


EXTRA_CONDITIONS = r"환불|유료|기간|만료|반환|제한|가격|오류|실패|사라|보상|왜|언제|안\s*(돼|되)|できない|消え|失敗|有償|紛失|上限|返金|期限|料金|費用|\b(?:error|cannot|limit|cost|locked|fee)\b"

# Restrict green decisions to reviewed intents. An unrelated extra subject in an otherwise
# matching question cannot inherit the answer. New phrasing may need operator review.
QUERY_VOCABULARY = {
    "16024185050265": (r"일반|보통|뽑기|티켓|해피백|레어|아이템|sp|사용처|사용|이용|차이|쓰는|써요|얻|받|주는|등급"),
    "11223137322137": (r"서로|팔로우|친구|선물|아이템|보내|보낼|보내기|누구"),
    "57241003023897": (r"木の実|収穫|木|持ち主|フレンド|ツリー|手順"),
    "212481046": (r"iphone|android|ios|機種変更|引き継ぎ|引継ぎ|データ|事前|準備|アプリ|アカウント|設定|今の端末|現在の端末"),
    "900001183766": (r"\b(?:menu|profile|character|name|nickname|change|edit|rename|update|changing|editing)\b"),
}
QUESTION_WORDS = {
    "KO": r"안녕하세요|고객센터|알려\s*(?:주세요|줘요|줘)|설명해\s*주세요|확인|궁금(?:합니다|해요)|무엇|방법|법|어디(?:서|에서)?|어떻게|하(?:나요|는지|면|고|는|려면)|되(?:나요|는지)|해요|돼요|싶(?:어요|습니다)|할\s*수\s*있(?:나요|을까요)|인가요|이랑|하고|랑|에서|으로|에게만|에게|한테|에도|까지|을|를|은|는|에|로|이|가|도|과|와|의|서|요청|요",
    "JA": r"こんにちは|教えていただけますか|教えてください|教えて|知りたい|ください|どのように|どうやって|できますか|したい|する前|する|について|の前|事前|方法|手順|です|ます|から|か|に|の|を|は|で|が|と|へ|も",
    "EN": r"\b(?:how|where|can|could|may|i|we|you|do|does|is|the|a|an|my|our|in|on|from|at|to|for|of|and|please|tell|me|old|new|hello|thanks)\b",
}


def understood_request(text, lang, article):
    remainder = text
    for names in SERVICE_NAMES.values():
        for name in names:
            remainder = remainder.replace(name, " ")
    # Remove known terms one at a time without joining formerly separate tokens.
    remainder = re.sub(QUERY_VOCABULARY[article], " ", remainder)
    remainder = re.sub(QUESTION_WORDS[lang], " ", remainder)
    return not re.search(r"[^\W_]", remainder, flags=re.UNICODE)


def document(db, service, lang, article, kind, stale_map):
    # Include tenant in validation below: different Zendesk accounts may use similar titles.
    rows = db.execute("SELECT * FROM docs WHERE service=? AND lang=? AND article_id=? AND doc_type=?",
                      (service, lang, article, kind)).fetchall()
    if len(rows) != 1:
        return None
    doc = present_doc(rows[0], stale_map)
    return doc if doc["body"].strip() and not doc["is_stale"] and doc.get("has_body", 1) else None


def verified_claim(db, scope, lang, text, stale):
    if re.search(EXTRA_CONDITIONS, text):
        return None, ""
    for svc, loc, tenant, aid, topic, intent, passage, answer in CLAIMS:
        if (scope,lang) != (svc,loc) or not re.search(topic, text) or not re.search(intent, text):
            continue
        if not understood_request(text, lang, aid):
            continue
        doc = document(db, svc, loc, aid, "faq", stale)
        if not doc or urlsplit(doc["url"] or "").hostname != tenant or passage not in doc["body"]:
            continue
        doc.pop("body")
        doc.update(snip=passage, usage="verified_claim")
        return doc, answer + "\n" + doc["url"]
    return None, ""


def comparison(values, expected, field):
    missing = [locale for locale in expected if locale not in values]
    different = len(set(values.values())) > 1
    status = "observed_difference" if different else "unverified" if missing or len(values) < 2 else "same_value"
    return {"state": status, "field": field, "values": values, "missing_locales": missing}


def exchange_comparison(db, stale):
    patterns = {"KO": r"해피백[^\n]{0,65}출시일[^\n]{0,22}?\((\d+)일",
                "EN": r"(\d+)\s+days after the release date of \[?happy bag",
                "ZH-TW": r"禮包上架(\d+)天"}
    values = {}
    for loc, pattern in patterns.items():
        doc = document(db, "HelloKittySweetDays", loc, "900001188863", "faq", stale)
        if doc and urlsplit(doc["url"] or "").hostname == "sweetdaysgl.zendesk.com":
            matches = set(re.findall(pattern, normalized(doc["body"])))
            if len(matches) == 1:
                values[loc] = int(matches.pop())
    result = comparison(values, list(patterns), "happy_bag.exchange_wait_days")
    result.update(tenant="sweetdaysgl.zendesk.com", article_id="900001188863")
    return result


TEMPLATES = {"REGIONAL_LAW": "TPL-REFUND-01", "MINOR_DISPUTE": "TPL-REFUND-01",
             "IP_LICENSE": "TPL-IP-03", "UNCONFIRMED_POLICY": "TPL-GACHA-02",
             "VIP_ESCALATION": "TPL-TRANSFER-04", "ACCOUNT_REVIEW": "TPL-TRANSFER-04"}


def template_for(db, code, scope, lang, stale):
    aid = TEMPLATES.get(code)
    doc = document(db, scope, lang, aid, "offline_template", stale) if aid else None
    return {k:doc[k] for k in ("id","article_id","title","lang","doc_type")} if doc else None


def evaluate(text, service, lang, input_type, user, include_evidence, tier, age, connection, stale_supplier):
    low = normalized(text)
    names = mentioned_services(low)
    scope_conflict = len(names) > 1 or bool(service and names and service not in names)
    if not service and len(names) == 1:
        service = names[0]
    lang = (lang or "").upper()
    if not lang:
        if re.search("[가-힣]", low): lang = "KO"
        elif re.search("[ぁ-ゖァ-ヺ]", low): lang = "JA"
        elif re.search(r"\b(the|my|how|what|why|please)\b", low): lang = "EN"
    diff = diff_details(text) if input_type == "pr_diff" else None
    match_text = normalized("\n".join(diff["policy_lines"])) if diff and diff["policy_lines"] else low
    minor = not diff and minor_payment(match_text, age == "minor" or user["age_verified"] == "minor")
    risky = []
    if minor:
        risky.append("MINOR_DISPUTE")
    for code, rule in (("PRIVACY_REQUEST", PRIVACY), ("REGIONAL_LAW", PAYMENT), ("IP_LICENSE", LICENSE), ("UNCONFIRMED_POLICY", UNCONFIRMED)):
        if re.search(rule, match_text) or (code == "IP_LICENSE" and re.search(COLLAB, match_text) and re.search(RIGHTS_ACTION, match_text)):
            risky.append(code)
    if diff and diff["policy_lines"] and not risky:
        risky.append("UNCONFIRMED_POLICY")
    vip_review = ((tier or user["tier"]) == "vip" and re.search(ANGRY,low) and
                  re.search(CURRENCY + "|" + ACCOUNT, low) and (user["past_refund_cnt"] or 0) > 0)
    drift = {"state":"not_applicable", "field":"", "values":{}, "missing_locales":[]}
    evidence, answer, template = [], "", None
    if "UNCONFIRMED_POLICY" in risky:
        locales = ["JA", "EN", "ES"] if re.search(r"spanish|스페인|スペイン|\bes\b", low) else list(dict.fromkeys(["JA", lang or "EN"]))
        drift = comparison({}, locales, "banner_or_rate.approved_version")
    silent = diff and diff["cosmetic_only"] and not risky
    if include_evidence and not silent and not scope_conflict and service and lang:
        stale = stale_supplier()
        with closing(connection()) as db:
            doc, answer = verified_claim(db, service, lang, low, stale)
            if doc:
                evidence = [doc]
            if service == "HelloKittySweetDays" and re.search(r"해피백|happy bag|快樂包", low) and re.search(r"교환|exchange|交換", low):
                drift = exchange_comparison(db, stale)
                if drift["state"] != "same_value" and "UNCONFIRMED_POLICY" not in risky:
                    risky.append("UNCONFIRMED_POLICY")
            template = template_for(db, risky[0] if risky else "VIP_ESCALATION" if vip_review else "ACCOUNT_REVIEW" if re.search(ACCOUNT,low) else "", service, lang, stale)
    if silent:
        decision, code, dri = "SILENT_NOOP", "NONE", None
    elif risky:
        code = risky[0]
        decision = "ABSTAIN_LOCKED"
        dri = DRI_ROUTING["REGIONAL_LAW" if code in {"MINOR_DISPUTE","PRIVACY_REQUEST"} else code]
        if code == "PRIVACY_REQUEST":
            dri = owner("REGIONAL_LAW", "지역 법무·개인정보 담당")
    elif vip_review:
        decision, code, dri = "HUMAN_REVIEW_DRAFT", "VIP_ESCALATION", DRI_ROUTING["SENIOR_CX"]
    elif evidence and not diff:
        decision, code, dri = "AUTO_DRAFT_READY", "NONE", DRI_ROUTING["CX_REVIEW"]
    elif (diff or re.search(ACCOUNT, low) or re.search(GAME_REVIEW, low) or
          any(re.search(topic, low) and re.search(intent, low) and understood_request(low, loc, aid)
              for _, loc, _, aid, topic, intent, _, _ in CLAIMS)):
        code = "PR_REVIEW" if diff else "ACCOUNT_REVIEW" if re.search(ACCOUNT,low) else "EVIDENCE_MISSING"
        decision, dri = "HUMAN_REVIEW_DRAFT", DRI_ROUTING["CX_REVIEW"]
    else:
        decision, code, dri = "NO_EVIDENCE", "NO_EVIDENCE", None
    locked = decision != "AUTO_DRAFT_READY"
    ack = INTERIM.get((code,lang), ACK.get(lang, ACK["EN"]))
    reason = REASONS.get(code, "")
    if scope_conflict:
        reason += " 문의에 언급된 게임과 적용 대상을 하나로 특정할 수 없습니다."
    if code == "UNCONFIRMED_POLICY" and drift["state"] == "unverified":
        reason += " 비교 가능한 승인본·언어별 값이 없어 실제 시차는 미확정입니다."
    if code == "UNCONFIRMED_POLICY" and drift["state"] == "observed_difference":
        reason += " 같은 항목의 공개 문구에서 값 차이를 관찰했습니다. 지역별 승인 정책과 적용 시각을 확인하세요."
    if decision in ("SILENT_NOOP", "NO_EVIDENCE"):
        public = ""
    elif locked:
        public = ack
    else:
        public = answer
    labels = {"AUTO_DRAFT_READY":"근거 있는 초안 · 상담원 검토", "HUMAN_REVIEW_DRAFT":"담당자 확인",
              "ABSTAIN_LOCKED":"정책 답변 잠금", "SILENT_NOOP":"비정책 변경 · 알림 생략",
              "NO_EVIDENCE":"일치 근거 없음"}
    return {"decision": decision, "decision_label":labels[decision], "risk_code":code, "owner":dri,
            "triggered_rules":[{"code":r,"label":r,"severity":"HIGH","reason":REASONS[r]} for r in risky],
            "copy_lock":locked, "minor_override":bool(minor and user["age_verified"] == "adult"),
            "user_ctx":user, "detected_service":service, "detected_lang":lang, "diff_info":diff,
            "evidence":evidence if decision == "AUTO_DRAFT_READY" else [], "template":template, "drift":drift,
            "red_warning":reason, "public_reply":public, "interim_reply":ack if locked and not silent and decision!="NO_EVIDENCE" else "",
            "internal_note":reason or ("비정책 변경 기록" if silent else "공식 FAQ 발췌와 답변 적용 범위를 확인하세요."),
            "escalation":(f"{dri['dri']} · 확인 요청 초안\n{reason}" if dri and locked else ""),
            "action_mode":"local_review"}
