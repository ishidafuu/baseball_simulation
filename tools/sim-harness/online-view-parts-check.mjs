// ============================================================
// 軽いビュー（`lite=1`）と「開いたときに取りに行く」部分（`?action=viewPart`）を確かめる（src/online/viewParts.js）。
//
//   node tools/sim-harness/online-view-parts-check.mjs
//
// - 軽いビューに外した部分が載っていない（`lazyParts` に名前がある）。ほかの項目は全部のビューと同じ
// - `viewPart` が返す中身が、全部のビューの同じ項目と同じ（並び・数も）
// - 命令の返事のビューも軽くなる。`lite` を付けない端末（古いアプリ）には今までどおり全部返す
// - 能力ランキングの紙面のぶん（`paperAbilityDigest`）から、全国紙が全部のときと同じ紙面を作る
// - 外した部分の名前を画面（Web・アプリ）が `lazyParts` で取りに行く形になっている（ビューから直に読んでいない）
// ============================================================
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';
import { quietAsync } from './lib/quiet.mjs';
import { FileStore } from '../../server/storage/fileStore.mjs';
import { LeagueService } from '../../server/leagueService.mjs';
import { routeSignedIn } from '../../server/http.mjs';
import { LAZY_VIEW_PARTS, liteView } from '../../src/online/viewParts.js';
import { paperView } from '../../src/online/paper/paperView.js';
import { buildFrontPage } from '../../src/online/paper/frontPage.js';
import { buildNationalPage } from '../../src/online/paper/national.js';

