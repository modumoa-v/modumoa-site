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
    /** roundup: 그날의 이벤트 정리(대표 글) · closing-today: 오늘 마감 TOP · quiz-answers: 퀴즈 정답 모음 · app-quiz: 앱테크·오늘의 퀴즈 · weekly: 주간 정리 · event: 큰 이벤트 하나를 다룬 글 (event_ids 는 하나) · note: 그 외 */
    kind: z.enum(['roundup', 'closing-today', 'quiz-answers', 'app-quiz', 'weekly', 'event', 'note']).default('note'),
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
          name: z.string().min(2).max(80),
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
    /** 목록에 쓰는 짧은 제목 (폰에서 한 줄에 들어가게 20자 안쪽) */
    short: z.string().min(3).max(24).optional(),
    description: z.string().min(20).max(170),
    /** 목록에서 묶어 보여 줄 분류 — 목록 화면은 이 순서대로 묶는다 */
    category: z.enum(['이벤트 참여', '당첨된 뒤', '지원금·환급', '돈 관리']),
    /** 목록에서의 순서. 화면의 번호표는 이 순서대로 1부터 다시 매긴다 */
    order: z.number().int().positive().default(99),
    published: ymd,
    updated: ymd.optional(),
    /** 「오늘의 정리」 PC 티켓에 적는 세 줄. 한 줄에 한 문장, 26자 안쪽, 굵게 할 곳은 **표시**. 없으면 본문 소제목 셋을 쓴다 */
    points: z.array(z.string().min(5).max(40)).max(3).default([]),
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
