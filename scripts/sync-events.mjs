#!/usr/bin/env node
/**
 * 공개용 events.json을 사이트 데이터 폴더로 복사한다.
 *
 * 사용:
 *   node scripts/sync-events.mjs                      # 기본: ../events.json → src/data/events.json
 *   node scripts/sync-events.mjs path/to/events.json  # 경로 지정
 *
 * 원본 데이터 파이프라인은 상위 폴더의 export_events_json.py (event-history.db → events.json)이며,
 * 이 스크립트는 정제된 결과를 사이트로 가져오기만 한다.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const src = resolve(process.cwd(), process.argv[2] || resolve(root, '../events.json'));
const dst = resolve(root, 'src/data/events.json');

if (!existsSync(src)) {
  console.error(`[sync-events] 원본 events.json이 없습니다: ${src}`);
  process.exit(1);
}

const parsed = JSON.parse(readFileSync(src, 'utf8'));
if (!parsed || !Array.isArray(parsed.items)) {
  console.error('[sync-events] events.json 형식이 올바르지 않습니다 (items 배열 없음)');
  process.exit(1);
}

mkdirSync(dirname(dst), { recursive: true });
copyFileSync(src, dst);
console.log(`[sync-events] ${src} → ${dst} (items ${parsed.items.length}건, updated_at ${parsed.updated_at})`);
