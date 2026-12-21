# 데이터 공급 규격

수집 파이프라인이 채워 넣을 파일과 형식입니다. 아래 파일만 바꿔서 커밋하면 사이트가 다시 빌드됩니다.
형식이 틀리면 빌드가 멈추고 `[data] src/data/<파일> items[3] (id): …` 형태로 어디가 틀렸는지 알려 줍니다.

| 파일 | 갱신 주기 | 쓰이는 곳 |
| --- | --- | --- |
| `src/data/events.json` | 매일 | 홈, `/deal/<id>/`, `/events/…`, `/daily/` |
| `src/content/daily/*.md` | 매일 | `/daily/<파일명>/`, `/quiz/`(`apptech` 자리), RSS |
| `src/data/parking.json` | 매주 | `/parking/`, `/parking/amount/…`, 이자 계산기 |
| `src/data/cards.json` | 매달 | `/cards/` |
| `src/data/benefits.json` | 제도 변경 시 | `/calc/childbirth/` |
| `src/data/payroll-<연도>.json` · `income-tax-table-<연도>.json` | 해마다 (요율·간이세액표가 바뀔 때) | `/calc/salary/`, `/calc/salary/<만원>/` |
| `src/data/parental-leave-<연도>.json` | 제도 변경 시 | `/calc/parental-leave/` |
| `src/content/guides/*.md` | 수시 | `/guides/<파일명>/`, RSS |
| `src/data/affiliates.json` | 제휴 캠페인이 바뀔 때 | 이벤트 상세·비교표·계산기 아래 제휴 추천 블록 |

## 샘플 표시

지금 들어 있는 `parking.json` · `cards.json` · `benefits.json` 과 가이드 2편은 **가짜 샘플**입니다.
샘플인 동안에는 화면에 안내가 뜨고, 해당 페이지는 `noindex` 이며 사이트맵에서 빠집니다.

- JSON: 최상위 `"is_sample": true` 를 **지우거나 `false`** 로 바꾸면 실데이터로 취급합니다.
- 가이드: frontmatter 의 `sample: true` 를 지웁니다.

실데이터를 넣을 때 이 값을 함께 바꾸지 않으면 검색에 노출되지 않습니다.

## 공통 규칙

- 인코딩 UTF-8, 날짜 `YYYY-MM-DD`, 시각 ISO 8601 (`2026-12-21T06:00:00+09:00`).
- 금액은 원 단위 정수, 금리는 연 % 숫자 (`3.5`).
- `id` 는 영문 소문자·숫자·하이픈만. 한 번 정한 `id` 는 바꾸지 않습니다.
- 공개해도 되는 값만 넣습니다. 내부 메모, 수집 계정, 담당자 이름은 넣지 않습니다.

## `src/data/events.json` (기존 규격 그대로)

```jsonc
{
  "updated_at": "2026-12-21T09:18:30+09:00",
  "total": 781,
  "items": [
    {
      "id": 1572,                    // 정수. 새 이벤트일수록 큰 값 (「새 이벤트」 표시 기준)
      "org": "수원특례시",
      "title": "…",
      "category": "SNS이벤트",        // SNS이벤트 | 설문·퀴즈 | 공모전 | 투표 | 출첵·적립 | 이벤트 | 기타
      "reward": "달력 100명",
      "won_amount": 0,
      "deadline": "2026-12-21",
      "announce": "2026-12-24",      // 없으면 ""
      "url": "https://…",
      "tags": ["무로그인", "10초컷", "퀴즈"],
      "hint": "참여 방법 · 정답: ①번",  // "정답:" 뒤의 글자가 정답으로 표시된다
      "added": "2026-12-21"          // 선택. 처음 수집한 날짜 — 「오늘 신규」 칩에 쓴다
    }
  ]
}
```

