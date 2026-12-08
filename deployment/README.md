# 다른 기기에서 보는 Eval 집계 배포

Windows 로컬 하네스는 상위 폴더의 run_windows.bat로 실행한다. 이 폴더는 별도의 HTTPS 테스트 주소에서 한 브라우저의 합성 시연과 다른 브라우저의 읽기 전용 화면을 연결할 때 쓴다. Cloudflare Workers와 D1을 사용한다.

## 빌드와 테스트

ZIP 전체를 풀고 이 폴더에서 Node.js 22.13 이상으로 실행한다. 빌드와 테스트에는 추가 npm 패키지가 필요 없다.

~~~powershell
node build.mjs
node test.mjs
~~~

빌드는 상위 폴더에서 HTML, 제목 색인, 스타일과 화면 스크립트 등 공개 파일 7개만 읽어 dist/server/index.js를 만든다. SQLite 원문 DB, 문의 원문과 상담원 기록은 배포 파일에 포함하지 않는다. 테스트는 별도의 임시 빌드와 메모리 SQLite에서 첫 방문, 19→20건, 같은 이벤트의 중복 전송, 관찰자 조회와 별도 방문자의 기록 분리를 확인한다.

## 본인 계정으로 배포

Wrangler에서 본인 계정에 로그인하고 D1 데이터베이스를 생성한다.

~~~powershell
npx wrangler login
npx wrangler d1 create darkops-final-eval
Copy-Item wrangler.example.jsonc wrangler.jsonc
~~~

wrangler.jsonc의 database_id를 생성 결과의 ID로 바꾸고, name을 자신의 Worker 이름으로 정한다. D1 바인딩 이름은 DB를 유지한다. 아래 명령은 **선택한 계정의 원격 데이터베이스에 마이그레이션을 적용하고 Worker를 게시**한다. [D1 명령 설명](https://developers.cloudflare.com/d1/cli-commands/)

~~~powershell
node build.mjs
npx wrangler d1 migrations apply darkops-final-eval --remote
npx wrangler deploy
~~~

출력된 HTTPS 주소의 /final/에 접속한다. 시연 브라우저에서 **보기 전용 링크**를 생성해 다른 기기로 연다. 작성 브라우저에서 일반 초안을 복사하거나 모바일 임시 안내를 승인하면 관찰자가 같은 표본 번호와 집계를 확인할 수 있다. 승인과 이후 복사가 동일 표본에 속하면 행동 이력은 늘어도 표본 수는 한 번만 늘어난다.

작성 권한은 작성 브라우저의 보안 쿠키에 묶이고 읽기 권한은 임의의 공유 주소로 전달된다. DB에는 허용된 서비스·언어·행동·시각, 중복 방지 식별자와 재실행 합계만 저장한다. 최근 행동 100건을 보여주며 방 하나에 최대 400건을 저장한다. 읽기 화면에서 보이는 집계는 해당 시연 브라우저가 동기화한 합성 사례 결과다. Windows 하네스의 운영 DB, 회사 티켓, 모델 정확도와 각각 구분한다.
