#!/usr/bin/env python3
"""오늘의 앱테크 퀴즈 정답을 모아 /api/quiz(KV)로 올린다.

GitHub Actions(cron)에서 돈다. 외부 패키지 없이 표준 라이브러리만 쓴다.

  1. GET  /api/quiz   현재 KV 에 저장된 목록을 읽는다. 같은 날(KST) 것이면 이어 쓰고, 날짜가 바뀌었으면 비운다.
  2. src/content/daily/YYYY-MM-DD-event-roundup*.md 의 frontmatter `apptech` 를 시드로 합친다
     (토스·캐시워크·신한·KB 로 시작하는 이름만).
  3. 공개 뉴스 피드(Google 뉴스 RSS)에서 시드가 비어 있는 앱의 오늘 정답을 보태 본다.
     실패하거나 쓸 만한 기사가 없으면 그냥 건너뛴다 (전체 실패 아님).
  4. 결과가 기존 KV 와 같으면 POST 하지 않고 끝낸다 (`no changes`).
  5. 달라졌으면 POST /api/quiz  Authorization: Bearer $QUIZ_PUSH_TOKEN
     본문: {"updated_at": "<ISO UTC>", "date": "YYYY-MM-DD", "items": [...]}

환경 변수
  QUIZ_API_URL     기본 https://modumoai.com/api/quiz
  QUIZ_PUSH_TOKEN  POST 할 때 꼭 필요 (Cloudflare Secret). 없으면 POST 없이 안전 종료. 값은 절대 출력하지 않는다.

사용법
  python3 scripts/sync_quiz_kv.py             # 동기화 (변경 없으면 아무것도 안 보냄)
  python3 scripts/sync_quiz_kv.py --dry-run   # 토큰 없이도 파싱·병합·중복제거 결과만 확인
  python3 scripts/sync_quiz_kv.py --dry-run --no-web   # 공개 피드 조회도 생략
"""

import datetime as dt
import html
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

USER_AGENT = "modumoa-quiz-sync/1.0"  # Cloudflare 1010 방지 — 모든 요청에 붙인다
DEFAULT_API_URL = "https://modumoai.com/api/quiz"
KST = dt.timezone(dt.timedelta(hours=9))

ROOT = Path(__file__).resolve().parent.parent
DAILY_DIR = ROOT / "src" / "content" / "daily"

# worker/index.js 의 QUIZ_LIMITS · QUIZ_MAX_ITEMS 와 맞춘 값 (넘으면 400 이 온다)
LIMITS = {"name": 120, "question": 400, "answer": 200, "note": 120}
MAX_ITEMS = 80

# 데일리 글 apptech 에서 받아들이는 이름 접두어
SEED_PREFIXES = ("토스", "캐시워크", "신한", "KB")

# 공개 뉴스 피드 자동 수집 — 시드에 없는 앱만, 오늘 기사에서, '정답' 뒤에 따옴표로 밝힌 것만 받는다
PUBLIC_APPS = [
    {
        "prefix": "토스",
        "name": "토스 행운퀴즈",
        "query": "토스 행운퀴즈 정답",
        "match": re.compile(r"토스.{0,20}(?:행운\s*퀴즈|퀴즈)"),
    },
    {
        "prefix": "캐시워크",
        "name": "캐시워크 돈버는퀴즈",
        "query": "캐시워크 돈버는퀴즈 정답",
        "match": re.compile(r"캐시워크"),
    },
    {
        "prefix": "신한",
        "name": "신한 쏠퀴즈",
        "query": "신한 쏠퀴즈 정답",
        "match": re.compile(r"쏠\s*퀴즈|신한.{0,20}퀴즈"),
    },
    {
        "prefix": "KB",
        "name": "KB Pay 오늘의 퀴즈",
        "query": "KB Pay 오늘의 퀴즈 정답",
        "match": re.compile(r"KB\s*Pay|KB\s*퀴즈|국민은행"),
    },
]
NEWS_RSS = "https://news.google.com/rss/search?q={query}&hl=ko&gl=KR&ceid=KR:ko"
ANSWER_AFTER = re.compile(
    r"정답\s*(?:은|는|공개)?\s*[:：]?\s*[‘’'\"“”「『]([^‘’'\"“”「」『』\n]{1,40})[’'\"“”」』]"
)
REJECT_ANSWER = re.compile(r"[?？]|무엇|얼마|어디|누구|언제|공개\s*$")
MAX_PUBLIC_ANSWER = 30


def warn(msg: str) -> None:
    print(f"quiz-sync: {msg}", file=sys.stderr)


