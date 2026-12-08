# 비공개 소스의 버전을 공개 시연으로 배포하기

소스의 기준은 [비공개 GitHub 저장소](https://github.com/johnwhistle-sb/darkops-cx-harness)다. `v1.0.0`은 이전 Windows ZIP을 복원한 기준 버전이며 커밋은 `93c49180c14b046869b392f38e4fed3dea8a6373`이다. 다음 순서는 `v1.1.1`을 예로 든다.

## 1. 태그와 릴리스 파일

검토를 마친 커밋이 기본 브랜치에 올라간 뒤 해당 커밋에 새 `v*` 태그를 푸시한다. `.github/workflows/release.yml`은 비공개 저장소에서 Python·브라우저·배포 회귀를 실행하고, 태그가 가리키는 커밋 파일로 Windows ZIP, 공개 ZIP, `SHA256SUMS`를 만든다. 게시 작업은 비공개 상태와 태그 커밋을 재확인하고 세 파일을 검증한 후 GitHub Release를 게시한다. 기존 자산이 있으면 바이트가 일치하는지 검사한다. 원격 Actions 결과는 해당 태그의 실행 기록에서 확인한다. [릴리스 목록](https://github.com/johnwhistle-sb/darkops-cx-harness/releases) · [워크플로](../.github/workflows/release.yml)

## 2. 공개 파일 반입

PowerShell에서 비공개 소스 체크아웃을 연다. `$version`은 배포할 태그이고 `$assetDir`은 [해당 릴리스](https://github.com/johnwhistle-sb/darkops-cx-harness/releases/tag/v1.1.1)의 `darkops-cx-v1.1.1-public.zip`과 `SHA256SUMS`를 내려받은 디렉터리다.

~~~powershell
$version = 'v1.1.1'
git fetch origin --tags
$commit = (git rev-parse --verify "refs/tags/${version}^{commit}").Trim()
$assetDir = (Resolve-Path (Join-Path $env:USERPROFILE "Downloads\darkops-release\$version")).Path
$archive = Join-Path $assetDir "darkops-cx-$version-public.zip"
$sums = Join-Path $assetDir 'SHA256SUMS'
~~~

위 변수들이 있는 PowerShell에서 Sites 호스팅 체크아웃의 루트(`scripts/import-final-release.py`가 있는 폴더)로 이동해 아래를 실행한다. 반입기는 공개 ZIP 체크섬과 내장 `release.json`의 태그·전체 커밋을 확인한다. HTML·CSS·JavaScript 일곱 파일과 버전 표식 하나만 `web/final/`에 설치한다. Windows ZIP과 DB는 이 과정에 사용하지 않는다.

~~~powershell
python -B scripts/test-import-final-release.py
python -B scripts/import-final-release.py --archive $archive --checksums $sums --version $version --commit $commit
node scripts/build.mjs
node scripts/test-worker.mjs
node scripts/test-final-room.mjs
~~~

## 3. 게시 후 검수 및 되돌리기

기존 Sites 프로젝트의 호스팅 체크아웃에서 검증된 변경을 커밋·패키징하고 해당 버전을 현재 공개 대상으로 배포한다. GitHub Release 게시와 Sites 배포는 각각의 작업이다. 공개 서버는 `/final/release.json`을 `application/json`으로 제공한다. 게시 후 다음 비교가 통과해야 태그와 배포 버전이 일치한다.

~~~powershell
$origin = 'https://cx-faq-review-gachon.johnwhistle000.chatgpt.site'
$live = Invoke-RestMethod "$origin/final/release.json"
if ($live.version -ne $version -or $live.commit -ne $commit) { throw '공개 버전과 Git 태그의 커밋이 다릅니다.' }
~~~

### Worker 원본과 브라우저 전달 결과

배포 시 공개 ZIP 8개 파일을 Worker의 응답 표에 담는다. 빌드 코드는 여기에 저장한 실제 UTF-8 내용으로 각 파일의 SHA-256을 계산해 /final/integrity.json을 만든다. 이 표에는 버전·전체 커밋·알고리즘·원본 8개 파일의 해시가 담긴다. 태그에서 독립적으로 확인한 커밋과 비공개 릴리스에서 받은 공개 ZIP을 기준으로 삼는다.

비공개 소스 체크아웃 루트에서 다음 명령을 실행한다. 인증 정보 없이 공개 URL에 GET을 보낸다.

~~~powershell
python -B deployment/verify_public_release.py --archive $archive --version $version --commit $commit --origin $origin
~~~

| 확인 대상 | 판정 |
| --- | --- |
| Worker 빌드 원본 | ZIP의 파일명·릴리스 ID와 빌드 해시 8/8이 일치해야 한다. |
| 공개 HTTP의 JS·CSS·버전 표식 | HTML 외 7개 파일은 응답 바이트와 ZIP 원본이 각각 일치해야 한다. |
| 공개 HTML | 원본과 동일하면 byte_identical이다. 현재 Cloudflare 전송 경로에서는 HTML의 닫는 body 태그 직전에 플랫폼 스크립트가 추가되는 경우가 관찰됐다. 도구는 원본 바이트 전체 보존, 알려진 삽입 위치·단일 스크립트 형태, 앱 요소와 스크립트 참조를 확인해 cdn_script_before_body_close로 별도 기록한다. 다른 변경은 검사를 실패시킨다. |
| 브라우저 실행 | HTML 구조 검사를 마친 뒤 새 브라우저에서 공개 데스크가 표시되는지, 합성 문의의 근거 요청 카드·복사·관찰 링크가 동작하는지 별도로 확인한다. 스크립트 표식만으로 정상 렌더링이나 제공자 신원을 입증할 수 없다. |

Cloudflare 스크립트가 추가된 경우 기록 예시는 **원본 8/8, 비HTML 전송본 7/7, HTML 플랫폼 삽입 확인, 브라우저 실측 결과**다. 해당 응답은 HTML 바이트 동일로 집계하지 않는다. 사이트 관리자가 CDN 설정을 변경할 필요는 없다. 버전 표식이 없는 개발용 빌드는 릴리스와 원본 해시 URL을 제공하지 않는다.

오류가 발견되면 일치가 확인된 이전 Sites 배포 버전을 선택한다. 매니페스트가 있는 이전 GitHub 릴리스에서는 그 태그·커밋·공개 ZIP으로 2~3단계를 다시 실행할 수도 있다. 다시 게시한 뒤 같은 URL로 커밋과 파일을 확인한다.
