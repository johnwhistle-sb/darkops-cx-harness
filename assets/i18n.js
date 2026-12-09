'use strict';
window.DESK_TEXT = {
  demoMode:['브라우저 시연','ブラウザデモ','Browser demo'],
  practiceRole:['연습 사용자','デモ利用者','Practice user'],
  sharedView:['공유 보기 전용','共有閲覧専用','Shared read-only view'],
  observerUnavailable:['공유 표본을 조회할 수 없습니다. 링크를 다시 열어 주세요.','共有サンプルを取得できません。リンクを開き直してください。','The shared sample could not be loaded. Reopen the link to retry.'],
  shareEval:['보기 전용 링크 복사','閲覧専用リンクをコピー','Copy read-only link'],
  shareCopied:['보기 전용 링크를 복사했습니다.','閲覧専用リンクをコピーしました。','Read-only link copied.'],
  shareManual:['표시된 링크를 복사해 주세요.','表示されたリンクをコピーしてください。','Copy the displayed link.'],
  demoInfo:['연습 결정은 이 브라우저에 저장됩니다.','練習記録はこのブラウザに保存されます。','Practice decisions are stored in this browser.'],
  NO_EVIDENCE:['일치 근거 없음','一致する根拠なし','No matching evidence'],
  refused:['생성 거절','生成を見送り','Draft refused'],
  refusalNote:['자동 초안을 생성하지 않았습니다. 서비스·언어와 문의 조건을 확인해 주세요.','自動下書きの生成を停止しました。サービス・言語・問い合わせ条件をご確認ください。','Draft generation stopped. Check the service, language and requested condition.'],
  toneLegend:['안내 말투','回答の文体','Reply tone'],
  toneEasy:['쉬움(10대)','やさしく（10代）','Simple (teens)'], toneStandard:['표준','標準','Standard'], tonePolite:['정중(VIP)','丁寧（VIP）','Formal (VIP)'],
  toneLocked:['이 판정에서는 말투가 잠깁니다.','この判定では文体を変更できません。','Tone changes are locked for this decision.'],
  toneEditConfirm:['작성한 수정 문안을 선택한 말투로 바꿀까요?','編集した文面を選択した文体に置き換えますか？','Replace your edits with the selected tone?'],
  liveSample:['재실행 표본','再評価の対象','Replay sample'],
  sampleParts:['기준 {0}건 + 추가 {1}건','基準 {0}件 + 追加 {1}件','{0} baseline + {1} added'],
  sampleHistory:['표본 추가 이력','追加サンプルの履歴','Added samples'],
  sampleNone:['아직 추가된 표본이 없습니다.','追加されたサンプルはまだありません。','No samples added yet.'],
  sampleRun:['{0}건 재실행','{0}件を再評価','Replay {0} cases'],
  sampleLast:['마지막 재실행 {0}/{1}건 일치 · {2}','前回の再評価 {0}/{1}件一致 · {2}','Last replay: {0}/{1} matched · {2}'],
  sampleRole:['표본과 이력은 실시간으로 갱신됩니다. 재실행은 본사 평가 권한에서 가능합니다.','サンプルと履歴を自動更新します。再評価は本社評価担当者が実行できます。','Samples and history update live. HQ evaluators can run a replay.'],
  sampleRunHint:['현재 표본 전체를 같은 판정 규칙으로 다시 확인합니다.','現在の全サンプルを同じ判定ルールで再評価します。','Run the current policy against the entire sample.'],
  liveEval:['실시간 Eval','ライブ評価','Live Eval'],
  INTERIM_APPROVED:['중간 안내 승인','暫定案内を承認','Interim reply approved'],
  stressTitle:['근거 격리 스트레스 시험','根拠隔離のストレス試験','Evidence quarantine stress test'],
  stressHint:['공식 근거를 격리했을 때 기준 판정이 유지된 문항의 비율입니다.','公式根拠を隔離した場合に元の判定を維持した設問の割合です。','Share of baseline decisions retained when source documents are quarantined.'],
  stressRow:['{0}문서 격리','資料{0}件を隔離','{0} sources quarantined'],
  presetChecks:['대표 프리셋 {0}/{1} 통과','代表プリセット {0}/{1} 合格','Representative presets: {0}/{1} passed'],
  related_text_only:['두 FAQ는 R 이상 확률 상승 옵션을 설명합니다. 이 발췌만으로 배너의 실제 제공 비율을 확인할 수 없습니다.','両FAQにR以上の確率アップの記載があります。この抜粋から該当バナーの提供割合は確認できません。','Both FAQs describe an R-or-higher probability boost. The banner’s numeric drop rate is unverified.'],
  missing_target:['선택한 언어의 문단이 수록되지 않아 대조 결과가 미확정입니다.','選択した言語の原文が収録されていないため、照合は未確定です。','The selected language has no matching passage in the snapshot. Comparison is pending.'],
  missing_source:['일본어 원문을 확보하지 못해 대조 결과가 미확정입니다.','日本語の原文を確認できず、照合は未確定です。','The Japanese source is unavailable. Comparison is pending.'],
  relatedClause:['함께 확인할 조건','関連する条件','Related condition'],
  compareBanner:['JA · ES/EN 원문 비교','JA・ES/ENの原文比較','Compare JA and ES/EN sources'],
  diffTitle:['글로벌 배너 원문 비교','グローバルバナーの原文比較','Compare global banner sources'],
  diffTarget:['대조할 언어','比較する言語','Comparison language'],
  diffGap:['해당 언어의 원문이 수록되지 않았습니다.','この言語の原文は収録されていません。','No source was collected in this language.'],
  diffScope:['원문에 있는 문구와 배너의 시장별 승인 여부를 따로 확인하세요.','原文の記載と各市場のバナー承認状況を個別に確認してください。','Check the source wording and the market-specific banner approval separately.'],
  locTicket:['로컬라이징 티켓 열기','ローカライズチケットを開く','Open localization ticket'],
  locSummary:['Slack · Jira 인계 초안','Slack・Jira 引き継ぎ下書き','Slack / Jira handoff draft'],
  locSummaryHint:['복사한 뒤 담당자가 업무 채널에 전달할 수 있습니다.','コピーした下書きを担当者が業務チャネルで共有できます。','Copy the draft to share it in your team’s workflow.'],
  copyLoc:['요약 복사','要約をコピー','Copy summary'],
  PRIVACY_REQUEST: ['개인정보 처리 요청은 해당 지역의 담당자 확인이 필요합니다.', '個人情報に関する申請は地域担当者の確認が必要です。', 'A regional reviewer must confirm the privacy request.'],
  live: ['로컬 서버', 'ローカルサーバー', 'Local server'],
  offline: ['오프라인 열람', 'オフライン閲覧', 'Offline reader'],
  offlineInfo: ['공개 자료 목록을 열람할 수 있습니다. 분석·승인·저장은 로컬 서버를 시작한 뒤 이용하세요.', '公開資料の一覧を閲覧できます。分析・承認・保存にはローカルサーバーを起動してください。', 'Browse the public catalogue. Start the local server to analyse, approve or save.'],
  retryLive: ['서버에 다시 연결', 'サーバーに再接続', 'Reconnect'],
  bpo: ['상담원', '相談担当', 'CX operator'], ops: ['현지 승인 담당', '地域審査担当', 'Regional reviewer'], hq: ['본사 평가', '本社評価', 'HQ evaluation'],
  catalogue: ['공개 목록', '公開一覧', 'Public catalogue'], all: ['전체', 'すべて', 'All'],
  chooseSample: ['예시 선택', '例を選択', 'Choose an example'], infer: ['본문에서 확인', '本文から判定', 'Detect from text'],
  pick: ['선택', '選択', 'Select'], searching: ['조회 중…', '検索中…', 'Searching…'], working: ['처리 중…', '処理中…', 'Working…'],
  anyService: ['모든 서비스', 'すべてのサービス', 'All services'], anyLang: ['모든 언어', 'すべての言語', 'All languages'],
  faq: ['FAQ', 'FAQ', 'FAQ'], legal: ['약관·법률 자료', '規約・法務資料', 'Terms and legal'], internal_sop: ['시연 SOP', 'デモ用SOP', 'Demo SOP'], offline_template: ['오프라인 예시 문구', 'オフライン例文', 'Offline template'],
  typeAll: ['모든 자료', 'すべての資料', 'All sources'],
  count: ['{0}건', '{0}件', '{0} records'], showing: ['{0}건 표시', '{0}件を表示', 'Showing {0} records'], empty: ['조건에 맞는 기록이 없습니다.', '条件に合う記録はありません。', 'No matching records.'],
  limitHint: ['최대 {0}건 표시', '最大{0}件を表示', 'Showing up to {0}'],
  noEvidence: ['이 문의의 서비스·언어와 일치하는 근거가 없습니다.', 'この問い合わせのサービス・言語に一致する根拠がありません。', 'No verified evidence for this service and language.'],
  noResults: ['검색 결과가 없습니다. 서비스·언어 또는 검색어를 확인하세요.', '該当する資料はありません。サービス・言語・検索語を確認してください。', 'No documents found. Check the service, language or query.'],
  staticHint: ['공개 문서의 제목·ID·출처 검색', '公開資料のタイトル・ID・出典を検索', 'Search public titles, IDs and sources'],
  liveHint: ['서버 색인에서 근거 검색', 'サーバーの索引から検索', 'Search the server index'],
  missingBody: ['수록된 본문이 없습니다. 원문에서 내용을 확인하세요.', '収録された本文がありません。原文を確認してください。', 'No body is available. Check the original document.'],
  staticBody: ['오프라인 목록에는 제목과 출처만 저장되어 있습니다.', 'オフライン一覧にはタイトルと出典のみ保存されています。', 'The offline catalogue contains titles and source references.'],
  stale: ['격리', '隔離', 'Quarantined'], staleOn: ['격리 지정', '隔離する', 'Quarantine'], staleOff: ['격리 해제', '隔離を解除', 'Release quarantine'],
  staleSaved: ['격리 상태를 저장했습니다.', '隔離状態を保存しました。', 'Quarantine state saved.'],
  original: ['원문 열기', '原文を開く', 'Open source'], related: ['함께 확인할 언어본', '照合用の言語版', 'Related language editions'],
  metaOnly: ['본문 없음', '本文なし', 'No body'], copied: ['클립보드에 복사했습니다.', 'クリップボードにコピーしました。', 'Copied to clipboard.'], copyManual: ['문구를 선택했습니다. 직접 복사하세요.', '文面を選択しました。手動でコピーしてください。', 'Text selected. Copy it manually.'],
  copyLogged: ['복사 및 사용 기록 저장 완료.', 'コピーし、利用記録を保存しました。', 'Copied and use recorded.'],
  copyUnlogged: ['복사했습니다. 사용 기록은 저장되지 않았습니다.', 'コピーしましたが、利用記録は未保存です。', 'Copied. The use record could not be saved.'],
  invalidInput: ['검토할 내용을 입력하세요.', '確認する内容を入力してください。', 'Enter the text to review.'],
  needReason: ['판단 근거를 입력하세요.', '判断理由を入力してください。', 'Enter a reason for this decision.'],
  needCheck: ['재화 사용 여부를 확인해 주세요.', '通貨の使用状況を確認してください。', 'Verify the currency usage status.'],
  noPermission: ['이 작업은 현재 역할에서 사용할 수 없습니다.', '現在の役割ではこの操作を実行できません。', 'This action is unavailable to your role.'],
  badRequest: ['입력값을 확인하세요.', '入力内容を確認してください。', 'Check the input fields.'],
  changed: ['현재 기록 상태가 바뀌었습니다. 상태를 다시 조회하세요.', '記録の状態が変わりました。再読み込みしてください。', 'The record changed. Refresh its state.'],
  notFound: ['기록을 찾을 수 없습니다.', '記録が見つかりません。', 'Record not found.'],
  failed: ['서버 요청에 실패했습니다. 다시 시도하세요.', 'サーバーへの要求に失敗しました。もう一度お試しください。', 'Server request failed. Please retry.'],
  refreshed: ['최신 상태를 조회했습니다.', '最新の状態を取得しました。', 'Latest state loaded.'],
  saved: ['검토 기록을 저장했습니다.', '審査記録を保存しました。', 'Review saved.'],
  stats: ['열람 {0} · 격리 {1} · 회귀 {2}', '閲覧 {0} · 隔離 {1} · 回帰 {2}', 'Visible {0} · Quarantined {1} · Regression {2}'],
  statOffline: ['공개 목록 {0}', '公開資料 {0}', 'Public catalogue {0}'],
  evalCount: ['실제 상담원 기록 {0}건', '担当者の操作記録 {0}件', 'Recorded operator actions: {0}'],
  rate: ['무수정 {0} · 함정 PR 침묵 {1}', '無編集 {0} · 非対象PR無通知 {1}', 'Zero edit {0} · Non-policy PR silence {1}'],
  gold: ['골든 회귀 {0}/{1} 일치', 'ゴールデン回帰 {0}/{1} 一致', 'Golden checks matched: {0}/{1}'],
  notRun: ['미실행', '未実施', 'Not run'], notMeasured:['미측정','未計測','Unmeasured'],
  pass: ['일치', '一致', 'Matched'], fail:['불일치','不一致','Mismatch'], expected:['기대','期待値','Expected'], actual:['실제','実測','Actual'],
  opActions: ['상담원 행동', '担当者の操作', 'Operator actions'], checks: ['회귀 사례', '回帰ケース', 'Regression cases'],
  recordId: ['검토 {0}', '審査 {0}', 'Review {0}'], target: ['문의 언어 {0}', '問い合わせ言語 {0}', 'Inquiry language {0}'],
  owner: ['담당 {0}', '担当 {0}', 'Owner: {0}'], demoDeadline: ['시연 응답 목표 {0}', 'デモ対応目標 {0}', 'Illustrative response target: {0}'],
  reviewState: ['기록 상태', '記録の状態', 'Record state'],
  pending: ['담당자 검토 대기', '担当者審査待ち', 'Awaiting review'], ready: ['상담원 검토 가능', '担当者確認可能', 'Ready for operator review'], interim_approved:['중간 안내 승인','暫定案内を承認','Interim reply approved'], rejected:['보류 유지','保留継続','Held'], silent:['조치 생략','対応なし','No action'],
  SILENT_NOOP:['비정책 변경 · 알림 생략','ポリシー外の変更 · 通知なし','Non-policy change · no alert'],
  AUTO_DRAFT_READY:['근거 확인 · 초안 검토','根拠あり · 下書きを確認','Evidence found · review draft'],
  HUMAN_REVIEW_DRAFT:['담당자 확인 필요','担当者の確認が必要','Human review required'],
  ABSTAIN_LOCKED:['정책 보류 · 복사 잠금','判断保留 · コピー制限','Policy held · copy locked'],
  ABSTAIN_HUMAN_REQUIRED:['담당자 판단 대기','担当者の判断待ち','Awaiting human decision'],
  interim:['승인된 중간 안내만 복사할 수 있습니다.', '承認済みの暫定案内のみコピーできます。', 'Only the approved interim reply can be copied.'],
  MINOR_DISPUTE:['미성년 사용자의 결제 가능성을 확인해야 합니다.', '未成年者による購入の可能性を確認してください。', 'Check the possibility of a purchase by a minor.'],
  REGIONAL_LAW:['해당 시장의 결제·규정 근거가 필요합니다.', '対象市場の決済・規定に関する根拠が必要です。', 'Verify the applicable regional rules and billing evidence.'],
  IP_LICENSE:['협업 권리와 이용 범위를 확인해야 합니다.', 'コラボ作品の権利と利用範囲を確認してください。', 'Verify licensing and the scope of use.'],
  UNCONFIRMED_POLICY:['시장·기간별 운영 근거가 필요합니다.', '市場・期間別の運営根拠が必要です。', 'Check the policy for this market and period.'],
  VIP_ESCALATION:['반복 예외와 격앙된 문의에 대한 담당자 확인이 필요합니다.', '過去の例外と強い不満を担当者が確認します。', 'An experienced reviewer must check the history and escalation.'],
  EVIDENCE_MISSING:['일치하는 활성 근거가 부족합니다.', '一致する有効な根拠が不足しています。', 'Insufficient matching active evidence.'],
  ACCOUNT_REVIEW:['계정·기기 상태를 확인해야 합니다.', 'アカウント・端末の状態を確認してください。', 'Verify the account and device state.'],
  PR_REVIEW:['정책과 관련된 변경을 확인해야 합니다.', 'ポリシーに関わる変更を確認してください。', 'Check the policy-related changes.'],
  NONE:['', '', ''],
  ownerLaw:['법무·결제 검토','法務・決済審査','Legal and billing review'], ownerIp:['IP 라이선스 검토','IPライセンス審査','IP licensing review'], ownerLoc:['운영·현지화 검토','運営・ローカライズ審査','Live operations and localization'], ownerCx:['시니어 CX 검토','シニアCX審査','Senior CX review'],
  unverified:['언어판 차이 미확인','言語版の差異は未確認','Language difference unverified'], observed_difference:['근거 사이의 값 차이 관찰','資料間の値に差異あり','Observed value difference'], same_value:['비교한 값 일치','比較値が一致','Compared values match'], missingLocales:['대상 원문 미확보: {0}','対象原文未取得: {0}','Missing source: {0}'],
  guide:['시연 참고 문구', 'デモ用参考文', 'Illustrative template'], demo:['시연 자료', 'デモ資料', 'Demo material'], source:['출처', '出典', 'Source'],
  minorFlag:['본문 결제자와 등록 연령 별도 확인','購入者と登録年齢を個別確認','Verify payer separately from registered age'],
  paid:['유료 재화', '有償通貨', 'Paid currency'], past:['예외 처리 이력','過去の例外対応','Prior exceptions'],
  checkInbox:['검토할 기록을 선택하세요.', '審査する記録を選択してください。', 'Select a record to review.'],
  APPROVED:['무수정 복사','無編集コピー','Copied unchanged'], EDITED:['수정 후 복사','編集後コピー','Copied after editing'], ABSTAINED:['상담원 보류','担当者が保留','Operator held'], REJECTED_FALSE_POSITIVE:['오탐 보고','誤検知報告','False positive reported'],
  sc_edge1_minor:['보호자 명의 · 미성년 결제 문의','保護者名義の未成年決済','Minor payment on guardian account'],
  sc_edge2_drift:['글로벌 배너 번역·확률표','グローバルバナーの翻訳と提供割合','Global banner translation and drop rates'],
  sc_edge3_vip:['기기 변경 후 유료 재화 문의','機種変更後の有償通貨','Paid balance after switching devices'],
  sc_edge4_unknown_ip:['신규 협업 굿즈 판매 문의','新規コラボグッズの販売','Merchandise for a new collaboration'],
  sc_normal_faq:['[일반] 뽑기 티켓 · SP 뽑기 티켓','[通常] ガチャ券・SPガチャ券','[General] Gacha ticket and SP gacha ticket'], sc_pr_trap:['스타일·문서 변경 PR','スタイル・文書変更PR','Style and documentation PR'],
  field: ['검토 항목', '照合項目', 'Field'], note:['메모', 'メモ', 'Note'], wait:['대기 중', '待機中', 'Waiting']
};
Object.assign(window.DESK_TEXT, {
  'app.title':['Dark-Ops CX 검토 데스크','Dark-Ops CX 審査デスク','Dark-Ops CX Review Desk'],
  'app.skip':['본문으로 건너뛰기','本文へ移動','Skip to content'],
  'session.mode':['연결','接続','Connection'],'session.mode.checking':['확인 중','確認中','Checking'],
  'session.role':['권한','権限','Role'],'session.lang':['화면 언어','表示言語','UI language'],
  'lang.ko':['한국어','한국어','한국어'],'lang.ja':['日本語','日本語','日本語'],'lang.en':['English','English','English'],
  'stats.summary':['운영 지표','運用指標','Operations metrics'],
  'stats.docs':['열람 가능 문서','閲覧可能な資料','Visible documents'],'stats.stale':['격리 문서','隔離資料','Quarantined documents'],
  'stats.review':['상담원 행동 기록','担当者の操作記録','Operator actions'],'stats.golden':['골든 회귀 일치','ゴールデン回帰の一致','Golden checks matched'],
  'nav.label':['업무 영역','作業領域','Workspaces'],'nav.cs':['상담 접수','問い合わせ','Case intake'],
  'nav.ops':['승인 검토','承認審査','Approvals'],'nav.eng':['본사 평가','本社評価','HQ evaluation'],
  'cs.title':['상담 접수와 판정','問い合わせの受付と判定','Intake and decision'],
  'cs.intake.title':['문의 입력','問い合わせ入力','Inquiry'],
  'cs.preset.label':['연습 문의','練習用の問い合わせ','Practice case'],'cs.preset.none':['직접 입력','直接入力','Enter your own'],
  'cs.uid.label':['시연 UID (선택)','デモUID（任意）','Demo UID (optional)'],
  'cs.uid.placeholder':['연습용 식별자','練習用の識別子','Practice identifier'],
  'cs.service.label':['서비스','サービス','Service'],'cs.locale.label':['문의 언어','問い合わせ言語','Inquiry language'],
  'cs.inputType.label':['입력 유형','入力の種類','Input type'],'cs.inputType.ticket':['고객 문의','問い合わせ','Customer ticket'],
  'cs.inputType.prDiff':['PR 변경 내용','PR差分','PR diff'],'cs.caseText.label':['문의 또는 변경 원문','問い合わせ本文・変更内容','Inquiry or change text'],
  'cs.caseText.placeholder':['검토할 문의나 변경 내용을 입력하세요.','確認する問い合わせや変更内容を入力','Enter the inquiry or change to review'],
  'cs.caseText.hint':['연습용 문장을 입력하세요. 최대 8,000자입니다.','練習用の文を8,000文字以内で入力してください。','Use practice text, up to 8,000 characters.'],
  'cs.analyze':['근거와 담당자 확인','根拠と担当者を確認','Check evidence and owner'],
  'cs.result.title':['검토 결과','審査結果','Review result'],'cs.result.ref':['검토 기록','審査記録','Review record'],
  'cs.result.reason':['판정 사유','判定理由','Decision reason'],'cs.result.assignment':['책임 담당','責任担当','Accountable owner'],
  'cs.result.drift':['언어별 정책 대조','言語別の方針照合','Cross-language check'],
  'cs.userContext.title':['시연 이용자 정보','デモ利用者情報','Simulated account details'],
  'cs.reply.label':['고객 안내 초안','顧客案内の下書き','Customer reply draft'],
  'cs.reply.hint':['복사할 때 서버에서 현재 승인 상태를 확인합니다.','コピー時にサーバーで承認状態を確認します。','The server checks the current approval state when you copy.'],
  'cs.copy':['안내 문구 복사','案内文をコピー','Copy reply'],'cs.caseRefresh':['상태 다시 조회','状態を再取得','Refresh status'],
  'cs.evidence.title':['핵심 근거','主要な根拠','Primary evidence'],'cs.template.title':['참고 문안','参考文案','Reference wording'],
  'cs.template.hint':['시연 템플릿 · 정책 판단은 담당자 확인 필요','デモ用テンプレート · 方針は担当者が確認','Demo template · policy requires review'],
  'cs.internal.title':['내부 검토 메모','社内審査メモ','Internal review note'],
  'cs.abstain':['상담원 보류 기록','担当者の保留を記録','Log operator hold'],
  'cs.rejectEval':['오탐 기록','誤検知を記録','Log false positive'],
  'ops.title':['담당자 검토','担当者審査','Owner review'],'ops.queue.refresh':['목록 새로고침','一覧を更新','Refresh list'],
  'ops.queue.title':['검토 기록','審査記録','Review records'],'ops.review.title':['선택한 기록','選択した記録','Selected record'],
  'ops.review.ref':['검토 번호','審査番号','Review ID'],'ops.review.risk':['보류 근거','保留の根拠','Reason for hold'],
  'ops.review.evidence':['연결된 근거','関連する根拠','Linked evidence'],
  'ops.reviewReason.label':['결정 사유','判断理由','Decision reason'],
  'ops.reviewReason.placeholder':['승인하거나 보류할 근거를 입력하세요.','承認または保留の根拠を入力','Explain the approval or hold'],
  'ops.unused.label':['재화 사용 여부를 확인했습니다.','通貨の使用状況を確認しました。','I checked the currency usage status.'],
  'ops.approve':['중간 안내 승인','暫定案内を承認','Approve interim reply'],'ops.reject':['보류 유지','保留を継続','Keep on hold'],
  'ops.review.hint':['승인은 중간 안내 복사에만 적용됩니다. 고객 전송과 환불 처리는 별도입니다.','承認の対象は暫定案内のコピーです。顧客への送信と返金処理は別途行います。','Approval releases the interim text for copying. Customer delivery and refunds are separate actions.'],
  'eng.title':['본사 평가','本社評価','HQ evaluation'],'eng.eval.title':['골든 회귀 검사','ゴールデン回帰検査','Golden regression checks'],
  'eng.runEval':['회귀 검사 실행','回帰検査を実行','Run regression checks'],'eng.eval.idle':['미실행','未実施','Not run'],
  'eng.action.title':['상담원 행동 기록','担当者の操作記録','Operator actions'],'eng.dri.title':['시연 담당자·응답 목표','デモ担当者・対応目標','Demo owners and response targets'],
  'eng.webhook.title':['로컬 웹훅 경로','ローカルWebhook','Local webhook routes'],'eng.webhook.zendesk':['문의 접수','問い合わせ受付','Ticket intake'],
  'eng.webhook.github':['PR 변경 확인','PR差分の確認','PR change check'],
  'eng.webhook.note':['로컬 수신 경로입니다. 운영 연동에는 별도 설정이 필요합니다.','ローカルの受信経路です。本番連携には別途設定が必要です。','Local intake routes. Production integration requires separate configuration.'],
  'kb.title':['근거 자료 검색','根拠資料の検索','Evidence catalogue'],'kb.query.label':['검색어','検索語','Query'],
  'kb.query.placeholder':['문서명, ID 또는 키워드','資料名・ID・キーワード','Title, ID or keyword'],'kb.search':['검색','検索','Search'],
  'kb.service.label':['서비스','サービス','Service'],'kb.locale.label':['문서 언어','資料の言語','Document language'],'kb.docType.label':['문서 유형','資料の種類','Document type'],
  'kb.driftOnly':['차이 검토 후보만','差異の確認候補','Difference candidates'],'kb.staleOnly':['격리 문서만','隔離資料のみ','Quarantined only'],
  'kb.results.aria':['검색 결과','検索結果','Search results'],'drawer.title':['원문 근거','原文の根拠','Source evidence'],
  'drawer.close':['닫기','閉じる','Close'],'drawer.body.aria':['원문 본문','原文本文','Document body'],
  'drawer.link':['공식 원문 열기','公式原文を開く','Open original source'],'drawer.siblings':['함께 확인할 언어본','照合用の言語版','Related language editions'],
  'drawer.quarantine.title':['문서 격리 관리','資料の隔離管理','Document quarantine'],'drawer.quarantine.reason':['변경 사유','変更理由','Reason for change'],
  'drawer.quarantine.placeholder':['격리 상태의 변경 근거','隔離状態を変更する根拠','Reason for changing quarantine'],
  'drawer.quarantine.submit':['격리 지정','隔離する','Quarantine'],
  SENIOR_REVIEW:['시니어 상담원의 검토가 필요합니다.','シニア担当者の確認が必要です。','Senior CX review required.'],
  ZERO_EVIDENCE:['근거 문서가 바뀌어 다시 확인해야 합니다.','根拠資料が変更されたため、再確認が必要です。','The source changed and requires another review.'],
  ownerGeneral:['CX 검토','CX審査','CX review'],
  'ops.preview':['승인할 중간 안내','承認対象の暫定案内','Interim reply to approve'],
  'cs.scope':['문의 조건','受付条件','Case scope'],
  'ops.reported':['접수된 원문 보기','受付原文を表示','View the original submission'],
  waitingReply:['복사 가능한 안내 문구가 없습니다. 담당자 검토 후 상태를 다시 조회하세요.','コピー可能な案内文はありません。担当者の確認後に状態を更新してください。','No reply is available to copy. Refresh after the owner reviews the case.'],
  'ops.memo':['인계 메모 초안','引き継ぎメモを作成','Draft handoff note'],
  local_ai:['로컬 AI 초안 · 담당자 검토','ローカルAIの下書き · 要確認','Local AI draft · review required'],
  offline_template:['참고 안내문','参考文面','Reference wording'],
  // Evidence handoff (pending cases). Backend field codes can be labelled with 'handoff.field.<code>' keys.
  'handoff.title':['근거 확인 인계','根拠確認の引き継ぎ','Evidence handoff'],
  'handoff.known':['확인된 범위','確認済みの範囲','Known scope'],
  'handoff.knownNote':['문의 언어는 시장·지역을 뜻하지 않습니다.','問い合わせ言語は市場・地域を示すものではありません。','Inquiry language does not indicate a market or region.'],
  'handoff.missing':['빠진 근거','不足している根拠','Missing evidence'],
  'handoff.owner':['요청 대상','依頼先','Ask'],
  'handoff.next':['다음 검토자가 확인할 것','次の審査担当が確認すること','Next reviewer must establish'],
  'handoff.receipt':['검토 번호','審査番号','Review number'],
  'handoff.receiptNote':['조회용 검토 번호입니다. 승인을 뜻하지 않습니다.','照会用の審査番号です。承認を示すものではありません。','Reference for this review only. It is not an approval.'],
  'handoff.sources':['참고 원문','参照元','Sources'],
  'handoff.copy':['내부 근거 요청 복사','社内向け根拠依頼をコピー','Copy internal evidence request'],
  'handoff.copyNote':['내부 전달용입니다. 자동 전송되지 않으며 고객 안내문이 아닙니다.','社内共有用です。自動送信はされません。顧客向けの案内文ではありません。','For internal use. Nothing is sent automatically, and this is not a customer reply.'],
  'handoff.preview':['복사될 요청문 보기','コピーされる依頼文を表示','View the request text'],
  'handoff.previewAria':['내부 근거 요청문','社内向け根拠依頼文','Internal evidence request text'],
  'handoff.copied':['내부 근거 요청을 복사했습니다. 전달은 직접 해야 합니다.','社内向け根拠依頼をコピーしました。共有は担当者が行ってください。','Internal evidence request copied. You still need to pass it on yourself.'],
  'handoff.manual':['자동 복사에 실패했습니다. 아래 요청문을 선택해 직접 복사하세요.','自動コピーできませんでした。下の依頼文を選択してコピーしてください。','Automatic copy failed. Select the request text below and copy it manually.'],







  'handoff.reqHead':['[내부 근거 요청]','[社内向け根拠依頼]','[Internal evidence request]'],
  'handoff.reqReceipt':['검토 번호: {0} (조회용, 승인 아님)','審査番号: {0}（照会用・承認ではありません）','Review number: {0} (reference only, not an approval)'],
  'handoff.reqFoot':['고객에게 보내는 문안이 아닙니다.','顧客向けの文面ではありません。','Not for customer delivery.']
});