def clip_text(value: str, limit: int) -> str:
    return re.sub(r"[ \t\r\n]+", " ", value).strip()[:limit].strip()


def normalize_item(raw) -> dict | None:
    """worker 의 cleanQuiz 와 같은 모양으로 다듬는다. name·answer 가 없으면 버린다."""
    if not isinstance(raw, dict):
        return None
    out: dict[str, str] = {}
    for key in ("name", "question", "answer", "note"):
        value = raw.get(key)
        if value is None:
            continue
        if not isinstance(value, str):
            value = str(value)
        value = clip_text(value, LIMITS[key])
        if value:
            out[key] = value
    if not out.get("name") or not out.get("answer"):
        return None
    return {key: out[key] for key in ("name", "question", "answer", "note") if key in out}


# ── HTTP ────────────────────────────────────────────────────────────────────
def http_request(url: str, method: str = "GET", data: bytes | None = None,
                 headers: dict | None = None, timeout: int = 15) -> tuple[int, str]:
    req_headers = {"User-Agent": USER_AGENT}
    if headers:
        req_headers.update(headers)
    req = urllib.request.Request(url, data=data, headers=req_headers, method=method)
    with urllib.request.urlopen(req, timeout=timeout) as res:
        charset = res.headers.get_content_charset() or "utf-8"
        return res.status, res.read().decode(charset, errors="replace")


def fetch_existing(api_url: str) -> tuple[str | None, list[dict]]:
    """GET /api/quiz. 실패해도 전체를 멈추지 않는다 (기존 없음으로 보고 진행)."""
    try:
        status, body = http_request(api_url, headers={"Accept": "application/json"}, timeout=15)
        if status != 200:
            warn(f"GET {status} — 기존 목록 없이 진행")
            return None, []
        data = json.loads(body)
        if not isinstance(data, dict) or not isinstance(data.get("items"), list):
            warn("GET 응답 모양이 예상과 달라 기존 목록 없이 진행")
            return None, []
        updated = data.get("updated_at")
        items = [it for it in (normalize_item(x) for x in data["items"]) if it]
        return (updated if isinstance(updated, str) and updated else None), items
    except (urllib.error.URLError, TimeoutError, OSError, ValueError) as exc:
        warn(f"GET 실패({type(exc).__name__}) — 기존 목록 없이 진행")
        return None, []


# ── 마크다운 frontmatter apptech 파싱 ───────────────────────────────────────
FRONTMATTER = re.compile(r"\A---\s*\n(.*?)\n---\s*(?:\n|$)", re.S)
YAML_DQUOTE = re.compile(r'^"(.*)"$')
YAML_SQUOTE = re.compile(r"^'(.*)'$")


def parse_yaml_scalar(raw: str) -> str:
    value = raw.strip()
    if not value:
        return ""
    if YAML_DQUOTE.match(value):
        try:
            parsed = json.loads(value)  # JSON 호환 이스케이프(\" \\ \n \uXXXX) 처리
            if isinstance(parsed, str):
                return parsed
        except ValueError:
            pass
        return value[1:-1].replace('\\"', '"').replace("\\\\", "\\")
    if YAML_SQUOTE.match(value):
        return value[1:-1].replace("''", "'")
    # 따옴표 없는 값: 주석 제거
    return re.sub(r"\s+#.*$", "", value).strip()


def parse_apptech(front: str) -> list[dict]:
    """frontmatter 안 `apptech:` 블록의 - name/question/answer/note 목록만 읽는다."""
    lines = front.splitlines()
    items: list[dict] = []
    i = 0
    while i < len(lines):
        if not re.match(r"^apptech\s*:\s*$", lines[i]):
            i += 1
            continue
        i += 1
        current: dict | None = None
        while i < len(lines):
            line = lines[i]
            if not line.strip():
                i += 1
                continue
            listed = re.match(r"^\s*-\s+([A-Za-z_][A-Za-z0-9_-]*)\s*:\s*(.*)$", line)
            if listed:
                if current is not None:
                    items.append(current)
                current = {listed.group(1): parse_yaml_scalar(listed.group(2))}
                i += 1
                continue
            if not line.startswith((" ", "\t")):
                break  # 다음 최상위 키 또는 ---
            keyed = re.match(r"^\s+([A-Za-z_][A-Za-z0-9_-]*)\s*:\s*(.*)$", line)
            if keyed and current is not None:
                current[keyed.group(1)] = parse_yaml_scalar(keyed.group(2))
            i += 1
        if current is not None:
            items.append(current)
    return items