- 마감일이 지난 항목은 목록에서 빠지고, 상세 페이지는 30일 동안 「마감」 표시로 남습니다. **마감된 항목을 파일에서 바로 지우지 마세요.** 지우면 검색으로 들어온 사람이 404 를 봅니다.
- `tags` 의 `무로그인` · `10초컷` · `퀴즈` · `설문` · `인스타` · `유튜브` 등은 모아보기 페이지(`/events/…`) 분류에 쓰입니다.
- 난이도는 이벤트마다 `무로그인` · `간단` · `보통` · `복잡` 중 **하나**를 `tags` 에 넣습니다. 현황판의 난이도 칩이 이 값으로 거릅니다.
- 플랫폼 칩은 `인스타` · `유튜브` · `네이버폼`/`네이버블로그`(둘 다 「네이버」로 묶음) · `구글폼` 태그로 거릅니다. `네이버페이` 는 경품이라 포함하지 않습니다.
- **「오늘 신규」**: `added` 가 빌드한 날짜와 같은 이벤트입니다. `added` 가 없으면 빌드 때 git 기록에서 "어제까지의 `events.json` 에 없던 id" 를 찾아 대신 씁니다(`scripts/stamp-added.mjs`, 자동 실행). 빌드 서버가 기록을 못 읽으면 0건으로 나오므로, 정확히 하려면 `added` 를 넣어 주세요. 마감된 이벤트는 세지 않습니다.
- 앱 퀴즈(토스·캐시워크 등) 정답도 같은 형식으로 넣으면 됩니다. `tags` 에 `퀴즈` 와 `앱퀴즈`, `hint` 에 `정답: …` 을 넣어 주세요.

## `src/content/daily/<날짜>-<주제>.md`

파일명이 주소가 됩니다: `2026-12-21-quiz-answers.md` → `/daily/2026-12-21-quiz-answers/`

```markdown
---
title: "12월 21일 퀴즈 이벤트 정답 모음 44개"     # 5~70자
description: "12월 21일 기준 … 정리했습니다."       # 20~170자
date: 2026-12-21
kind: quiz-answers            # roundup | closing-today | quiz-answers | weekly | note
event_ids: [1406, 1350, 1333] # events.json 의 id. 이 순서대로 본문 아래에 목록(정답 포함)이 붙는다
---

본문 (마크다운). 목록은 event_ids 로 자동 생성되므로 본문에는 요약과 주의할 점만 쓴다.
```

**대표 글(「○월 ○일 이벤트 정리」)**: `kind: roundup` 이거나 파일명이 `-event-roundup` 으로 끝나는 글은 그날의 대표 글로 봅니다(예: `2026-12-21-event-roundup.md`). `/daily/` 맨 위에 크게 나오고, 홈과 날짜별 목록에서도 같은 날 글 중 첫 번째로 옵니다.

**오늘의 퀴즈 정답 (`/quiz/`)**: 앱테크 퀴즈 전용 화면이며 따로 넣을 데이터는 없습니다. 가장 최근 날짜 글들의 `apptech` 가 앱별 칸(토스·캐시워크·신한 쏠·KB — `src/lib/content.ts` 의 `APPTECH_APPS`)으로 자동으로 모입니다. `name` 에 앱 이름(「토스 …」「캐시워크 …」「신한 쏠 …」「KB …」)이 들어 있어야 그 칸에 들어가고, 안 맞는 줄은 「그 밖의 퀴즈」로 갑니다. 정답이 없는 앱 칸은 「아직 올라오지 않았습니다」로 표시됩니다. 폼·인스타·유튜브 등 이벤트 퀴즈 정답은 여기에 넣지 않고 지금처럼 `events.json` 의 `hint`(`정답: …`)에 적습니다(홈 「정답 확인」).

**앱테크·오늘의 퀴즈 자리 (`apptech`)**: 어떤 데일리 글이든 frontmatter 에 아래처럼 적으면 본문 아래에 「앱테크·오늘의 퀴즈 정답」 표가 붙고, 「○월 ○일 토스 행운퀴즈 정답은 무엇인가요?」 형태의 FAQ 구조화 데이터(`FAQPage`)가 함께 나갑니다. 따로 글을 낼 때는 `kind: app-quiz`, 파일명 `YYYY-MM-DD-app-quiz.md` 를 씁니다 (`npm run new-daily` 가 틀을 `draft: true` 로 만들어 줍니다 — `answer` 를 채우고 `draft` 줄을 지우면 발행). `answer` 가 빈 줄은 화면에 나오지 않습니다.

```yaml
apptech:
  - name: "토스 행운퀴즈"          # 필수. 서비스·퀴즈 이름
    question: "…"                  # 선택. 문제
    answer: "…"                    # 필수. 정답
    note: "오전 10시 공개"          # 선택
  - name: "캐시워크 돈버는퀴즈"
    answer: "…"
faq:                               # 선택. 글 아래 자주 묻는 질문 + FAQPage
  - q: "…?"
    a: "…"
```