Object.assign(window.DESK_TEXT, {
  "evidence.field.service": [
    "서비스",
    "サービス",
    "Service"
  ],
  "evidence.field.language": [
    "문서 언어",
    "資料の言語",
    "Document language"
  ],
  "evidence.field.source": [
    "문서 출처",
    "資料の出典",
    "Document source"
  ],
  "evidence.field.market": [
    "적용 시장",
    "対象市場",
    "Applicable market"
  ],
  "evidence.field.period": [
    "효력 기간",
    "適用期間",
    "Effective period"
  ],
  "evidence.field.policy_version": [
    "승인된 정책 버전",
    "承認済みの規定版",
    "Approved policy version"
  ],
  "evidence.field.asset": [
    "권리 대상",
    "対象作品",
    "Licensed asset"
  ],
  "evidence.field.use": [
    "사용 목적",
    "利用目的",
    "Intended use"
  ],
  "evidence.field.channel": [
    "이용 매체",
    "利用媒体",
    "Distribution channel"
  ],
  "evidence.field.store": [
    "결제 스토어",
    "決済ストア",
    "Payment store"
  ],
  "evidence.field.purchase_status": [
    "구매 및 사용 상태",
    "購入・利用状況",
    "Purchase and usage status"
  ],
  "evidence.field.incident_context": [
    "발생 상황",
    "発生状況",
    "Incident details"
  ],
  "evidence.next.confirm_rights": [
    "권리 담당자에게 작품·사용 목적·매체에 적용할 승인 범위를 요청하세요.",
    "権利担当者に、作品・利用目的・媒体に適用できる許諾範囲を確認します。",
    "Ask the rights owner which grant covers the asset, use and channel."
  ],
  "evidence.next.confirm_event": [
    "이벤트 담당자에게 해당 시장과 기간의 승인 사양을 요청하세요.",
    "イベント担当者に対象市場・期間の承認済み仕様を確認します。",
    "Ask the event owner for the approved specification covering the market and period."
  ],
  "evidence.next.confirm_payment": [
    "결제 담당자에게 스토어 거래와 게임 내 사용 상태의 대조를 요청하세요.",
    "決済担当者にストア取引とゲーム内の利用状況の照合を依頼します。",
    "Ask the payment owner to reconcile the store transaction and in-game use."
  ],
  "evidence.next.confirm_account": [
    "계정 담당자에게 발생 상황과 해당 계정의 처리 이력을 확인해 달라고 요청하세요.",
    "アカウント担当者に発生状況と対応履歴を確認します。",
    "Ask the account owner to verify the incident details and handling history."
  ],
  "evidence.next.locate_source": [
    "이 문의를 직접 뒷받침하는 공식 원문을 확인하세요.",
    "この問い合わせに直接対応する公式資料を確認します。",
    "Find an official source that directly supports this inquiry."
  ],
  "evidence.next.review_faq": [
    "문의 조건이 인용한 FAQ 문장에 맞는지 확인하세요.",
    "問い合わせの条件が引用したFAQに一致するか確認します。",
    "Check the inquiry against the cited FAQ passage."
  ],
  "evidence.next.none": [
    "",
    "",
    ""
  ],
  "evidence.reference": [
    "참고 문단",
    "参考箇所",
    "Reference passage"
  ],
  "evidence.verified": [
    "검증한 인용",
    "照合済みの引用",
    "Verified citation"
  ]
});

