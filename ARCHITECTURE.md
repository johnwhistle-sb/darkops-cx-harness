# ENSAPIA Dark-Ops CX 아키텍처 및 인계 안내

**대상 릴리스** `v1.1.2` · **소스 커밋** `5efedb0307b3da4b96607e5e66bc254f225d7d6e` · **검증일** 2026년 12월 9일

게임의 운영 조건이 불분명한 문의를 받으면, 상담원은 해당 게임·언어의 공식 안내를 찾고 그 문서로 확인할 수 있는 범위를 판단해야 한다. 이 해커톤 MVP는 그 과정에서 고객에게 보여줄 문구, 추가 확인에 필요한 자료, 판단을 맡을 담당 역할을 한 검토 번호로 연결한다.

| 처음 확인할 항목 | 바로가기 |
| --- | --- |
| 로그인 없이 보호자 결제 사례 열기 | [공개 시연](https://cx-faq-review-gachon.johnwhistle000.chatgpt.site/final/?case=minor) |
| 일본어 기기 변경 사례 열기 | [포케코로 트윈 시연](https://cx-faq-review-gachon.johnwhistle000.chatgpt.site/final/?case=transfer) |
| 소스 · Windows 실행본 · 체크섬 | [비공개 GitHub 저장소](https://github.com/johnwhistle-sb/darkops-cx-harness) · [v1.1.2 릴리스](https://github.com/johnwhistle-sb/darkops-cx-harness/releases/tag/v1.1.2) |
| 지금 시연 중인 버전 확인 | [배포 버전](https://cx-faq-review-gachon.johnwhistle000.chatgpt.site/final/release.json) · [공개 자산 해시](https://cx-faq-review-gachon.johnwhistle000.chatgpt.site/final/integrity.json) |

## 1. 검토 한 건의 흐름

```mermaid
flowchart LR
    A[상담원 문의 또는 PR 변경분] --> B[서비스·언어·문의 조건 식별]
    B --> C[SQLite FTS5 검색 및 근거 검증]
    C --> D{정책 판정}
    D -->|검증된 일반 안내| E[초안과 말투 선택]
    D -->|정책 예외·개별 판단| F[복사 잠금 및 담당자 배정]
    D -->|일치 근거 없음| G[생성 거절]
    D -->|비정책 PR| H[알림 생략]
    F --> I[지정 담당자가 사유와 함께 임시 안내 승인 또는 반려]
    E --> J[서버가 복사 직전 다시 검사]
    I -->|승인된 중간 안내| J
    J --> K[상담원 행동 기록 및 Eval 재실행]
```

보호자 결제 사례에서는 한국어 FAQ에서 미성년자의 구매 절차를 보호자와 함께 확인하라는 문구를 찾는다. 이 FAQ를 검토 자료로 표시하고 고객 답변 복사는 잠근다. 담당자는 해당 거래의 사용 내역과 적용 기준을 확인한 뒤 중간 안내 문구를 승인할 수 있다. 고객 통지와 실제 환불 처리는 후속 업무다. [공식 FAQ](https://sweetdaysgl.zendesk.com/hc/ko/articles/900001189943)

## 2. 어디서 무엇이 실행되는가

| 구성 | 역할 | 주요 파일 |
| --- | --- | --- |
| 상담·승인·Eval 화면 | 한국어·일본어·영어 UI, 출처 드로어, 말투 선택, 복사 잠금, 제목 중심 승인 큐 | `index.html`, `assets/desk.js`, `assets/desk.css`, `assets/i18n.js` |
| Windows 로컬 서버 | Flask가 입력과 세션 역할을 확인하고 검토 번호 발급, 승인·반려, 복사 요청을 처리 | `app.py`, `desk_api.py`, `run_windows.bat` |
| 지식 색인·판정 | 게임, 언어, 테넌트, 실제 인용 문장, 격리 상태를 대조. 답변 근거와 검토 참고자료를 구분 | `ensapia_cx.db`, `build_db.py`, `cx_policy.py`, `risk_references.py` |
| 인계와 권리 범위 비교 | 담당자에게 요청할 승인 근거를 조립. 자산·시장·사용 목적·채널·날짜가 하나의 승인 행에 함께 부합하는지 검사 | `evidence_handoff.py`, `localization.py` |
| 업무 상태·회귀 | 판정과 근거 스냅샷, 담당자 판단, 복사·편집·보류 이력, 재실행 표본을 SQLite에 보관 | `review_store.py`, `runtime/reviews.sqlite3` |
| 선택적 로컬 모델 | 준비된 노트북의 Qwen3-4B가 내부 메모의 확인 항목과 표현 선택을 도움. 모델이 응답하지 않으면 오프라인 문구를 사용 | `memo_generator.py` |
| 공개 시연 | 브라우저가 합성 프리셋과 사전 검증한 공식 발췌를 재생. 관찰 링크를 공유하면 Worker와 D1이 허용된 표본·행동 메타데이터만 전달 | `export_demo.py`, `assets/demo.js`, `deployment/` |

Windows판은 동봉한 SQLite에서 직접 검색한다. 공개 시연은 등록된 사례와 발췌를 사용하고 방문자의 연습 기록을 해당 브라우저에 보관한다. 보기 전용 링크를 켜도 문의 원문, 편집한 답변, 인계 사유는 관찰자에게 전달되지 않는다.

## 3. 근거와 권한

- **색인 747건**은 공식 FAQ 708건, 법률·지원 참고파일 30건, 시연용 SOP 4건, 응대 템플릿 5건으로 구성된다. 공개 목록 738건 중에는 본문을 확보하지 못한 참고파일도 있다. 격리는 담당자가 별도로 지정하는 상태다.
- **관련 문서와 처리 권한을 구분한다.** 보호자 결제, 배너 확률, 기기 변경의 세 고위험 사례에는 서비스와 언어가 맞는 공식 참고문서가 붙는다. 신규 협업 굿즈 판매 사례는 작품별 판매 허가 근거가 없어 권리 담당자 확인으로 남는다.
- **역할은 서버에서 적용한다.** BPO 상담원은 본인 검토를 열고 허용된 문구를 복사한다. 지정 담당자는 자신에게 배정된 건을 승인·반려하고, 본사 역할은 회귀와 문서 격리를 관리한다. 화면의 탭 선택만으로 상위 역할을 부여하지 않는다. 데모에서는 로컬 실행기가 일회성 연결을 발급한다.
- **IP 범위 대조는 읽기 전용이다.** 가상 자산 ‘리본여우’의 일본 게임 배너 노출과 한국 온라인 굿즈 판매 요청을 비교할 수 있다. 조건이 모두 맞아도 기존 고객 답변의 복사 잠금은 유지된다. [권리 범위 시연](https://cx-faq-review-gachon.johnwhistle000.chatgpt.site/final/?case=rights)

## 4. 실행과 확인

Drive의 `darkops-cx-v1.1.2-windows.zip`은 전체 Windows 패키지다. 압축을 전부 풀고 **`run_windows.bat`**를 실행하면 BPO 화면이 열린다. 64비트 Python 3.10 이상이 필요하며, 최초 실행은 Flask 설치를 위해 인터넷을 사용한다. `darkops-cx-v1.1.2-public.zip`에는 배포용 공개 파일 8개가 들어 있다. 두 ZIP의 SHA-256은 함께 전달한 `SHA256SUMS`에 있다.

```powershell
.\run_windows.bat --check
.\run_windows.bat
# 별도 PowerShell 창에서 지역 법무·결제 담당자로 실행
.\run_windows.bat --role ops --owner REGIONAL_LAW --open
```

2분 시연은 **보호자 결제 → 공식 참고문구와 복사 잠금 확인 → 지정 담당자가 사유를 남겨 임시 안내 승인 → Eval 확인** 순서로 진행한다. 첫 추가 사례가 기록되면 표본은 19건에서 20건이 된다. 같은 건의 승인과 후속 복사는 한 표본의 서로 다른 행동으로 기록된다.

## 5. 릴리스와 검증 범위

비공개 GitHub에서 버전 태그를 푸시하면 Actions가 테스트를 수행하고 해당 커밋에서 Windows ZIP·공개 ZIP·체크섬을 생성한다. 호스팅에는 공개 ZIP의 허용 목록만 반입한다. 이번 인계에서 Python 테스트 **68건**, 브라우저 어댑터 테스트 **9건**, 현재 기준 골든 회귀 **19/19**를 재실행했다. 원본 기대표로 평가하면 **14/19**다. 직접 인용할 근거가 부족한 5문항의 기대값을 사람 검토로 변경한 이력을 유지한다. 배포 원본은 **8/8**, 외부에서 수신한 비HTML 파일은 **7/7** 해시가 일치했다. HTML에는 호스팅 계층의 스크립트가 추가된다. [GitHub Actions 실행 기록](https://github.com/johnwhistle-sb/darkops-cx-harness/actions/runs/48126839809) · [배포 절차](https://github.com/johnwhistle-sb/darkops-cx-harness/blob/v1.1.2/docs/release-operations.md)

웹훅 수신 어댑터와 실제 Git diff에 대한 CI 검사는 합성 요청과 테스트 저장소로 검증했다. 엔세이피아의 실서비스 Zendesk·Slack·사내 CMS 쓰기, SSO, 현업 상담원 처리시간 및 실제 ROI는 현장 검증 대상으로 남아 있다. [현장 비교 실험안](https://github.com/johnwhistle-sb/darkops-cx-harness/blob/v1.1.2/docs/field-pilot.md)
