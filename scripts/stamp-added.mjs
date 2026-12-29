#!/usr/bin/env node
/**
 * 「오늘 신규」 이벤트 id 목록을 만든다 (빌드 전에 자동 실행: prebuild · predev).
 *
 * events.json 에 날짜 정보가 없어서, git 기록에서 "오늘(KST) 0시 이전의 마지막 events.json" 을 찾아
 * 그때 없던 id 를 오늘 새로 들어온 것으로 본다. (어제 이전 기록이 없으면 파일의 첫 커밋과 비교) 결과는 src/data/added.generated.json (git 제외).
 *
 *   node scripts/stamp-added.mjs                 # 자동
 *   node scripts/stamp-added.mjs --since <커밋>  # 기준 커밋을 직접 지정 (확인용)
 *
 * - 이벤트에 "added": "YYYY-MM-DD" 필드가 있으면 사이트는 그 값을 먼저 쓴다. 이 파일은 그 값이 없을 때의 보조 수단이다.
 * - 다만 어제도 있던 이벤트의 added 가 오늘로 바뀌어 있으면 어제 적혀 있던 날짜를 was 에 적고, 사이트는 그것을 쓴다.
 * - git 기록을 못 읽으면(얕은 복제 등) 빈 목록을 쓰고 끝낸다. 어떤 경우에도 빌드를 막지 않는다.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FILE = 'src/data/events.json';
const out = resolve(root, 'src/data/added.generated.json');
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 25000, maxBuffer: 64 * 1024 * 1024 }).trim();
const write = (ids, base, note, was = {}) => {
  writeFileSync(out, JSON.stringify({ date: today, base, ids, was }) + '\n');
  console.log(`[stamp-added] ${today} 신규 ${ids.length}건${base ? ` (기준 ${base.slice(0, 7)})` : ''}${note ? ` — ${note}` : ''}`);
};

try {
  const sinceArg = process.argv.indexOf('--since');
  const midnight = `${today}T00:00:00+09:00`;
  const findBase = () => git('log', '-1', `--before=${midnight}`, '--format=%H', '--', FILE);

  let base = sinceArg > -1 ? git('rev-parse', process.argv[sinceArg + 1]) : findBase();
  if (!base) {
    // 얕은 복제(빌드 서버)라면 최근 며칠치 기록만 더 받아 다시 찾는다
    let shallow = false;
    try {
      shallow = git('rev-parse', '--is-shallow-repository') === 'true';
    } catch {}
    if (shallow) {
      try {
        git('fetch', '--quiet', '--shallow-since=4.days.ago', 'origin');
        base = findBase();
      } catch {}
    }
  }
  let note = '';
  if (!base) {
    // 어제 이전 기록이 아예 없으면(저장소를 만든 첫날) 파일이 처음 들어온 커밋과 비교한다
    base = git('log', '--diff-filter=A', '--format=%H', '--', FILE).split('\n').filter(Boolean).pop() || '';
    note = '어제 이전 기록이 없어 첫 커밋과 비교';
  }
  if (!base) {
    write([], '', '기록이 없어 판별하지 않음');
  } else {
    const before = new Map(JSON.parse(git('show', `${base}:${FILE}`)).items.map((it) => [it.id, it.added]));
    const now = JSON.parse(readFileSync(resolve(root, FILE), 'utf8')).items;
    // 어제도 있던 이벤트를 고치면서 added 가 오늘로 바뀐 것은 어제 적혀 있던 날짜로 되돌린다 (2026-12-29 열두 건)
    const was = Object.fromEntries(now.filter((it) => it.added === today && before.has(it.id) && before.get(it.id) !== today).map((it) => [it.id, before.get(it.id) || '']));
    write(now.filter((it) => !before.has(it.id)).map((it) => it.id), base, note, was);
  }
} catch (err) {
  try {
    write([], '', `건너뜀 (${String(err?.message || err).split('\n')[0].slice(0, 80)})`);
  } catch {}
}