Object.assign(window.DESK_TEXT, {
  "rights.heading": [
    "시연 권리 범위 대조",
    "デモ権利範囲の照合",
    "Demo rights scope check"
  ],
  "rights.fixture": [
    "가상 자산 리본여우의 이용 범위를 대조합니다. 실제 협업 캐릭터 문의의 승인은 별도로 확인합니다.",
    "架空の作品「リボンキツネ」の許諾範囲を照合します。実際のコラボ作品は別途確認が必要です。",
    "Compare the fictional Ribbon Fox grant. The real collaboration request still needs its own approval."
  ],
  "rights.columns": [
    "요청 조건 / 허용 조건",
    "申請条件 / 許諾条件",
    "Requested / permitted"
  ],
  "rights.grantRef": [
    "시연 승인본",
    "デモ許諾記録",
    "Demo grant"
  ],
  "rights.unknown": [
    "선택 안 함",
    "未選択",
    "Not selected"
  ],
  "rights.asset": [
    "자산",
    "素材",
    "Asset"
  ],
  "rights.ribbon-fox": [
    "리본여우",
    "リボンキツネ",
    "Ribbon Fox"
  ],
  "rights.market": [
    "시장",
    "市場",
    "Market"
  ],
  "rights.use": [
    "용도",
    "用途",
    "Use"
  ],
  "rights.channel": [
    "채널",
    "チャネル",
    "Channel"
  ],
  "rights.date": [
    "날짜",
    "日付",
    "Date"
  ],
  "rights.JP": [
    "일본",
    "日本",
    "Japan"
  ],
  "rights.KR": [
    "한국",
    "韓国",
    "South Korea"
  ],
  "rights.sale": [
    "판매",
    "販売",
    "Sale"
  ],
  "rights.in_app_display": [
    "앱 내 표시",
    "アプリ内表示",
    "In-app display"
  ],
  "rights.game_banner": [
    "게임 배너",
    "ゲームバナー",
    "Game banner"
  ],
  "rights.online_shop": [
    "온라인 숍",
    "オンラインショップ",
    "Online shop"
  ],
  "rights.match": [
    "일치",
    "一致",
    "Match"
  ],
  "rights.mismatch": [
    "불일치",
    "不一致",
    "Different"
  ],
  "rights.missing": [
    "누락",
    "未入力",
    "Missing"
  ],
  "rights.unavailable": [
    "대조 결과를 불러오지 못했습니다. 다시 시도해 주세요.",
    "照合結果を取得できませんでした。もう一度お試しください。",
    "Could not load the check result. Try again."
  ],
  "rights.outside": [
    "범위 밖 · 사용 조건을 권리 담당자에게 확인하세요.",
    "範囲外 · 利用条件を権利担当者に確認してください。",
    "Outside scope · ask the rights owner to confirm the intended use."
  ],
  "rights.incomplete": [
    "비교할 조건이 부족합니다.",
    "照合に必要な条件が不足しています。",
    "More information is required for comparison."
  ],
  "rights.within": [
    "범위 일치 · 권리 담당자 확인 대기",
    "範囲一致 · 権利担当者の確認待ち",
    "Scope matches · awaiting rights-owner review"
  ]
});

