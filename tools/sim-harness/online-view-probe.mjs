// ビューの項目ごとの大きさを並べる（どれを「開いたときに取りに行く」形へ外すか決めるため）。
//   node tools/sim-harness/online-view-probe.mjs [--json 出力先]
// 2人のリーグを2年目の20試合まで進め、いちばん大きくなる時点のビューを項目ごとに測る。
import { quiet } from './lib/quiet.mjs';
import { createLeague, defaultPhasePlan, submitPhase, advanceLeagueDay } from '../../server/leagueEngine.mjs';
import { touchPresence } from '../../server/social.mjs';
import { projectLeague, projectTeamInfo } from '../../server/projection.mjs';
import { liteView } from '../../src/online/viewParts.js';
import { gzipSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

const raw = (v) => Buffer.byteLength(JSON.stringify(v ?? null)) / 1024;
const gz = (v) => gzipSync(JSON.stringify(v ?? null)).length / 1024;
let now = new Date('2026-10-28T00:00:00Z');
const league = quiet(() => createLeague({ members: [{ userId: 'a' }, { userId: 'b' }], now: now.toISOString() }));
const bundle = () => ({ league, sessions: {} });
const startYear = league.season.year;
let days = 0;
while (days < 800) {
  if (league.status === 'waiting') {
    for (const m of league.members)
      quiet(() => submitPhase(league, m.userId, { phaseId: league.phase.id, plan: defaultPhasePlan(league, m.teamName), ready: true }, now.toISOString()));
    continue;
  }
  if (league.season.year > startYear && league.season.results.length >= 20) break;
  now = new Date(now.getTime() + 4 * 3600000);
  for (const m of league.members) touchPresence(league, m.userId, now.toISOString());
  quiet(() => advanceLeagueDay(league, `probe:${days}`, now.toISOString()));
  days++;
}
const view = quiet(() => projectLeague(bundle(), 'a', null, null));
const rows = Object.entries(view).map(([k, v]) => ({ key: k, kb: raw(v), gz: gz(v) })).sort((a, b) => b.kb - a.kb);
const total = raw(view);
console.log(`ビュー ${total.toFixed(0)}KB（gzip ${gz(view).toFixed(0)}KB）`);
for (const r of rows.filter((r) => r.kb >= 1)) console.log(`${r.key.padEnd(28)} ${r.kb.toFixed(1).padStart(7)}KB  ${(100 * r.kb / total).toFixed(1).padStart(5)}%  gzip ${r.gz.toFixed(1)}KB`);
const sub = (name) => {
  const v = view[name];
  if (!v || typeof v !== 'object' || Array.isArray(v)) return;
  console.log(`\n  ${name} の内訳`);
  for (const [k, x] of Object.entries(v).map(([k, x]) => [k, raw(x)]).sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log(`    ${k.padEnd(26)} ${x.toFixed(1)}KB`);
};
for (const r of rows.slice(0, 8)) sub(r.key);
const lite = liteView(view);
console.log(`\n軽いビュー（lite=1） ${raw(lite).toFixed(0)}KB（gzip ${gz(lite).toFixed(0)}KB）`);
const team = quiet(() => projectTeamInfo(bundle(), 'a', league.members[0].teamName));
const teamTotal = raw(team);
console.log(`\n球団の情報 ${teamTotal.toFixed(0)}KB（gzip ${gz(team).toFixed(0)}KB）`);
for (const [k, v] of Object.entries(team).map(([k, v]) => [k, raw(v)]).sort((a, b) => b[1] - a[1]).filter(([, v]) => v >= 1))
  console.log(`${k.padEnd(28)} ${v.toFixed(1).padStart(7)}KB  ${((100 * v) / teamTotal).toFixed(1).padStart(5)}%`);
{
  const sums = {};
  for (const p of team.roster) for (const [k, v] of Object.entries(p)) sums[k] = (sums[k] || 0) + raw(v);
  console.log(`\n  球団の情報の名簿（${team.roster.length}人）の項目ごとの合計`);
  for (const [k, v] of Object.entries(sums).sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log(`    ${k.padEnd(26)} ${v.toFixed(1)}KB`);
  const periods = {};
  for (const p of team.roster) for (const per of p.periods || []) for (const [k, v] of Object.entries(per)) periods[k] = (periods[k] || 0) + raw(v);
  console.log('  periods の中身');
  for (const [k, v] of Object.entries(periods).sort((a, b) => b[1] - a[1]).slice(0, 10)) console.log(`    ${k.padEnd(26)} ${v.toFixed(1)}KB`);
}
const out = process.argv.indexOf('--json');
if (out > 0) writeFileSync(process.argv[out + 1], JSON.stringify(view));
