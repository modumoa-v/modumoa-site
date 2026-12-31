# 모두모아 (modumoa-site)

오늘 마감 이벤트·퀴즈 정답·금융 비교를 정리해 보여 주는 정적 사이트입니다.
Astro(정적 출력) + Tailwind CSS 로 빌드하고 Cloudflare Workers Static Assets 로 배포합니다.

## 화면 구성

| 주소 | 내용 |
| --- | --- |
| `/` | 이벤트 목록. 앞부분만 HTML 에 담고 나머지는 `/partials/deals-rest/` 에서 불러온다 |
| `/deal/<id>/` | 이벤트 상세. 정답 → 참여 버튼 → 조건 순. 마감 후 30일 동안 「마감」 표시로 유지 |
| `/events/all/` | 전체 목록 (60건씩 페이지 나눔) |
| `/daily/`, `/daily/<글>/` | 오늘의 정리와 날짜별 글 |
| `/quiz/` | 오늘의 퀴즈 정답 — 앱테크 퀴즈(토스·캐시워크·신한 쏠·KB 등, 데일리 글의 `apptech`)를 앱별로. 이벤트 퀴즈 정답은 홈 「정답 확인」에 그대로 둔다 (`src/pages/quiz.astro`) |
| `/parking/` | 파킹통장 실효 금리 순위 |
| `/cards/` | 신용카드 신규 캐시백 비교 |
| `/calc/interest/`, `/calc/childbirth/` | 세후 이자 계산기, 출산·육아 지원금 계산기 |
| `/calc/salary/` | 연봉 실수령액 계산기 |
| `/calc/parental-leave/` | 육아휴직 급여 계산기 |
| `/guides/`, `/guides/<글>/` | 생활 혜택 가이드 |
| `/my/` | 찜·참여 완료·발표일 기록 (브라우저 저장, 색인 제외) |
| `/about/` `/contact/` `/terms/` `/privacy/` | 안내 문서 |
| `/rss.xml` `/calendar.ics` `/ads.txt` `/robots.txt` `/sitemap-index.xml` | 구독·검색엔진용 |
| `/nine.json` | 오늘의 추천 아홉 개. 아침 글을 쓰는 쪽이 `next` 를 읽는다 (DATA.md) |
| `/events-easy.json` `/llms.txt` `/llms-full.txt` | AI 도구가 읽는 목록 |
| `/og/…png` | 공유 미리보기 이미지 (빌드 때 생성) |

## 시작하기

```bash
npm ci
npm run dev        # 개발 서버
npm run build      # 정적 빌드 → dist/
npm run preview    # 빌드 결과 미리보기
```

Node.js 22 이상 (`.node-version` 은 22.24.0).

## 데이터 갱신

공급 형식은 [DATA.md](./DATA.md) 에 있습니다.

```bash
npm run sync-events            # ../events.json → src/data/events.json
npm run check:data             # 푸시 전 점검 (DATA.md)
```

날짜 계산(D-day, 오늘 마감, 마감 처리)은 **빌드 시점의 한국 날짜**를 기준으로 합니다.
데이터가 바뀌지 않는 날에도 자정 이후 한 번은 다시 빌드해야 「오늘 마감」 목록과 사이트맵이 맞습니다.
화면의 D-day 표시는 브라우저에서 한 번 더 계산하므로 빌드가 늦어도 숫자는 틀리지 않습니다.

## 환경변수

전부 선택값이며 [.env.example](./.env.example) 에 목록이 있습니다. 식별자와 연락처는 저장소에 넣지 않고
Cloudflare 대시보드의 빌드 변수로만 넣습니다. 비워 두면 관련 태그가 한 줄도 출력되지 않습니다.

- `SITE_URL` — 도메인을 연결하면 반드시 설정합니다. canonical·OG·사이트맵·RSS 의 기준입니다.
- `PUBLIC_GA_ID` · `PUBLIC_CF_BEACON_TOKEN` · `PUBLIC_LOG_ENDPOINT` — 방문 통계 (아래 참고)
- `PUBLIC_ADSENSE_*` — 광고. 게시자 ID 와 슬롯 ID 가 모두 있어야 지면이 나옵니다.
  `PUBLIC_ADSENSE_SLOT_SIDE` 는 PC(1800px 이상) 사이드바에만 나오는 세로형 1개입니다.
- `PUBLIC_DONATE_URL` · `PUBLIC_REQUEST_URL` — 「☕ 개발자에게 커피 한 잔」·「💬 기능·이벤트 요청하기」 카드. 값을 넣은 카드만 나옵니다.
  화면이 1800px 이상이면 본문 옆 사이드바(스크롤을 따라옴), 그보다 좁으면 본문 끝(계산기·파킹통장은 결과 바로 아래)에 붙습니다.