const root = new URL('../../', import.meta.url).pathname;
const dir = mkdtempSync(join(tmpdir(), 'view-parts-'));
const kb = (v) => Buffer.byteLength(JSON.stringify(v)) / 1024;
const gz = (v) => gzipSync(JSON.stringify(v)).length / 1024;
try {
  const service = new LeagueService(new FileStore(join(dir, 'league.json.gz')), {
    local: true,
    adminId: 'player1',
    members: [{ userId: 'player1', label: 'プレイヤー1' }],
  });
  const session = (await service.login('player1')).sessionId;
  const route = (action, query = {}, method = 'GET', body = null) =>
    routeSignedIn(service, {
      action,
      method,
      url: new URL(`http://x/api/online?${new URLSearchParams({ action, ...query })}`),
      body,
      userId: 'player1',
      sessionId: session,
    });
  let seq = 0;
  const send = async (type, payload, query = {}) =>
    route('command', query, 'POST', {
      requestId: `view-parts-${++seq}`,
      revision: (await service.view('player1', session)).revision ?? 0,
      type,
      payload,
    });
  await quietAsync(async () => {
    await send('create');
    await send('testmode', { on: true });
  });
  // 初期メンバー選択（リーグの始まり）: セットの要約は残り、選手だけが外れる
  {
    const full = await route('view');
    const lite = await route('view', { lite: '1' });
    assert.equal(full.phase?.kind, 'pack_select', '作った直後が初期メンバー選択ではない');
    assert.ok(full.phase.packs.length >= 2 && full.phase.packs.every((p) => p.players?.length), '全部のビューのセットに選手が無い');
    assert.ok(lite.lazyParts.includes('packs'), '軽いビューの lazyParts に packs が無い');
    for (const [i, pack] of lite.phase.packs.entries()) {
      const { players, ...summary } = full.phase.packs[i];
      assert.equal(pack.players, undefined, '軽いビューのセットに選手が残っている');
      const ages = players.map((p) => p.age);
      assert.deepEqual(pack, { ...summary, ages: [Math.min(...ages), Math.max(...ages)] }, 'セットの要約が変わった（年齢の幅のほか）');
    }
    const part = await route('viewPart', { part: 'packs' });
    assert.deepEqual(part.value, full.phase.packs, 'viewPart の packs が全部のビューと違う');
    console.log(`  初期メンバー選択: 軽いビュー ${kb(lite).toFixed(0)}KB（gzip ${gz(lite).toFixed(1)}KB） / 全部 ${kb(full).toFixed(0)}KB（gzip ${gz(full).toFixed(1)}KB）`);
  }
  await quietAsync(async () => {
    for (let guard = 0; guard < 5 && (await service.view('player1', session)).status !== 'running'; guard++) await send('resolve');
    // 通算・能力のランキングに行が並ぶまで進める
    await send('step', { turns: 30 });
  });

  const full = await route('view');
  const lite = await route('view', { lite: '1' });
  assert.deepEqual(lite.lazyParts, ['careerLeaders', 'abilityLeaders'], '軽いビューの lazyParts が外した部分と違う（シーズン中にセットは無い）');
  assert.equal(full.lazyParts, undefined, 'lite を付けない端末（古いアプリ）にも lazyParts が付いた');
  const ranking = ['careerLeaders', 'abilityLeaders'];
  for (const name of ranking) {
    assert.ok(Array.isArray(full[name]) && full[name].length, `全部のビューに ${name} が無い`);
    assert.ok(
      full[name].some((f) => f.rows?.length),
      `${name} に行が1つも無い（進め方が足りない）`,
    );
  }
  assert.equal(lite.careerLeaders, undefined, '軽いビューに通算成績ランキングが残っている');
  // ほかの項目は同じ
  const rest = (v) => Object.fromEntries(Object.entries(v).filter(([k]) => !ranking.includes(k) && k !== 'lazyParts'));
  assert.deepEqual(rest(lite), rest(full), '軽いビューで外した部分のほかの項目が変わった');

  // 取りに行く部分は全部のビューと同じ
  for (const name of ranking) {
    const part = await route('viewPart', { part: name });
    assert.equal(part.part, name);
    assert.equal(part.revision, full.revision, `${name} の版がビューと違う`);
    assert.deepEqual(part.value, full[name], `viewPart の ${name} が全部のビューと違う`);
  }
  await assert.rejects(route('viewPart', { part: 'roster' }), /読めない項目/, '外していない項目も viewPart で読めてしまう');

  // 命令の返事のビューも軽くなる（付けなければ全部）
  const replyLite = await quietAsync(() => send('step', { turns: 1 }, { lite: '1' }));
  assert.ok(replyLite.view && replyLite.view.careerLeaders === undefined && replyLite.view.lazyParts, '命令の返事のビューが軽くなっていない');
  const replyFull = await quietAsync(() => send('step', { turns: 1 }));
  assert.ok(Array.isArray(replyFull.view?.careerLeaders), 'lite を付けない命令の返事から通算成績ランキングが消えた');

  // 紙面の名前の印（アプリの PaperNames.kt）は能力ランキングの全部の行の名前・球団・id を見る。軽いビューでも同じ顔ぶれ
  const who = (fields) => fields.map((f) => [f.id, f.rows.map((r) => [r.id, r.name, r.team, r.age, r.position, r.value])]);
  assert.deepEqual(who(lite.abilityLeaders), who(full.abilityLeaders), '軽いビューの能力ランキングの行の顔ぶれが変わった（紙面の名前の印がずれる）');
  // 全国紙は紙面のぶんだけで同じものを作る（日付を変えて、記事の選び方のくじも何通りか見る）
  // ⚠ 能力ランキングから書く「プロ注目」は、ドラフトの気配（`proWatch`）の無いビューのときだけ出る
  //    （気配のある今のサーバーでは出ない）。なので気配を外したビューでも見る
  const fresh = await route('view');
  const { proWatch: _watch, ...noWatch } = fresh;
  const page = (v) => {
    const view = paperView(v);
    const local = buildFrontPage(view, v, null, {
      history: null,
      historyComplete: false,
      opponent: null,
    });
    return JSON.stringify(buildNationalPage(view, v, local));
  };
  let scoutSeen = 0;
  for (const base of [fresh, noWatch])
    for (let day = 1; day <= 28; day++) {
      const shifted = { ...base, currentDate: { ...base.currentDate, day } };
      const a = page(shifted);
      assert.equal(page(liteView(shifted)), a, `全国紙が軽いビューで変わった（${day}日）`);
      if (a.includes('プロ注目')) scoutSeen++;
    }
  assert.ok(scoutSeen > 0, '「プロ注目」の記事が一度も出なかった（能力ランキングの紙面のぶんを確かめられていない）');

  // 画面がビューから直に読んでいない（Web は useViewPart、アプリは rememberViewPart を通す）
  const files = (base) =>
    readdirSync(base).flatMap((name) => {
      const path = join(base, name);
      return statSync(path).isDirectory() ? files(path) : /\.(jsx?|kt)$/.test(name) ? [path] : [];
    });
  const allowed = {
    // 紙面の記事（軽いビューにも記事のぶんは残す。`paperAbilityDigest`）
    abilityLeaders: ['src/online/paper/national.js', 'FrontPageNational.kt', 'PaperNames.kt'],
    careerLeaders: [],
  };
  const direct = [];
  for (const path of [
    ...files(join(root, 'src/online')),
    ...files(join(root, 'mobile/shared/src/commonMain')),
    ...files(join(root, 'mobile/androidApp/src/main')),
  ]) {
    const text = readFileSync(path, 'utf8');
    for (const name of ranking) {
      const reads = [new RegExp(`view\\??\\.${name}\\b`), new RegExp(`at\\("${name}"\\)`), new RegExp(`raw\\?\\.${name}\\b`)];
      if (reads.some((re) => re.test(text)) && !allowed[name].some((ok) => path.endsWith(ok)))
        direct.push(`${relative(root, path)} が ${name} をビューから直に読んでいる`);
    }
  }
  assert.deepEqual(direct, [], '外した部分は useViewPart（Web）・rememberViewPart（アプリ）で読む');

  console.log(
    `✓ 軽いビュー ${kb(lite).toFixed(0)}KB（gzip ${gz(lite).toFixed(1)}KB） / 全部 ${kb(full).toFixed(0)}KB（gzip ${gz(full).toFixed(1)}KB）。` +
      `取りに行く部分: ${ranking.map((n) => `${n} ${kb(full[n]).toFixed(0)}KB`).join(' / ')}。全国紙は${scoutSeen}日「プロ注目」あり`,
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
