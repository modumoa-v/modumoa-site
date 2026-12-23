#!/usr/bin/env node
/**
 * events.json 에서 그날의 데일리 글 2편을 만든다.
 *
 *   node scripts/new-daily.mjs               # 오늘(KST)
 *   node scripts/new-daily.mjs 2026-12-22    # 날짜 지정
 *   node scripts/new-daily.mjs --force       # 같은 이름의 파일이 있어도 덮어쓰기
 *
 * 만들어지는 파일 (src/content/daily/)
 *   <날짜>-closing-today.md   오늘 마감 무로그인 TOP 10
 *   <날짜>-quiz-answers.md    퀴즈 이벤트 정답 모음
 *   <날짜>-app-quiz.md        앱테크·오늘의 퀴즈 정답 (틀만 만든다 — 정답을 채우고 draft 를 지우면 발행)
 *
 * 자체 수집 파이프라인에서 글을 직접 만들 때도 이 파일이 내는 frontmatter 형식을 그대로 따르면 된다.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { answerOf, isEasy, isRecruit, missingInfo } from '../src/lib/participation.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const force = args.includes('--force');
const kstToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const date = args.find((a) => /^\d{4}-\d{2}-\d{2}$/.test(a)) || kstToday;
const [, mm, dd] = date.split('-').map(Number);
const label = `${mm}월 ${dd}일`;

const { items } = JSON.parse(readFileSync(resolve(root, 'src/data/events.json'), 'utf8'));
const outDir = resolve(root, 'src/content/daily');
mkdirSync(outDir, { recursive: true });

/** 경품 문구에서 가장 큰 원화 금액 (정렬용) */
function rewardValue(reward = '') {
  let max = 0;
  for (const m of reward.matchAll(/(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(만|천)?\s*원/g)) {
    max = Math.max(max, Math.round(Number(m[1].replace(/,/g, '')) * (m[2] === '만' ? 10000 : m[2] === '천' ? 1000 : 1)));
  }
  return max;
}
/** 경품 문구에서 당첨 인원 (정렬용) */
const winners = (reward = '') => Math.max(0, ...[...reward.matchAll(/(\d[\d,]*)\s*명/g)].map((m) => Number(m[1].replace(/,/g, ''))));
const hasAnswer = (it) => answerOf(it.hint) !== '';

function write(name, frontmatter, body) {
  const file = resolve(outDir, `${date}-${name}.md`);
  if (existsSync(file) && !force) {
    console.log(`[new-daily] 건너뜀 (이미 있음): ${file}`);
    return;
  }
  const fm = Object.entries(frontmatter)
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? `[${v.join(', ')}]` : typeof v === 'string' && k !== 'date' && k !== 'kind' ? JSON.stringify(v) : v}`)
    .join('\n');
  writeFileSync(file, `---\n${fm}\n---\n\n${body.trim()}\n`, 'utf8');
  console.log(`[new-daily] 생성: ${file}`);
}

/* ---------- 1) 오늘 마감 무로그인 TOP 10 ---------- */
const closing = items
  .filter((it) => it.deadline === date && it.tags.includes('무로그인') && !isRecruit(it))
  .sort(
    (a, b) =>
      missingInfo(a) - missingInfo(b) ||
      Number(isEasy(b)) - Number(isEasy(a)) ||
      winners(b.reward) - winners(a.reward) ||
      rewardValue(b.reward) - rewardValue(a.reward) ||
      b.id - a.id,
  );
const top = closing.slice(0, 10);
if (top.length) {
  const easy = closing.filter(isEasy).length;
  write(
    'closing-today',
    {
      title: `${label} 오늘 마감 무로그인 이벤트 TOP ${top.length}`,
      description: `${label} 자정 전에 끝나는 무로그인 이벤트 ${closing.length}건 가운데 참여가 쉽고 당첨 인원이 많은 ${top.length}건을 골랐습니다. 경품과 참여 방법을 확인하세요.`,
      date,
      kind: 'closing-today',
      event_ids: top.map((it) => it.id),
    },
    `
오늘(${label}) 마감되는 이벤트 가운데 **로그인 없이 참여할 수 있는 것은 ${closing.length}건**입니다. 그중 설문만, 퀴즈만처럼 할 일이 한 가지뿐인 것은 ${easy}건입니다.

아래 ${top.length}건은 할 일이 적은 순서, 당첨 인원이 많은 순서로 골랐습니다. 대부분 오늘 23:59에 닫히지만 더 일찍 마감하는 곳도 있으니, 위에서부터 차례로 처리하는 편이 안전합니다.

## 고른 기준

1. 로그인·본인인증 없이 참여할 수 있을 것
2. 할 일이 적고 경품·참여 방법이 분명할 것
3. 당첨 인원이 많을 것
`,
  );
} else {
  console.log(`[new-daily] ${date} 마감 무로그인 이벤트가 없어 closing-today 글을 만들지 않았습니다.`);
}

/* ---------- 2) 퀴즈 정답 모음 ---------- */
const quiz = items.filter((it) => it.deadline >= date && hasAnswer(it)).sort((a, b) => a.deadline.localeCompare(b.deadline) || b.id - a.id);
if (quiz.length) {
  const today = quiz.filter((it) => it.deadline === date).length;
  write(
    'quiz-answers',
    {
      title: `${label} 퀴즈 이벤트 정답 모음 ${quiz.length}개`,
      description: `${label} 기준 진행 중인 퀴즈 이벤트 ${quiz.length}건의 정답을 마감 임박순으로 정리했습니다. 오늘 마감은 ${today}건입니다.`,
      date,
      kind: 'quiz-answers',
      event_ids: quiz.map((it) => it.id),
    },
    `
${label} 기준으로 정답이 확인된 퀴즈 이벤트 **${quiz.length}건**을 마감이 가까운 순서로 정리했습니다. 오늘 마감되는 것은 ${today}건입니다.

정답은 주최사가 공개한 문제와 안내 자료를 바탕으로 정리했습니다. 회차가 바뀌면 문제도 바뀌므로, 응모 전에 원문의 문제와 한 번 대조해 주세요.

## 참여할 때 확인할 것

- 정답만 적으면 무효인 이벤트가 많습니다. 팔로우·좋아요 같은 필수 조건을 함께 확인하세요.
- 댓글에 정답을 적는 방식이면, 원문에서 요구한 형식(예: 번호만, 초성 그대로)을 따르세요.
`,
  );
} else {
  console.log(`[new-daily] 정답이 확인된 퀴즈가 없어 quiz-answers 글을 만들지 않았습니다.`);
}

/* ---------- 3) 앱테크·오늘의 퀴즈 (틀) ---------- */
// 정답은 사람이(또는 수집 파이프라인이) 채운다. 채우기 전에는 draft: true 라서 사이트에 나오지 않는다.
{
  const file = resolve(outDir, `${date}-app-quiz.md`);
  if (existsSync(file) && !force) {
    console.log(`[new-daily] 건너뜀 (이미 있음): ${file}`);
  } else {
    const yyyy = date.slice(0, 4);
    writeFileSync(
      file,
      `---
title: "${label} 오늘의 퀴즈 정답 — 토스 행운퀴즈·캐시워크 돈버는퀴즈"
description: "${yyyy}년 ${label} 토스 행운퀴즈, 캐시워크 돈버는퀴즈 등 앱테크 오늘의 퀴즈 정답을 한곳에 정리했습니다. 회차별 문제와 정답을 확인하세요."
date: ${date}
kind: app-quiz
draft: true
apptech:
  - name: "토스 행운퀴즈"
    question: ""
    answer: ""
    note: ""
  - name: "캐시워크 돈버는퀴즈"
    question: ""
    answer: ""
    note: ""
event_ids: []
---

${label} 앱테크 오늘의 퀴즈 정답입니다. 토스 행운퀴즈와 캐시워크 돈버는퀴즈처럼 하루에도 여러 번 열리는 퀴즈는 회차마다 문제가 다르니, 아래 정답을 앱에 나온 문제와 대조해 주세요.

## 참여할 때 확인할 것

- 정답은 공개된 뒤에 추가됩니다. 같은 이름의 퀴즈라도 시간대별로 문제가 다릅니다.
- 포인트는 선착순으로 소진되는 경우가 많습니다.
`,
      'utf8',
    );
    console.log(`[new-daily] 생성(초안): ${file} — apptech 의 answer 를 채우고 draft 줄을 지우면 발행됩니다`);
  }
}