Object.assign(window.DESK_TEXT,{
  'rights.field':['항목','項目','Field'], 'rights.requested':['요청','申請','Requested'],
  'rights.permitted':['허용 조건','許諾条件','Granted'], 'rights.verdict':['대조','照合','Check']
});

// Related official guidance (row.related_references). Context only: it never stands in for decision evidence.
// Scope notes are keyed by scope_note_code; unknown codes use 'generic'.
Object.assign(window.DESK_TEXT,{
  'ref.title':['관련 공식 안내','関連する公式案内','Related official guidance'],
  'ref.usageNote':['참고용입니다. 판정 근거가 아니며 승인·환불·잠금 해제를 결정하지 않습니다.','参考用です。判定の根拠ではなく、承認・返金・ロック解除を決めるものではありません。','Context only. Not decision evidence, and it does not decide approval, refunds or unlocking.'],
  'ref.usage':['참고용','参考用','Context only'],
  'ref.noClaim':['이 문의에 바로 적용할 수 있는 판정 근거는 없습니다.','この問い合わせにそのまま適用できる判定根拠はありません。','No decision evidence applies directly to this inquiry.'],
  'ref.rightsRequest':['이 문의에 맞는 공식 권리 자료가 없습니다. 작품·시장·용도·매체·기간별 개별 이용 허락 자료를 권리 담당자에게 요청하세요. 다른 작품의 IP 자료는 근거로 쓰지 않습니다.','この問い合わせに一致する公式の権利資料はありません。作品・市場・用途・媒体・期間ごとの個別許諾資料を権利担当者に依頼してください。他作品のIP資料は根拠にしません。','No official rights source matches this inquiry. Ask the rights owner for the individual authorisation covering this work, market, use, medium and period. IP documents for other titles are not used as evidence.'],
  'ref.selected':['선택한 발췌','選択した抜粋','Selected excerpt'],
  'ref.noSnip':['수록된 발췌가 없습니다. 공식 원문에서 확인하세요.','収録された抜粋はありません。公式原文で確認してください。','No excerpt is stored. Check the official source.'],
  'ref.snipOnly':['수록된 본문은 위 발췌뿐입니다. 전체 내용은 공식 원문에서 확인하세요.','収録された本文は上の抜粋のみです。全文は公式原文で確認してください。','The excerpt above is the only text stored here. Check the official source for the full document.'],
  'ref.open':['문서 보기','資料を表示','View document'],
  'ref.noLink':['공식 원문 링크 없음','公式原文のリンクなし','No official source link'],
  'ref.untitled':['제목 없는 자료','タイトルのない資料','Untitled source'],
  'ref.more':['참고 자료 {0}건 더 보기','参考資料をあと{0}件表示','Show {0} more references'],
  'ref.can':['이 자료로 확인','この資料で確認','Source shows'],
  'ref.must':['담당자가 결정','担当者が判断','Owner decides'],
  // Codes the backend sends (API-CONTRACT.md). Each note states only what that FAQ passage itself establishes.
  'ref.scope.guardian_purchase_process.can':['구매 전에 보호자가 구매 절차를 확인하도록 안내하는 FAQ 문구','購入前に保護者が購入手続きを確認するよう案内するFAQの記載','The FAQ wording that asks a guardian to check the purchase process before buying'],
  'ref.scope.guardian_purchase_process.must':['이 거래의 실제 구매·사용 내역, 보호자 확인 여부, 미사용 여부. 이 자료는 환불 가능 여부를 정하지 않습니다.','この取引の実際の購入・利用状況、保護者による確認の有無、未使用かどうか。この資料は返金の可否を定めるものではありません。','This transaction’s actual purchase and use, whether a guardian confirmed it, and whether anything is unused. This source does not decide refund eligibility.'],
  'ref.scope.same_os_currency_rule.can':['같은 OS 간 데이터 이전인 경우에만 하피(ハピ)와 키라라(キララ)를 옮길 수 있다는 FAQ 조건','同じOS間での引き継ぎの場合のみ、ハピとキララを引き継げるというFAQの条件','The FAQ condition that Happy (ハピ) and Kirara (キララ) carry over only in a transfer between devices on the same OS'],
  'ref.scope.same_os_currency_rule.must':['이 이용자의 실제 잔액과 예외 복구 대상 여부. 계정별 확인이 필요하며, 이 자료로 금액이나 복구가 정해지지 않습니다.','この利用者の実際の残高と、例外的な復旧の対象になるかどうか。アカウントごとの確認が必要で、この資料では金額も復旧も確定しません。','This user’s actual balance and eligibility for exceptional restoration. Both need an individual account review; this source establishes neither an amount nor a restoration.'],
  'ref.scope.rarity_option_description.can':['레어도 상승 옵션을 설명하는 FAQ 문구(옵션 설명에 한함)','レアリティアップのオプションを説明するFAQの記載（オプションの説明のみ）','The FAQ’s description of the rarity-up option, and nothing beyond that description'],
  'ref.scope.rarity_option_description.must':['승인된 확률표, 적용 시장, 이벤트 기간. 이 자료로는 확률 수치도, 번역·언어판 차이도 판단할 수 없습니다.','承認済みの提供割合表、対象市場、イベント期間。この資料では提供割合の数値も、翻訳・言語版の差異も判断できません。','The approved rate table, the applicable market and the event period. This source confirms no numeric rate and supports no conclusion about translation or language editions.'],
  'ref.scope.minor_payment.can':['미성년자 결제에 관한 공식 안내 문구','未成年者の決済に関する公式案内の記載','The official wording on purchases by minors'],
  'ref.scope.minor_payment.must':['실제 결제자, 보호자 동의, 재화 사용 여부, 환불 가능 여부','実際の購入者、保護者の同意、通貨の使用状況、返金の可否','Who paid, guardian consent, whether the currency was used, and whether a refund applies'],
  'ref.scope.paid_transfer.can':['기기 변경과 유료 재화 이전에 관한 공식 안내 문구','機種変更と有償通貨の引き継ぎに関する公式案内の記載','The official wording on device changes and paid-currency transfer'],
  'ref.scope.paid_transfer.must':['이 계정의 실제 잔액과 이전 이력, 복구 여부. 금액은 이 자료로 확정되지 않습니다.','このアカウントの実際の残高と引き継ぎ履歴、復旧の可否。金額はこの資料では確定できません。','This account’s actual balance, transfer history and any restoration. This source does not establish an amount.'],
  'ref.scope.banner_options.can':['배너 옵션과 확률 표기에 관한 공식 안내 문구','バナーのオプションと確率表記に関する公式案内の記載','The official wording on banner options and probability display'],
  'ref.scope.banner_options.must':['이 시장·기간에 승인된 배너와 실제 제공 비율. 다른 언어판의 수치는 적용하지 않습니다.','この市場・期間で承認されたバナーと実際の提供割合。他の言語版の数値は適用しません。','The banner approved for this market and period, and its actual drop rates. Figures from other language editions do not apply.'],
  'ref.scope.general_rights.can':['권리와 이용 조건에 관한 일반 공식 안내 문구','権利と利用条件に関する一般的な公式案内の記載','The general official wording on rights and terms of use'],
  'ref.scope.general_rights.must':['이 작품·시장·매체의 판매 허가 여부. 이 자료는 판매 허가가 아닙니다.','この作品・市場・媒体での販売許諾の有無。この資料は販売許諾ではありません。','Whether sale is licensed for this title, market and channel. This source is not a sales licence.'],
  'ref.scope.generic.can':['인용한 공식 안내 문구','引用した公式案内の記載','The quoted official wording'],
  'ref.scope.generic.must':['이 문의에 적용되는지와 최종 처리 방향','この問い合わせに適用できるかどうかと最終的な対応','Whether it applies to this inquiry, and the final handling']
});

