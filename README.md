# 모두모아 (modumoa-site)

오늘 마감 이벤트·퀴즈 정답·금융 비교를 정리해 보여 주는 정적 사이트입니다.
Astro(정적 출력) + Tailwind CSS 로 빌드하고 Cloudflare Workers Static Assets 로 배포합니다.

## 화면 구성

| 주소 | 내용 |
| --- | --- |
| `/` | 현황판. 처음 60건만 HTML 에 담고 나머지는 `/partials/deals-rest/` 에서 불러온다 |
| `/deal/<id>/` | 이벤트 상세. 정답 → 참여 버튼 → 조건 순. 마감 후 30일 동안 「마감」 표시로 유지 |
| `/events/<모아보기>/` | 오늘 마감·무로그인·퀴즈 정답 등 검색 유입용 모아보기 13종 |
| `/events/all/` | 전체 목록 (60건씩 페이지 나눔) |
| `/daily/`, `/daily/<글>/` | 오늘의 정리와 날짜별 글 |
| `/parking/`, `/parking/amount/<만원>/` | 파킹통장 실효 금리 순위, 금액별 랜딩 |
| `/cards/` | 신용카드 신규 캐시백 비교 |
| `/calc/interest/`, `/calc/childbirth/` | 세후 이자 계산기, 출산·육아 지원금 계산기 |
| `/guides/`, `/guides/<글>/` | 생활 혜택 가이드 |
| `/my/` | 찜·참여 완료·발표일 기록 (브라우저 저장, 색인 제외) |
| `/about/` `/contact/` `/terms/` `/privacy/` | 안내 문서 |
| `/rss.xml` `/calendar.ics` `/ads.txt` `/robots.txt` `/sitemap-index.xml` | 구독·검색엔진용 |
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
npm run new-daily              # 오늘 날짜의 데일리 글 2편 생성
npm run new-daily -- 2026-12-22 --force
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

## 방문 로그

`src/scripts/track.ts` 가 모든 페이지에서 아래 이벤트를 기록합니다.

| 이벤트 | 기록 시점 | 주요 값 |
| --- | --- | --- |
| `page_view` | 화면을 열 때 | `page_type`, `item_id`, `referrer_host` |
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
| `page_leave` | 화면을 떠날 때 | `stay`, `max_scroll` |
| `pwa_install` · `js_error` | 홈 화면 추가, 스크립트 오류 | |

개인정보를 남기지 않기 위해 다음을 지킵니다.

- 방문자를 구분하는 ID 를 직접 만들거나 저장하지 않습니다.
- 주소의 쿼리스트링은 `utm_*` · `f` · `source` 만 남깁니다 (검색어 `?q=` 는 버림).
- 검색어는 메일 주소·긴 숫자를 지우고 40자로 자르며, 금액은 구간(`1000만~3000만`)으로만 남깁니다.
- 붙여 넣는 칸은 내용을 읽지 않고 길이만 남깁니다.
- 브라우저의 추적 거부 신호(GPC·DNT)나 `/privacy/` 의 「방문 통계 끄기」가 켜져 있으면 아무것도 보내지 않습니다.

GA4 에서 `section` · `label` · `item_id` · `page_type` · `link_host` 등을 보고서에 쓰려면
관리 → 맞춤 정의에서 같은 이름의 이벤트 범위 맞춤 측정기준으로 등록해야 합니다.

동작 확인: 주소 뒤에 `?track_debug` 를 붙이면 콘솔에 `[track]` 로그가 찍히고 `window.__mmLog` 에 쌓입니다.

## 폴더 구조

```text
src/
  components/   EventCard · DealRow · ParkingTable · AdSlot · MoneyLinks · Faq · HubChips …
  content/      daily/*.md · guides/*.md
  data/         events.json · parking.json · cards.json · benefits.json · offers.json
  layouts/      BaseLayout (head · JSON-LD) · DocLayout (안내 문서)
  lib/          events · hubs · finance · calc · seo · ads · content · site
  pages/        위 「화면 구성」 참고
  scripts/      store (브라우저 기록) · cards (D-day·완료 표시) · track (방문 로그)
  assets/fonts/ Pretendard (공유 이미지 생성용, SIL OFL)
public/         _headers · manifest.webmanifest · 아이콘
scripts/        sync-events · new-daily · gen-icons · indexnow
```

## 배포 (Cloudflare Workers Static Assets)

`wrangler.jsonc` 가 `./dist` 를 정적 자산으로 올리고, 없는 주소는 `404.html` 로 응답합니다. 런타임 코드는 없습니다.

| 설정 | 값 |
| --- | --- |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |
| Node version | 22 |
| 빌드 변수 | `.env.example` 참고 |

배포 후 검색엔진에 바뀐 주소를 알리려면 `INDEXNOW_KEY` 를 빌드 변수로 넣고 `npm run indexnow` 를 실행합니다
(`-- --dry` 로 보낼 주소만 확인할 수 있습니다).
