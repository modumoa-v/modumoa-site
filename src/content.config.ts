import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

/** YAML 날짜(2026-12-21)와 문자열("2026-12-21") 둘 다 받아 YYYY-MM-DD 문자열로 통일 */
const ymd = z.preprocess(
  (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : v),
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD 형식이어야 합니다'),
);

/**
 * 데일리 글 — src/content/daily/<날짜>-<주제>.md
 * 파일명이 그대로 주소가 된다: 2026-12-21-quiz-answers.md → /daily/2026-12-21-quiz-answers/
 */
const daily = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/daily' }),
  schema: z.object({
    title: z.string().min(5).max(70),
    description: z.string().min(20).max(170),
    date: ymd,
    /** roundup: 그날의 이벤트 정리(대표 글) · closing-today: 오늘 마감 TOP · quiz-answers: 퀴즈 정답 모음 · app-quiz: 앱테크·오늘의 퀴즈 · weekly: 주간 정리 · note: 그 외 */
    kind: z.enum(['roundup', 'closing-today', 'quiz-answers', 'app-quiz', 'weekly', 'note']).default('note'),
    /**
     * 목록(/daily/)과 글 머리에 보이는 성격 뱃지 — 이벤트 정리 · 퀴즈 정답 · 마감 임박 · 혜택 팁 (선택).
     * 생략하면 tags 에 같은 이름이 있는지 보고, 그것도 없으면 kind 로 정한다 (closing-today → 마감 임박, quiz-answers·app-quiz → 퀴즈 정답, 그 밖 → 이벤트 정리).
     */
    category: z.string().min(2).max(12).optional(),
    /** 글 주제 태그 (선택). 위 네 가지 이름 중 하나가 들어 있으면 category 대신 쓰인다 */
    tags: z.array(z.string().min(1).max(20)).max(8).default([]),
    /** 이벤트 정리 글의 차수 (1차·2차…). 생략하면 파일명 끝 숫자(-event-roundup-2)를 쓰고, 그것도 없으면 1차 */
    round: z.number().int().min(1).max(9).optional(),
    /** events.json 의 id 목록. 적어 두면 본문 아래에 순서대로 이벤트 목록(정답 포함)이 자동으로 붙는다 */
    event_ids: z.array(z.number().int()).default([]),
    /**
     * 앱테크·오늘의 퀴즈 정답 (토스 행운퀴즈, 캐시워크 돈버는퀴즈 등). 어떤 글에든 넣을 수 있고,
     * 넣으면 본문 아래에 「앱테크·오늘의 퀴즈 정답」 표와 FAQ 구조화 데이터가 자동으로 붙는다.
     */
    apptech: z
      .array(
        z.object({
          /** 서비스·퀴즈 이름 (예: 토스 행운퀴즈) */
          name: z.string().min(2).max(30),
          /** 문제 (선택) */
          question: z.string().max(200).optional(),
          /** 정답 — 비워 두면 그 줄은 화면에 나오지 않는다 (틀만 먼저 만들어 둘 수 있다) */
          answer: z.string().max(100).default(''),
          /** 덧붙일 말 (선택, 예: 오전 10시 공개 · 선착순) */
          note: z.string().max(100).optional(),
        }),
      )
      .default([]),
    /** 글 아래에 붙일 자주 묻는 질문 (선택). 넣으면 FAQ 구조화 데이터도 함께 나간다 */
    faq: z.array(z.object({ q: z.string().min(5).max(120), a: z.string().min(5).max(500) })).default([]),
    /** true 면 빌드에서 제외 */
    draft: z.boolean().default(false),
  }),
});

/** 상시 가이드 — src/content/guides/<slug>.md → /guides/<slug>/ */
const guides = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/guides' }),
  schema: z.object({
    title: z.string().min(5).max(70),
    description: z.string().min(20).max(170),
    /** 목록에서 묶어 보여 줄 분류 (예: 출산·육아, 환급·조회, 웰컴키트) */
    category: z.string(),
    published: ymd,
    updated: ymd.optional(),
    /** 글 끝에 붙일 FAQ (FAQPage 구조화 데이터로도 출력) */
    faq: z.array(z.object({ q: z.string(), a: z.string() })).default([]),
    /** 이 태그가 달린 진행 중 이벤트를 글 아래에 추천한다 (events.json 의 tags 값) */
    event_tags: z.array(z.string()).default([]),
    /** 글과 연결할 계산기: interest | childbirth */
    calc: z.enum(['interest', 'childbirth']).optional(),
    /** 출처 (기관 공식 페이지) */
    sources: z.array(z.object({ name: z.string(), url: z.url() })).default([]),
    /** true 면 「샘플 글」 안내를 띄우고 검색 색인에서 제외 */
    sample: z.boolean().default(false),
    draft: z.boolean().default(false),
  }),
});

export const collections = { daily, guides };