def load_seeds(today: str) -> tuple[list[dict], list[str]]:
    """오늘 날짜의 event-roundup*.md 에서 apptech 시드(토스·캐시워크·신한·KB 시작 이름만)를 모은다."""
    seeds: list[dict] = []
    used: list[str] = []
    pattern = f"{today}-event-roundup*.md"
    # 1차 → 2차 → 3차 순서로 읽는다 (이름순이면 「-2.md」 가 「.md」 보다 앞이라 1차의 옛 정답이 2차를 덮는다)
    for path in sorted(DAILY_DIR.glob(pattern), key=lambda p: (len(p.name), p.name)):
        try:
            text = path.read_text(encoding="utf-8")
        except OSError as exc:
            warn(f"{path.name} 읽기 실패({type(exc).__name__}) — 건너뜀")
            continue
        match = FRONTMATTER.match(text)
        if not match:
            continue
        used.append(path.name)
        for raw in parse_apptech(match.group(1)):
            item = normalize_item(raw)
            if not item:
                continue
            if not item["name"].startswith(SEED_PREFIXES):
                continue
            seeds.append(item)
    return seeds, used


# ── 공개 뉴스 피드 (실패해도 전혀 문제 없음) ─────────────────────────────────
def fetch_news_titles(query: str, timeout: int = 6) -> list[str]:
    url = NEWS_RSS.format(query=urllib.parse.quote(query))
    status, body = http_request(url, headers={"Accept": "application/rss+xml, application/xml"}, timeout=timeout)
    if status != 200:
        return []
    titles = []
    for m in re.finditer(r"<item\b.*?<title>(.*?)</title>", body, re.S):
        raw = m.group(1).strip()
        if raw.startswith("<![CDATA[") and raw.endswith("]]>"):
            raw = raw[9:-3]
        title = html.unescape(raw)
        # "… - 언론사" 꼬리 떼기
        title = re.sub(r"\s+-\s+[^-]{1,40}$", "", title).strip()
        if title:
            titles.append(title)
    return titles


def extract_answer(title: str) -> str | None:
    m = ANSWER_AFTER.search(title)
    if not m:
        return None
    answer = re.sub(r"\s+", " ", m.group(1)).strip(" ‘ ’ ' \" “ ” 「 」 『 』")
    if not answer or len(answer) > MAX_PUBLIC_ANSWER:
        return None
    if REJECT_ANSWER.search(answer):
        return None
    return answer


def collect_public(today: str, taken_prefixes: set[str]) -> list[dict]:
    """시드·기존 목록에 없는 앱만, 오늘 날짜 기사 제목에서 정답을 보탠다. 모든 실패는 조용히 무시."""
    month, day = int(today[5:7]), int(today[8:10])
    date_re = re.compile(rf"(?<!\d){month}\s*월\s*{day}\s*일")
    extras: list[dict] = []
    for app in PUBLIC_APPS:
        if app["prefix"] in taken_prefixes:
            continue
        try:
            titles = fetch_news_titles(app["query"])
        except Exception as exc:  # 피드가 막히거나 형식이 바뀌어도 전체 동작에는 영향 없음
            warn(f"공개 피드 조회 실패[{app['prefix']}]({type(exc).__name__}) — 건너뜀")
            continue
        for title in titles:
            if not date_re.search(title) or not app["match"].search(title):
                continue
            answer = extract_answer(title)
            if not answer:
                continue
            item = normalize_item({
                "name": app["name"],
                "answer": answer,
                "note": f"{month}월 {day}일 · 뉴스 제목 자동 수집",
            })
            if item:
                extras.append(item)
            break
    return extras


# ── 병합 ────────────────────────────────────────────────────────────────────
def merge_items(existing: list[dict], seeds: list[dict], extras: list[dict]) -> list[dict]:
    """이름 기준 중복 제거. 순서: 기존 → 시드(같은 이름이면 시드가 덮어씀) → 공개 수집(빈 이름만)."""
    merged: list[dict] = []
    index: dict[str, int] = {}

    def put(item: dict, override: bool) -> None:
        name = item["name"]
        if name in index:
            old = merged[index[name]]
            if override:
                filled = dict(old)
                filled.update(item)
                merged[index[name]] = filled
            elif not old.get("answer") and item.get("answer"):
                merged[index[name]] = item
            return
        index[name] = len(merged)
        merged.append(item)

    for item in existing:
        put(item, override=False)
    for item in seeds:
        put(item, override=True)
    for item in extras:
        put(item, override=False)
    return merged[:MAX_ITEMS]


