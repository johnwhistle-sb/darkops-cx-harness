# ENSAPIA Dark-Ops CX · 다국어 정책 검수 데스크

[공개 작업함 열기](https://cx-faq-review-gachon.johnwhistle000.chatgpt.site/final/) · [배포 버전과 Git 커밋](https://cx-faq-review-gachon.johnwhistle000.chatgpt.site/final/release.json) · [변경 이력](CHANGELOG.md)

## 공개 브라우저 시연

공개 화면 소스는 [public-desk/](public-desk/)에 있다. 시연은 리블리 아일랜드 일본어판의 교환 기능 안내를 영어·번체 원문과 대조하는 건에서 시작한다. 검토를 보류하면 사유가 같은 브라우저에 저장된다. 검토 화면의 적용은 연습용 안내에만 반영된다.

브라우저에서 바로 확인하려면 [보호자 결제](https://cx-faq-review-gachon.johnwhistle000.chatgpt.site/final/?case=minor), [기기 변경](https://cx-faq-review-gachon.johnwhistle000.chatgpt.site/final/?case=transfer), [IP 사용 범위](https://cx-faq-review-gachon.johnwhistle000.chatgpt.site/final/?case=rights) 중 하나를 연다. 다운로드한 공개 ZIP은 전체를 풀어 index.html을 연다. 기기 간 보기 전용 집계 공유와 서버의 선택적 말투 생성은 호스팅 환경에서 사용한다.

GitHub의 공개 화면 릴리스는 `v2.2.0-rc.N` 태그에서 만든다. GitHub Actions가 테스트를 실행해 웹 자산 7개와 커밋을 담은 `release.json`을 공개 ZIP으로 묶고 SHA256SUMS를 발행한다. [배포·복구 절차](docs/release-operations.md)

## Windows 검수 환경

저장소 루트의 Flask 앱과 Windows 패키지는 [v1.1.2](https://github.com/johnwhistle-sb/darkops-cx-harness/releases/tag/v1.1.2) 계열이다. 아래 실행·역할·로컬 모델 안내는 이 환경에 적용된다. 최신 웹 작업함을 열 때는 위의 공개 시연 주소를 사용한다.

작업자를 교체할 때는 [인수인계 절차와 검수서](docs/handover.md)에서 담당자별 목표와 증거 제출 방법을 확인한다.

[IP 범위 대조 시연](https://cx-faq-review-gachon.johnwhistle000.chatgpt.site/final/?case=rights) · [현재 배포 버전·커밋](https://cx-faq-review-gachon.johnwhistle000.chatgpt.site/final/release.json) · [GitHub 릴리스](https://github.com/johnwhistle-sb/darkops-cx-harness/releases) · [현장 검증 기준](docs/field-pilot.md)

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
