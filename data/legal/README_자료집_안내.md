# 엔세이피아 법률·컴플라이언스 문서자료집 (원문 전문 보강판)

수집·보강일: 2026-12-08
수집 범위: ENSAPIA 코퍼레이트, Livly Island, Pokecolo, Pokecolo Twin, Hello Kitty Sweet Days/Party
언어: KO / JA / EN

## 보강 내역
- 기존 30개 법률·컴플라이언스 마크다운 파일에 누락되어 있던 **원문 본문 전문을 전부 실제 수집·수록**했습니다.
- Next.js SPA로 빈 HTML만 반환되던 `pokecolotwin.jp/settlement/`, `/ebizrule/`, `/rules/`는 WordPress REST API 백엔드(`pokecolotwin.wpcomstaging.com/wp-json/wp/v2/pages/{id}`)를 통해 전문을 확보·반영했습니다.
- Cloudflare/Zendesk 403이 뜨던 Pokecolo 관리국 문서는 Help Center API(`api/v2/help_center/ja/articles/...`)와 연결된 실제 본문 페이지(`ensapia.com/legal/group-service-privacy/`, `pokecoloinfo.com/rules/`)를 함께 수록했습니다.
- `s.pokecolotwin.jp/legal/rules.html`·`policy.html`은 Vue 빈 셸임을 확인하고, 실제 본문(`/rules/` 및 `ENSAPIA 그룹 서비스 개인정보처리방침`)을 반영했습니다.