// Approval queue labels. Backend title_key may name a preset (sc_*) or one of these topics.
Object.assign(window.DESK_TEXT,{
  'queue.topic.minor':['미성년 결제 문의','未成年者の決済に関する問い合わせ','Minor purchase inquiry'],
  'queue.topic.policy':['운영 정책 문의','運営ポリシーの問い合わせ','Policy inquiry'],
  'queue.topic.change':['변경 내용 검토','変更内容の確認','Change review'],
  'queue.topic.source':['근거 자료 확인','根拠資料の確認','Source check'],
  'queue.topic.faq':['FAQ 문의','FAQの問い合わせ','FAQ inquiry'],
  'queue.topic.payment':['결제 문의','決済の問い合わせ','Payment inquiry'],
  'queue.topic.banner':['배너·확률 표기 문의','バナー・確率表記の問い合わせ','Banner and drop-rate inquiry'],
  'queue.topic.transfer':['기기 변경·재화 이전 문의','機種変更・通貨引き継ぎの問い合わせ','Device change and balance transfer inquiry'],
  'queue.topic.rights':['권리·이용 범위 문의','権利・利用範囲の問い合わせ','Rights and usage inquiry'],
  'queue.topic.privacy':['개인정보 요청','個人情報の申請','Privacy request'],
  'queue.topic.account':['계정 문의','アカウントの問い合わせ','Account inquiry'],
  'queue.topic.generic':['검토 요청','審査依頼','Review request']
});

// Index arithmetic (stats.catalogue). Every number is supplied by the server; none is fixed here.
Object.assign(window.DESK_TEXT,{
  'cat.sum':['색인 {0} = 공개 자료 {1} + 시연 자료 {2}','索引 {0} = 公開資料 {1} + デモ資料 {2}','Index {0} = {1} public + {2} demo'],
  'cat.quarantined':['격리 {0}','隔離 {0}','Quarantined {0}'],
  'cat.regression':['회귀 {0}','回帰 {0}','Regression {0}'],
  'cat.fallback':['열람 {0} / 색인 {1}','閲覧 {0} / 索引 {1}','Visible {0} / index {1}'],
  'cat.demoParts':['시연 자료 {0} = 모의 내부 SOP {1} + 시연 답변 템플릿 {2}','デモ資料 {0} = 模擬社内SOP {1} + デモ回答テンプレート {2}','Demo material {0} = {1} model internal SOPs + {2} demo reply templates'],
  'cat.who':['이 권한({0})','この権限（{0}）','This role ({0})'],
  'cat.whoBare':['이 권한','この権限','This role'],
  'cat.scope.public':['공개 범위','公開範囲','public scope'],
  'cat.scope.bpo':['상담원 범위','相談担当の範囲','operator scope'],
  'cat.scope.full':['전체 범위','全体の範囲','full scope'],
  'cat.access':['{0}: 열람 {1} = 색인 {2} − 제외 {3} (모의 내부 SOP {4} + 시연 답변 템플릿 {5})','{0}: 閲覧 {1} = 索引 {2} − 除外 {3}（模擬社内SOP {4} + デモ回答テンプレート {5}）','{0}: {1} visible = {2} indexed − {3} excluded ({4} model internal SOPs + {5} demo reply templates)'],
  'cat.accessAll':['{0}: 색인 {1}건 전체 열람','{0}: 索引 {1}件をすべて閲覧','{0}: all {1} indexed records visible'],
  'cat.visibleOnly':['{0}: 열람 {1}','{0}: 閲覧 {1}','{0}: {1} visible'],
  'cat.excluded':['제외 {0} (모의 내부 SOP {1} + 시연 답변 템플릿 {2})','除外 {0}（模擬社内SOP {1} + デモ回答テンプレート {2}）','{0} excluded ({1} model internal SOPs + {2} demo reply templates)'],
  'cat.publicNote':['공개 자료는 FAQ와 출처·참고 파일입니다. 일부는 원문 전체가 수록되지 않았습니다.','公開資料はFAQと出典・参考ファイルです。一部は原文全体を収録していません。','Public material is FAQs plus source and reference files. Some do not include the full original text.'],
  'cat.missing':['색인 구성 내역을 받지 못했습니다. 열람 수와 전체 수만 표시합니다.','索引の内訳を取得できませんでした。閲覧数と全体数のみ表示します。','The index breakdown was not received. Only the visible and total counts are shown.'],
  'cat.offline':['오프라인 공개 목록입니다. 시연 자료 수와 격리 상태는 서버에 연결하면 표시됩니다.','オフラインの公開一覧です。デモ資料数と隔離状態はサーバー接続後に表示されます。','Offline public catalogue. Demo material counts and quarantine state appear once the server is connected.']
});

