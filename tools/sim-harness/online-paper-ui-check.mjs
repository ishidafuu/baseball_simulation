// PC のスポーツ新聞（`src/online/SportsPaper.jsx`）を実画面で開く。
// オンラインの配布HTML（dist/online.html）を開き、通信はこの検査の中のリーグへつなぐ（`lib/serviceRoute.mjs`）。
//
// 見ること:
//  - ホームのリーグ順位の見出しの右に「スポーツ新聞」ボタンがあり、見出しの高さが変わらない
//    （PC のホームは 1000px に収める）
//  - ホームの個人成績ランキングで名前が「…」で欠けない
//  - 押すと紙面が開く。地元紙の1面（見出し・得点板・記事）、2面（チーム面）、3面（記録面。成績表）
//  - 全国紙に切り替えられる（題字が NEXT STAGE、1部戦線・2部戦線）
//  - 紙面の文に「null」「undefined」「NaN」が出ない
//  - Esc で閉じる
//  - NPB の注目選手がいない日（開幕から12日）は4面が無い。いる日（ビューの `proWatch` を足して見る）は
//    4面「スカウト面」が地元紙・全国紙に出て、名前を押すと選手の詳細が開く（他球団の選手も）
// PAPER_SHOTS=<dir> を付けると各面の画面写真を書き出す（目で確かめる用）。
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { launchBrowser, distHtml } from './lib/browser.mjs';
import { seasonService, routeToService } from './lib/serviceRoute.mjs';
import { failureShots } from './lib/failureShots.mjs';