## 나중에 바꿀 때

자주 바뀔 만한 값은 아래 네 곳에 모아 두었습니다. 페이지 파일을 하나씩 고칠 필요가 없습니다.

| 바꾸고 싶은 것 | 고칠 곳 |
| --- | --- |
| 본문 폭, 사이드바가 뜨는 화면 폭, 사이드바 폭, 긴 글 문단 폭 | `src/styles/global.css` 맨 위의 `@theme` · `:root` (`--container-site` · `--breakpoint-side` · `--side-w` · `--prose-w`) |
| 첫 화면 카드 수, 「○개씩 보기」 선택지·기본값, 기본 보기 방식(격자·목록), 인피드 광고 위치, 홈의 글·가이드 개수 | `src/lib/ui.ts` |
| 홈 목록의 정렬 선택지·기본 정렬(`LIST.sorts` · `LIST.defaultSort`), 정렬 점수 가중치(`RECOMMEND`), 카드에 보여 줄 태그 수(`CARD.maxTags`) | `src/lib/ui.ts` (정렬 함수는 `src/lib/events.ts` 의 `SORTERS` 와 `src/pages/index.astro` 스크립트의 `SORTERS` 가 같아야 한다) |
| 탭 순서·이름, 사이트 이름·설명 | `src/lib/site.ts` (`TABS` · `SITE`) |
| 난이도·플랫폼 칩 구성 | `src/lib/events.ts` (`LEVELS` · `PLATFORMS`) |
| 후원·요청 카드, 광고, 방문 통계, 도메인, 문의 메일 | Cloudflare 빌드 변수 (아래 「환경변수」) — 값을 비우거나 이름 뒤에 `_OFF` 를 붙이면 꺼진다 |
| 제휴 카드(애드픽·링크프라이스 등) | `src/data/affiliates.json` (`DATA.md` 참고) |

- 본문 폭을 바꾸면 `--breakpoint-side` 도 같이 봅니다: (본문 폭 + 사이드바 2칸 + 1rem) 이상이어야 사이드바가 본문을 좁히지 않습니다.
- 페이지에서는 `max-w-site`(본문 폭), `side:`(사이드바가 뜨는 폭부터), `@site:`(본문 칸이 본문 폭 이상일 때)만 씁니다. 숫자를 직접 쓰지 않습니다.

## 방문 로그 보기 (이 PC 에서만)

웹에는 관리자 화면이 없습니다. 사이트(Cloudflare)는 방문 로그를 **쌓기만** 하고, 운영자가 자기 PC 로 내려받아 그 PC 안(`http://127.0.0.1:4390`)에서만 봅니다. 조회 화면은 이 PC 밖에서는 열리지 않고(127.0.0.1 에만 연결), 내려받은 로그와 키는 `.logs/` 에만 있으며 저장소에 올라가지 않습니다.

```bash
npm run logs          # 새 로그 내려받기 + 조회 화면 열기
npm run logs:pull     # 내려받기만
npm run logs:view     # 조회 화면만 (이미 받아 둔 것으로)
npm run logs:serve    # 조회 화면을 띄워 두고 10분마다 자동으로 내려받기 (창 없이 켜 두는 용도)
```

