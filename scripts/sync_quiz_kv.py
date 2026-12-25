#!/usr/bin/env python3
"""오늘의 앱테크 퀴즈 정답을 모아 /api/quiz(KV)로 올린다.

GitHub Actions(cron)에서 돈다. 외부 패키지 없이 표준 라이브러리만 쓴다.

  1. GET  /api/quiz   현재 KV 에 저장된 목록을 읽는다. 같은 날(KST) 것이면 이어 쓰고, 날짜가 바뀌었으면 비운다.
  2. src/content/daily/YYYY-MM-DD-event-roundup*.md 의 frontmatter `apptech` 를 시드로 합친다
     (SEED_PREFIXES 에 있는 앱 이름으로 시작하는 것만).
  3. 언론사가 공개한 목록(SOURCES)에서 오늘 나온 퀴즈 기사를 찾아 본문의 정답을 읽고, 그래도 비는 퀴즈는
     Google 뉴스 제목에서 찾는다. 시드에 있는 퀴즈는 「종류」로 가려 건너뛴다 (토스 두근두근이 있어도 행운퀴즈는 따로 모은다).
     실패하거나 쓸 만한 기사가 없으면 그냥 건너뛴다 (전체 실패 아님).
  4. 최근 사흘 글에 있던 캐시워크 정답 가운데 오늘 목록에 없는 것을 맨 뒤에 잇는다. 같은 문제가 며칠씩 다시 나오기 때문이다.
     메모에 「12월 22일에 나온 문제」처럼 날짜를 적고, 오늘 것이 올라오면 그 문제는 빠진다.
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
]
MAX_PER_KIND = 40  # 한 종류에서 하루에 보태는 최대 문제 수
CARRY_DAYS = 3  # 지난 캐시워크 정답을 이어 보여 주는 날수
CARRY_NOTE = "에 나온 문제"  # 이어 온 것의 표시 (src/lib/apptech.ts 의 CARRIED 와 같은 말)
AUTO_NOTE = "뉴스 자동 수집"  # 자동으로 모은 것의 표시 — 이것만 나중 기사로 고친다

# 본문을 읽는 언론사의 공개 목록 (앞에 있는 곳을 먼저 믿는다). robots.txt 가 막지 않는 주소만 쓴다
SOURCES = [
    "https://www.wikitree.co.kr/news-sitemap.xml",
    "https://www.job-post.co.kr/rss/allArticle.xml",
    "https://www.cbci.co.kr/news/articleList.html?view_type=sm&sc_word=" + urllib.parse.quote("돈버는퀴즈"),
    "https://www.gametoc.co.kr/rss/allArticle.xml",
    "https://www.vegannews.co.kr/news/search_result.html?search_and=1&search_exec=all&search_section=all&search=" + urllib.parse.quote("퀴즈 정답"),
]
GATES = {"www.vegannews.co.kr": threading.Lock()}  # 한꺼번에 여러 장을 달라고 하면 거절하는 곳은 한 장씩 읽는다
MAX_ARTICLES = 24  # 한 번에 여는 기사 수
MAX_PAGE = 2_000_000  # 한 화면에서 읽는 최대 크기
NEWS_RSS = "https://news.google.com/rss/search?q={query}&hl=ko&gl=KR&ceid=KR:ko"
ANSWER_AFTER = re.compile(
    r"정답\s*(?:은|는|공개)?\s*[:：]?\s*[‘’'\"“”「『]([^‘’'\"“”「」『』\n]{1,40})[’'\"“”」』]"
)
REJECT_ANSWER = re.compile(r"[?？]|무엇|얼마|어디|누구|언제|공개\s*$")
MAX_PUBLIC_ANSWER = 60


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


def load_seeds(today: str) -> tuple[list[dict], list[str]]:
    """오늘 날짜의 event-roundup*.md 에서 apptech 시드(SEED_PREFIXES 로 시작하는 이름만)를 모은다."""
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


def load_carry(today: str, have: list[dict]) -> list[dict]:
    """최근 며칠 글의 캐시워크 정답 가운데 오늘 목록(have)에 없는 것. 가까운 날부터 담고, 같은 문제는 가까운 날의 것만 쓴다."""
    cashwalk = KINDS[1]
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
    return out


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
QUIZ_WORD = re.compile(r"((?:축구\s*Play|상식|OX|AI(?:\s*이모지)?)\s*퀴즈)", re.I)
ROUND = re.compile(r"(아침|오전|낮|점심|오후|저녁|밤)\s*(\d{1,2})\s*시")
ROUND_ANSWER = re.compile(r"((?:아침|오전|낮|점심|오후|저녁|밤)\s*\d{1,2}\s*시)\s*정답은\s*\[\s*([^\]\n]{1,60}?)\s*\]")  # 게임톡: 오전 8시 정답은 [ 답 ]이다
# 문장 앞의 순서 말은 퀴즈 이름이 아니다: 「두번째 문제는 ○○」 「마지막 퀴즈는 ○○」
LEAD_IN = re.compile(r"^(?:.{0,16}\s)?(?:문제|문항|퀴즈)[는은]\s+")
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
    out = [(title, urllib.parse.urljoin(url, link)) for title, link in pairs]
    return [(title, link) for title, link in out if link.startswith("https://") and urllib.parse.urlsplit(link).netloc == host]


def read_article(url: str, today: str) -> str:
    """오늘(KST) 나온 기사면 본문 글자, 아니면 빈 글자."""
    page = read_gently(url)
    published = PUBLISHED.search(page)
    start = BODY_START.search(page)
    if not published or published.group(1) != today or not start:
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
        for m in CASHWALK.finditer(re.sub(r"(?m)^◆.*$", "", text)):  # 「◆」 소제목 아래는 아래쪽에서 읽는다
            # 끝난 문제와 일반 설명 문장은 뺀다
            if not re.match(r"\s*(?:종료된|이|해당)\s", m.group(1)) and "캐시워크" not in m.group(1):
                add(KINDS[1], LEAD_IN.sub("", m.group(1).strip()), "", m.group(2))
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


def same_quiz(a: dict, b: dict) -> bool:
    """같은 종류의 두 문제가 같은 것인지 — 답이 같거나(순서 무관) 이름의 첫 낱말이 같고 낱말이 절반 넘게 겹치면 같다고 본다."""
    def answers(it: dict) -> set[str]:
        return {re.sub(r"\s+", "", x).lower() for x in it["answer"].split(",")}

    def words(it: dict) -> list[str]:
        return re.sub(r"[^\w가-힣 ]", " ", it["name"].partition(" — ")[2]).lower().split()

    wa, wb = words(a), words(b)
    if answers(a) == answers(b):
        return True
    # 한쪽이 답을 일부만 적은 것 (「하이오더」 와 「25, 하이오더」). 이름이 달라도 겹친 답이 세 글자 넘는 말이면 같다고 본다
    if answers(a) < answers(b) or answers(b) < answers(a):
        if set(wa) & set(wb) or any(len(x) >= 3 and not x.isdigit() for x in answers(a) & answers(b)):
            return True
    return bool(wa and wb) and (wa == wb or (wa[0] == wb[0] and len(set(wa) & set(wb)) * 2 > min(len(set(wa)), len(set(wb)))))


def collect_public(today: str, known: list[dict]) -> list[dict]:
    """오늘 기사 본문에서, 그래도 빈 종류는 뉴스 제목에서 정답을 보탠다. 모든 실패는 그 출처만 건너뛴다."""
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
            if "퀴즈" in title and kind_of(title) and (not dated or date_re.search(title)):
                picked.setdefault(link, title)
        # 오늘 날짜가 제목에 적힌 것부터 연다 (날짜 없는 지난 기사가 자리를 차지하지 않게)
        chosen = sorted(picked.items(), key=lambda pair: not date_re.search(pair[1]))[:MAX_ARTICLES]
        bodies = list(pool.map(lambda pair: attempt(lambda p: read_article(p[0], today), pair, host(pair[0]), ""), chosen))

    # 막혔는데도 빈 화면만 오는 곳을 알아볼 수 있게 매체별로 목록에 나온 수와 오늘 읽은 기사 수를 남긴다
    read = [host(link) for (link, _), text in zip(chosen, bodies) if text]
    print(("::notice::" if IN_ACTIONS else "") + "quiz-sync: 기사 " + ", ".join(f"{host(u)} {len(got)}/{read.count(host(u))}" for u, got in zip(SOURCES, lists)), file=sys.stderr)

    extras: list[dict] = []

    def offer(kind_name: str, topic: str, question: str, answer: str) -> None:
        kind = next(k for k in KINDS if k["name"] == kind_name)
        item = normalize_item({"name": f"{kind_name} — {topic}" if topic and kind["many"] else kind_name, "question": question, "answer": answer, "note": note})
        if not item:
            return
        fixed = [it for it in known if kind_of(it["name"]) is kind and AUTO_NOTE not in it.get("note", "")]  # 사람이 쓴 것
        mine = [it for it in extras if kind_of(it["name"]) is kind]
        if not kind["many"] and (fixed or mine):
            return
        if len(mine) >= MAX_PER_KIND or any(it["name"] == item["name"] or same_quiz(it, item) for it in [*fixed, *mine]):
            return
        # 전에 다른 언론사에서 모은 같은 문제면 그 이름을 이어 쓴다 (한 문제가 두 줄이 되지 않게)
        before = next((it for it in known if AUTO_NOTE in it.get("note", "") and kind_of(it["name"]) is kind and same_quiz(it, item)), None)
        if before and all(it["name"] != before["name"] for it in mine):
            item = {**before, **item, "name": before["name"]}
        extras.append(item)

    parsed = [q for (_, title), text in zip(chosen, bodies) for q in parse_article(title, text)]
    # 하루에 한 문제인 퀴즈의 답이 언론사마다 다르면 어느 쪽도 올리지 않는다 (틀린 답보다 빈칸이 낫다)
    split: set[str] = set()
    for kind in (k for k in KINDS if not k["many"]):
        said = {re.sub(r"[\s,.]+", "", q["answer"]).lower() for q in parsed if q["kind"] == kind["name"]}
        longest = max(said, key=len, default="")
        if any(x not in longest for x in said):
            split.add(kind["name"])
            warn(f"{kind['name']} 답이 언론사마다 달라 올리지 않음: {' / '.join(sorted(said))}")
    # 같은 회차의 답이 다르게 적힌 것도 올리지 않는다
    rounds: dict[tuple[str, str], set[str]] = {}
    for q in parsed:
        if q["topic"] and next(k for k in KINDS if k["name"] == q["kind"]).get("rounds"):
            rounds.setdefault((q["kind"], q["topic"]), set()).add(re.sub(r"[\s,.]+", "", q["answer"]).lower())
    unsure = {key for key, said in rounds.items() if len(said) > 1}
    for kind_name, topic in unsure:
        warn(f"{kind_name} {topic} 답이 언론사마다 달라 올리지 않음")
    # 회차가 적힌 것을 먼저 담는다 (같은 답이 회차 없이 또 있으면 겹친 것으로 빠진다)
    for q in sorted(parsed, key=lambda q: not q["topic"]):
        if q["kind"] not in split and (q["kind"], q["topic"]) not in unsure:
            offer(q["kind"], q["topic"], q["question"], q["answer"])

    for kind in KINDS:
        if not kind["query"] or kind["name"] in split or any(kind_of(it["name"]) is kind for it in [*known, *extras]):
            continue
        strict = re.compile(rf"(?<!\d){month}\s*월\s*{day}\s*일")
        for title in attempt(lambda word: fetch_news_titles(word, today), kind["query"], f"뉴스 제목[{kind['name']}]", []):
            # 다른 앱 정답이 앞에 오는 제목(「카카오뱅크 … 정답 ‘매주문’…토스 행운퀴즈도」)은 쓰지 않는다
            head = title.split("정답")[0]
            answer = extract_answer(title) if strict.search(title) and kind["match"].search(head) else None
            if answer:
                offer(kind["name"], "", "", answer)
                break
    return extras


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

    seeds, used_files = load_seeds(today)

    extras: list[dict] = []
    if not no_web:
        try:
            extras = collect_public(today, [*kept_items, *seeds])
        except Exception as exc:  # 어떤 이유로도 공개 수집이 동기화를 막지 않는다
            warn(f"공개 수집 건너뜀({type(exc).__name__})")
            extras = []

    merged = merge_items(kept_items, seeds, extras)
    carried = load_carry(today, merged)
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
