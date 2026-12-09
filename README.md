# ENSAPIA Dark-Ops CX 검증 하네스 · 최종 시연판

작업자를 교체할 때는 [인수인계 절차와 검수서](docs/handover.md)에서 담당자별 목표와 증거 제출 방법을 확인한다.

[IP 범위 대조 시연](https://cx-faq-review-gachon.johnwhistle000.chatgpt.site/final/?case=rights) · [현재 배포 버전·커밋](https://cx-faq-review-gachon.johnwhistle000.chatgpt.site/final/release.json) · [GitHub 릴리스](https://github.com/johnwhistle-sb/darkops-cx-harness/releases) · [현장 검증 기준](docs/field-pilot.md)

### 공개 FAQ 스냅샷과 변경 비교

기본 명령은 동봉한 SQLite의 공개 FAQ를 읽기 전용으로 열고, 본문 SHA-256과 수집된 출처 정보를 담은 Markdown과 매니페스트를 `runtime/knowledge_snapshots/` 아래 새 폴더에 생성합니다. 여러 언어판이 함께 있는 문서 그룹은 서비스·테넌트·문서 ID가 같을 때만 집계합니다.

~~~powershell
python -B snapshot_mirror.py export baseline
python -B snapshot_mirror.py export refreshed --db C:/path/to/refreshed-index.db
python -B snapshot_mirror.py diff runtime/knowledge_snapshots/baseline runtime/knowledge_snapshots/refreshed --article-id 900005457946 --locale JA
~~~

Diff는 본문 변경과 메타데이터 변경을 구분합니다. 줄과 문자가 동일하고 문장 내부 공백만 바뀌면 P2로 기록하고 비교 큐에서 제외합니다. 본문이 추가·삭제·변경된 다국어 문서만 비교 큐에 들어갑니다. 상대 언어판이 빠진 경우에는 근거 부족으로 기록합니다. 결과는 로컬에 저장됩니다. 이 명령에는 Zendesk 조회와 모델 의미 비교가 포함되지 않습니다.

### Gemini 로컬 연결 확인

`model-settings.example`을 같은 폴더의 `.env.local`로 복사하고 `GEMINI_API_KEY` 값을 입력합니다. 프로세스 환경 변수는 파일보다 우선합니다.

~~~powershell
python -B llm_client.py --config-only
python -B llm_client.py
~~~

`--config-only`는 네트워크 없이 키 입력 상태를 확인합니다. 연결 확인은 Gemini에 짧은 테스트용 JSON 요청을 보냅니다. 데모용 모델 요청의 범위는 공개 FAQ와 합성 입력입니다. 사내 파일럿 입력은 회사가 승인한 배포 환경과 계약·보존 조건에 맞춰 활성화합니다.

### 공개 FAQ 도구 호출 검증

Gemini 키를 설정한 환경에서 아래 명령을 실행하면 Livly 공식 안내의 보관본으로 읽기 전용 확인을 합니다. 실제 도구 호출과 조회 결과 개수, 인용과 관련 문서 대조 결과를 JSON으로 볼 수 있습니다. 도구는 격리된 연습 이력과 일본어 공개 FAQ 조회만 허용합니다. 인용과 관련 FAQ가 모두 맞아도 적용 여부는 담당자가 결정합니다.

~~~powershell
python -B public_audit_probe.py --output runtime/gemini-probe.json
~~~

### 화면의 말투 초안과 모의 전달

승인된 일본어 답변을 열면 Gemini가 상담원·운영팀·공지문 화자에 맞춰 도입과 맺음 문장을 만듭니다. 미리보기는 승인된 정책 본문과 공식 링크를 그대로 붙이고, 공식 복사 버튼은 승인본만 복사합니다. 공개 사이트는 서버의 `DARKOPS_PUBLIC_GEMINI_KEY`로 호출하고, 같은 날 같은 화자의 결과를 재사용합니다. 한도·연결·형식 검증 때문에 응답을 사용할 수 없으면 로컬 문구와 사유를 보여줍니다.

승인을 적용한 건에서 Slack 또는 GitHub 모의 실행 기록을 만들 수 있습니다. 감사 기록에는 행위자, 시각, 원문 SHA-256, 이전 결정 사유와 대상·모드·결과를 남깁니다. 실제 발송 대상이 설정되기 전의 실발송 요청은 발송 불가 결과로 표시됩니다.

119개 공개 FAQ 그룹의 일회성 결과는 배치 도구에서 재현할 수 있습니다. 초기 경고와 근거 필터 이후 경고를 따로 집계합니다. 오탐률은 독립 검토 라벨의 실제 음성 중 오탐 비율이며, 전체 경고에서 오탐이 차지하는 비율과 구분합니다.

~~~powershell
python -B audit_batch.py screen --output runtime/batch-audit-new.json
python -B audit_batch.py score --screen runtime/batch-audit-new.json --labels runtime/batch-audit-reviewed-labels.json --output runtime/batch-audit-score.json
~~~

### Shadow Auditor · Livly 다국어 안내 검토

보관된 [Livly 금지사항](https://livly.zendesk.com/hc/en-us/articles/900005457946-On-prohibited-actions) 한 문서의 일본어·영어·번체판에서 선물 사기 안내의 교환 기능 권고를 대조한다. 별도의 일본어 교환 기능 FAQ와 세 언어판 공통 조항을 확인할 수 있을 때만 검토 건을 연다. 같은 보관본을 다시 비교하면 기존 검토 번호를 표시한다.

검토자가 근거를 보고 유지·수정·보류와 사유를 남긴다. 수정 결정 후 반영을 승인하면 해당 검토 번호에서만 공식 FAQ가 붙은 일본어 안내를 복사할 수 있다. Windows에서는 담당자·본사 세션이 결정하고, 공개 시연은 브라우저 연습 상태를 사용한다. 반영 결과는 도구 안에서 확인할 수 있다. 원문 버전이 바뀌면 서버는 이전 승인 사유와 변경된 근거의 재확인 데이터를 반환한다.

승인과 반영을 시연하는 범위는 이 한 문서의 조항이다. 그 밖의 공개 문서는 일회성 배치 결과에서 확인할 수 있다.

### 고위험 문의의 공식 참고문서

보류한 문의에도 조사에 쓸 수 있는 공식 안내가 있다. Windows 서버는 문의의 서비스·언어·논점에 따라 FTS5 후보를 찾고, 테넌트·문서 ID·원문 URL·문장 해시와 현재 격리를 확인해 검토용 발췌를 표시한다. 공개 체험판은 같은 절차로 미리 검증한 발췌를 재생한다. 한국어 보호자 구매 절차, 영어 해피백 옵션, 일본어 하피·키라라 이관 안내는 각각 확인할 수 있다. 실제 거래 환불, 특정 배너 확률, 개별 계정 복구는 담당자가 추가 근거를 확보해야 한다.

공개 목록 738건과 시연 자료 9건(SOP 4·템플릿 5)을 합쳐 전체 색인은 747건이다. BPO 로컬 세션은 템플릿까지 743건, 내부 담당 세션은 747건에 접근한다. 격리는 담당자가 지정한 상태로 별도 집계한다.

### 한 번의 권리 확인 요청

상담원과 지정 담당자는 같은 검토 번호에서 문의의 서비스·언어, 근거가 된 문서, 승인본에서 확인할 항목, 다음 행동을 읽고 요청 메모를 복사한다. 문서가 참고자료인 경우 별도 표시한다. 공개 FAQ·게임 내 용어·접수 번호로 실제 IP 계약의 사용 권한을 추정하지 않는다.

IP 사례에는 가상 자산 리본여우의 승인 범위 대조가 있다. 일본 게임 배너에 쓰는 조건과 한국 온라인 상점에서 판매하는 요청을 비교해 자산, 시장, 용도, 채널, 날짜를 각각 살핀다. 모두 일치해도 고객 회신은 담당자의 확인 절차를 따른다. 배포한 공개 시연에는 이 가상 자료만 들어간다.

로컬 본사 또는 IP 담당 세션에서는 `POST /api/rights/check`에 `request`와 `grants`를 JSON으로 전달해 정규화된 범위를 읽기 전용으로 검사할 수 있다. 요청은 `asset, market, use, channel, date`, 승인 행은 `ref, asset, market, use, channel, start, end`를 쓴다. 날짜 형식은 YYYY-MM-DD이며 양 끝 날짜를 포함한다. 각 행은 하나의 권리 범위다. 참조가 없거나 기간을 확인할 수 없으면 완전 일치로 처리하지 않는다. 입력은 저장하지 않으며 결과를 고객 회신 허가로 사용하지 않는다. [버전 배포 절차](docs/release-operations.md)

게임 CX 상담원이 문의의 근거를 찾고, 확정하기 어려운 답변을 한 명의 담당 역할에 넘기는 로컬 시연 도구다. BPO 상담원, 지정 승인 담당자, 본사 평가 담당자는 같은 검토 번호를 사용한다. 원문과 지식 색인은 보관본이며 계정 프로필·DRI·SLA는 시연 데이터다. [발표안 검토와 2분 시연 순서](발표검토.md)

## 결승 시연 · 새 브라우저로 시작

[공개 시연 시작](https://cx-faq-review-gachon.johnwhistle000.chatgpt.site/final/). 공개 화면은 합성 프리셋과 등록된 공개 발췌를 사용한다. 브라우저 시연과 노트북 서버의 업무 DB는 독립적이다.

1. **Eval 탭에서 n=19를 확인한다.** 공개 시연자는 ‘보기 전용 링크 복사’를 눌러 다른 기기의 관찰자에게 링크를 전달한다. 공유를 켜면 표본 번호·고정 서비스/언어·행동 종류·시각·재실행 집계만 전송한다. 상대 기기는 쓰기 권한 없이 표본의 변화를 관찰한다. 문의 원문과 수정문·사유는 공유하지 않는다.
2. **[일반] 뽑기 티켓 · SP 뽑기 티켓**을 검토한다. 쉬움(10대)·표준·정중(VIP)을 비교한다. 세 말투 모두 티켓 한 장으로 해피백 한 번, SP 티켓은 레어 이상이라는 원문 조건과 같은 출처를 유지한다. 복사하면 첫 추가 표본이 생기고 버튼이 **20건 재실행**으로 바뀐다. 원문 복사는 APPROVED, 직접 편집한 문안 복사는 EDITED이다. 말투 선택만으로 편집 성과를 부풀리지 않는다.
3. **[엣지2]**에서 원문 비교를 연다. JA와 EN의 R 이상 확률 상승 설명을 각 테넌트의 직접 인용으로 대조한다. ES를 고르면 미수록으로 표시된다. 자료에 이 배너의 정확한 확률표나 승인 이력이 없어 수치와 시차를 확정하지 않는다. 로컬라이징 티켓을 누르면 Slack 요약과 Jira 초안을 복사할 수 있다. 외부 발송은 수행하지 않는다.
4. **승인 또는 거절**을 확인한다. 고위험 건은 말투가 잠긴다. 지정 담당자가 중간 안내를 승인하면 그것도 추가 표본이 된다. 같은 건을 나중에 복사해도 표본은 한 건이며 행동 이력만 추가된다. 확인할 근거가 없는 엉뚱한 질문은 검은 거절 카드에 멈춘다. 예: “화성에서 SP 뽑기 티켓으로 우주선을 어떻게 사용하나요?”

**수치 읽는 법.** 골든 19개는 고정 정답 검증이고, 추가 표본은 기록 당시 판정의 재현 여부를 확인한다. 근거 문서 3개를 격리한 독립 실험에서 16/19(84.2%), 1개를 격리하면 18/19(94.7%)가 원래 판정을 유지했다. 두 값은 모델의 정답 확률이 아니다. 엣지 네 건의 잠금·담당자와 일반 티켓 한 건의 원문·판정을 검증한 별도 프리셋 결과는 5/5다.

## Windows에서 열기

1. ZIP 전체를 폴더에 푼다. SQLite FTS5를 포함한 64비트 Python 3.10 이상이 필요하다.
2. **run_windows.bat**를 더블클릭한다. 최초에는 가상환경에 Flask를 설치하고 기본 BPO 화면을 연다. [BPO 상담 화면](http://127.0.0.1:5050/)
3. ‘성인 계정의 미성년 결제’ 연습 문의를 검토해 복사 잠금과 검토 번호를 확인한다.
4. 같은 폴더의 별도 PowerShell 창에서 아래 두 번째 명령으로 결제 담당 화면을 연다. 해당 건의 미사용 근거를 확인하고 사유를 입력해 임시 안내를 승인한다. BPO 창에서 기존 건을 다시 조회하면 승인된 임시 안내를 복사할 수 있다. 실제 환불·복구 확정과 고객 발송은 별도 업무다.

~~~powershell
.\run_windows.bat
.\run_windows.bat --role ops --owner REGIONAL_LAW --open
.\run_windows.bat --role hq --open
~~~

BPO는 5050, 지정 담당자는 5051, 본사는 5052 포트를 기본으로 쓴다. 여러 담당 역할을 시연하려면 다른 창에서 예를 들어 `--role ops --owner IP_LICENSE --port 5053 --open`을 사용한다. `--open`은 로컬에서 발급한 일회성 연결로 해당 브라우저에 역할을 부여한다. 생략하면 본인 콘솔에 연결 주소가 표시된다. 권한용 주소는 5분 내 한 번 사용할 수 있다. 로컬 운영자가 시작한 세션으로 역할을 분리하며, 회사 사용자 신원·SSO는 후속 연동 대상이다. 서버는 127.0.0.1에서만 수신한다.

| 역할 | 할 수 있는 일 |
| --- | --- |
| BPO 상담원 | 공개 자료 검색, 문의 검토, 본인 결과 다시 열기, 허용된 고객 안내 복사, 실제 평가 기록 |
| 지정 담당자 | 자신에게 배정된 검토 큐 조회, 제보와 임시 문구 사전 확인, 사유와 함께 승인 또는 반려 |
| 본사 Eval | 검토·평가 이력 읽기, 문서 격리·해제, 골든 회귀 실행. 임시 안내 승인은 배정된 담당 역할에서 수행 |

담당 코드는 REGIONAL_LAW(지역 법무·결제), IP_LICENSE(협업 권리), UNCONFIRMED_POLICY(라이브 정책·현지화), SENIOR_CX(시니어 상담), CX_REVIEW(일반 근거 확인)다. 여러 신호가 겹쳐도 주담당 코드 하나가 기록된다.

## 판정과 데이터

- **AUTO_DRAFT_READY**는 등록한 문의 조건과 같은 서비스·언어·테넌트의 활성 공식 문단이 맞은 상태다. 서버가 앱의 복사 요청 시 원문 해시와 격리를 다시 검사한다.
- **HUMAN_REVIEW_DRAFT / ABSTAIN_LOCKED**는 사람이 근거를 확인할 상태다. 결정에는 사유·담당 역할·UTC+9 시각을 기록한다. 미성년 결제 충돌은 미사용 여부에 대한 담당자 확인도 필요하다. 여기서 승인할 수 있는 것은 미리 표시한 임시 안내다. **SILENT_NOOP**는 확인한 비정책 변경의 알림을 생략한다.
- 서버 없이 index.html을 직접 열면 브라우저 연습 상태에서 프리셋 검토·말투 변경·복사·모의 승인·Eval 재생과 공개 메타데이터 검색을 시도할 수 있다. 연습 상태는 해당 브라우저에 남는다. Windows 서버는 실제 SQLite 근거를 다시 조회하고 서버의 역할 권한을 적용한다.
- **747행**은 FAQ 708, 법률·지원 참고파일 30, 시연 SOP 4, 시연 템플릿 5로 구성된다. 참고파일 30개의 고유 URL은 28개이며 본문 미확보 조사 기록도 있다. ES FAQ는 0건이다. 일본 스윗데이즈 57건의 보완 출처·해시는 `data/hsd_ja_provenance.json`에 있다.
- 담당자가 인계 메모 초안을 요청할 때 이 노트북에 준비된 Qwen3-4B(127.0.0.1:18765)가 제한된 확인 항목의 순서·표현을 돕는다. 모델 가중치는 ZIP에 포함되지 않는다. 모델 미가동·응답 오류 시 로컬 체크리스트로 전환하고 실제 모드를 표시한다. 판정·복사·담당 배정은 규칙으로 처리한다.
- 업무 기록은 `runtime/reviews.sqlite3`, 원문 색인은 `ensapia_cx.db`이다. `DARKOPS_STATE_DB`와 `DARKOPS_KNOWLEDGE_DB`로 각각 경로를 바꿀 수 있다. 역할별 창이 같은 큐를 쓰려면 같은 업무 DB를 지정한다. 기본 격리는 0건이다. 참고 단서와 담당자가 지정한 격리는 구분한다.

## 검증과 재빌드

~~~powershell
.\run_windows.bat --check
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
.\.venv\Scripts\python.exe build_db.py
.\.venv\Scripts\python.exe ci_guard.py --golden-only
~~~

`--check`는 색인 검증과 실제 근거 조회를 거치는 골든 회귀를 실행한다. 테스트는 임시 상태 DB를 사용한다. 원본과 같은 19개 문항 중 근거가 확인되지 않은 5개의 기대값을 사람 검토로 바꿨고, 두 기대표의 점수를 함께 출력한다. 운영자 평가, 골든 결과, 현재 보류 건수는 분모가 다르다. 회귀 재실행은 운영 이력을 보존한다. 현장 오안내율·ROI·SLA 준수율은 미측정이다.

## Headless API와 CI

| 진입점 | 검증한 범위 |
| --- | --- |
| POST /api/analyze | 실제 검색과 분류, 검토 번호 발급, 역할별 응답 필드 |
| GET /api/cases 및 GET /api/cases/{id} | 지정 담당자의 큐와 최신 상태 |
| POST /api/cases/{id}/decision, /copy, /memo | 승인·반려, 복사 시점 재검사, 요청 시 내부 인계 메모 작성 |
| POST /api/webhook/zendesk | 사용자 정의 웹훅의 description, ticket_id, service, lang 수신. 서명·시각 검증 후 같은 전달을 동일 검토 번호에 연결 |
| POST /api/webhook/github | 서명된 어댑터가 공급한 실제 unified diff에서 block_merge 판정 반환. 일반 PR 알림에는 diff 전문이 없어 호출자가 공급해야 함 |
| .github/workflows/darkops-cx-guard.yml | PR base·head SHA 사이 실제 diff를 읽고 회귀와 정책 검사를 실행. 필수 체크·브랜치 보호는 저장소 운영자가 설정 |

웹훅에는 각각 `DARKOPS_ZENDESK_SECRET`, `DARKOPS_GITHUB_SECRET` 환경 변수가 필요하다. ZIP에는 키가 없다. 운영 연결에는 인증된 수신 경로와 회사 측 권한이 필요하다. 현재 Zendesk·Slack·CMS로 전송하거나 게시하는 작업은 수행하지 않는다. CI의 로컬 등가는 `python ci_guard.py --diff <Git diff 파일>`이다. [Zendesk 서명 규격](https://developer.zendesk.com/documentation/webhooks/verifying/) · [GitHub 서명 규격](https://docs.github.com/en/webhooks/using-webhooks/validating-webhook-deliveries)


## 공개 배포와 최종 검증 재현

외부 관찰자 동기화에 사용한 선택적 Worker 소스·D1 마이그레이션·빌드 방법은 [공개 관찰 링크 배포](deployment/README.md)에 있다. Windows에서만 실행하거나 파일로 연습할 때는 이 구성요소의 설치가 필요하지 않다. 공개 시연 페이지에서 관찰 링크를 생성해야 별도 기기에 집계가 공유된다. 준비되지 않은 네트워크, 최초 공유 전, 비공개 브라우저 저장소는 각각 독립적인 연습 상태로 취급한다.

Windows 전체 검사에 더해, Node 22.13 이상에서 브라우저 어댑터를 검사할 수 있다.

~~~powershell
.\.venv\Scripts\python.exe -B export_demo.py
node --test tests/test_browser_demo.mjs
~~~