// Shadow audit pane (api/audit). One stored public document and its language variants; every state is the server's.
// 'audit.action.<code>' labels a history row; an unknown code is printed as sent.
Object.assign(window.DESK_TEXT,{
  'nav.audit':['문서 감사','文書監査','Document audit'],
  'audit.title':['보관본 문서 감사','保管版の文書監査','Archived document audit'],
  'audit.refresh':['상태 새로 고침','状態を更新','Refresh state'],
  'audit.id':['감사 ID','監査ID','Audit ID'],
  'audit.reviewId':['검토 {0}','審査 {0}','Review {0}'],
  'audit.steps':['처리 단계','処理ステップ','Steps'],
  'audit.step.scan':['감사','監査','Audit'],'audit.step.review':['검토','審査','Review'],
  'audit.step.apply':['적용','適用','Apply'],'audit.step.reply':['답변','回答','Reply'],
  'audit.stepTitle.scan':['1 · 보관본 감사','1 · 保管版の監査','1 · Archive audit'],
  'audit.stepTitle.review':['2 · 검토','2 · 審査','2 · Review'],
  'audit.stepTitle.apply':['3 · 내부 안내 적용','3 · 社内案内へ適用','3 · Apply to internal guidance'],
  'audit.stepTitle.reply':['4 · 범위 한정 답변','4 · 範囲限定の回答','4 · Scoped reply'],
  'audit.stepTitle.closed':['검토 종료','審査終了','Review closed'],
  'audit.state.loading':['보관본 불러오는 중…','保管版を読み込み中…','Loading the archive…'],
  'audit.state.offline':['감사 API 응답 없음','監査APIの応答なし','Audit API not responding'],
  'audit.state.candidate':['차이 후보','差異の候補','Difference candidate'],
  'audit.state.aligned':['언어본 일치','言語版は一致','Variants aligned'],
  'audit.state.unavailable':['비교 불가','照合不可','Comparison unavailable'],
  'audit.noReview':['검토 기록 없음','審査記録なし','No review yet'],
  'audit.status.pending':['검토 대기','審査待ち','Awaiting review'],
  'audit.status.keep':['유지 결정','維持を決定','Kept as is'],
  'audit.status.revise':['수정 결정 · 적용 전','修正を決定 · 適用前','Revision decided · not applied'],
  'audit.status.hold':['보류','保留','On hold'],
  'audit.status.applied':['내부 안내 적용됨','社内案内に適用済み','Applied to internal guidance'],
  'audit.status.unknown':['알 수 없는 상태','不明な状態','Unknown state'],
  'audit.unavailable':['감사 정보를 불러오지 못했습니다. 다른 업무 영역은 그대로 사용할 수 있습니다.','監査情報を取得できませんでした。他の作業領域はそのまま利用できます。','The audit could not be loaded. The other workspaces still work.'],
  'audit.rolePractice':['시연 역할 · 검토자 (실제 권한 아님)','デモ用の役割 · 審査担当（実際の権限ではありません）','Demo role · reviewer (not a real permission)'],
  'audit.rolePracticeView':['시연 역할 · 열람 전용','デモ用の役割 · 閲覧のみ','Demo role · view only'],
  'audit.roleReviewer':['{0} · 검토 가능','{0} · 審査可能','{0} · can review'],
  'audit.roleView':['{0} · 열람 전용','{0} · 閲覧のみ','{0} · view only'],
  'audit.sources':['언어본 원문','言語版の原文','Language variants'],
  'audit.archive':['저장된 공개 문서 보관본 · 실시간 조회 없음','保存済み公開文書の保管版 · ライブ取得なし','Stored public-document archive · no live fetch'],
  'audit.article':['문서 {0}','記事 {0}','Article {0}'],
  'audit.updated':['원문 갱신 {0}','原文更新 {0}','Source updated {0}'],
  'audit.recYes':['교환 안내 있음','交換案内あり','Trade guidance present'],
  'audit.recNo':['교환 안내 없음','交換案内なし','Trade guidance absent'],
  'audit.noSources':['보관된 언어본이 없습니다.','保管された言語版はありません。','No stored variants.'],
  'audit.reference':['검증된 JA 별도 안내','検証済みのJA個別案内','Verified JA separate guide'],
  'audit.controlYes':['양성 대조 일치 · 세 언어본 모두 계정 양도·판매 금지','陽性対照 一致 · 3言語版すべてがアカウントの譲渡・売買を禁止','Positive control matched · all three variants prohibit account transfer or sale'],
  'audit.controlNo':['양성 대조 불일치 · 계정 양도·판매 금지가 세 언어본 모두에서 확인되지 않음','陽性対照 不一致 · アカウントの譲渡・売買の禁止を3言語版すべてでは確認できません','Positive control failed · not all three variants prohibit account transfer or sale'],
  'audit.noReference':['검증된 별도 안내가 없습니다.','検証済みの個別案内はありません。','No verified separate guide.'],
  'audit.candidate':['제안 문구 (JA)','提案文面（JA）','Proposed text (JA)'],
  'audit.candidateKept':['제안 문구 (JA) · 채택 안 함','提案文面（JA）· 不採用','Proposed text (JA) · not adopted'],
  'audit.candidateApplied':['승인된 내부 안내 (JA)','承認済みの社内案内（JA）','Approved internal guidance (JA)'],
  'audit.appliedNote':['이 데스크의 로컬 미리보기입니다. 공개 Zendesk 문서는 수정되지 않았습니다.','このデスク内のローカルプレビューです。公開中のZendesk記事は変更されていません。','Local preview inside this desk. The public Zendesk article has not been modified.'],
  'audit.line.candidate':['차이 후보가 있습니다. 감사를 실행하면 근거가 맞을 때만 검토 기록이 만들어집니다.','差異の候補があります。監査を実行すると、根拠が一致した場合のみ審査記録が作成されます。','A difference candidate exists. Running the audit creates a review record only when the evidence agrees.'],
  'audit.line.aligned':['언어본의 안내가 일치합니다. 검토할 항목이 없습니다.','言語版の案内は一致しています。審査する項目はありません。','The variants agree. Nothing needs review.'],
  'audit.line.unavailable':['비교 결과가 없습니다. 감사를 실행해 보관본을 대조하세요.','照合結果がありません。監査を実行して保管版を照合してください。','No comparison result. Run the audit to compare the archive.'],
  'audit.line.waiting':['검토 담당자의 결정을 기다리고 있습니다.','審査担当者の判断を待っています。','Waiting for a reviewer’s decision.'],
  'audit.line.hold':['보류 중입니다. 기록된 사유를 확인하고 다시 결정할 수 있습니다.','保留中です。理由を確認のうえ、再度判断できます。','On hold. Check the reason, then decide again.'],
  'audit.line.revise':['수정이 결정되었습니다. 제안 문구를 확인한 뒤 적용하세요.','修正が決定されました。提案文面を確認して適用してください。','Revision decided. Check the proposed text, then apply it.'],
  'audit.line.reviseWait':['수정이 결정되었습니다. 검토 담당자의 적용을 기다리고 있습니다.','修正が決定されました。審査担当者による適用を待っています。','Revision decided. Waiting for a reviewer to apply it.'],
  'audit.line.keep':['JA 문서를 그대로 두기로 결정했습니다. 적용할 변경이 없습니다.','JA版をそのまま維持すると決定しました。適用する変更はありません。','The JA article stays as it is. There is no change to apply.'],
  'audit.line.applied':['내부 승인 안내에 적용되었습니다.','社内承認案内に適用されました。','Applied to internal approved guidance.'],
  'audit.line.unknown':['알 수 없는 검토 상태입니다. 상태를 새로 고침하세요.','不明な審査状態です。状態を更新してください。','Unknown review state. Refresh the state.'],
  'audit.fact.reason':['사유','理由','Reason'],'audit.fact.actor':['기록자','記録者','Recorded by'],
  'audit.scan':['보관본 감사 실행','保管版の監査を実行','Run archive audit'],
  'audit.scanMade':['검토 기록이 만들어졌습니다.','審査記録を作成しました。','Review record created.'],
  'audit.scanNone':['감사를 실행했습니다. 만들어진 검토 기록이 없습니다.','監査を実行しました。審査記録は作成されていません。','Audit ran. No review record was created.'],
  'audit.question':['일본어 금지사항에 교환 안내 링크를 추가할지 확인','日本語版の禁止事項に交換案内リンクを追加するか確認','Confirm whether to add the trade guide link to the Japanese prohibited-items article'],
  'audit.decision':['결정','判断','Decision'],
  'audit.choice.revise':['수정 — 교환 안내 링크 추가','修正 — 交換案内リンクを追加','Revise — add the trade guide link'],
  'audit.choice.keep':['유지 — JA 문서 그대로','維持 — JA版はそのまま','Keep — leave the JA article as it is'],
  'audit.choice.hold':['보류 — 결정을 미루고 대기','保留 — 判断を見送り待機','Hold — defer the decision'],
  'audit.reason':['사유 (필수 · 800자 이내)','理由（必須・800文字以内）','Reason (required, up to 800 characters)'],
  'audit.decide':['결정 기록','判断を記録','Record decision'],
  'audit.needChoice':['결정을 선택하세요.','判断を選択してください。','Choose a decision.'],
  'audit.needReason':['사유를 입력하세요. 모든 결정에 필요합니다.','理由を入力してください。すべての判断に必要です。','Enter a reason. Every decision needs one.'],
  'audit.reasonTooLong':['사유는 800자 이내로 입력하세요.','理由は800文字以内で入力してください。','Keep the reason within 800 characters.'],
  'audit.apply':['내부 승인 안내로 적용 (로컬 미리보기)','社内承認案内に適用（ローカルプレビュー）','Apply as internal approved guidance (local preview)'],
  'audit.applyNote':['공개 Zendesk 문서는 수정하지 않습니다.','公開中のZendesk記事は変更しません。','The public Zendesk article is not modified.'],
  'audit.appliedOk':['내부 승인 안내에 적용했습니다.','社内承認案内に適用しました。','Applied to internal approved guidance.'],
  'audit.replyLoad':['범위 한정 JA 답변 초안 열기','範囲限定のJA回答下書きを開く','Open the scoped JA reply draft'],
  'audit.replyLabel':['범위 한정 JA 답변 초안','範囲限定のJA回答下書き','Scoped JA reply draft'],
  'audit.replyCopy':['초안 복사','下書きをコピー','Copy draft'],
  'audit.faqLink':['공식 JA 교환 안내 열기','公式のJA交換案内を開く','Open the official JA trade FAQ'],
  'audit.replyNote':['이 문서 건에만 쓰는 초안입니다. 다른 고객 사례의 복사 잠금은 바뀌지 않습니다.','この文書の件に限った下書きです。他の問い合わせのコピー制限は変わりません。','This draft covers this document only. Copy locks on other customer cases are unchanged.'],
  'audit.locked':['JA 답변 초안 잠김 · 현재 상태: {0}','JA回答下書きはロック中 · 現在の状態: {0}','JA reply draft locked · current state: {0}'],
  'audit.history':['검토 이력','審査履歴','Review history'],
  'audit.action.opened':['검토 기록 생성','審査記録を作成','Review opened'],'audit.action.scan':['감사 실행','監査を実行','Audit run'],
  'audit.action.keep':['유지 결정','維持を決定','Kept'],'audit.action.revise':['수정 결정','修正を決定','Revision decided'],
  'audit.action.hold':['보류','保留','Held'],'audit.action.apply':['내부 안내 적용','社内案内に適用','Applied internally'],
  'audit.action.applied':['내부 안내 적용','社内案内に適用','Applied internally'],'audit.action.reply':['답변 초안 열람','回答下書きを表示','Reply draft opened']
});