제목·설명에는 「토스 행운퀴즈」「캐시워크 돈버는퀴즈」「오늘의 퀴즈 정답」처럼 사람들이 실제로 검색하는 말을 그대로 넣습니다.

**1차·2차로 나눠 올릴 때**: 낮 12시 정리는 `YYYY-MM-DD-event-roundup.md`(1차), 그다음 정리는 `YYYY-MM-DD-event-roundup-2.md`(2차)로 저장합니다. 파일명 대신 frontmatter 에 `round: 2` 를 적어도 됩니다. 화면에는 「이벤트 정리 1차」「이벤트 정리 2차」로 표시되고, 같은 날은 늦은 차수가 위에 옵니다. 본문 소제목은 「점심 신규」 대신 「오전에 새로 올라온 이벤트」(1차) · 「오후에 새로 올라온 이벤트」(2차)처럼 씁니다.

`npm run new-daily` 가 `events.json` 으로 그날의 글 2편(오늘 마감 TOP 10, 퀴즈 정답 모음)을 만듭니다.
날짜를 지정하려면 `npm run new-daily -- 2026-12-22`, 덮어쓰려면 `-- --force`.

## 기록 연동 — 운영자가 완료·찜한 이벤트 받아 가기

운영자가 사이트에서 「완료」·「찜」으로 표시한 이벤트 번호는 방문 로그와 같은 길(`/api/pull`)로 받습니다. 따로 넣을 데이터는 없습니다.

- 운영자가 `/my/#owner` 에서 연동 문구를 저장한 브라우저만 보냅니다. 문구는 운영자에게 직접 받으세요(이 저장소에는 적지 않습니다).
- 로그 줄 가운데 `n` 이 `my_sync` 이고 `d.owner` 가 그 문구와 **정확히 같은** 줄만 씁니다. 다른 방문자의 `done_toggle` · `save_toggle` 줄은 누가 눌렀는지 알 수 없으니 쓰지 않습니다.
- 한 번 보낼 때마다 그때의 목록 **전체**가 옵니다. `d.sync`(보낸 시각, 밀리초) 값이 가장 큰 묶음만 보면 됩니다.

```jsonc
{ "n": "my_sync", "ts": 1797900000000, "p": "/my/",
  "d": { "owner": "<연동 문구>", "sync": 1797900000000,
         "kind": "done",        // done = 완료 · saved = 찜
         "part": 1, "parts": 1, // 300건이 넘으면 여러 줄로 나뉜다 — 같은 sync·kind 의 part 1..parts 를 이어 붙인다
         "total": 3,            // 그 종류의 전체 건수 (이어 붙인 뒤 개수가 맞는지 확인용)
         "ids": "1310,1572,1747" } } // events.json 의 id, 쉼표로 구분. 0건이면 빈 문자열
```

목록에 없는 번호는 운영자가 완료를 푼 것입니다(전체 목록이므로 그대로 덮어쓰면 됩니다). 로그는 서버에 보관 기간만큼만 남으니, 받을 때마다 DB에 반영해 두세요.

## `src/data/parking.json`

```jsonc
{
  "updated_at": "2026-12-21T06:00:00+09:00",
  "is_sample": true,                 // 실데이터면 지운다
  "items": [
    {
      "id": "abc-savings-parking",
      "bank": "○○저축은행",
      "product": "○○ 파킹통장",
      "sector": "savings",           // bank(1금융권) | savings(저축은행) | securities(증권사 CMA 등)
      "base_rate": 2.0,              // 조건 없이 받는 금리
      "max_rate": 3.5,               // 광고에 나오는 최고금리
      "tiers": [                     // 금액 구간별 금리. 우대 조건을 모두 채운 경우로 적는다
        { "up_to": 5000000, "rate": 3.5 },   // 500만 원까지 3.5%
        { "up_to": null, "rate": 2.0 }       // 그 초과분 2.0%. 마지막 구간만 null
      ],
      "conditions": ["마케팅 수신 동의"],
      "interest_cycle": "monthly",   // daily | monthly
      "protected": true,             // 예금자보호 대상 여부
      "url": "https://…",            // 금융사 공식 상품 페이지
      "affiliate_url": "",           // 제휴 링크가 있으면. 있으면 「제휴」 표시가 붙는다
      "note": ""
    }
  ]
}
```

