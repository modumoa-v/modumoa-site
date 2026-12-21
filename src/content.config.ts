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
    /** roundup: 그날의 이벤트 정리(대표 글) · closing-today: 오늘 마감 TOP · quiz-answers: 퀴즈 정답 모음 · weekly: 주간 정리 · note: 그 외 */
    kind: z.enum(['roundup', 'closing-today', 'quiz-answers', 'weekly', 'note']).default('note'),
    /** 이벤트 정리 글의 차수 (1차·2차…). 생략하면 파일명 끝 숫자(-event-roundup-2)를 쓰고, 그것도 없으면 1차 */
    round: z.number().int().min(1).max(9).optional(),
    /** events.json 의 id 목록. 적어 두면 본문 아래에 순서대로 이벤트 목록(정답 포함)이 자동으로 붙는다 */
    event_ids: z.array(z.number().int()).default([]),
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