- **키**: Cloudflare 대시보드 → Workers & Pages → `modumoa-site` → Settings → **Variables and Secrets** 에 **Secret** 으로 넣은 `ADMIN_PASSWORD` 값입니다 (12자 이상, 빌드 변수가 아니라 실행 변수). 처음 `npm run logs:pull` 을 하면 터미널이 키를 묻습니다(입력한 글자는 보이지 않음). `node tools/logs.mjs pull --remember` 로 받으면 `.logs/key` 에 저장해 다음부터 묻지 않습니다. 환경변수 `MODUMOA_KEY` 로 줘도 됩니다.
- **잠금**: 내려받기 통로(`/api/pull`)는 키가 없거나 틀리면 사이트의 「없는 페이지(404)」와 똑같이 응답해, 통로가 있다는 것부터 드러내지 않습니다. 키를 **한 번** 틀리면 그 IP 는 1시간 잠기고(잠긴 동안에는 맞는 키도 통하지 않음), 전체에서 10분 안에 10번 틀리면 10분 동안 모두 잠깁니다. `logs:serve` 는 틀렸다는 응답을 받으면 자동 내려받기를 멈춥니다.
- **자동 내려받기**: `logs:serve` 는 절대 입력을 기다리지 않습니다. 저장된 키(`.logs/key` 또는 `MODUMOA_KEY`)가 있을 때만 시작 직후와 이후 10분마다(`--interval <분>`) 내려받고, 키가 없으면 화면 위쪽에 안내만 띄웁니다. 화면의 「지금 내려받기」 버튼도 같은 규칙입니다.
- **PortSwitch 등록 예시**: id `modumoa-admin`, port `4390`, dir `C:\new_web`, cmd `node tools\logs.mjs serve --no-open`, url `http://127.0.0.1:4390/`.
- **도메인을 바꾸면**: 환경변수 `MODUMOA_SITE=https://새도메인` 을 주거나 `--site` 로 알려 줍니다. 기본값은 `astro.config.mjs` 의 기본 주소입니다. 받아 둔 로그가 다른 주소의 것이면 `node tools/logs.mjs pull --reset` 으로 처음부터 다시 받습니다.
- **보이는 것**: 유입(채널·들어온 사이트와 주소·검색어·캠페인·첫 화면) → 방문 목록(IP·지역·통신사·기기·들어온 곳, 줄을 누르면 그 방문에서 본 화면과 누른 것이 순서대로) → 많이 본 이벤트·화면 → 누른 버튼·검색어 → 제휴·광고 노출과 클릭 → 접속 환경 → 오류. 「내 접속 제외」를 켜면 내 IP 로 등록한 접속이 모든 집계에서 빠집니다.
- **저장하는 것**: 화면 주소, 들어온 곳, 누른 것, 기기·브라우저·운영체제 종류, 지역(국가·시도·도시)·통신사, **접속 IP 주소**, **탭 방문 번호**(탭을 닫으면 사라지는 무작위 값 — 쿠키·기기 간 추적 ID 는 없음). 서버는 35일, 이 PC 의 사본은 90일(`--keep-days`) 뒤 지웁니다. 이 내용은 `/privacy/` 에 그대로 적혀 있으니, 수집 항목을 바꾸면 같이 고칩니다.
- **구성**: `worker/index.js`(로그 수신 `/api/log` · 내려받기 `/api/pull`), `tools/logs.mjs`(내려받기 · 집계 · 조회 서버), `tools/log-viewer.html`(화면). 저장소는 Durable Object(SQLite)라 따로 만들 것이 없습니다. 기준값(보관 기간 · 하루 저장 한도 · 잠금 시간)은 `worker/index.js` 맨 위에 있습니다.
- **자동 접속 구분**: 데이터센터 망(구글 클라우드·AWS 등)이나 자동화 도구로 보이는 방문은 방문 목록에 「자동 접속」으로 표시하고 근거를 보여 줍니다. 머리의 「자동 접속 제외」를 켜면 모든 집계에서 빠집니다. 판정은 이 PC 의 조회 도구(`tools/logs.mjs` 의 `judgeVisit`)가 하며, 서버에 쌓인 기록은 그대로입니다.
- **속도**: 방문자의 브라우저가 화면마다 한 번 잰 값(서버 첫 응답·첫 내용·가장 큰 내용이 뜨기까지·화면 밀림)을 화면 종류별·기기별 중앙값과 75번째 백분위로 보여 줍니다. 표본이 20건 미만이면 「적음」으로 표시합니다.
- **한도**: Cloudflare 무료 요금제 기준 하루 로그 6만 건까지 저장합니다. 한 번에 받은 묶음을 한 행으로 써서 하루 쓰기 한도(10만 행) 안에 머뭅니다. 한도를 넘기면 저장소가 오전 9시(한국)까지 멈추고 그동안의 기록은 남지 않습니다. 사이트 자체는 영향받지 않습니다.
- **로컬에서 시험하기**: `npm run build` 뒤 `npx wrangler dev --port 8795 --var ADMIN_PASSWORD:<시험용 값>`, 다른 터미널에서 `node tools/logs.mjs pull --site http://127.0.0.1:8795`.
- 자체 로그를 끄려면 빌드 변수 `PUBLIC_LOG_ENDPOINT=off`.

## 방문 로그

`src/scripts/track.ts` 가 모든 페이지에서 아래 이벤트를 기록합니다.

