#!/usr/bin/env python3
"""오늘의 앱테크 퀴즈 정답을 모아 /api/quiz(KV)로 올린다.

GitHub Actions(cron)에서 돈다. 외부 패키지 없이 표준 라이브러리만 쓴다.

  1. GET  /api/quiz   현재 KV 에 저장된 목록을 읽는다. 같은 날(KST) 것이면 이어 쓰고, 날짜가 바뀌었으면 비운다.
  2. src/content/daily/YYYY-MM-DD-event-roundup*.md 의 frontmatter `apptech` 를 시드로 합친다
     (SEED_PREFIXES 에 있는 앱 이름으로 시작하는 것만). src/data/quiz-seed.json 의 날짜가 오늘이면 그 items 도 함께 시드로 쓴다.
  3. 언론사가 공개한 목록(SOURCES)에서 오늘 나온 퀴즈 기사를 찾아 본문의 정답을 읽고, 그래도 비는 퀴즈는
     Google 뉴스 제목에서 찾는다. 시드에 있는 퀴즈는 「종류」로 가려 건너뛴다 (토스 두근두근이 있어도 행운퀴즈는 따로 모은다).
     실패하거나 쓸 만한 기사가 없으면 그냥 건너뛴다 (전체 실패 아님).
  4. 최근 사흘 글에 있던 캐시워크 정답 가운데 오늘 목록에 없는 것을 맨 뒤에 잇는다. 같은 문제가 며칠씩 다시 나오기 때문이다.
     메모에 「12월 22일에 나온 문제」처럼 날짜를 적고, 오늘 것이 올라오면 그 문제는 빠진다.
     오늘 글에 캐시워크 진행 목록이 올라온 뒤에는 오늘 기사에도 나온 것만 남기고 나머지는 내린다.
  5. 결과가 기존 KV 와 같으면 POST 하지 않고 끝낸다 (`no changes`).
  6. 달라졌으면 POST /api/quiz  Authorization: Bearer $QUIZ_PUSH_TOKEN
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
import difflib
import email.utils
import html
import json
import os
import re
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

USER_AGENT = "modumoa-quiz-sync/1.0"  # Cloudflare 1010 방지 — 모든 요청에 붙인다
DEFAULT_API_URL = "https://modumoai.com/api/quiz"
KST = dt.timezone(dt.timedelta(hours=9))

ROOT = Path(__file__).resolve().parent.parent
DAILY_DIR = ROOT / "src" / "content" / "daily"
SEED_FILE = ROOT / "src" / "data" / "quiz-seed.json"  # {"date": "YYYY-MM-DD", "items": [{name, question, answer, note}, …]}
SEEDS_URL = os.environ.get("QUIZ_SEEDS_URL", "").strip()  # 글 파일이 없는 저장소에서 돌 때만 쓴다
SEEDS_CACHE: list[list[dict]] = []

# worker/index.js 의 QUIZ_LIMITS · QUIZ_MAX_ITEMS 와 맞춘 값 (넘으면 400 이 온다)
LIMITS = {"name": 120, "question": 400, "answer": 200, "note": 120}
MAX_ITEMS = 80

# 데일리 글 apptech 에서 받아들이는 이름 접두어
SEED_PREFIXES = (
    "토스", "캐시워크", "신한", "KB", "비트버니", "카카오뱅크", "카뱅", "하나원큐", "카카오페이", "캐시닥", "타임스프레드", "지니어트",
    "케이뱅크", "NH", "모니모", "H.Point", "H포인트", "OK캐쉬백", "OK캐시백", "오퀴즈",
)

# 모으는 퀴즈의 종류. 같은 종류가 시드에 있으면 다시 모으지 않는다. many 는 하루에 여러 문제가 나오는 것 — 겹치지 않는 문제만 보탠다.
# rounds 는 시각마다 문제가 바뀌는 것 — 이름 뒤에 회차(「오전 8시」)를 붙인다
KINDS = [
    {"name": "토스 행운퀴즈", "match": re.compile(r"토스\s*행운\s*퀴즈"), "query": "토스 행운퀴즈 정답", "many": True},
    {"name": "캐시워크 돈버는퀴즈", "match": re.compile(r"캐시워크"), "query": "캐시워크 돈버는퀴즈 정답", "many": True},
    {"name": "신한 쏠퀴즈", "match": re.compile(r"쏠\s*퀴즈|쏠\s*야구"), "query": "신한 쏠퀴즈 정답", "many": False},
    {"name": "신한 SOL페이 퀴즈팡팡", "match": re.compile(r"퀴즈\s*팡팡"), "query": "", "many": False},
    {"name": "신한 슈퍼SOL 출석퀴즈", "match": re.compile(r"출석\s*퀴즈"), "query": "", "many": False},
    {"name": "KB Pay 오늘의 퀴즈", "match": re.compile(r"KB\s*Pay|KB\s*페이|리브메이트", re.I), "query": "KB Pay 오늘의 퀴즈 정답", "many": False},
    {"name": "KB스타뱅킹 스타퀴즈", "match": re.compile(r"스타\s*퀴즈"), "query": "", "many": False},
    {"name": "비트버니 OX퀴즈", "match": re.compile(r"비트버니[^‘'…]{0,12}OX", re.I), "query": "", "many": False},
    {"name": "비트버니 상식퀴즈", "match": re.compile(r"비트버니"), "query": "비트버니 퀴즈 정답", "many": False},
    {"name": "카카오뱅크 OX퀴즈", "match": re.compile(r"(?:카카오뱅크|카뱅)\s*OX", re.I), "query": "", "many": False},
    {"name": "카카오뱅크 AI 이모지 퀴즈", "match": re.compile(r"(?:카카오뱅크|카뱅)[^‘'…]{0,8}(?:AI|이모지)", re.I), "query": "카카오뱅크 AI 퀴즈 정답", "many": True, "rounds": True},
    {"name": "하나원큐 축구Play 퀴즈", "match": re.compile(r"하나원큐[^‘'…]{0,8}축구", re.I), "query": "", "many": False},
    {"name": "하나원큐 OX퀴즈", "match": re.compile(r"하나원큐[^‘'…]{0,14}OX", re.I), "query": "", "many": False},
    {"name": "카카오페이 퀴즈타임", "match": re.compile(r"카카오페이[^‘'…]{0,4}퀴즈\s*타임"), "query": "카카오페이 퀴즈타임 정답", "many": True, "rounds": True},
    {"name": "KB스타뱅킹 한국사 매일퀴즈", "match": re.compile(r"한국사"), "query": "", "many": False},
    {"name": "H포인트 오늘의 퀴즈", "match": re.compile(r"H\s*[.·]?\s*(?:포인트|Point)", re.I), "query": "", "many": False},
    {"name": "모니모 모니스쿨", "match": re.compile(r"모니스쿨"), "query": "", "many": False},
]
MAX_PER_KIND = 40  # 한 종류에서 하루에 보태는 최대 문제 수
CARRY_DAYS = 3  # 지난 캐시워크 정답을 이어 보여 주는 날수
CARRY_NOTE = "에 나온 문제"  # 이어 온 것의 표시 (src/lib/apptech.ts 의 CARRIED 와 같은 말)
AUTO_NOTE = "뉴스 자동 수집"  # 자동으로 모은 것의 표시 — 이것만 나중 기사로 고친다

# 본문을 읽는 언론사의 공개 목록 (앞에 있는 곳을 먼저 믿는다). robots.txt 가 막지 않는 주소만 쓴다
# bnt뉴스는 GitHub 서버에서 여는 것을 403 으로 막아 쓰지 않는다 (2026-12-27 확인)
SOURCES = [
    "https://www.wikitree.co.kr/news-sitemap.xml",
    "https://www.job-post.co.kr/rss/allArticle.xml",
    "https://www.cbci.co.kr/news/articleList.html?view_type=sm&sc_word=" + urllib.parse.quote("돈버는퀴즈"),
    "https://www.gametoc.co.kr/rss/allArticle.xml",
    "https://www.vegannews.co.kr/news/search_result.html?search_and=1&search_exec=all&search_section=all&search=" + urllib.parse.quote("퀴즈 정답"),
    "https://www.hansbiz.co.kr/rss/S1N49.xml",
    "https://www.bizwnews.com/rss/allArticle.xml",
    "https://www.namdonews.com/rss/allArticle.xml",
]
# 이곳의 캐시워크 답은 초성 힌트와 맞거나, 다른 언론사가 같은 문제에 같은 답을 적었을 때만 올린다 (하루 한 문제인 퀴즈는 다른 곳과 똑같이 다룬다)
CHECKED_HOSTS = {"www.hansbiz.co.kr", "www.bizwnews.com"}
GATES = {"www.vegannews.co.kr": threading.Lock()}  # 한꺼번에 여러 장을 달라고 하면 거절하는 곳은 한 장씩 읽는다
MAX_ARTICLES = 24  # 한 번에 여는 기사 수
MAX_PAGE = 2_000_000  # 한 화면에서 읽는 최대 크기
NEWS_RSS = "https://news.google.com/rss/search?q={query}&hl=ko&gl=KR&ceid=KR:ko"
NEWS_EVERY = 29 * 60  # 구글 뉴스 제목은 30분에 한 번만 찾는다 (10분마다 도는 차례가 조금 일찍 와도 거르지 않게 1분을 뺀다)
NEWS_REST = 60 * 60  # 너무 자주 온다고 거절(429)하면 이만큼 쉰다
ANSWER_AFTER = re.compile(
    r"정답\s*(?:은|는|공개)?\s*[:：]?\s*[‘’'\"“”「『]([^‘’'\"“”「」『』\n]{1,40})[’'\"“”」』]"
)
REJECT_ANSWER = re.compile(r"[?？]|무엇|얼마|어디|누구|언제|공개\s*$")
MAX_PUBLIC_ANSWER = 60
# 몇 곳이 같은 답을 적어야 올리는지. 1 이면 한 곳만 적은 답도 올리고(다르게 적힌 것만 보류), 2 면 두 곳이 같을 때만 올린다
MIN_SOURCES = 2 if os.environ.get("QUIZ_MIN_SOURCES", "").strip() == "2" else 1
# 차례와 차례 사이에 이어 쓰는 것을 두는 폴더 (.github/workflows/quiz-sync.yml 이 정한다. 없으면 이어 쓰지 않는다)
#   held.json  보류한 문제 — 한 언론사가 잠깐 안 열린 차례에 보류한 답이 도로 올라가지 않게 한다
#   news.json  구글 뉴스를 다음에 찾을 시각
#   read.json  이미 읽은 기사 — 한 번 올리면 고치지 않는 곳(READ_ONCE)의 기사를 10분마다 다시 열지 않는다
STATE_DIR = os.environ.get("QUIZ_STATE_DIR", "").strip()
READ_ONCE = {"www.hansbiz.co.kr", "www.bizwnews.com", "www.namdonews.com"}


# GitHub Actions 에서는 실행 화면 맨 위에 보이게 남긴다 (기록을 열지 않아도 어디가 막혔는지 알 수 있게)
IN_ACTIONS = os.environ.get("GITHUB_ACTIONS") == "true"


def warn(msg: str) -> None:
    print(f"{'::warning::' if IN_ACTIONS else ''}quiz-sync: {msg}", file=sys.stderr)


def why(exc: Exception) -> str:
    """오류 종류. 서버가 거절했으면 그 번호까지."""
    code = getattr(exc, "code", None)
    return f"{type(exc).__name__} {code}" if code else type(exc).__name__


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


def remote_seeds() -> list[dict]:
    """QUIZ_SEEDS_URL 이 있으면 글 파일 대신 사이트가 내놓는 최근 글의 정답을 읽는다 (한 번만 받아 둔다)."""
    if not SEEDS_CACHE:
        status, body = http_request(SEEDS_URL)
        if status != 200:
            raise RuntimeError(f"글의 정답을 받지 못함(HTTP {status})")
        SEEDS_CACHE.append(json.loads(body)["files"])
    return SEEDS_CACHE[0]


def load_seed_file(today: str) -> list[dict]:
    """quiz-seed.json 의 date 가 today 일 때만 그 items. 파일이 없거나 깨졌으면 빈 목록 (동기화는 그대로 이어진다)."""
    try:
        data = json.loads(SEED_FILE.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return []
    except (OSError, ValueError) as exc:
        warn(f"{SEED_FILE.name} 읽기 실패({type(exc).__name__}) — 건너뜀")
        return []
    if not isinstance(data, dict) or data.get("date") != today or not isinstance(data.get("items"), list):
        return []
    return [it for raw in data["items"] if (it := normalize_item(raw)) and it["name"].startswith(SEED_PREFIXES)]


def load_seeds(today: str) -> tuple[list[dict], list[str]]:
    """오늘 날짜의 event-roundup*.md 의 apptech 와 quiz-seed.json 에서 시드(SEED_PREFIXES 로 시작하는 이름만)를 모은다."""
    seeds: list[dict] = []
    used: list[str] = []
    if SEEDS_URL:
        for file in remote_seeds():
            if file["name"].startswith(f"{today}-event-roundup"):
                used.append(file["name"])
                seeds += [it for raw in file["apptech"] if (it := normalize_item(raw)) and it["name"].startswith(SEED_PREFIXES)]
        return seeds, used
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
    extra = load_seed_file(today)
    if extra:
        # 같은 이름이 글에도 있으면 글의 것을 쓴다
        names = {it["name"] for it in seeds}
        seeds += [it for it in extra if it["name"] not in names]
        used.append(SEED_FILE.name)
    return seeds, used


def load_carry(today: str, have: list[dict], alive: list[dict]) -> list[dict]:
    """최근 며칠 글의 캐시워크 정답 가운데 오늘 목록(have)에 없는 것. 가까운 날부터 담고, 같은 문제는 가까운 날의 것만 쓴다.
    오늘 기사에도 나온 것(alive)은 아직 진행 중이므로 앞에 둔다. 오늘 글에 진행 목록이 있으면(have 의 사람이 쓴 것) 그 밖의 것은 끝난 것으로 보고 뺀다."""
    cashwalk = KINDS[1]
    listed = any(kind_of(it["name"]) is cashwalk and AUTO_NOTE not in it.get("note", "") for it in have)
    seen = [it for it in have if kind_of(it["name"]) is cashwalk]
    out: list[dict] = []
    for back in range(1, CARRY_DAYS + 1):
        day = dt.date.fromisoformat(today) - dt.timedelta(days=back)
        for item in load_seeds(day.isoformat())[0]:
            if kind_of(item["name"]) is not cashwalk or any(it["name"] == item["name"] or same_quiz(it, item) for it in seen):
                continue
            item = {**item, "note": f"{day.month}월 {day.day}일{CARRY_NOTE}"}
            seen.append(item)
            out.append(item)
    still = lambda it: any(same_quiz(it, q) for q in alive)
    return [it for it in out if still(it)] if listed else sorted(out, key=lambda it: not still(it))


# ── 공개 뉴스 피드 (실패해도 전혀 문제 없음) ─────────────────────────────────
def fetch_news_titles(query: str, today: str, timeout: int = 6) -> list[str]:
    """오늘(KST) 나온 기사의 제목만. 제목에는 해가 적혀 있지 않아 작년 같은 날 기사가 섞일 수 있다."""
    url = NEWS_RSS.format(query=urllib.parse.quote(query))
    status, body = http_request(url, headers={"Accept": "application/rss+xml, application/xml"}, timeout=timeout)
    if status != 200:
        return []
    titles = []
    for item in re.findall(r"<item\b.*?</item>", body, re.S):
        m = re.search(r"<title>(.*?)</title>", item, re.S)
        date = re.search(r"<pubDate>(.*?)</pubDate>", item)
        try:
            if not m or email.utils.parsedate_to_datetime(date.group(1)).astimezone(KST).date().isoformat() != today:
                continue
        except (AttributeError, TypeError, ValueError):
            continue  # 날짜를 알 수 없으면 쓰지 않는다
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


# ── 언론사 기사 본문 ─────────────────────────────────────────────────────────
ARTICLE_LINK = re.compile(r'<a\b[^>]*href="([^"]*(?:/article/view/|articleView\.html\?idxno=|article\.html\?no=)[^"]*)"[^>]*>(.*?)</a>', re.S)
PUBLISHED = re.compile(r'(?:article|dd):published_time"\s+content="(\d{4}-\d\d-\d\d)')
BODY_START = re.compile(r'<(?:div|article)\b[^>]*(?:itemprop="articleBody"|class="(?:body_wrap|article_body)")[^>]*>')
BODY_END = re.compile(r"무단\s*전재|저작권자|관련\s*기사|기사제보")
Q = "‘’'\"“”′`"
QUOTED = rf"[{Q}]\s*([^{Q}\n]{{1,60}}?)\s*[{Q}]"
LABELED = re.compile(r"^\[([^\]\n]{2,40})\]\s*(.+)$")  # 잡포스트: [퀴즈 이름] 문제 ↵ 정답은 '답'
ANSWER_LINE = re.compile(rf"^정답은?\s*{QUOTED}")
DASH_ANSWER = re.compile(r"^정답\s*[-:：]\s*(.{1,60})$")  # 토스: 문제 이름 ↵ 정답 - 답
CASHWALK = re.compile(rf"([^.。\n]{{2,60}}?)\s*(?:관련\s*)?(?:캐시워크\s*돈\s*버는\s*)?퀴즈의?\s*정답은\s*{QUOTED}\s*이?다")
KB_PAY = re.compile(rf"KB\s*Pay\s*(?:리브메이트\s*)?오늘의\s*퀴즈\s*정답은\s*{QUOTED}", re.I)
SECTION = re.compile(r"^(?:◆\s*(.{2,60})|(.{2,60}?)\s*정답)$")  # 비건뉴스 「◆ 퀴즈 이름」, 위키트리 「퀴즈 주제 정답」
SECTION_ANSWER = re.compile(rf"정답은\s*(?:({QUOTED}(?:\s*,\s*{QUOTED})*)\s*(?:이다|다)\.|(\d[\d,.]*|[OX]|[^\s{Q}.,]{{2,20}}?)(?:이다|다)\.)")
SENTENCE_ANSWER = re.compile(SECTION_ANSWER.pattern.replace("정답은", "(?:답은|퀴즈는|문항은|문제는|빈칸은)", 1))  # 「답은 ‘O’다」 「OX 퀴즈는 ‘X’다」
NUMBERED = re.compile(rf"정답은\s*([①-⑤])\s*([^{Q}\n]{{2,50}}?)다\.")  # 보기 번호와 내용: 「정답은 ④ ○○ 회원이다.」
ANSWER_BEFORE = re.compile(rf"{QUOTED}\s*[이가]\s*정답이다\.")  # 「○○을 묻는 문제에서는 ‘○○’이 정답이다.」
QUIZ_WORD = re.compile(r"((?:축구\s*Play|상식|OX|AI(?:\s*이모지)?)\s*퀴즈)", re.I)
ROUND = re.compile(r"(아침|오전|낮|점심|오후|저녁|밤)\s*(\d{1,2})\s*시")
ROUND_ANSWER = re.compile(r"((?:아침|오전|낮|점심|오후|저녁|밤)\s*\d{1,2}\s*시)\s*정답은\s*\[\s*([^\]\n]{1,60}?)\s*\]")  # 게임톡: 오전 8시 정답은 [ 답 ]이다
# 문장 앞의 순서 말은 퀴즈 이름이 아니다: 「두번째 문제는 ○○」 「마지막 퀴즈는 ○○」
LEAD_IN = re.compile(r"^(?:.{0,16}\s)?(?:문제|문항|퀴즈)[는은]\s+")
# 상품 이름 없이 때만 적은 말: 「27일 오후 2시에 출제된」
ONLY_WHEN = re.compile(r"^(?:(?:\d{1,2}월\s*)?\d{1,2}일\s*)?(?:(?:아침|오전|낮|점심|오후|저녁|밤)\s*)?(?:\d{1,2}시(?:\s*\d{1,2}분)?(?:에)?\s*)?(?:출제된|공개된|나온|진행된)$")
ABOUT = re.compile(r"([^.。\n]{2,40}?)\s*관련\s*(?:문제|퀴즈|문항)[는은]\s")  # 바로 뒤 문장의 「○○ 관련 문제는 …」
ASKED = re.compile(  # 게임톡: '이름' 관련 … 문제는 '문제'이다. … 정답은 [ 답 ]이다
    r"(?:['‘]([^'’\n]{2,40})['’]\s*관련\s*)?(토스\s*행운퀴즈|캐시워크\s*돈버는퀴즈)[^'‘\n]{0,20}문제는\s*['‘](.{5,300}?)['’]이다\..{0,40}?정답은\s*\[\s*([^\]\n]{1,60}?)\s*\]", re.S)


def plain(fragment: str) -> str:
    """HTML 조각 → 글자. 문단이 바뀌는 곳은 줄을 바꾼다."""
    fragment = re.sub(r"(?is)<(script|style|noscript)\b.*?</\1>", " ", fragment)
    fragment = re.sub(r"(?i)<br\s*/?>|<h\d\b[^>]*>|</(?:p|div|li|h\d|tr|td|figcaption|figure)>", "\n", fragment)
    text = html.unescape(re.sub(r"<[^>]+>", "", fragment))
    return "\n".join(line for line in (re.sub(r"[ \t\r\xa0]+", " ", x).strip() for x in text.split("\n")) if line)


def read_gently(url: str) -> str:
    gate = GATES.get(urllib.parse.urlsplit(url).netloc)
    if not gate:
        return http_request(url, timeout=6)[1]
    with gate:
        body = http_request(url, timeout=6)[1]
        time.sleep(0.7)
        return body


def kind_of(name: str) -> dict | None:
    return next((k for k in KINDS if k["match"].search(name)), None)


def list_articles(url: str) -> list[tuple[str, str]]:
    """목록(RSS 또는 HTML)에서 (제목, 주소)를 뽑는다. 다른 사이트로 가는 주소는 버린다."""
    body = read_gently(url)
    host = urllib.parse.urlsplit(url).netloc
    if "<news:title>" in body[:MAX_PAGE]:  # 뉴스 사이트맵
        clean = lambda x: html.unescape(re.sub(r"<!\[CDATA\[|\]\]>", "", x)).strip()
        pairs = [(clean(t), clean(u)) for u, t in re.findall(r"<url>\s*<loc>(.*?)</loc>.*?<news:title>(.*?)</news:title>", body, re.S)]
    elif "<item" in body[:MAX_PAGE]:
        pairs = []
        for item in re.findall(r"<item\b[^>]*>(.*?)</item>", body, re.S):
            title = re.search(r"<title>(.*?)</title>", item, re.S)
            link = re.search(r"<link>(.*?)</link>", item, re.S)
            if title and link:
                strip = lambda x: html.unescape(re.sub(r"<!\[CDATA\[|\]\]>", "", x)).strip()
                pairs.append((strip(title.group(1)), strip(link.group(1))))
    else:
        pairs = [(" ".join(plain(t).split()), html.unescape(h)) for h, t in ARTICLE_LINK.findall(body)]
    # 목록에 http 로 적는 곳(한스경제·비즈월드)이 있어 https 로 바꿔 연다
    out = [(title, re.sub(r"^http://", "https://", urllib.parse.urljoin(url, link))) for title, link in pairs]
    return [(title, link) for title, link in out if link.startswith("https://") and urllib.parse.urlsplit(link).netloc == host]


def read_article(url: str, today: str) -> str | None:
    """오늘(KST) 나온 기사면 본문 글자, 다른 날 기사면 빈 글자, 화면 모양이 달라 읽을 수 없으면 None."""
    page = read_gently(url)
    published = PUBLISHED.search(page)
    start = BODY_START.search(page)
    if not published or not start:
        return None
    if published.group(1) != today:
        return ""
    text = plain(page[start.end():MAX_PAGE])
    end = BODY_END.search(text)
    return text[: end.start()] if end else text


def round_of(text: str) -> str:
    """글 속의 첫 시각 → 「오전 8시」 「낮 12시」 「저녁 8시」. 언론사마다 다르게 적어도(아침 8시 · 오후 12시) 같은 회차면 같은 말이 된다."""
    m = ROUND.search(text)
    if not m:
        return ""
    hour = int(m.group(2)) % 12
    if hour == 0:
        return "낮 12시"
    if m.group(1) in ("아침", "오전"):
        return f"오전 {hour}시"
    return f"{'저녁' if hour >= 6 else '오후'} {hour}시"


def section_answers(head: str, body: str) -> list[tuple[dict, str, str]]:
    """「◆」 소제목 아래의 (종류, 문장, 답). 한 소제목에 퀴즈가 둘이면(「카카오뱅크 OX·NH올원뱅크 디깅퀴즈」) 답이 적힌 문장과 차례대로 짝짓고,
    수가 맞지 않으면 문장에 퀴즈 이름이 적힌 것만 쓴다 — 다른 앱의 답이 붙지 않게."""
    answered = [(x, m) for x in re.split(r"(?<=다\.)\s+|\n", body) if (m := SENTENCE_ANSWER.search(x))]
    app = head.split()[0]
    if "·" not in head and not answered and kind_of(head) and (m := ANSWER_BEFORE.search(body)):
        return [(kind_of(head), m.string, m.group(1))]
    if "·" not in head and kind_of(head) and (m := NUMBERED.search(body)):
        # 「회원이다」의 「이」는 말끝이고 「어린이다」의 「이」는 답의 글자다. 글의 다른 곳에 「이」 없이 나온 것만 떼고, 모르면 번호만 적는다
        text, rest = m.group(2).strip(), body[:m.start()] + body[m.end():]
        if text.endswith("이"):
            text = text[:-1].strip() if len(text) > 4 and text not in rest and text[:-1] in rest else ""
        return [(kind_of(head), m.string, f"{'①②③④⑤'.index(m.group(1)) + 1}번 {text}".strip())]
    parts = [x.strip() for x in head.split("·")]
    kinds = [kind_of(x) or kind_of(f"{app} {x}") for x in parts]
    if len(answered) == len(parts):
        pairs = list(zip(kinds, answered))
    elif len(parts) == 1 and kinds[0] and not all(QUIZ_WORD.search(x[0]) for x in answered):
        pairs = [(kinds[0], x) for x in answered[:1]]
    else:
        pairs = [(kind_of(f"{app} {w.group(1)}") if (w := QUIZ_WORD.search(x[0])) and len({y.split()[0] for y in parts if kind_of(y)}) <= 1 else None, x) for x in answered]
    out = []
    for kind, (sentence, m) in pairs:
        # 따옴표 없이 「○○이다」로 끝나면 「이」가 답의 글자인지 알 수 없어 쓰지 않는다
        if kind and not (m.group(1) is None and re.search(r"[가-힣]이다\.$", m.group(0))):
            out.append((kind, sentence, ", ".join(re.findall(QUOTED, m.group(1))) if m.group(1) else m.group(m.lastindex)))
    return out


def parse_article(title: str, text: str) -> list[dict]:
    """본문에서 (종류, 문제 이름, 문제, 답)을 뽑는다."""
    found: list[dict] = []
    if "캐시워크" in title:
        # 「종료된 ○○ 퀴즈의 정답은 …」 은 어디에 적혀 있든 문장째 뺀다
        text = "\n".join(" ".join(x for x in re.split(r"(?<=다\.)\s+", line) if "종료된" not in x) for line in text.split("\n"))

    def add(kind: dict | None, topic: str, question: str, answer: str) -> None:
        if kind and kind.get("rounds"):
            topic = round_of(topic)
        answer = re.sub(r"\s+", " ", answer).strip(f" {Q}")
        answer = re.sub(r"^([OX])\s*\(.*\)$", r"\1", answer)  # 「O(그렇다)」 → O
        if kind and answer and len(answer) <= MAX_PUBLIC_ANSWER and not REJECT_ANSWER.search(answer):
            found.append({"kind": kind["name"], "topic": topic.strip(f" {Q}"), "question": question.strip(), "answer": answer})

    lines = text.split("\n")
    for line, after in zip(lines, [*lines[1:], ""]):
        labeled, answered = LABELED.match(line), ANSWER_LINE.match(after)
        if labeled and answered:
            add(kind_of(labeled.group(1)), "", labeled.group(2), answered.group(1))
        dashed = DASH_ANSWER.match(after)
        if dashed and len(line) <= 60 and KINDS[0]["match"].search(title):
            add(KINDS[0], line, "", dashed.group(1))
    if "캐시워크" in title:
        body = re.sub(r"(?m)^◆.*$", "", text)  # 「◆」 소제목 아래는 아래쪽에서 읽는다
        for m in CASHWALK.finditer(body):
            # 끝난 문제와 일반 설명 문장은 뺀다
            if not re.match(r"\s*(?:종료된|이|해당)\s", m.group(1)) and "캐시워크" not in m.group(1):
                topic = LEAD_IN.sub("", m.group(1).strip())
                if ONLY_WHEN.match(topic):
                    # 바로 다음 문장에 상품 이름이 있으면 그것을 쓰고, 없으면 무슨 문제인지 알 수 없어 뺀다
                    about = ABOUT.match(body[m.end():].lstrip(" .\n"))
                    if not about:
                        continue
                    topic = about.group(1)
                add(KINDS[1], topic, "", m.group(2))
    of_title = kind_of(title)
    # 회차가 있는 퀴즈: 회차와 답이 한 문장에 있는 것 (「25일 오전 8시 출제된 카카오뱅크 AI 이모지 퀴즈의 정답은 ‘성운’이다」)
    for sentence in re.split(r"(?<=다\.)\s+|\n", text):
        kind, m = kind_of(sentence.split("답은")[0]), SENTENCE_ANSWER.search(sentence)
        if kind and kind.get("rounds") and m and m.group(1) and round_of(sentence):
            add(kind, sentence, "", ", ".join(re.findall(QUOTED, m.group(1))))
    if of_title and of_title.get("rounds"):
        for m in ROUND_ANSWER.finditer(text):
            add(of_title, m.group(1), "", m.group(2))
    # 소제목마다 한 문제: 소제목 바로 뒤 네 줄 안의 첫 정답만 쓴다
    heads = [(i, m) for i, m in ((i, SECTION.match(line)) for i, line in enumerate(lines)) if m]
    for (i, m), (stop, _) in zip(heads, [*heads[1:], (len(lines), None)]):
        body = "\n".join(lines[i + 1 : min(stop, i + 5)]).split("참여 방법")[0]
        if m.group(1):
            for kind, sentence, answer in section_answers(m.group(1), body):
                add(kind, sentence if kind.get("rounds") else "", "", answer)
            continue
        got = SECTION_ANSWER.search(body)
        head = m.group(2)
        # 주제만 적은 소제목은 기사 제목에서 종류를 읽는다
        kind = kind_of(head) or of_title
        if not got or not kind:
            continue
        # 따옴표 없이 「○○이다」로 끝나면 「이」가 답의 글자인지 알 수 없어 쓰지 않는다
        if got.group(1) is None and re.search(r"[가-힣]이다\.$", got.group(0)):
            continue
        quoted = re.findall(QUOTED, got.group(1)) if got.group(1) else [got.group(got.lastindex)]
        add(kind, head, "", ", ".join(quoted))
    for m in KB_PAY.finditer(text):
        add(kind_of("KB Pay"), "", "", m.group(1))
    for m in ASKED.finditer(text):
        add(kind_of(m.group(2)), m.group(1) or "", m.group(3), m.group(4))
    return found


# ── 정해진 틀로 쓰는 언론사 ─────────────────────────────────────────────────
JAMO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ"
HINT = re.compile(r"힌트\s*[:：]?\s*([^)）\"”\n]{1,60})")
BLANK = re.compile(r"(?<![A-Za-z0-9])(?:[O○◯](?:\s?[O○◯])+|0(?:,?0)+|ㅇ{2,})(?![A-Za-z0-9])")
HANSBIZ_ASK = re.compile(r'^(.{2,60}?)\s*캐시워크\s*돈\s*버는\s*퀴즈\s*문제는\s*["“]\s*(.+)["”]\s*이다\.?$')
HANSBIZ_ANSWER = re.compile(r"^(.{2,60}?)\s*캐시워크\s*돈\s*버는\s*퀴즈\s*정답은\s*['‘](.{1,80}?)['’]\s*이?다\.?$")
BIZWORLD_NOW = re.compile(r'^현재\s*출제되고\s*있는\s*문제는\s*["“](.+)["”]\s*(.*?)\s*관련.{0,12}?정답은\s*(.+?)\s*(?:등)?이?다\.?$')
BIZWORLD_KB = re.compile(r"^이번\s*문제는\s*[\"“](.+)[\"”]\s*(?:이다\.|으?로)\s*정답은\s*['‘](.{1,60}?)['’]\s*이?다\.?", re.M)
NAMDO_ASK = re.compile(r"비트버니\s*퀴즈\s*문제는\s*[‘'](.{5,300}?)[’']\s*\n")


def initials(text: str) -> str:
    """한글은 초성으로, 나머지 글자와 숫자는 그대로. 빈칸과 기호는 뺀다: 「SK하이닉스」 → 「skㅎㅇㄴㅅ」."""
    return "".join(JAMO[(ord(c) - 0xAC00) // 588] if "가" <= c <= "힣" else c.lower() for c in text if c.isalnum())


def hints_in(text: str) -> list[str]:
    """「ㅋㅍ, ㅅㅁ, 숫자」 처럼 적힌 힌트를 하나씩. 초성이 없는 것(「숫자」 「○○개입」)도 자리를 지키게 남긴다."""
    return [x for x in (re.sub(r"\s+", "", x) for x in re.split(r"[,/·]", text)) if x]


def check_hint(answer: str, hints: list[str], question: str = "") -> str:
    """답을 힌트와 맞춰 본 결과: 「맞음」 「어긋남」 「확인 못 함」. 답 전부가 초성 힌트와 하나씩 짝이 맞아야 「맞음」 이다."""
    left = [initials(x) for x in answer.split(", ")]
    usable = [h.lower() for h in hints if sum(c in JAMO for c in h) >= 2 and re.fullmatch(rf"[{JAMO}A-Za-z0-9]+", h)]
    for h in usable:
        if h not in left:
            return "어긋남"
        left.remove(h)
    if usable:
        return "맞음" if not left else "확인 못 함"
    # 초성이 없으면 글자 수만 본다. 길이가 맞는 것은 증거가 되지 못하고, 어느 빈칸과도 안 맞으면 틀린 것이다
    sizes = {len(re.sub(r"[\s,]", "", b)) for b in BLANK.findall(question)}
    if sizes and len(left) == 1 and len(left[0]) not in sizes:
        return "어긋남"
    return "확인 못 함"


def parse_hansbiz(text: str, today: str) -> list[dict]:
    """한스경제: 기사 하나에 캐시워크 한 문제. 문제 문장이 없는 기사도 있다."""
    out, ask = [], None
    for line in text.split("\n"):
        if m := HANSBIZ_ASK.match(line):
            ask = m
        elif m := HANSBIZ_ANSWER.match(line):
            question = ask.group(2).strip() if ask and ask.group(1) == m.group(1) else ""
            hints = hints_in(h.group(1)) if (h := HINT.search(question)) else []
            out.append({"kind": KINDS[1]["name"], "topic": m.group(1), "question": question, "answer": m.group(2), "check": check_hint(m.group(2), hints, question)})
    return out


def parse_bizworld(text: str, today: str) -> list[dict]:
    """비즈월드: 지난 문제 수십 개가 뒤에 붙는다. 캐시워크는 「현재 출제되고 있는 문제」 한 문장만, KB Pay 는 오늘 날짜를 적은 바로 다음 문제만 쓴다.
    바로 뒤의 「또」 나 말머리 없는 문장은 어제 문제가 그대로 남은 때가 있어(12/23) 쓰지 않는다."""
    day = rf"{int(today[5:7])}월\s*{int(today[8:10])}일"
    lines = text.split("\n")
    out = []
    for i, line in enumerate(lines):
        if re.search(rf"캐시워크.*{day}.*현재\s*출제됐다", line):
            now = next((m for x in lines[i + 1 : i + 6] if (m := BIZWORLD_NOW.match(x))), None)
            if now:
                answer = ", ".join(re.findall(r"['‘]([^'’]{1,60})['’]", now.group(3)))
                out.append({"kind": KINDS[1]["name"], "topic": now.group(1), "question": "", "answer": answer, "check": check_hint(answer, hints_in(now.group(2)))})
        elif re.search(rf"오늘의\s*퀴즈['’]?\s*{day}.*문제가.*나왔다", line):
            if m := BIZWORLD_KB.match("\n".join(lines[i + 1 : i + 3]).replace("\n", " ")):
                out.append({"kind": kind_of("KB Pay")["name"], "topic": "", "question": m.group(1), "answer": m.group(2)})
    return out


def parse_namdo(text: str, today: str) -> list[dict]:
    """남도일보: 비트버니 하루 한 문제."""
    m = re.search(rf"비트버니\s*퀴즈\s*{int(today[5:7])}월\s*{int(today[8:10])}일\s*정답은\s*(?:바로\s*)?[‘']([^’'\n]{{1,60}})[’']", text)
    if not m:
        return []
    ask = NAMDO_ASK.search(text)
    kind = "비트버니 OX퀴즈" if m.group(1).strip() in ("O", "X") else "비트버니 상식퀴즈"
    return [{"kind": kind, "topic": "", "question": ask.group(1) if ask else "", "answer": m.group(1).strip()}]


PARSERS = {"www.hansbiz.co.kr": parse_hansbiz, "www.bizwnews.com": parse_bizworld, "www.namdonews.com": parse_namdo}


def parse_from(host: str, title: str, text: str, today: str) -> list[dict]:
    """언론사에 맞는 방법으로 읽고, 어디서 왔는지와 힌트 검산 결과를 붙인다."""
    if host in PARSERS:
        found = [q for q in PARSERS[host](text, today) if q["answer"] and len(q["answer"]) <= MAX_PUBLIC_ANSWER and not REJECT_ANSWER.search(q["answer"])]
    else:
        found = parse_article(title, text)
        for q in found:
            hint = HINT.search(q["question"])
            q["check"] = check_hint(q["answer"], hints_in(hint.group(1))) if hint else "확인 못 함"
    return [{"check": "확인 못 함", **q, "host": host} for q in found]


def answer_key(answer: str) -> str:
    """답을 견줄 때 쓰는 꼴: 띄어쓰기·쉼표·마침표·물결의 차이는 다른 답으로 보지 않는다 (「오전 6시 ~ 오전 10시」 와 「오전 6시~오전 10시」)."""
    return re.sub(r"[\s,.~∼〜～-]+", "", answer).lower()


def full_name(q: dict) -> str:
    many = next(k for k in KINDS if k["name"] == q["kind"])["many"]
    return f"{q['kind']} — {q['topic']}" if q["topic"] and many else q["kind"]


def differs(x: str, y: str) -> bool:
    """한쪽이 다른 쪽을 품으면(「하이오더」 와 「25, 하이오더」) 덜 적은 것으로 본다. 숫자끼리는 똑같아야 한다."""
    return x != y and ((x.isdigit() and y.isdigit()) or (x not in y and y not in x))


def disputed(parsed: list[dict]) -> tuple[list[dict], list[dict]]:
    """언론사마다 답이 다른 문제(보류)와 두 곳 이상이 같은 답을 적은 문제(확정). 답의 모양(시간·숫자·긴 말)은 따지지 않는다."""
    rows = [{**q, "name": full_name(q)} for q in parsed]
    held, sure = [], []
    for a in rows:
        kind = next(k for k in KINDS if k["name"] == a["kind"])
        cash = kind is KINDS[1]
        for b in rows:
            if a is b or a["kind"] != b["kind"]:
                continue
            x, y = answer_key(a["answer"]), answer_key(b["answer"])
            if kind.get("rounds"):
                same = bool(a["topic"]) and a["topic"] == b["topic"]
            else:
                # 하루 여러 문제인 것은 같은 문제일 때만 견준다. 캐시워크는 같은 상품으로 다른 문제를 내므로 문제 문장까지 같아야 한다. 한 언론사가 따로 적은 둘은 다른 문제다
                same = not kind["many"] or (a["host"] != b["host"] and same_ask(a, b, guess=not cash))
            if x == y and a["host"] != b["host"] and (not cash or same_ask(a, b, guess=True)):
                sure.append(a)
            elif same and differs(x, y):
                held.append(a)
    return held, sure


def is_held(item: dict, held: list[dict]) -> bool:
    kind = kind_of(item["name"])
    for h in held:
        if not kind or kind["name"] != h["kind"]:
            continue
        if not kind["many"] or (kind.get("rounds") and item["name"] == h["name"]):
            return True
        if not kind.get("rounds"):
            same_answer = answer_key(item.get("answer", "")) == answer_key(h["answer"])
            if same_ask(item, h, guess=kind is not KINDS[1] or same_answer):
                return True
    return False


def remember_held(today: str, held: list[dict], sure: list[dict]) -> list[dict]:
    """앞 차례에 보류한 것을 이어 받는다. 두 곳이 같은 답으로 모이면 풀린다. 파일이 없거나 깨졌으면 이번 차례 것만 쓴다."""
    before = load_state("held", today) or []
    out = held + [h for h in before if not is_held(h, held) and not is_held(h, sure)]
    save_state("held", today, out)
    return out


def load_state(name: str, today: str):
    """앞 차례가 남긴 것. 폴더가 없거나 날이 바뀌었거나 깨졌으면 없는 것으로 본다."""
    if not STATE_DIR:
        return None
    try:
        saved = json.loads((Path(STATE_DIR) / f"{name}.json").read_text(encoding="utf-8"))
        return saved["data"] if saved["date"] == today else None
    except (OSError, ValueError, KeyError, TypeError):
        return None


def save_state(name: str, today: str, data) -> None:
    if not STATE_DIR:
        return
    try:
        Path(STATE_DIR).mkdir(parents=True, exist_ok=True)
        (Path(STATE_DIR) / f"{name}.json").write_text(json.dumps({"date": today, "data": data}, ensure_ascii=False), encoding="utf-8")
    except OSError as exc:
        warn(f"{name} 을 적어 두지 못함({type(exc).__name__})")


def topic_words(it: dict) -> list[str]:
    return re.sub(r"[^\w가-힣 ]", " ", it["name"].partition(" — ")[2]).lower().split()


def same_topic(a: dict, b: dict) -> bool:
    """이름의 첫 낱말이 같고 낱말이 절반 넘게 겹치는지."""
    wa, wb = topic_words(a), topic_words(b)
    return bool(wa and wb) and (wa == wb or (wa[0] == wb[0] and len(set(wa) & set(wb)) * 2 > min(len(set(wa)), len(set(wb)))))


def asked(it: dict) -> str:
    """문제 문장을 견줄 때 쓰는 꼴: 힌트와 기호를 빼고 빈칸은 □ 하나로 적는다. 짧은 것은 문제 문장으로 보지 않는다."""
    text = re.sub(r"[(（][^()（）]*힌트[^()（）]*[)）]", "", it.get("question") or "")
    text = re.sub(r"[^\w□]|_", "", BLANK.sub("□", text)).lower()
    return text if len(text) >= 20 else ""


def blank_part(question: str) -> str:
    """문제에서 빈칸 둘레의 짧은 말."""
    text = re.sub(r"[(（][^()（）]*힌트[^()（）]*[)）]", "", question)
    m = re.search(rf"(?:\S{{1,8}}\s+)?\S{{0,8}}(?:{BLANK.pattern})[가-힣]{{0,6}}", text)
    return (m.group(0) if m else text[:16]).strip()


def same_ask(a: dict, b: dict, guess: bool) -> bool:
    """같은 문제인지. 둘 다 문제 문장이 있으면 문장으로 가리고, 가릴 수 없으면 이름이 비슷할 때 guess 를 따른다.
    같은 상품이라도 문제가 다르면 답이 다르다 — 이름만 보고 같은 문제로 묶지 않는다."""
    qa, qb = asked(a), asked(b)
    if qa and qb:
        if qa == qb or (qa in qb or qb in qa) and ("□" in qa) == ("□" in qb):
            return True
        ha, hb = (sorted(hints_in(h.group(1))) if (h := HINT.search(it["question"])) else [] for it in (a, b))
        if (ha and hb and ha != hb) or difflib.SequenceMatcher(None, qa, qb, autojunk=False).ratio() < 0.5:
            return False
    return guess and same_topic(a, b)


def same_quiz(a: dict, b: dict) -> bool:
    """같은 종류의 두 문제가 같은 것인지 — 답이 같거나(순서 무관) 같은 문제(same_ask)면 같다고 본다.
    캐시워크를 자동으로 모은 것끼리는 이름만 비슷하면 다른 문제로 둔다. 사람이 쓴 것과 견줄 때는 같은 문제로 보아 사람 것이 남는다."""
    def answers(it: dict) -> set[str]:
        return {re.sub(r"\s+", "", x).lower() for x in it["answer"].split(",")}

    wa, wb = topic_words(a), topic_words(b)
    if answers(a) == answers(b):
        return True
    # 한쪽이 답을 일부만 적은 것 (「하이오더」 와 「25, 하이오더」). 이름이 달라도 겹친 답이 세 글자 넘는 말이면 같다고 본다
    if answers(a) < answers(b) or answers(b) < answers(a):
        if set(wa) & set(wb) or any(len(x) >= 3 and not x.isdigit() for x in answers(a) & answers(b)):
            return True
    auto = all(AUTO_NOTE in it.get("note", "") for it in (a, b))
    return same_ask(a, b, guess=not (auto and kind_of(a["name"]) is KINDS[1]))


def collect_public(today: str, known: list[dict]) -> tuple[list[dict], list[dict], list[dict]]:
    """오늘 기사 본문에서, 그래도 빈 종류는 뉴스 제목에서 정답을 보탠다. 모든 실패는 그 출처만 건너뛴다.
    돌려주는 것: (보탤 정답, 언론사마다 답이 달라 보류한 문제, 오늘 기사에 나온 캐시워크 문제)"""
    month, day = int(today[5:7]), int(today[8:10])
    date_re = re.compile(rf"(?<!\d)(?:{month}\s*월\s*)?{day}\s*일(?!\s*월)")
    note = f"{month}월 {day}일 · {AUTO_NOTE}"

    def attempt(job, arg, label: str, empty):
        try:
            return job(arg)
        except Exception as exc:  # 막히거나 형식이 바뀌어도 전체 동작에는 영향 없음
            warn(f"{label} 읽기 실패({why(exc)}) — 건너뜀")
            return empty

    host = lambda url: urllib.parse.urlsplit(url).netloc
    with ThreadPoolExecutor(5) as pool:
        lists = list(pool.map(lambda u: attempt(list_articles, u, host(u), []), SOURCES))
        picked: dict[str, str] = {}
        for title, link in (pair for pairs in lists for pair in pairs):
            # 날짜가 적힌 제목은 오늘 것만. 날짜가 없으면 발행일로 가린다
            dated = re.search(r"\d+\s*일", title)
            if ("퀴즈" in title or "캐시워크 종합" in title) and kind_of(title) and (not dated or date_re.search(title)):
                picked.setdefault(link, title)
        # 오늘 날짜가 제목에 적힌 것부터 연다 (날짜 없는 지난 기사가 자리를 차지하지 않게)
        kept = load_state("read", today) or {}
        chosen = sorted(picked.items(), key=lambda pair: not date_re.search(pair[1]))
        fresh = {link for link, _ in [pair for pair in chosen if pair[0] not in kept][:MAX_ARTICLES]}
        chosen = [pair for pair in chosen if pair[0] in kept or pair[0] in fresh]
        bodies = list(pool.map(lambda pair: kept[pair[0]] if pair[0] in kept else attempt(lambda p: read_article(p[0], today), pair, host(pair[0]), None), chosen))
        # 못 연 것(None)은 적지 않아 다음 차례에 다시 연다. 다른 날 기사("")는 어느 언론사 것이든 다시 열 까닭이 없다
        save_state("read", today, {link: text for (link, _), text in zip(chosen, bodies) if text == "" or (text and host(link) in READ_ONCE)})
        bodies = [text or "" for text in bodies]

    # 막혔는데도 빈 화면만 오는 곳을 알아볼 수 있게 매체별로 목록에 나온 수와 오늘 읽은 기사 수를 남긴다
    read = [host(link) for (link, _), text in zip(chosen, bodies) if text]
    print(("::notice::" if IN_ACTIONS else "") + "quiz-sync: 기사 " + ", ".join(f"{host(u)} {len(got)}/{read.count(host(u))}" for u, got in zip(SOURCES, lists)), file=sys.stderr)

    extras: list[dict] = []

    def offer(kind_name: str, topic: str, question: str, answer: str) -> None:
        kind = next(k for k in KINDS if k["name"] == kind_name)
        if kind is KINDS[1] and not topic:
            return  # 상품 이름이 없으면 어느 문제의 답인지 알 수 없다
        item = normalize_item({"name": f"{kind_name} — {topic}" if topic and kind["many"] else kind_name, "question": question, "answer": answer, "note": note})
        if not item:
            return
        fixed = [it for it in known if kind_of(it["name"]) is kind and AUTO_NOTE not in it.get("note", "")]  # 사람이 쓴 것
        mine = [it for it in extras if kind_of(it["name"]) is kind]
        if not kind["many"] and (fixed or mine):
            return
        if len(mine) >= MAX_PER_KIND or any(same_quiz(it, item) for it in [*fixed, *mine]):
            return
        # 전에 다른 언론사에서 모은 같은 문제면 그 이름을 이어 쓴다 (한 문제가 두 줄이 되지 않게)
        before = next((it for it in known if AUTO_NOTE in it.get("note", "") and kind_of(it["name"]) is kind and same_quiz(it, item)), None)
        if before and all(it["name"] != before["name"] for it in mine):
            item = {**before, **item, "name": before["name"]}
        elif any(it["name"] == item["name"] and asked(it) and asked(item) for it in [*known, *mine]):
            # 상품은 같은데 문제가 다른 것: 이름이 겹치면 한쪽이 지워지므로 빈칸 둘레의 말을 이름에 붙인다
            item["name"] = clip_text(f"{item['name']} · {blank_part(item['question'])}", LIMITS["name"])
        if any(it["name"] == item["name"] for it in [*fixed, *mine]):
            return
        extras.append(item)

    parsed = [q for (link, title), text in zip(chosen, bodies) for q in parse_from(host(link), title, text, today)]
    # 힌트와 어긋나는 답은 어디서 왔든 쓰지 않는다
    for q in parsed:
        if q["check"] == "어긋남":
            warn(f"{full_name(q)} 답 「{q['answer']}」 이 힌트와 어긋나 버림 ({q['host']})")
    parsed = [q for q in parsed if q["check"] != "어긋남"]
    alive = [{**q, "name": full_name(q)} for q in parsed if q["kind"] == KINDS[1]["name"]]
    # 답이 언론사마다 다르면 어느 쪽도 올리지 않는다 (틀린 답보다 빈칸이 낫다)
    now_held, sure = disputed(parsed)
    for name in sorted({h["name"] for h in now_held}):
        warn(f"{name} 답이 언론사마다 달라 보류: {' / '.join(sorted({h['answer'] for h in now_held if h['name'] == name}))}")
    held = remember_held(today, now_held, sure)
    ident = lambda q: (q["host"], full_name(q), answer_key(q["answer"]))
    agreed = {ident(q) for q in sure}
    unsure: dict[str, list[str]] = {}
    # 회차가 적힌 것을 먼저 담는다 (같은 답이 회차 없이 또 있으면 겹친 것으로 빠진다)
    for q in sorted(parsed, key=lambda q: not q["topic"]):
        two = ident(q) in agreed
        if MIN_SOURCES > 1 and not two:
            continue
        if q["kind"] == KINDS[1]["name"] and q["host"] in CHECKED_HOSTS and q["check"] != "맞음" and not two:
            unsure.setdefault(q["host"], []).append(f"{q['topic']} → {q['answer']}")
            continue
        if not is_held({**q, "name": full_name(q)}, held):
            offer(q["kind"], q["topic"], q["question"], q["answer"])
    for name, rows in unsure.items():
        print(f"quiz-sync: 확인 못 해 올리지 않음 {len(rows)} ({name}) — {' / '.join(rows)}", file=sys.stderr)
    pairs = {(q["kind"], answer_key(q["answer"])) for q in sure}
    both = sum((kind_of(it["name"])["name"], answer_key(it["answer"])) in pairs for it in extras)
    print(("::notice::" if IN_ACTIONS else "") + f"quiz-sync: 두 곳 이상 일치 {both} · 한 곳만 {len(extras) - both} · 보류 {len(held)}", file=sys.stderr)

    # 구글 뉴스는 자주 물으면 429 로 거절한다. 30분에 한 번만 묻고, 거절당하면 남은 것을 묻지 않고 한 시간 쉰다
    rest_until = float(load_state("news", today) or 0)
    if rest_until > time.time():
        print(f"quiz-sync: 구글 뉴스는 {dt.datetime.fromtimestamp(rest_until, KST):%H:%M} 뒤에 찾음", file=sys.stderr)
        return extras, held, alive
    blocked = False

    def titles_of(word: str) -> list[str]:
        nonlocal blocked
        save_state("news", today, time.time() + NEWS_EVERY)
        try:
            return fetch_news_titles(word, today)
        except urllib.error.HTTPError as exc:
            if exc.code == 429:
                blocked = True
                save_state("news", today, time.time() + NEWS_REST)
            raise

    for kind in KINDS:
        if blocked:
            break
        # 제목 한 줄은 한 곳의 말이므로 두 곳을 요구할 때는 쓰지 않는다
        if MIN_SOURCES > 1 or not kind["query"] or any(h["kind"] == kind["name"] for h in held) or any(kind_of(it["name"]) is kind for it in [*known, *extras]):
            continue
        strict = re.compile(rf"(?<!\d){month}\s*월\s*{day}\s*일")
        for title in attempt(titles_of, kind["query"], f"뉴스 제목[{kind['name']}]", []):
            # 다른 앱 정답이 앞에 오는 제목(「카카오뱅크 … 정답 ‘매주문’…토스 행운퀴즈도」)은 쓰지 않는다
            head = title.split("정답")[0]
            answer = extract_answer(title) if strict.search(title) and kind["match"].search(head) else None
            if answer:
                offer(kind["name"], "", "", answer)
                break
    return extras, held, alive


# ── 병합 ────────────────────────────────────────────────────────────────────
def merge_items(existing: list[dict], seeds: list[dict], extras: list[dict]) -> list[dict]:
    """이름 기준 중복 제거. 순서: 기존 → 시드(같은 이름이면 시드가 덮어씀) → 공개 수집(빈 이름, 또는 전에 자동으로 모은 것만 고침)."""
    # 시드가 들어온 문제는 전에 자동으로 모은 것을 뺀다 (같은 문제가 두 줄로 남지 않게)
    def covered(item: dict) -> bool:
        kind = kind_of(item["name"])
        same = [it for it in seeds if kind and kind_of(it["name"]) is kind]
        return AUTO_NOTE in item.get("note", "") and any(not kind["many"] or same_quiz(it, item) for it in same)

    existing = [it for it in existing if not covered(it)]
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
            elif AUTO_NOTE in old.get("note", ""):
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
    # 이어 온 지난 문제는 돌 때마다 새로 고른다
    kept_items = [it for it in existing_items if not it.get("note", "").endswith(CARRY_NOTE)] if same_day else []
    # 전에 자동으로 모은 것 가운데 이름이 때만 적힌 것은 버리고 새 이름으로 다시 담는다
    kept_items = [it for it in kept_items if AUTO_NOTE not in it.get("note", "") or not ONLY_WHEN.match(it["name"].partition(" — ")[2])]

    # 상품 이름 없이 담긴 캐시워크 답도 버린다
    kept_items = [it for it in kept_items if AUTO_NOTE not in it.get("note", "") or it["name"] != KINDS[1]["name"]]

    seeds, used_files = load_seeds(today)

    extras: list[dict] = []
    alive: list[dict] = []
    if not no_web:
        try:
            extras, held, alive = collect_public(today, [*kept_items, *seeds])
            # 먼저 올렸는데 나중에 다른 답이 나온 것은 내린다 (사람이 쓴 것은 그대로 둔다)
            kept_items = [it for it in kept_items if AUTO_NOTE not in it.get("note", "") or not is_held(it, held)]
        except Exception as exc:  # 어떤 이유로도 공개 수집이 동기화를 막지 않는다
            warn(f"공개 수집 건너뜀({type(exc).__name__})")
            extras = []

    merged = merge_items(kept_items, seeds, extras)
    carried = load_carry(today, merged, alive)
    merged = [*merged, *carried][:MAX_ITEMS]

    items_changed = merged != (existing_items if same_day else [])
    stale_day = (not same_day) and bool(existing_items)
    needs_post = items_changed or stale_day

    print(
        ("::notice::" if IN_ACTIONS else "") +
        f"quiz-sync: today={today} existing={len(existing_items)}(day={existing_date or 'none'}, same_day={'yes' if same_day else 'no'}) "
        f"seeds={len(seeds)}({', '.join(used_files) or 'none'}) public={len(extras)} carried={len(carried)} merged={len(merged)}"
    )

    if dry_run:
        added = [it for it in merged if it not in existing_items]
        removed = [it for it in existing_items if it not in merged]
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