// Stale-source re-verify dialog (409 audit_snapshot_changed on an audit decision or apply). Read-only; its one
// action reloads the audit. The previous decision and current state reuse the 'audit.status.*' and 'audit.state.*' labels.
Object.assign(window.DESK_TEXT,{
  'reverify.title':['원문 변경 · 다시 확인 필요','原文の変更 · 再確認が必要','Source changed · re-verify required'],
  'reverify.lead':['이전에 검토한 원문이 그 뒤로 바뀌었습니다. 방금 요청한 결정·적용은 기록되지 않았습니다.','審査済みの原文がその後変更されました。今回の判断・適用は記録されていません。','The source reviewed earlier has changed since then. The decision or apply you just requested was not recorded.'],
  'reverify.feedback':['원문이 바뀌어 요청을 기록하지 못했습니다. 최신 감사를 불러와 다시 확인하세요.','原文が変更されたため、記録できませんでした。最新の監査を読み込んで再確認してください。','The source changed, so the request was not recorded. Load the latest audit and verify it again.'],
  'reverify.prevDecision':['이전 결정','前回の判断','Previous decision'],
  'reverify.prevReason':['이전 결정 사유','前回の判断理由','Previous decision reason'],
  'reverify.noReason':['기록된 사유가 없습니다.','記録された理由はありません。','No reason was recorded.'],
  'reverify.prevId':['이전 검토 ID','前回の審査ID','Previous review ID'],
  'reverify.current':['현재 감사','現在の監査','Current audit'],
  'reverify.changes':['바뀐 발췌','変更された抜粋','Changed excerpts'],
  'reverify.scope':['변경 범위 · {0}','変更範囲 · {0}','Changed scope · {0}'],
  'reverify.legend':['\'-\'로 시작하는 줄은 이전 검토 당시의 문구, \'+\'로 시작하는 줄은 현재 문구입니다.','「-」で始まる行は前回審査時の文面、「+」で始まる行は現在の文面です。','Lines starting with “-” are the wording at the previous review; lines starting with “+” are the current wording.'],
  'reverify.noBefore':['이전 검토 당시의 원문 발췌가 보관되어 있지 않아 변경 전 문구를 보여 줄 수 없습니다.','前回審査時の原文抜粋が保管されていないため、変更前の文面は表示できません。','The excerpts from the previous review were not kept, so the earlier wording cannot be shown.'],
  'reverify.noChanges':['표시할 변경 발췌가 없습니다. 그래도 원문 버전이 바뀌었으므로, 최신 감사에서 원문을 직접 다시 확인해야 합니다.','表示できる変更箇所の抜粋はありません。それでも原文の版は変わっているため、最新の監査で原文を改めて確認する必要があります。','No changed excerpt is available to show. The underlying source version still changed, so the source must be checked again in the latest audit.'],
  'reverify.reload':['닫고 최신 감사 불러오기','閉じて最新の監査を読み込む','Close and load the latest audit'],
  'reverify.reloadNote':['최신 상태만 불러옵니다. 결정·승인·적용은 자동으로 실행되지 않으며, 다시 직접 판단해야 합니다.','最新の状態を読み込むだけです。判断・承認・適用は自動では行われず、改めてご自身で判断する必要があります。','This only loads the latest state. No decision, approval or apply happens automatically; you decide again yourself.']
});

// Audit pane additions. 'exception' is a fourth decision next to keep: the difference is approved as intended.
// The recorded run and batch figures are saved demo data; codes inside them are printed as sent.
Object.assign(window.DESK_TEXT,{
  'audit.status.exception':['의도된 차이 · 예외 승인','意図した差異 · 例外として承認','Intended difference · exception approved'],
  'audit.choice.exception':['예외 — 의도된 차이로 승인','例外 — 意図した差異として承認','Exception — approve as an intended difference'],
  'audit.exceptionHint':['예외는 이 차이를 의도된 것으로 승인합니다. 입력한 사유가 승인 사유로 기록되고, 적용·답변 단계는 진행하지 않습니다.','例外は、この差異を意図したものとして承認します。入力した理由が承認理由として記録され、適用・回答のステップは行いません。','An exception approves this difference as intended. The reason you enter is recorded as the approved reason, and the apply and reply steps do not run.'],
  'audit.line.exception':['의도된 차이로 승인되었습니다. 적용과 답변 단계는 진행하지 않습니다.','意図した差異として承認されました。適用と回答のステップは行いません。','Approved as an intended difference. The apply and reply steps do not run.'],
  'audit.fact.exceptionReason':['승인된 예외 사유','承認された例外の理由','Approved exception reason'],
  'audit.action.exception':['예외 승인','例外を承認','Exception approved'],
  'audit.trace.title':['기록된 감사 실행','記録済みの監査実行','Recorded audit run'],
  'audit.trace.saved':['저장된 공개 테스트','保存済みの公開テスト','Saved public test'],
  'audit.trace.count':['{0}단계','{0}ステップ','{0} steps'],
  'audit.trace.note':['저장된 공개 테스트 실행 기록입니다. 이 화면은 모델을 호출하지 않으며, 도구를 호출한 순서와 확인된 결과만 보여 줍니다. 모델의 내부 추론은 포함하지 않습니다.','保存済みの公開テスト実行の記録です。この画面はモデルを呼び出しません。ツールの呼び出し順と確認結果のみを表示し、モデルの内部推論は含みません。','A saved record of a public test run. This screen calls no model. It shows only the order of the tool calls and the checked results, with none of the model’s internal reasoning.'],
  'audit.trace.mode':['실행 방식','実行方式','Run mode'],'audit.trace.model':['모델','モデル','Model'],
  'audit.trace.article':['대상 문서','対象記事','Article'],'audit.trace.related':['관련 안내 문서','関連案内の記事','Related guide article'],
  'audit.trace.severity':['심각도','重要度','Severity'],'audit.trace.status':['실행 결과','実行結果','Run result'],
  'audit.trace.order':['실행 순서','実行順','Execution order'],
  'audit.trace.articles':['문서 {0}','記事 {0}','Articles {0}'],
  'audit.trace.results':['결과 {0}건','結果 {0}件','{0} results'],
  'audit.trace.citationYes':['인용 일치','引用一致','Citation matched'],'audit.trace.citationNo':['인용 불일치','引用不一致','Citation not matched'],
  'audit.trace.guideYes':['관련 안내 일치','関連案内一致','Related guide matched'],'audit.trace.guideNo':['관련 안내 불일치','関連案内不一致','Related guide not matched'],
  'audit.trace.empty':['기록된 실행 단계가 없습니다.','記録された実行ステップはありません。','No recorded steps.'],
  'audit.batch.title':['배치 검증 요약','バッチ検証の要約','Batch verification summary'],
  'audit.batch.computedAt':['집계 {0}','集計 {0}','Computed {0}'],
  'audit.batch.coverage':['전체 선별 범위','全件スクリーニングの範囲','Full screening coverage'],
  'audit.batch.eligible':['선별 대상','対象件数','Eligible'],'audit.batch.completed':['선별 완료','スクリーニング完了','Completed'],
  'audit.batch.unresolved':['미해결','未解決','Unresolved'],
  'audit.batch.beforeAlerts':['후보 알림 · 이전','候補アラート · 変更前','Candidate alerts · before'],
  'audit.batch.afterAlerts':['후보 알림 · 이후','候補アラート · 変更後','Candidate alerts · after'],
  'audit.batch.coverageNote':['후보 알림 수는 선별에서 나온 건수일 뿐 오탐률(FPR)이 아닙니다. 검토하지 않은 건은 맞다고도 틀리다고도 판단하지 않습니다.','候補アラート数はスクリーニングで出た件数であり、誤検知率（FPR）ではありません。未審査の件は正誤を判断していません。','Candidate alert counts are screening output, not a false positive rate. Unreviewed cases are not judged right or wrong.'],
  'audit.batch.sample':['독립 라벨 표본 지표','独立ラベル付きサンプルの指標','Independently labelled sample metrics'],
  'audit.batch.reviewed':["독립 Codex 소스 검토 {0}건","独立Codexソースレビュー {0}件","{0} reviewed by independent Codex source review"],
  'audit.batch.unmeasured':['미측정 · 독립적으로 라벨링한 표본 지표가 없어 오탐률(FPR)을 표시하지 않습니다.','未計測 · 独立してラベル付けしたサンプルの指標がないため、誤検知率（FPR）は表示しません。','Unmeasured · there are no independently labelled sample metrics, so no false positive rate is shown.'],
  'audit.batch.sampleNote':["공개 출처 발췌에 대한 독립 Codex 검토입니다. 지표는 이 표본 기준입니다.","公開ソース抜粋をCodexが独立してレビューしました。指標はこのサンプルに基づきます。","Independent Codex review of public source excerpts. Metrics cover this sample."],
  'audit.batch.metric':['지표','指標','Metric'],'audit.batch.before':['이전','変更前','Before'],'audit.batch.after':['이후','変更後','After'],
  'audit.batch.fpr':['오탐률 (FPR)','誤検知率（FPR）','False positive rate (FPR)'],
  'audit.batch.ffr':['알림 중 오탐 비율','アラート中の誤検知割合','False share of flagged'],
  'audit.batch.tn':['정상 통과 (TN)','真陰性（TN）','True negatives (TN)'],'audit.batch.fp':['오탐 (FP)','偽陽性（FP）','False positives (FP)'],
  'audit.batch.tp':['정탐 (TP)','真陽性（TP）','True positives (TP)'],'audit.batch.fn':['미탐 (FN)','偽陰性（FN）','False negatives (FN)']
});

