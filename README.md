# 모두모아 (modumoa-site)

> 오늘 마감 혜택·이벤트·금융 정보 큐레이션 — 정적 사이트

공공기관·지자체·기업의 공개 이벤트 공지를 모아 **마감일·경품·참여 방법**만 정리해 보여주는 정적 웹사이트입니다.
Astro(SSG) + Tailwind CSS로 빌드하며, Cloudflare Pages 배포를 기준으로 구성했습니다.

## 주요 기능

- **상단 3개 탭**: ① 일일 혜택·이벤트 / ② 파킹통장·금리 (준비중 · 샘플 비교표) / ③ 카드 캐시백 (준비중 · 샘플 비교표)
- **1줄 퀵 필터**: `전체` · `무로그인(10초컷)` · `오늘·이번주 마감` · `고보상순` · `완료 숨김(localStorage)` + 검색창 + 분야 칩
- **카드 리스트**: 주최사, 제목, 보상 하이라이트, D-day/마감일, 태그 뱃지, 완료 토글
- **상세 페이지 `/deal/[id]/`**: 한눈에 보기(요약), 참여 조건·주의사항, 참여 힌트(퀴즈 정답 포함), 원문 링크 버튼, 하단 고단가 혜택 안내 슬롯, 비슷한 이벤트
- **SEO**: `sitemap-index.xml`(@astrojs/sitemap), `robots.txt`, 페이지별 `<title>`/`meta description`/OG/Twitter 태그, `JSON-LD`(WebSite·FAQPage·ItemList·BreadcrumbList·WebPage)
- **접근성·성능**: 시맨틱 마크업, 키보드 포커스 스타일, 60개 단위 "더 보기", `content-visibility` 지연 렌더, JavaScript 없이도 전체 카드 표시

## 기술 스택

- [Astro](https://astro.build) 7 (정적 출력 `dist/`)
- [Tailwind CSS](https://tailwindcss.com) 4 (`@tailwindcss/vite`)
- `@astrojs/sitemap`
- Node.js 22.24.0 (`.node-version`)

## 시작하기

```bash
npm ci
npm run dev      # 개발 서버
npm run build    # 정적 빌드 → dist/
npm run preview  # 빌드 결과 미리보기
```

## 데이터 (`src/data/events.json`)

사이트는 단일 JSON 피드로 동작합니다. 항목 스키마:

```jsonc
{
  "updated_at": "2026-12-21T09:18:30+09:00",
  "total": 781,
  "items": [
    {
      "id": 1572,
      "org": "수원특례시",
      "title": "수원특례시 「2027년에도 수원이랑 함께해양 SNS 구독 이벤트」",
      "category": "SNS이벤트",
      "reward": "2027 수원시 일러스트 달력 100명",
      "won_amount": 0,
      "deadline": "2026-12-21",
      "announce": "2026-12-24",
      "url": "https://form.naver.com/response/...",
      "tags": ["인스타", "네이버폼", "댓글", "팔로우", "구독", "캡처", "폼제출", "로그인필요"],
      "hint": "인스타그램 팔로우·구독·댓글 참여 · 네이버 로그인 필요"
    }
  ]
}
```

- 빌드 시점에 **마감일이 지난 항목(`deadline < 오늘 KST`)은 자동으로 목록·상세 페이지에서 제외**됩니다.
- 내부 운영 상태·개인 식별 정보는 포함하지 않으며, 공개용 필드만 담습니다.
- 데이터 갱신 시 `src/data/events.json`만 교체하면 됩니다.

```bash
npm run sync-events                 # ../events.json → src/data/events.json 복사
npm run sync-events -- path.json    # 다른 경로의 events.json 복사
```

## 폴더 구조

```text
src/
  components/   Header · Footer · EventCard
  layouts/      BaseLayout (SEO head · JSON-LD · 공통 레이아웃)
  lib/          events.ts (데이터 가공) · site.ts (사이트 상수)
  pages/        index.astro · deal/[id].astro · parking.astro · cards.astro · 404.astro · robots.txt.ts
  data/         events.json
  styles/       global.css (Tailwind 진입점)
public/         favicon.svg · og-image.png · _headers
scripts/        sync-events.mjs
```

## Cloudflare Pages 배포

| 설정 | 값 |
| --- | --- |
| Framework preset | Astro |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Node version | `22` (`.node-version` / `NODE_VERSION=22`) |
| 환경 변수 (선택) | `SITE_URL=https://<도메인>` — canonical·OG·sitemap 절대 URL 기준 |

도메인을 연결하면 `SITE_URL`을 실제 도메인으로 설정하고 다시 배포하세요.