순위는 **입력 금액 기준 실효 금리**로만 정해집니다. `tiers` 가 순위와 이자 계산의 근거이므로 한도 구간을 정확히 넣어 주세요.

## `src/data/cards.json`

```jsonc
{
  "updated_at": "2026-12-21T06:00:00+09:00",
  "month": "2026-12",                // 제목에 「12월」로 쓰인다
  "is_sample": true,
  "items": [
    {
      "id": "abc-life-card",
      "issuer": "○○카드",
      "name": "○○ 생활 카드",
      "channel": "○○페이 앱",        // 신청 경로
      "cashback": 150000,
      "spend_required": 200000,
      "spend_by": "발급 다음 달 말까지",
      "annual_fee": 15000,
      "target": "직전 6개월 해당 카드사 결제 이력 없는 고객",
      "deadline": "2026-12-31",      // 지나면 표에서 자동으로 빠진다
      "conditions": ["이벤트 페이지에서 신청 후 발급"],
      "url": "https://…",
      "affiliate_url": "",
      "review_no": "",               // 광고 심의필 번호. affiliate_url 을 쓰면 필수 (없으면 빌드 실패)
      "note": ""
    }
  ]
}
```

## `src/data/benefits.json`

```jsonc
{
  "updated_at": "2026-12-21T06:00:00+09:00",
  "is_sample": true,
  "base_year": 2027,
  "items": [
    { "id": "first-meeting-voucher", "name": "첫만남이용권", "type": "once",
      "amount_by_order": [2000000, 3000000, 3000000],        // [첫째, 둘째, 셋째 이상]
      "provider": "정부", "note": "…", "url": "https://…" },
    { "id": "parent-benefit", "name": "부모급여", "type": "monthly",
      "schedule": [                                          // 아이 개월 수 구간 (양 끝 포함)
        { "from_month": 0, "to_month": 11, "amount": 1000000 },
        { "from_month": 12, "to_month": 23, "amount": 500000 }
      ],
      "provider": "정부" }
  ]
}
```

## 계산기 기준값 — `payroll-2026.json` · `income-tax-table-2026.json` · `parental-leave-2026.json`

연봉 실수령액·육아휴직 급여 계산기가 쓰는 요율과 상한입니다. 수집 파이프라인이 매일 바꾸는 파일이 아니라, **법령·고시가 바뀔 때 사람이 원문을 확인하고 고치는 파일**입니다.

- 값을 바꿀 때는 같은 파일의 `sources`(무엇을 · 어느 자료에서 · 주소 · 확인일 `checked`)도 함께 고칩니다. 화면의 「기준 자료와 출처」가 이 값으로 만들어집니다.
- 공식 원문에서 확인하지 못한 값은 넣지 않습니다.
- `income-tax-table-2026.json` 은 소득세법 시행령 [별표 2] 근로소득 간이세액표를 그대로 옮긴 것입니다. `rows` 의 한 줄은 `[월급여 이상(천원), 미만(천원), 가족 1명 세액, …, 가족 11명 세액]` 이고, 별표가 개정되면 일부만 손대지 말고 통째로 다시 만듭니다.
- 고친 뒤에는 `node scripts/check-calc.mjs` 를 돌립니다. 원문에서 옮겨 둔 대조값(간이세액표 줄, 보험료 예시, 급여 상한)과 계산 결과가 하나라도 다르면 실패합니다. 요율이 바뀌었다면 스크립트의 대조값도 새 원문 값으로 바꿉니다.
- 해가 바뀌면 새 연도 파일을 만들고 `src/lib/salary.ts` · `src/lib/parental-leave.ts` 의 import 경로를 바꿉니다. 화면의 연도 표기는 파일의 `year` 에서 나옵니다.
- 연봉별 랜딩 페이지 목록은 `src/lib/salary.ts` 의 `SALARY_PRESETS`(만 원 단위)입니다.

## `src/content/guides/<slug>.md`