def kst_date_of(iso: str | None) -> str:
    """updated_at(시간대 포함 ISO) → KST 날짜 YYYY-MM-DD. 해석 실패면 빈 문자열."""
    if not iso:
        return ""
    try:
        text = iso.strip()
        if text.endswith("Z"):
            text = text[:-1] + "+00:00"
        parsed = dt.datetime.fromisoformat(text)
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=dt.timezone.utc)
        return parsed.astimezone(KST).date().isoformat()
    except ValueError:
        return ""


def post_quiz(api_url: str, token: str, payload: dict) -> bool:
    body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    headers = {
        "Content-Type": "application/json; charset=utf-8",
        "Accept": "application/json",
        "Authorization": f"Bearer {token}",
    }
    try:
        status, text = http_request(api_url, method="POST", data=body, headers=headers, timeout=20)
    except urllib.error.HTTPError as exc:
        detail = ""
        try:
            detail = exc.read().decode("utf-8", errors="replace")[:300]
        except Exception:
            pass
        warn(f"POST HTTP {exc.code} {detail}".strip())
        return False
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        warn(f"POST 실패({type(exc).__name__})")
        return False
    if status != 200:
        warn(f"POST HTTP {status} {text[:300]}")
        return False
    try:
        out = json.loads(text)
    except ValueError:
        warn(f"POST 응답을 해석하지 못했습니다: {text[:200]}")
        return False
    if not (isinstance(out, dict) and out.get("ok") is True):
        warn(f"POST 응답 ok=true 가 아닙니다: {text[:200]}")
        return False
    print(f"quiz-sync: pushed count={out.get('count', len(payload['items']))} updated_at={out.get('updated_at', payload['updated_at'])}")
    return True


def main(argv: list[str]) -> int:
    dry_run = "--dry-run" in argv
    no_web = "--no-web" in argv
    unknown = [a for a in argv if a.startswith("-") and a not in ("--dry-run", "--no-web")]
    if unknown:
        warn(f"알 수 없는 옵션: {' '.join(unknown)}")
        return 2

    api_url = os.environ.get("QUIZ_API_URL", DEFAULT_API_URL).strip() or DEFAULT_API_URL
    if not api_url.startswith(("https://", "http://")):
        warn("QUIZ_API_URL 이 http(s) 주소가 아닙니다")
        return 2
    token = os.environ.get("QUIZ_PUSH_TOKEN", "").strip()  # 값은 어디에도 출력하지 않는다

    now = dt.datetime.now(KST)
    today = now.date().isoformat()

    existing_updated, existing_items = fetch_existing(api_url)
    existing_date = kst_date_of(existing_updated)
    same_day = existing_date == today
    kept_items = existing_items if same_day else []

    seeds, used_files = load_seeds(today)

    taken = {
        app["prefix"]
        for app in PUBLIC_APPS
        if any(it["name"].startswith(app["prefix"]) for it in [*kept_items, *seeds])
    }
    extras: list[dict] = []
    if not no_web:
        try:
            extras = collect_public(today, taken)
        except Exception as exc:  # 어떤 이유로도 공개 수집이 동기화를 막지 않는다
            warn(f"공개 수집 건너뜀({type(exc).__name__})")
            extras = []

    merged = merge_items(kept_items, seeds, extras)

    items_changed = merged != kept_items
    stale_day = (not same_day) and bool(existing_items)
    needs_post = items_changed or stale_day

    print(
        f"quiz-sync: today={today} existing={len(existing_items)}(day={existing_date or 'none'}, same_day={'yes' if same_day else 'no'}) "
        f"seeds={len(seeds)}({', '.join(used_files) or 'none'}) public={len(extras)} merged={len(merged)}"
    )

    if dry_run:
        added = [it for it in merged if it not in kept_items]
        removed = [it for it in kept_items if it not in merged]
        print(f"[dry-run] changed={'yes' if needs_post else 'no'} added={len(added)} removed={len(removed)}")
        for it in added:
            print(f"[dry-run] + {it['name']} → {it['answer']}")
        for it in removed:
            print(f"[dry-run] - {it['name']}")
        print(json.dumps({"date": today, "updated_at": now.astimezone(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"), "items": merged}, ensure_ascii=False, indent=2))
        return 0

    if not needs_post:
        print("quiz-sync: no changes")
        return 0

    if not token:
        warn("QUIZ_PUSH_TOKEN 이 없어 POST 를 건너뜁니다 (변경 사항 있음)")
        return 0

    payload = {
        "updated_at": dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        "date": today,
        "items": merged,
    }
    return 0 if post_quiz(api_url, token, payload) else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