// Delivery audit log (envelope delivery_events, api/audit/dispatch) and the AI tone preview around the approved reply.
// 'Sent' is worded only for an event with sent === true and status 'succeeded'.
Object.assign(window.DESK_TEXT,{
  'audit.delivery.title':['전달 테스트 · 감사 기록','配信テスト · 監査ログ','Delivery test · audit log'],
  'audit.delivery.channel':['전달 채널','配信チャネル','Channel'],
  'audit.delivery.dryRun':['모의 실행 기록','模擬実行を記録','Record a dry run'],
  'audit.delivery.liveOpen':['실제 발송…','実際に送信…','Send for real…'],
  'audit.delivery.note':['자동으로 발송되지 않습니다. 모의 실행은 기록만 남기고 아무것도 보내지 않습니다. 실제 발송은 확인 창에서 직접 확인해야 요청됩니다.','自動では送信されません。模擬実行は記録のみで、何も送信しません。実送信は確認ダイアログで確定した場合にのみ依頼されます。','Nothing is sent automatically. A dry run only records an entry and sends nothing. A live send is requested only after you confirm it in the dialog.'],
  'audit.delivery.empty':['전달 기록이 없습니다.','配信記録はありません。','No delivery records.'],
  'audit.delivery.mode.dry_run':['모의 실행','模擬実行','Dry run'],
  'audit.delivery.mode.live':['실제 발송','実送信','Live send'],
  'audit.delivery.status.succeeded':['발송 완료','送信完了','Sent'],
  'audit.delivery.status.dry_run_recorded':['기록만 남김 · 발송 없음','記録のみ · 送信なし','Recorded only · nothing sent'],
  'audit.delivery.status.unavailable':['발송 불가 · 전송된 것 없음','送信不可 · 送信なし','Unavailable · nothing sent'],
  'audit.delivery.status.unconfirmed':['발송 확인 안 됨 ({0})','送信未確認（{0}）','Send not confirmed ({0})'],
  'audit.delivery.fact.channel':['채널 · 대상','チャネル · 送信先','Channel · target'],
  'audit.delivery.fact.actor':['기록자','記録者','Recorded by'],
  'audit.delivery.fact.at':['시각','日時','Time'],
  'audit.delivery.fact.source':['원문 버전','原文の版','Source version'],
  'audit.delivery.fact.reason':['사유','理由','Reason'],
  'audit.delivery.done':['{0} 기록: {1}','{0}の記録: {1}','{0} recorded: {1}'],
  'audit.delivery.noEvent':['요청은 처리됐지만 전달 기록을 받지 못했습니다. 아래 기록을 확인하세요.','依頼は処理されましたが、配信記録を受け取れませんでした。下の記録を確認してください。','The request went through, but no delivery record came back. Check the log below.'],
  'audit.delivery.confirmTitle':['실제 발송 확인','実送信の確認','Confirm live send'],
  'audit.delivery.confirmLead':['확인을 누르면 아래 채널로 실제 발송을 요청합니다. 연동이 설정되기 전에는 ‘발송 불가’로 기록되고 아무것도 전송되지 않습니다.','確定すると、下記チャネルへの実送信を依頼します。連携が設定されるまでは「送信不可」と記録され、何も送信されません。','Confirming requests a live send to the channel below. Until the integration is configured, it is recorded as unavailable and nothing is sent.'],
  'audit.delivery.confirmSource':['원문','原文','Source'],
  'audit.delivery.confirmVersion':['원문 버전 (감사 ID)','原文の版（監査ID）','Source version (audit ID)'],
  'audit.delivery.confirmReview':['검토 ID','審査ID','Review ID'],
  'audit.delivery.cancel':['취소','キャンセル','Cancel'],
  'audit.delivery.confirm':['실제 발송 요청','実送信を依頼','Request live send'],
  'audit.delivery.confirmNote':['요청과 결과는 전달 감사 기록에 남습니다. 발송 완료는 서버가 전송 성공을 확인한 경우에만 표시됩니다.','依頼と結果は配信の監査ログに残ります。送信完了は、サーバーが送信成功を確認した場合にのみ表示されます。','The request and its result go into the delivery audit log. It reads as sent only when the server confirms a successful send.'],
  'audit.tone.title':['AI 말투 미리보기 (선택)','AI文体プレビュー（任意）','AI tone preview (optional)'],
  'audit.tone.voice':['화자','話し手','Speaker'],
  'audit.tone.voice.cx':['CX 상담원','CX相談員','CX counselor'],'audit.tone.voice.ops':['내부 운영팀','社内運営チーム','Internal ops'],
  'audit.tone.voice.notice':['공개 공지','公開のお知らせ','Public notice'],
  'audit.tone.run':['선택한 화자로 AI 앞·끝 문구 생성','選択した話し手でAIの冒頭・結びを生成','Generate AI opening and closing for this speaker'],
  'audit.tone.note':['Gemini가 화자에 맞춰 일본어 도입·마무리 문장을 작성합니다.','Geminiが話し手に合わせて日本語の冒頭・結びの文を作成します。','Gemini writes the Japanese opening and closing sentences to match the speaker.'],
  'audit.tone.source.gemini':['Gemini가 지금 생성','Geminiが今回生成','Generated by Gemini now'],
  'audit.tone.source.gemini_cache':['저장된 Gemini 생성본','保存済みのGemini生成文','Stored Gemini generation'],
  'audit.tone.source.local_fallback':['로컬 대체 문구','ローカル代替文言','Local backup text'],
  'audit.tone.reason':['사유: {0}','理由: {0}','Reason: {0}'],
  'audit.tone.opening':['AI 앞 문구','AIの冒頭','AI opening'],'audit.tone.closing':['AI 끝 문구','AIの結び','AI closing'],
  'audit.tone.openingLocal':['대체 앞 문구','代替の冒頭','Backup opening'],'audit.tone.closingLocal':['대체 끝 문구','代替の結び','Backup closing'],
  'audit.tone.core':['승인 본문','承認済み本文','Approved core'],
  'audit.tone.coreNote':['승인된 정책 본문과 공식 링크','承認済みのポリシー本文と公式リンク','Approved policy text and official link'],
  'audit.tone.preview':['미리보기 · {0} · 승인본 아님','プレビュー · {0} · 承認版ではありません','Preview · {0} · not the approved copy'],
  'audit.tone.previewNote':['고객 안내에 사용할 문안은 위 승인본 복사 버튼으로 가져오세요.','お客様への案内に使う文面は、上の承認版コピーボタンから取得してください。','For customer-facing text, use the approved copy button above.'],
  'audit.tone.failed':['AI 미리보기를 만들지 못했습니다. 승인된 초안은 그대로 사용할 수 있습니다.','AIプレビューを作成できませんでした。承認済みの下書きはそのまま利用できます。','The AI preview could not be made. The approved draft is still available as it is.']
});