```markdown
---
title: "미환급금 한 번에 조회하는 방법"    # 5~70자
description: "…"                          # 20~170자
category: "환급·조회"                     # 목록에서 묶는 분류
published: 2026-12-21
updated: 2026-12-21                       # 고칠 때마다 갱신 (검색엔진에 수정일로 전달)
sample: true                              # 실제 글이면 지운다
calc: interest                            # 선택: interest | childbirth
event_tags: ["무로그인"]                   # 선택: 이 태그의 진행 중 이벤트를 글 아래에 추천
faq:
  - q: "질문"
    a: "답"
sources:
  - name: "정부24"
    url: "https://www.gov.kr/"
---

본문 (마크다운). `## 소제목` 이 3개 이상이면 목차가 자동으로 생긴다.
```

## `src/data/affiliates.json` — 제휴 캠페인 (애드픽 · 링크프라이스 등)

여기에 캠페인을 넣으면 이벤트 상세·정리 글 하단, 파킹통장·카드 비교표, 계산기 결과 아래에 「제휴」 표시가 붙은 추천 블록으로 나옵니다.
비어 있으면(`"items": []`) 블록 자체가 나오지 않고, 사이트 안의 비교표·계산기 링크만 보입니다.

```jsonc
{
  "items": [
    {
      "id": "abc-card-2026-12",          // 필수. 영문 소문자·숫자·하이픈, 겹치면 안 됨 (클릭 로그에 남는 이름)
      "network": "linkprice",            // adpick | linkprice | direct (기본 direct). 화면에는 안 나오고 로그에만 남음
      "advertiser": "○○카드",            // 필수. 광고주 이름 — 「제휴」 표시 옆에 나옴
      "title": "신규 발급하면 캐시백",     // 필수. 제목
      "desc": "전월 실적 30만 원 이상 사용 시 익월 지급", // 필수. 한 줄 설명
      "benefit": "최대 10만 원 캐시백",   // 선택. 강조해서 보여 줄 혜택 한마디
      "url": "https://…",                // 필수. 네트워크가 발급한 추적 링크 그대로 (https:// 로 시작)
      "placements": ["event", "cards"],  // 필수. 노출 위치 (아래 표)
      "match_tags": ["네이버페이"],        // 선택. 이벤트 태그와 겹칠 때만 그 이벤트 상세에 노출 (비우면 항상 후보)
      "cta": "혜택 보기",                 // 선택. 버튼 문구 (기본 "혜택 보기")
      "review_no": "",                   // 금융 상품이면 광고 심의필 번호 (블록 아래에 표기)
      "starts": "2026-12-22",            // 선택. 이 날짜부터 노출
      "ends": "2027-01-31",              // 선택. 이 날짜까지 노출 — 지나면 다음 빌드부터 자동으로 빠짐
      "active": true                     // 선택. false 로 두면 즉시 내려감 (기본 true)
    }
  ]
}
```

| `placements` 값 | 나오는 곳 | 한 번에 |
| --- | --- | --- |
| `event` | 이벤트 상세(`/deal/…`) 하단, 홈 하단, 오늘의 정리 글 하단 | 2개 |
| `parking` | 파킹통장 비교표 아래 | 2개 |
| `cards` | 카드 캐시백 표 아래 | 2개 |
| `calc` | 이자·지원금 계산기 결과 아래 | 2개 |
| `guide` | 가이드 글 하단 | 2개 |

- 같은 자리에 후보가 여러 개면 `match_tags` 가 맞는 것 → 파일에 적힌 순서대로 2개까지 나옵니다. 먼저 보이고 싶은 캠페인을 위에 적습니다.
- 화면에는 항상 「제휴」 표시·광고주 이름·수수료 안내 문구가 붙고, 링크에는 `rel="sponsored nofollow"` 가 들어갑니다. (표시광고법상 경제적 이해관계 표시)
- 형식이 틀리면(필수 값 누락, `placements` 오타, `id` 중복, 날짜 형식) 빌드가 멈추고 사이트는 이전 버전으로 남습니다.
- 파킹통장·카드 비교표의 「공식 페이지」 버튼 자체를 제휴 링크로 바꾸려면 `parking.json` · `cards.json` 항목의 `affiliate_url` 에 넣습니다. 이때 `review_no` 가 없으면 빌드가 멈춥니다.
- 클릭은 방문 로그에 `affiliate_click`(`offer_id` · `network`)으로, 노출은 `ad_view` 로 남습니다. 실제 전환·수익은 각 네트워크의 리포트에서 확인합니다.