| 이벤트 | 기록 시점 | 주요 값 |
| --- | --- | --- |
| `page_view` | 화면을 열 때 | `page_type`, `item_id`, `referrer_host` · 자체 로그에만: `vp`(보이는 크기, 100px 단위), `dpr`, `dark`, `conn`, `touch` |
| `deal_click` | 목록에서 이벤트를 누를 때 | `item_id`, `section`, `position` |
| `outbound_click` | 원문·금융사 등 외부 링크 | `link_host`, `item_id`, `section` |
| `affiliate_click` | 「제휴」 링크 | `link_host`, `label` |
| `nav_click` | 그 밖의 사이트 안 링크 | `link_path`, `section` |
| `button_click` | 필터·탭·더 보기 등 버튼 | `label`, `button_key`, `state` |
| `done_toggle` · `save_toggle` | 완료·찜 표시 | `item_id`, `state` |
| `search` | 검색어 입력 (1.5초 멈췄을 때) | `search_term` |
| `input_use` | 계산기·금액 입력, 선택 상자 | `field`, `value` |
| `faq_open` | FAQ 를 펼칠 때 | `label` |
| `scroll_depth` | 25·50·75·90% 지점 | `percent` |
| `ad_view` | 광고·제휴 지면이 절반 이상 보일 때 | `placement`, `kind` |
| `page_leave` | 화면을 떠날 때 | `stay`, `max_scroll` · 자체 로그에만: `sec`(머문 초), `clicks`, `first_click`(처음 누르기까지 초), `seen`(목록에서 보인 이벤트 번호), `seen_n` |
| `page_return` | 다른 앱·탭으로 나갔다 돌아올 때 (자체 로그에만) | `away`, `after`, `item_id` |
| `dead_click` | 링크·단추가 아닌 글자·그림을 누를 때, 화면마다 3번까지 (자체 로그에만) | `label`, `section` |
| `copy` | 글자를 복사할 때 (자체 로그에만, 내용은 남기지 않음) | `section`, `item_id` |
| `search_empty` | 검색 결과가 0건일 때 (자체 로그에만) | `search_term` |
| `perf` | 화면을 떠날 때 한 번 (자체 로그에만, GA4 로는 보내지 않음) | `ttfb`(나눈 것 `pre`·`dns`·`tcp`·`tls`·`wait`·`body`), `fcp`, `lcp`, `load`, `cls`(×1000) |
| `pwa_install` · `js_error` | 홈 화면 추가, 스크립트 오류 | |

개인정보를 덜 남기기 위해 다음을 지킵니다.

- 쿠키나 기기에 오래 남는 방문자 ID 는 만들지 않습니다. 한 번의 방문 안에서 동작을 잇는 「탭 방문 번호」(sessionStorage, 탭을 닫으면 사라짐)만 쓰고, 접속 IP 는 서버가 받아 적습니다.
- 주소의 쿼리스트링은 `utm_*` · `f` · `source` 만 남깁니다 (검색어 `?q=` 는 버림).
- 검색어는 메일 주소·긴 숫자를 지우고 40자로 자르며, 금액은 구간(`1000만~3000만`)으로만 남깁니다.
- 붙여 넣는 칸은 내용을 읽지 않고 길이만 남깁니다.
- 화면 크기·배율 같은 표시 환경은 구간으로만 남기고, 글꼴 목록·캔버스처럼 기기를 가려내는 값은 모으지 않습니다. 서버는 화면 조회 기록에만 브라우저 원문(160자)·통신망 번호(ASN)·시간대·HTTP 버전을 붙입니다.
- 브라우저의 추적 거부 신호(GPC·DNT)나 `/privacy/` 의 「방문 통계 끄기」가 켜져 있으면 아무것도 보내지 않습니다.

GA4 에서 `section` · `label` · `item_id` · `page_type` · `link_host` 등을 보고서에 쓰려면
관리 → 맞춤 정의에서 같은 이름의 이벤트 범위 맞춤 측정기준으로 등록해야 합니다.

동작 확인: 주소 뒤에 `?track_debug` 를 붙이면 콘솔에 `[track]` 로그가 찍히고 `window.__mmLog` 에 쌓입니다.

## 폴더 구조

```text
src/
  components/   EventCard · DealRow · ParkingTable · AdSlot · MoneyLinks · Faq · HubChips …
  content/      daily/*.md · guides/*.md
  data/         events.json · parking.json · cards.json · benefits.json · affiliates.json · 계산기 기준값(payroll · income-tax-table · parental-leave)
  layouts/      BaseLayout (head · JSON-LD) · DocLayout (안내 문서)
  lib/          events · hubs · finance · calc · salary · parental-leave · seo · ads · content · site
  pages/        위 「화면 구성」 참고
  scripts/      store (브라우저 기록) · cards (D-day·완료 표시) · track (방문 로그)
  assets/fonts/ Pretendard (공유 이미지 생성용, SIL OFL)
public/         _headers · manifest.webmanifest · 아이콘
scripts/        sync-events · new-daily · gen-icons · indexnow
```

## 배포 (Cloudflare Workers Static Assets)

`wrangler.jsonc` 가 `./dist` 를 정적 자산으로 올리고, 없는 주소는 `404.html` 로 응답합니다. 방문 로그·퀴즈 정답·많이 본 순서는 `worker/index.js` 가 맡습니다.

| 설정 | 값 |
| --- | --- |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |
| Node version | 22 |
| 빌드 변수 | `.env.example` 참고 |

배포 후 검색엔진에 바뀐 주소를 알리려면 `INDEXNOW_KEY` 를 빌드 변수로 넣고 `npm run indexnow` 를 실행합니다
(`-- --dry` 로 보낼 주소만 확인할 수 있습니다).