const html = await distHtml();
const base = 'http://localhost:3000';
const shots = process.env.PAPER_SHOTS || null;
const browser = await launchBrowser();
const errors = [];
try {
  const fixture = await seasonService({ days: 12 });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await routeToService(context, fixture);
  await context.route(`${base}/online`, (route) => route.fulfill({ contentType: 'text/html', body: html }));
  const p = await context.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(`${base}/online`);
  const head = p.locator('.online-standings-head');
  await head.waitFor();
  const button = head.getByRole('button', { name: 'スポーツ新聞' });
  assert.equal(await button.count(), 1, 'リーグ順位の見出しにスポーツ新聞のボタンが無い');
  const box = await head.boundingBox();
  assert.ok(box.height <= 34, `見出しの行が高くなった（${box.height}px）`);
  const pageHeight = await p.evaluate(() => document.documentElement.scrollHeight);
  if (shots) await p.screenshot({ path: join(shots, 'paper-home.png') });
  // ホームの個人成績ランキングで名前が「…」で欠けない（5文字の名前＋3文字の球団＋率が1行に入る。
  // 毎晩チェック 2026-11-30: 打率・防御率の欄だけ「山下 真…」と欠けた）
  const cut = await p.evaluate(() =>
    [...document.querySelectorAll('.online-leaders li .online-leader-name')]
      .map((n) => n.querySelector('.online-player-name') || n)
      .filter((n) => n.scrollWidth > n.clientWidth + 0.5)
      .map((n) => n.textContent),
  );
  assert.deepEqual(cut, [], `ホームの個人成績ランキングで名前が欠ける: ${cut.join('、')}`);

  await button.click();
  const dialog = p.locator('.online-paper-dialog');
  await dialog.waitFor();
  const paper = dialog.locator('.online-paper');
  await paper.locator('.paper-masthead').waitFor();
  const checkText = async (label) => {
    const text = await paper.innerText();
    for (const bad of ['null', 'undefined', 'NaN']) assert.ok(!text.includes(bad), `${label}に「${bad}」が出た:\n${text}`);
    return text;
  };
  // 地元紙1面
  const front = await checkText('地元紙1面');
  assert.match(front, /球報/, '地元紙の題字が無い');
  assert.ok((await paper.locator('.paper-article').count()) >= 2, '1面の記事が少ない');
  assert.ok((await paper.locator('.paper-board').count()) === 1, '1面の得点板が無い');
  if (shots) await p.screenshot({ path: join(shots, 'paper-local-1.png') });
  // 2面・3面
  const tab = (name) => dialog.getByRole('tab', { name, exact: true });
  await tab('2面').click();
  await paper.locator('.paper-team').waitFor();
  await checkText('地元紙2面');
  assert.ok((await paper.locator('.paper-team-side table').count()) >= 1, '2面のチームの今が無い');
  if (shots) await p.screenshot({ path: join(shots, 'paper-local-2.png') });
  await tab('3面').click();
  await paper.locator('.paper-record').waitFor();
  await checkText('地元紙3面');
  assert.equal(await paper.locator('.paper-box').count(), 2, '3面の成績表が2球団ぶん無い');
  if (shots) await p.screenshot({ path: join(shots, 'paper-local-3.png') });
  assert.equal(await tab('4面').count(), 0, '注目選手のいない日に4面が出た');
  // 全国紙
  await tab('全国紙').click();
  await paper.locator('.paper-front').waitFor();
  const national = await checkText('全国紙');
  assert.match(national, /NEXT STAGE/, '全国紙の題字が無い');
  assert.match(national, /1部戦線/, '全国紙に1部戦線が無い');
  if (shots) await p.screenshot({ path: join(shots, 'paper-national.png') });
  // Esc で閉じる
  await p.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  assert.equal(await p.evaluate(() => document.documentElement.scrollHeight), pageHeight, '閉じたあとホームの高さが変わった');

  // 4面（スカウト面）。注目は5月から出るので、ビューに足して見る（行の形はサーバーの `proWatchList` と同じ）
  {
    const league = (await fixture.store.read()).league;
    const own = Object.keys(league.game.teams).find((n) => league.members.some((m) => m.teamName === n));
    const other = Object.keys(league.game.teams).find((n) => n !== own);
    const pick = (team, pos) => league.game.teams[team].players.find((x) => (pos === 'pitcher') === (x.position === 'pitcher'));
    const [a, b, c] = [pick(own, 'pitcher'), pick(own, 'batter'), pick(other, 'batter')];
    const proWatch = [
      { id: a.id, name: a.name, team: own, npb: '西武', level: 'watch', pos: a.position, age: a.age, throws: 'left', good: ['velo:148', 'breaking'], weak: 'control', band: 'mid' },
      { id: b.id, name: b.name, team: own, npb: '中日', level: 'hot', pos: b.position, age: b.age, good: ['speed', 'defense'], band: 'top' },
      { id: c.id, name: c.name, team: other, npb: 'ロッテ', level: 'hot', pos: c.position, age: c.age, bats: 'left', good: ['power'], weak: 'meet', band: 'dev' },
    ];
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    await routeToService(ctx, fixture, { patch: (v, action) => (action === 'view' && v?.teamName ? { ...v, proWatch } : v) });
    await ctx.route(`${base}/online`, (route) => route.fulfill({ contentType: 'text/html', body: html }));
    const q = await ctx.newPage();
    q.on('pageerror', (e) => errors.push(e.message));
    await q.goto(`${base}/online`);
    await q.locator('.online-standings-head').getByRole('button', { name: 'スポーツ新聞' }).click();
    const d2 = q.locator('.online-paper-dialog');
    const paper2 = d2.locator('.online-paper');
    await paper2.locator('.paper-masthead').waitFor();
    assert.match(await paper2.locator('.paper-index').innerText(), /4面 スカウト通信/, '目次に4面が無い');
    const tab2 = (name) => d2.getByRole('tab', { name, exact: true });
    for (const kind of ['地元紙', '全国紙']) {
      await tab2(kind).click();
      await tab2('4面').click();
      await paper2.locator('.paper-scout').waitFor();
      const text = await paper2.innerText();
      for (const bad of ['null', 'undefined', 'NaN']) assert.ok(!text.includes(bad), `${kind}4面に「${bad}」が出た:\n${text}`);
      assert.match(text, /NPB スカウト通信/);
      assert.equal(await paper2.locator('.paper-scout-table tbody tr').count(), 3, `${kind}4面の一覧が3人でない`);
      assert.equal(await paper2.locator('.paper-scout-notes .paper-article').count(), 3, `${kind}4面のスカウト評が3人でない`);
      if (kind === '地元紙') assert.equal(await paper2.locator('.paper-scout-table tbody tr').first().getAttribute('class'), 'is-mine', '地元紙で自球団の選手が先頭でない');
      if (shots) await q.screenshot({ path: join(shots, `paper-${kind === '地元紙' ? 'local' : 'national'}-4.png`) });
    }
    // 他球団の選手の名前を押すと詳細が開く
    await paper2.locator('.paper-scout-table').getByRole('button', { name: `${c.name}の選手情報を見る` }).click();
    await q.getByRole('dialog', { name: new RegExp(c.name) }).waitFor({ timeout: 10000 });
    if (shots) {
      await q.waitForTimeout(800);
      await q.screenshot({ path: join(shots, 'paper-scout-player.png') });
    }
    await ctx.close();
  }
  assert.deepEqual(errors, [], `画面の例外: ${errors.join('\n')}`);
  console.log('online-paper-ui-check: OK');
} catch (e) {
  await failureShots(browser, 'online-paper-ui');
  throw e;
} finally {
  await browser.close();
}
