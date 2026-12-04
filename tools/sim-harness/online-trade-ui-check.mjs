// PC版のトレード画面（`src/online/TradeScreen.jsx`）を実画面で操作する。
// オンラインの配布HTML（dist/online.html）を開き、通信はこの検査の中のリーグへつなぐ
// （`lib/serviceRoute.mjs`。サーバーもシーズンの進行も要らない）。
//
// 見ること（「比べて決められること」が主目的）:
//  - 届いた提案は、出す選手ともらう選手が**同じ列の表**に並び、交換のあとの
//    両球団の人数と構成が出る
//  - 新しい提案は、守備位置ごとに**自球団と相手の選手が1枚の表**（列がそろう）。
//    行を押すと交換案に入り、交換のあとの構成が変わって見える
//  - 名簿が成り立たない交換（捕手を全部出す）は、理由が出て提案できない
//  - 提案すると、サーバーに「出す＝自球団の選手・もらう＝相手の選手」の向きで届く
//  - 逆提案は、元の中身を選んだ状態で開き、**提案した側から見た向き**で送られる
//  - 読み直しても相手の表が消えない（読み直すたびに「読んでいます…」にしない）
//  - 成立につながる操作（提案・逆提案）は**確認を1段挟む**（出す・もらう選手、取り消せないこと、
//    片側が空なら注意）。CPU球団の答え（断った・受けた）を**文で**出す（u1 高3。以前は押した
//    瞬間に成立し、出たのは「保存しました」だけだった）
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launchBrowser, distHtml } from './lib/browser.mjs';
import { createTestStore } from './lib/testStore.mjs';
import { routeToService } from './lib/serviceRoute.mjs';
import { LeagueService } from '../../server/leagueService.mjs';
import {
  resolvePhaseNow,
  advanceLeagueDay,
} from '../../server/leagueEngine.mjs';
import { createTradeJudge } from '../../server/tradeJudge.mjs';
import { teamThoughts, thoughtsText } from '../../src/online/tradeThoughts.js';
import { tradeMerits, roleText } from '../../src/online/tradeMerit.js';
import { tradeFactorFor, staffOf } from '../../server/coachEngine.mjs';
import { TRADE_FACTOR_LIMIT } from '../../src/online/coaches.js';
import { CPU_ACCEPT_MARGIN } from '../../src/online/trades.js';
import { rosterCounts } from '../../src/utils/constants.js';
import { shortLastLines } from './lib/textWrap.mjs';
import { failureShots } from './lib/failureShots.mjs';

const html = await distHtml();
const base = 'http://localhost:3000';

// --- 2人のリーグ（開幕して数日） ---------------------------------------
const dir = await mkdtemp(join(tmpdir(), 'online-trade-ui-'));
const store = createTestStore(join(dir, 'league.json'));
const clock = () => '2026-10-26T15:00:00.000Z';
const service = new LeagueService(store, {
  members: [{ userId: 'a', label: 'A' }],
  adminId: 'a',
  clock,
});
const sa = (await service.login('a')).sessionId;
const sb = (await service.login('b')).sessionId;
let seq = 0;
const live = () => store.read().then((b) => b.league);
const send = async (user, session, type, payload) => {
  const l = await live();
  seq += 1;
  return service.command(user, session, {
    requestId: `trade-ui-${type}-${seq}`,
    revision: l?.revision ?? 0,
    type,
    payload,
  });
};
await send('a', sa, 'create');
await send('b', sb, 'join', {});
for (const [user, session] of [
  ['a', sa],
  ['b', sb],
]) {
  const l = await live();
  if (!l.phase || l.phase.kind !== 'pack_select') break;
  await send(user, session, 'submit', {
    phaseId: l.phase.id,
    plan: { packId: l.packs[user === 'a' ? 0 : 1].id },
    ready: true,
    baseSubmission: null,
  });
}
await store.transaction((bundle) => {
  const l = bundle.league;
  for (let i = 0; i < 5 && l.phase; i++) resolvePhaseNow(l, clock());
  for (let d = 0; d < 3; d++) advanceLeagueDay(l, `trade-ui-${d}`, clock());
  l.revision++;
  return { value: null };
});
const started = await live();
const teamA = started.members.find((m) => m.userId === 'a').teamName;
const teamB = started.members.find((m) => m.userId === 'b').teamName;
const rosterOf = (l, name) => l.game.teams[name].players;
// 画面に出る球団名（名前を付けていれば表示名）
const labelOf = (l, name) => l.teams.find((t) => t.name === name)?.displayName || name;
const infield = ['first', 'second', 'third', 'short'];
// b から a へ: a の投手1人 ⇔ b の内野手1人
const wantedPitcher = rosterOf(started, teamA).find((p) => p.position === 'pitcher');
const offeredInfielder = rosterOf(started, teamB).find((p) =>
  infield.includes(p.position),
);
await send('b', sb, 'tradeOffer', {
  to: teamA,
  offer: [offeredInfielder.id],
  want: [wantedPitcher.id],
});

const browser = await launchBrowser();
const errors = [];
try {
  // --- スマホWeb: 返事が必要な提案をホームの帯で知らせる -----------------
  // ⚠ 知らせないと提案に気づかない（PC版の左メニューの数・アプリと同じ数え方。`notices.js`）。
  //    返事（受ける・断る）は帯から開く画面でする（このファイルの最後の段）
  {
    const phone = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
    });
    await routeToService(phone, { service, userId: 'a', sessionId: sa });
    await phone.route(`${base}/online`, (route) =>
      route.fulfill({ contentType: 'text/html', body: html }),
    );
    const m = await phone.newPage();
    m.on('pageerror', (e) => errors.push(e.message));
    await m.goto(`${base}/online`);
    const banner = m
      .getByRole('status')
      .filter({ hasText: '返事が必要なトレードの提案が1件あります' });
    await banner.waitFor();
    // ⚠ 以前は「PCかアプリで返事してください」と書くだけで、スマホWebでは返事ができなかった
    //    （判断1・案B ②）。帯から返事の画面へ行ける
    assert.equal(
      await banner.getByRole('button', { name: '返事する', exact: true }).count(),
      1,
      'ホームの帯から返事の画面へ行けない',
    );
    await phone.close();
  }
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1100 },
  });
  await routeToService(context, { service, userId: 'a', sessionId: sa });
  await context.route(`${base}/online`, (route) =>
    route.fulfill({ contentType: 'text/html', body: html }),
  );
  const p = await context.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(`${base}/online`);
  const nav = p.locator('.online-page-nav');
  await nav.getByRole('button', { name: 'トレード', exact: true }).click();

  // --- 届いた提案: 同じ列の表と、交換のあとの名簿 -----------------------
  const incoming = p
    .locator('.online-trade-card')
    .filter({ hasText: 'からの提案' });
  await incoming.locator('tr[data-player]').first().waitFor();
  // ⚠ 地色の上の見出し（「返事が必要な提案」）は地色用の濃い文字（`--ink`）にする。
  //    カード用の明るい文字のままで、明るい地色との差が 1.7:1 しかなかった
  const headingContrast = await p
    .locator('.online-trade-heading')
    .first()
    .evaluate((node) => {
      const rgb = (c) => c.match(/[\d.]+/g).slice(0, 3).map(Number);
      let ground = null;
      for (let n = node; n && !ground; n = n.parentElement) {
        const c = getComputedStyle(n).backgroundColor;
        if (c !== 'transparent' && !/^rgba\(.*,\s*0\)$/.test(c)) ground = c;
      }
      const lum = (c) => {
        const [r, g, b] = rgb(c).map((v) => {
          v /= 255;
          return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const [hi, lo] = [lum(getComputedStyle(node).color), lum(ground)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    });
  assert.ok(
    headingContrast >= 4.5,
    `トレードの見出しが地色の上で読みにくい（${headingContrast.toFixed(2)}:1）`,
  );
  const sideNames = (scope, side) =>
    scope
      .locator(`tbody[data-side="${side}"] tr[data-player] .online-player-name`)
      .allInnerTexts();
  assert.deepEqual(
    await sideNames(incoming, 'give'),
    [wantedPitcher.name],
    '届いた提案で、出す選手（自球団の投手）が「出す」に出ていない',
  );
  assert.deepEqual(
    await sideNames(incoming, 'get'),
    [offeredInfielder.name],
    '届いた提案で、もらう選手（相手の内野手）が「もらう」に出ていない',
  );
  // 能力と今季成績の列がある（名前だけの一覧に戻っていない）
  const headers = await incoming.locator('thead th').allInnerTexts();
  for (const label of ['値段', '速', '制', 'ミ', 'パ', '打率', '防御率'])
    assert.ok(
      headers.some((h) => h.trim() === label),
      `届いた提案の表に「${label}」の列が無い`,
    );
  const countsA = rosterCounts(rosterOf(started, teamA));
  const impactA = incoming.locator(
    `.online-trade-impact-team[data-team="${teamA}"]`,
  );
  const impactText = (await impactA.innerText()).replace(/\s+/g, '');
  assert.ok(
    impactText.includes(`投${countsA.pitcher}→${countsA.pitcher - 1}`) &&
      impactText.includes(`内${countsA.infielder}→${countsA.infielder + 1}`),
    `交換のあとの自球団の構成が出ていない: ${impactText}`,
  );

  // --- 相手の一覧にCPU球団も出す -----------------------------------------
  // ⚠ **1人で遊んでいる間もトレードが使えること**。以前は参加者の球団だけを
  //    相手にしていて、CPU11球団に対して何も出せなかった。
  // ⚠ 人の球団かCPUかを札と読み上げの名前で分ける（返事が返るまでの時間が違う）
  // ⚠ 部（1部・2部）の見出しで分け、球団マーク＋球団名のカードの格子に並べる。
  //    マークは新しい見た目が切（この検査の既定）でも出す（いしだ 2026-11-24）。自球団は押せないカード
  {
    const picker = p
      .locator('.online-trade-composer')
      .last()
      .getByRole('group', { name: '相手の球団' });
    const names = await picker
      .getByRole('button')
      .evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
    assert.equal(
      names.length,
      started.season.settings.teamNames.length - 1,
      `相手に出ている球団の数がちがう: ${names.join('/')}`,
    );
    assert.ok(
      names.some((n) => n.includes('（CPU）')),
      `CPU球団が相手に出ていない: ${names.join('/')}`,
    );
    assert.equal(
      names.filter((n) => !n.includes('（CPU）')).length,
      1,
      `人の球団の数がちがう: ${names.join('/')}`,
    );
    assert.deepEqual(
      await picker.locator('.online-trade-partner-league h3').allInnerTexts(),
      ['1部', '2部'],
      '相手の球団が部の見出しで分かれていない',
    );
    assert.equal(
      await picker.locator('.online-trade-partner .online-team-mark').count(),
      started.season.settings.teamNames.length,
      '相手の球団のカードに球団マークが無い（切のときも出す）',
    );
    assert.equal(
      await picker.locator(`.online-trade-partner.is-own[data-team="${teamA}"]`).count(),
      1,
      '自球団のカードが無い',
    );
    assert.match(
      await picker.locator(`button.online-trade-partner[data-team="${teamB}"]`).innerText(),
      /参加者|B/,
      '人の球団に札が無い',
    );
    // 1部も2部も同じ幅のカード（段がそろう）
    const widths = await picker
      .locator('.online-trade-partner')
      .evaluateAll((els) => [...new Set(els.map((e) => Math.round(e.getBoundingClientRect().width)))]);
    assert.equal(widths.length, 1, `カードの幅がそろっていない: ${widths.join('/')}`);
  }

  // --- 新しい提案: 1枚の表で選ぶ → 交換案 → 提案 ------------------------
  const composer = p.locator('.online-trade-composer').last();
  await composer
    .locator('tbody[data-side="get"] tr[data-player]')
    .first()
    .waitFor();
  assert.equal(
    await composer.locator('table.online-trade-table').count(),
    1,
    '自球団と相手が1枚の表になっていない（列がそろわない）',
  );
  const choose = (label) =>
    composer
      .getByRole('group', { name: '守備位置' })
      .getByRole('button', { name: new RegExp(`^${label}`) })
      .click();
  const deal = composer.locator('.online-trade-deal');
  const submit = deal.getByRole('button', { name: 'この内容で提案する' });
  assert.ok(await submit.isDisabled(), '何も選んでいないのに提案できる');
  // 自球団の投手（表の先頭＝総合の最上位）を出し、相手の内野手をもらう
  const myPitcherRow = composer
    .locator('tbody[data-side="give"] tr[data-player]')
    .first();
  const myPitcherId = Number(await myPitcherRow.getAttribute('data-player'));
  await myPitcherRow.click();
  await choose('内野手');
  const theirRow = composer
    .locator('tbody[data-side="get"] tr[data-player]')
    .first();
  const theirId = Number(await theirRow.getAttribute('data-player'));
  await theirRow.click();
  const dealGive = await deal
    .locator('.online-trade-deal-side.is-give .online-trade-deal-name b')
    .allInnerTexts();
  const dealGet = await deal
    .locator('.online-trade-deal-side.is-get .online-trade-deal-name b')
    .allInnerTexts();
  const byId = (name, id) => rosterOf(started, name).find((x) => x.id === id);
  assert.deepEqual(dealGive, [byId(teamA, myPitcherId).name], '交換案の「出す」が違う');
  assert.deepEqual(dealGet, [byId(teamB, theirId).name], '交換案の「もらう」が違う');
  const dealImpact = (
    await deal
      .locator(`.online-trade-impact-team[data-team="${teamA}"]`)
      .innerText()
  ).replace(/\s+/g, '');
  assert.ok(
    dealImpact.includes(`投${countsA.pitcher}→${countsA.pitcher - 1}`),
    `交換案に交換のあとの構成が出ていない: ${dealImpact}`,
  );
  // 守備位置のボタンに、選んだ人数が出る（別の守備位置に選んだ選手を忘れない）
  assert.ok(
    (await composer
      .getByRole('group', { name: '守備位置' })
      .getByRole('button', { name: /^投手（1人選択）/ })
      .count()) === 1,
    '守備位置のボタンに選んだ人数が出ていない',
  );

  await p.screenshot({ path: '/tmp/baseball-online-trade.png', fullPage: false });
  // ⚠ **名簿が成り立たない交換は提案できない**（理由を出す）。捕手を全部出す
  await choose('捕手');
  const catcherRows = composer.locator('tbody[data-side="give"] tr[data-player]');
  const catchers = await catcherRows.count();
  for (let i = 0; i < catchers; i++) await catcherRows.nth(i).click();
  await deal.getByRole('alert').filter({ hasText: '捕手が居なくなります' }).waitFor();
  assert.ok(await submit.isDisabled(), '捕手が居なくなる交換を提案できる');
  // 交換案の「外す」で戻す
  for (let i = 0; i < catchers; i++)
    await deal
      .locator('.online-trade-deal-side.is-give')
      .getByRole('button', { name: /を外す$/ })
      .last()
      .click();
  assert.ok(await submit.isEnabled(), '捕手を外しても提案できない');
  // ⚠ **押してもすぐには送らない**。出す・もらう選手と、成立したら取り消せないことを見せる
  await submit.click();
  const confirm = deal.getByRole('group', { name: 'トレードの確認' });
  await confirm.waitFor();
  const confirmText = await confirm.innerText();
  assert.ok(
    confirmText.includes(byId(teamA, myPitcherId).name) &&
      confirmText.includes(byId(teamB, theirId).name),
    `確認に出す・もらう選手の名前が無い: ${confirmText}`,
  );
  assert.match(confirmText, /取り消せません/, '確認に「取り消せない」ことが書かれていない');
  assert.equal(
    (await live()).trades.filter((t) => t.from === 'a').length,
    0,
    '確認の前に提案を送っている',
  );
  await confirm.getByRole('button', { name: '提案を送る', exact: true }).click();
  await p.waitForFunction(
    () => !document.querySelector('.online-trade-deal-side.is-give li'),
  );
  // 参加者の球団へは「申し込んだ・相手の返事待ち」と出す（成立とは書かない）
  await deal
    .locator('.online-trade-result')
    .filter({ hasText: `${labelOf(started, teamB)}へ提案しました` })
    .waitFor();
  const sent = (await live()).trades.find((t) => t.from === 'a');
  assert.ok(sent, '提案がサーバーに届いていない');
  assert.deepEqual(
    [sent.offer, sent.want],
    [[myPitcherId], [theirId]],
    '提案の向きが違う（出す＝自球団・もらう＝相手）',
  );

  // --- 逆提案: 元の中身を選んだ状態で開き、提案した側から見た向きで送る ---
  await incoming.getByRole('button', { name: '逆提案する' }).click();
  const counter = incoming.locator('.online-trade-composer');
  await counter.locator('tbody[data-side="get"] tr[data-player]').first().waitFor();
  const counterDeal = counter.locator('.online-trade-deal');
  assert.deepEqual(
    await counterDeal
      .locator('.online-trade-deal-side.is-give .online-trade-deal-name b')
      .allInnerTexts(),
    [wantedPitcher.name],
    '逆提案が元の「出す」を選んだ状態で開かない',
  );
  assert.deepEqual(
    await counterDeal
      .locator('.online-trade-deal-side.is-get .online-trade-deal-name b')
      .allInnerTexts(),
    [offeredInfielder.name],
    '逆提案が元の「もらう」を選んだ状態で開かない',
  );
  // 出す投手を、別の投手（表の2番目以降で、元と違う人）に替える
  const counterGive = counter.locator('tbody[data-side="give"] tr[data-player]');
  await counterGive.filter({ hasText: wantedPitcher.name }).click();
  const other = counterGive.filter({ hasNotText: wantedPitcher.name }).first();
  const otherId = Number(await other.getAttribute('data-player'));
  await other.click();
  await counterDeal.getByRole('button', { name: 'この内容で返す' }).click();
  await counterDeal
    .getByRole('group', { name: 'トレードの確認' })
    .getByRole('button', { name: '逆提案を送る', exact: true })
    .click();
  // ⚠ 向きを取り違えると、サーバーが「出す選手が名簿にいません」で断り、
  //    逆提案の欄が閉じない
  await incoming
    .locator('.online-trade-composer')
    .waitFor({ state: 'detached', timeout: 15000 })
    .catch(async () => {
      assert.fail(
        `逆提案が通らない（向きの取り違えなど）: ${await p.locator('[role="alert"]').allInnerTexts()}`,
      );
    });
  const countered = (await live()).trades.find((t) => t.from === 'b');
  assert.ok(countered?.countered, '逆提案がサーバーに届いていない');
  await p
    .locator('.online-trade-result')
    .filter({ hasText: `${labelOf(started, teamB)}へ逆提案を返しました` })
    .waitFor();
  // ⚠ `offer` はいつも**提案した側（b）**が出す選手
  assert.deepEqual(
    [countered.offer, countered.want],
    [[offeredInfielder.id], [otherId]],
    '逆提案の向きが違う（offer は提案した側が出す選手）',
  );

  // --- CPU球団へ: 片側が空なら注意・断られたら理由・受けたら成立の文 ------------
  {
    const l = await live();
    const humansNow = new Set(l.members.map((m) => m.teamName));
    const cpuTeam = l.season.settings.teamNames.find((name) => !humansNow.has(name));
    await composer
      .getByRole('group', { name: '相手の球団' })
      .getByRole('button', { name: `${labelOf(l, cpuTeam)}（CPU）`, exact: true })
      .click();
    await choose('投手');
    const getRows = composer.locator('tbody[data-side="get"] tr[data-player]');
    await getRows.first().waitFor();
    // もらうだけ（出す選手なし）→ 確認で注意 → CPUは断る（理由を交換案の下に出す）
    await getRows.first().click();
    // CPUの見込み: 片側だけでは目安を出さず、選び方を書く
    await deal
      .locator('.online-trade-odds')
      .filter({ hasText: '出す選手ともらう選手を選ぶと' })
      .waitFor();
    await submit.click();
    const cpuConfirm = deal.getByRole('group', { name: 'トレードの確認' });
    await cpuConfirm.waitFor();
    const askOnly = await cpuConfirm.innerText();
    assert.match(askOnly, /出す選手がいません/, '片側が空なのに注意が出ない');
    assert.match(askOnly, /CPU球団はその場で答えます/, 'CPU球団がその場で答えることを書いていない');
    await cpuConfirm.getByRole('button', { name: '提案を送る', exact: true }).click();
    await deal
      .locator('.online-trade-result.is-bad')
      .filter({ hasText: '応じませんでした' })
      .waitFor();
    assert.equal(
      (await live()).trades.filter((t) => t.toTeam === cpuTeam).length,
      0,
      '断られた提案が残っている',
    );
    await getRows.first().click(); // 選び直す（外す）
    // --- 相手（CPU）の考えていること（いしだ 2026-11-13）----------------------
    // ⚠ 選んだ選手に関わらず出る（相手の事情なので）。文は画面と同じ式で確かめる
    {
      const thoughts = deal.getByRole('region', { name: '相手の考えていること' });
      await thoughts.waitFor();
      // ⚠ 名簿を読み終わるまでは「読んでいます…」が出る。順位の行が出るまで待つ
      await thoughts.locator('p').filter({ hasText: '球団中' }).first().waitFor();
      // ⚠ 「球団中」は1球団読めた時点で出る。下の式は全球団で数えるので、
      //    「名簿を読んでいます（x/y）」が消える（＝全部読めた）まで待つ
      await thoughts
        .getByText(/名簿を読んでいます（/)
        .waitFor({ state: 'detached', timeout: 15000 });
      const rosters = Object.fromEntries(
        [...new Set(l.season.settings.teamNames)].map((n) => [n, rosterOf(l, n)]),
      );
      const others = Object.fromEntries(
        Object.entries(rosters).filter(([n]) => n !== cpuTeam),
      );
      const t = teamThoughts(rosters[cpuTeam], others);
      const text = (await thoughts.innerText()).replace(/\s+/g, '');
      // ⚠ 球団名は表示名（`teamShort`）なので文ごとは比べず、**式から出る数と言葉**で見る
      const want = thoughtsText(t, '').replace(/\s+/g, '');
      assert.ok(
        text.includes(`${t.teams}球団中${t.strengthRank}位`),
        `戦力の順位が式と違う（式は${t.teams}球団中${t.strengthRank}位）: ${text}`,
      );
      assert.ok(
        text.includes(want.slice(want.indexOf('の戦力は'))),
        `相手の考えていることが式と違う\n画面: ${text}\n式: ${want}`,
      );
      // 3行（弱い持ち場・出しやすい・出し渋る）が出ている
      for (const label of ['弱い持ち場', '出しやすい', '出し渋る'])
        assert.ok(text.includes(label), `「${label}」の行が無い: ${text}`);
      // 弱い持ち場の順位が文字で出ている（「遊撃11位」）
      if (t.weak.length)
        assert.ok(
          text.includes(`${t.weak[0].slot.label}${t.weak[0].rank}位`),
          `弱い持ち場の順位が出ていない: ${text}`,
        );
      if (process.env.TRADE_SHOTS)
        await thoughts.screenshot({ path: `${process.env.TRADE_SHOTS}/pc-trade-thoughts.png` });
    }
    // ⚠ 受ける組み合わせ: CPUの値踏み（`cpuTradeDecision`）で、出す投手の値打ちが
    //    もらう投手の値打ちの CPU_ACCEPT_MARGIN 倍以上になる2人を選ぶ
    const factor = tradeFactorFor(l, cpuTeam);
    // ⚠ 値段は**サーバーが画面へ渡すものと同じ見立て**（`tradeJudge`。素質・いまの力・
    //    成績・その球団の事情）。素の `tradeValueOf` で組み合わせを選ぶと、CPUの判断と
    //    食い違って「受ける組み合わせ」にならない
    // ⚠ CPUが**出す**選手にはその球団の事情が掛かる（`valueOf(p, cpuTeam)`）。
    //    こちらが出す選手には掛からない
    const judge = createTradeJudge(
      Object.fromEntries(
        [...new Set(l.season.settings.teamNames)].map((n) => [n, rosterOf(l, n)]),
      ),
    );
    const give = (p) => Math.max(1, judge.valueOf(p) * factor(p));
    const get = (p) => Math.max(1, judge.valueOf(p, cpuTeam) * factor(p));
    const pitchersOf = (name) =>
      rosterOf(l, name).filter((p) => p.position === 'pitcher');
    const best = pitchersOf(teamA).sort((a, b) => give(b) - give(a))[0];
    const worst = pitchersOf(cpuTeam).sort((a, b) => get(a) - get(b))[0];
    assert.ok(
      give(best) >= get(worst) * CPU_ACCEPT_MARGIN,
      '検査の前提: 受ける組み合わせが作れない',
    );
    await composer.locator(`tbody[data-side="give"] tr[data-player="${best.id}"]`).click();
    await composer.locator(`tbody[data-side="get"] tr[data-player="${worst.id}"]`).click();
    // CPUの見込み: サーバーと同じ決まりで引いたメーター。受ける組み合わせなので「足りない」ではない
    {
      const odds = deal.locator('.online-trade-odds[data-odds]');
      await odds.waitFor();
      const shown = await odds.getAttribute('data-odds');
      const margin = CPU_ACCEPT_MARGIN;
      // ⚠ 画面はサーバーが渡した値段（`tradeValue`）で引く。出す側は素の値段、
      //    もらう側はその球団の事情こみ（`projection.mjs` と同じ）
      const giveV = Math.max(1, judge.valueOf(best));
      // ⚠ もらう側の穴は交換の後の名簿で測る（出す選手が入った後。要望 #12 案A）
      const getV = Math.max(1, judge.setValuesOf([worst], cpuTeam, [best])[0]);
      // 画面と同じ式で期待を出す。見る目の幅はサーバーが渡す `eyeLimit`
      // （監督の居ない球団は 0。`projection.mjs` と同じ決まり）
      const eye = staffOf(l, cpuTeam).manager ? TRADE_FACTOR_LIMIT : 0;
      const expected =
        Math.max(1, giveV * (1 - eye)) >= Math.max(1, getV * (1 + eye)) * margin
          ? 'likely'
          : Math.max(1, giveV * (1 + eye)) < Math.max(1, getV * (1 - eye)) * margin
            ? 'short'
            : 'depends';
      assert.equal(shown, expected, `CPUの見込みが式と違う: ${shown}`);
      assert.notEqual(shown, 'short', '受ける組み合わせなのに「足りない」と出る');
      assert.match(await odds.innerText(), /釣り合い \d+%/, '釣り合いの割合が出ていない');
      // 値段の内訳（要望 #12 案C）は、受けるはずのときは出さない
      assert.equal(
        await odds.locator('[data-shortfall]').count(),
        shown === 'likely' ? 0 : 1,
        '値段の内訳の出し方が見込みと合わない',
      );
      if (process.env.TRADE_SHOTS)
        await deal.screenshot({ path: `${process.env.TRADE_SHOTS}/pc-trade-odds.png` });
    }
    // 相手に与えるメリット（いしだ 2026-11-24）: 出す選手の相手での役割を `tradeMerit.js` と同じ式で。
    // CPU球団なら見込みの札も並ぶ
    {
      const merit = deal.getByRole('region', { name: '相手へのメリット' });
      await merit.locator(`li[data-player="${best.id}"]`).waitFor();
      const m = tradeMerits(rosterOf(l, cpuTeam), [best], [worst.id]);
      const row = await merit.locator(`li[data-player="${best.id}"]`).innerText();
      assert.ok(
        row.includes(roleText(m.players[0].role, m.players[0].slot)),
        `相手での役割が式と違う: ${row}`,
      );
      assert.match(await merit.innerText(), /相手の戦力[+-±]/, '交換全体の相手の戦力が出ていない');
      assert.match(await merit.innerText(), /CPUの見込み: /, 'CPUの見込みの札が出ていない');
    }
    await submit.click();
    await cpuConfirm.waitFor();
    assert.doesNotMatch(
      await cpuConfirm.innerText(),
      /選手がいません/,
      '両側に選手がいるのに片側が空の注意が出る',
    );
    await cpuConfirm.getByRole('button', { name: '提案を送る', exact: true }).click();
    const accepted = deal
      .locator('.online-trade-result')
      .filter({ hasText: `${labelOf(l, cpuTeam)}が受けました。トレードが成立しました` });
    await accepted.waitFor();
    const acceptedText = await accepted.innerText();
    assert.ok(
      acceptedText.includes(best.name) && acceptedText.includes(worst.name),
      `成立の文に出した・来た選手の名前が無い: ${acceptedText}`,
    );
    const after = await live();
    assert.ok(
      rosterOf(after, teamA).some((p) => p.id === worst.id) &&
        !rosterOf(after, teamA).some((p) => p.id === best.id),
      'CPU球団が受けたのに選手が入れ替わっていない',
    );
  }
  // --- 補強から探す: 持ち場のボタン → 候補 → 絞り込み → 「考える」で提案の欄へ（いしだ 2026-11-13・要望 #11） ----
  // ⚠ 探す欄は**トレード画面の一番上**。持ち場はボタンの列（捕手〜右翼・先発・中継ぎ・抑え）で、
  //    小さい字に自球団の一番手のリーグ順位。候補には「立場」と「相手が欲しい持ち場」の列があり、
  //    CPU球団の候補には出し渋り（その選手だけが抜けたときの CPU の倍率＝上乗せの上限）が出る
  {
    await p.setViewportSize({ width: 1280, height: 900 });
    const panel = p.locator('.online-trade-search');
    const above = await panel.evaluate((el) =>
      [...document.querySelectorAll('h2')]
        .filter((h) => /返事が必要な提案|相手の返事待ち|新しく提案する/.test(h.innerText))
        .map((h) => !!(el.compareDocumentPosition(h) & Node.DOCUMENT_POSITION_FOLLOWING)),
    );
    assert.ok(above.length && above.every(Boolean), `補強から探すがトレード画面の一番上にない: ${above}`);
    const slots = panel.getByRole('group', { name: '欲しい持ち場' }).locator('button[data-slot]');
    await slots.first().waitFor();
    assert.equal(await slots.count(), 11, '欲しい持ち場のボタンが11個ない');
    // 全球団を読み終わると「読んでいます」が消え、順位は 1〜12 の中
    await panel.locator('p', { hasText: '各球団の名簿を読んでいます' }).waitFor({ state: 'detached' });
    const ranks = await panel.locator('.online-trade-rank b').allInnerTexts();
    assert.ok(
      ranks.length === 11 && ranks.every((r) => Number(r) >= 1 && Number(r) <= 12),
      `順位がおかしい: ${ranks.join(',')}`,
    );
    await panel.locator('button[data-slot="sp"]').click();
    const cand = panel.locator('.online-trade-candidates tbody tr');
    await cand.first().waitFor();
    const before = await cand.count();
    assert.ok(before > 5, '先発の候補が少なすぎる');
    const matched = async () => Number(await panel.locator('.online-trade-matched b').innerText());
    const matchedBefore = await matched();
    const roles = await panel.locator('.online-trade-role > b').allInnerTexts();
    assert.ok(roles.includes('主力'), `先発の候補に主力が居ない: ${roles.join(',')}`);
    assert.ok(roles.every((r) => ['主力', '控え', '余り'].includes(r)), `立場がおかしい: ${roles.join(',')}`);
    // 欲しい持ち場の列（全球団を読んだので「読んでいます」ではない）
    const wants = await panel.locator('.online-trade-want-cell').allInnerTexts();
    assert.ok(
      wants.length === before && wants.every((w) => !w.includes('読んでいます')),
      `相手が欲しい持ち場の列がおかしい: ${wants.slice(0, 3).join(' / ')}`,
    );
    // CPU球団の候補には出し渋り、人の球団の候補には出さない
    const roleCells = await panel.locator('tbody .online-trade-role').evaluateAll((cells) =>
      cells.map((c) => ({
        human: !!c.closest('tr').querySelector('.online-trade-human'),
        text: c.innerText,
      })),
    );
    assert.ok(
      roleCells.every((c) => c.human !== /出しやすい|出し渋る/.test(c.text)),
      `出し渋りの出し方がおかしい: ${JSON.stringify(roleCells.slice(0, 4))}`,
    );
    // 絞り込み: 主力を除く・25歳以下で行が減り、残った行は条件どおり
    await panel.getByRole('group', { name: '立場' }).getByRole('button', { name: '主力を除く' }).click();
    await panel.getByRole('group', { name: '年齢' }).getByRole('button', { name: '25歳以下' }).click();
    const after = await matched();
    const left = await cand.evaluateAll((rows) =>
      rows
        .filter((r) => r.querySelector('.online-trade-role'))
        .map((r) => ({
          role: r.querySelector('.online-trade-role > b').innerText,
          age: Number([...r.children][7]?.innerText),
        })),
    );
    assert.ok(after < matchedBefore, `絞り込んでも候補が減らない: ${matchedBefore} → ${after}`);
    assert.ok((await cand.count()) <= Math.min(after, 30), '絞り込んだ後の行が条件に合う人数より多い');
    assert.ok(
      left.every((r) => r.role !== '主力' && r.age <= 25),
      `絞り込みが効いていない: ${JSON.stringify(left.slice(0, 4))}`,
    );
    await panel.getByRole('group', { name: '立場' }).getByRole('button', { name: 'すべて' }).click();
    await panel.getByRole('group', { name: '年齢' }).getByRole('button', { name: 'すべて' }).click();
    // ⚠ 狭い幅（1024px）でも候補の表は横に送れて、列が潰れない
    await p.setViewportSize({ width: 1024, height: 900 });
    const squeeze = await panel.locator('.online-trade-candidates .online-lineup-scroll').evaluate((box) => {
      const heads = [...box.querySelectorAll('thead th')];
      const lineHeight = parseFloat(getComputedStyle(box.querySelector('tbody td')).lineHeight) || 18;
      return {
        scrolls: box.scrollWidth > box.clientWidth,
        thin: heads.filter((th) => th.innerText.trim() && th.getBoundingClientRect().width < 20).map((th) => th.innerText),
        wrapped: [...box.querySelectorAll('tbody .online-trade-role, tbody .online-trade-want-cell')]
          .filter((td) => td.firstElementChild && td.firstElementChild.getBoundingClientRect().height > lineHeight * 1.8)
          .map((td) => td.innerText),
      };
    });
    assert.ok(squeeze.scrolls, '1024px で候補の表が横に送れない（列が潰れている）');
    assert.deepEqual([...squeeze.thin, ...squeeze.wrapped], [], `1024px で候補の表の列が潰れる: ${JSON.stringify(squeeze)}`);
    await p.setViewportSize({ width: 1440, height: 1100 });
    // 相手球団を選ぶ所にも欲しい持ち場の札
    const partnerWants = await p
      .locator('.online-trade-partner[data-team] .online-trade-partner-wants')
      .allInnerTexts();
    assert.ok(
      partnerWants.length >= 11 && partnerWants.every((w) => !w.includes('読んでいます')),
      `相手球団の札に欲しい持ち場が出ない: ${partnerWants.slice(0, 3).join(' / ')}`,
    );
    if (process.env.TRADE_SHOTS) {
      await p.setViewportSize({ width: 1440, height: 1300 });
      await panel.screenshot({ path: `${process.env.TRADE_SHOTS}/pc-trade-search.png` });
    }
    const firstName = (await cand.first().locator('.online-player-name').innerText()).trim();
    await cand.first().getByRole('button', { name: /でトレードを考える$/ }).click();
    const seeded = p.locator('.online-trade-composer').last();
    await seeded
      .locator('.online-trade-deal-side.is-get .online-trade-deal-name b', { hasText: firstName })
      .waitFor();
    // 余りを出す
    await panel.getByRole('button', { name: /^余りを出す/ }).click();
    await panel.locator('.online-trade-surplus tbody tr').first().waitFor();
    if (process.env.TRADE_SHOTS)
      await panel
        .locator('.online-trade-candidates')
        .screenshot({ path: `${process.env.TRADE_SHOTS}/pc-trade-surplus.png` });
  }

  // --- 1球団の名簿が読めなくても、順位と欲しい持ち場は読めた球団の中で出す（監査 2026-11-29） ----
  // ⚠ 以前は全球団が読めるまで待つので、1つ失敗すると「読んでいます（10/11）」のまま止まった
  {
    const broken = await browser.newContext({ viewport: { width: 1440, height: 1100 } });
    await routeToService(broken, { service, userId: 'a', sessionId: sa });
    await broken.route(`${base}/online`, (route) =>
      route.fulfill({ contentType: 'text/html', body: html }),
    );
    let failedTeam = null;
    await broken.route('**/api/online?*', (route) => {
      const url = new URL(route.request().url());
      const team = url.searchParams.get('team');
      if (url.searchParams.get('action') === 'team' && team && team !== teamA && (!failedTeam || failedTeam === team)) {
        failedTeam = team;
        return route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"test"}' });
      }
      return route.fallback();
    });
    const b = await broken.newPage();
    b.on('pageerror', (e) => errors.push(e.message));
    await b.goto(`${base}/online`);
    await b.locator('.online-page-nav').getByRole('button', { name: 'トレード', exact: true }).click();
    const panel = b.locator('.online-trade-search');
    await panel.getByText(/読めなかった球団が1つあります/).waitFor();
    await panel.locator('p', { hasText: '各球団の名簿を読んでいます' }).waitFor({ state: 'detached' });
    const ranks = await panel.locator('.online-trade-rank').allInnerTexts();
    assert.ok(
      ranks.length === 11 && ranks.every((r) => /球団中\d+位/.test(r)),
      `1球団読めないと順位が出ない: ${ranks.slice(0, 3).join(' / ')}`,
    );
    const wants = await b.locator('.online-trade-partner[data-team] .online-trade-partner-wants').allInnerTexts();
    assert.ok(
      wants.length >= 10 && wants.every((w) => !w.includes('読んでいます')),
      `1球団読めないと相手球団の欲しい持ち場が「読んでいます」のまま: ${wants.slice(0, 3).join(' / ')}`,
    );
    await broken.close();
  }

  // --- 選手の詳細から: 他球団の選手 →「この選手でトレードを考える」 ------------------
  {
    const l = await live();
    const humansNow = new Set(l.members.map((m) => m.teamName));
    const cpuTeam = l.season.settings.teamNames.find((name) => !humansNow.has(name));
    await nav.getByRole('button', { name: 'チーム分析', exact: true }).click();
    await p.locator('.online-page-tabs').getByRole('button', { name: '選手成績', exact: true }).click();
    await p.getByRole('combobox', { name: '閲覧する球団' }).selectOption(cpuTeam);
    const name = p.locator('.online-team-roster .online-player-name').first();
    await name.waitFor();
    await name.click();
    const picked = (await p.locator('#online-player-title').innerText()).trim();
    await p.getByRole('button', { name: /^この選手でトレードを考える/ }).click();
    await p
      .locator('.online-trade-composer')
      .last()
      .locator('.online-trade-deal-side.is-get .online-trade-deal-name b', { hasText: picked })
      .waitFor();
  }

  // --- スマホWeb: 届いた提案に受ける・断るで返事する（判断1・案B ②） ---------------
  // ⚠ 以前はホームの帯で「PCかアプリで返事してください」と知らせるだけで、スマホWebだけの人は
  //    答えられなかった。PCと同じ部品・同じ命令（`tradeRespond`）・同じ確認（`DealConfirm`）。
  //    新しい提案と逆提案はPCかアプリのまま（スマホWebには出さない）
  {
    const l = await live();
    const ofGroup = (name, positions) =>
      rosterOf(l, name).filter((p) => positions.includes(p.position));
    const outfield = ['left', 'center', 'right'];
    // b → a を2件: 外野手どうし（受ける）と、内野手どうし（断る）
    const keepOut = ofGroup(teamA, outfield)[0];
    const takeOut = ofGroup(teamB, outfield)[0];
    const keepIn = ofGroup(teamA, infield).at(-1);
    const takeIn = ofGroup(teamB, infield).at(-1);
    await send('b', sb, 'tradeOffer', { to: teamA, offer: [takeOut.id], want: [keepOut.id] });
    await send('b', sb, 'tradeOffer', { to: teamA, offer: [takeIn.id], want: [keepIn.id] });
    const phone = await browser.newContext({
      viewport: { width: 320, height: 760 },
      isMobile: true,
    });
    await routeToService(phone, { service, userId: 'a', sessionId: sa });
    await phone.route(`${base}/online`, (route) =>
      route.fulfill({ contentType: 'text/html', body: html }),
    );
    const m = await phone.newPage();
    m.on('pageerror', (e) => errors.push(e.message));
    await m.goto(`${base}/online`);
    const banner = m
      .getByRole('status')
      .filter({ hasText: '返事が必要なトレードの提案が2件あります' });
    await banner.waitFor();
    assert.deepEqual(
      await shortLastLines(m, '.online-procedure-banner'),
      [],
      '320px でトレードの帯の文字が1字だけ次の行に落ちる',
    );
    await banner.getByRole('button', { name: '返事する', exact: true }).click();
    const cards = m.locator('.online-trade-card');
    const outCard = cards.filter({ hasText: takeOut.name });
    const inCard = cards.filter({ hasText: takeIn.name });
    await outCard.locator('.online-trade-impact').waitFor();
    await inCard.locator('.online-trade-impact').waitFor();
    // 出す選手ともらう選手（名前を押すと能力と成績を開ける）
    assert.deepEqual(
      [
        await outCard.locator('.online-trade-deal-side.is-give .online-trade-deal-name button').allInnerTexts(),
        await outCard.locator('.online-trade-deal-side.is-get .online-trade-deal-name button').allInnerTexts(),
      ],
      [[keepOut.name], [takeOut.name]],
      'スマホの返事で、出す選手ともらう選手が出ていない',
    );
    // 逆提案はスマホWebに出さない（PCかアプリ）
    assert.equal(
      await m.getByRole('button', { name: '逆提案する', exact: true }).count(),
      0,
      'スマホWebに逆提案が出ている',
    );
    // 320px で横に送らない・はみ出さない・1字だけ次の行に落ちない
    const fit = await m.evaluate(() => {
      const out = [];
      if (document.documentElement.scrollWidth > innerWidth + 1) out.push('横スクロール');
      for (const n of document.querySelectorAll('main *')) {
        if (!n.checkVisibility()) continue;
        const r = n.getBoundingClientRect();
        if (r.width && r.right > innerWidth + 1) out.push(`はみ出し ${n.className}`);
      }
      for (const n of document.querySelectorAll('.online-trade-card .online-actions button')) {
        if (n.getBoundingClientRect().height < 40) out.push(`低いボタン ${n.innerText}`);
      }
      return [...new Set(out)].slice(0, 8);
    });
    assert.deepEqual(fit, [], '320px でトレードの返事が幅に収まらない');
    assert.deepEqual(await shortLastLines(m, 'main'), [], '320px でトレードの返事の文字が1字だけ次の行に落ちる');
    // 受ける: 確認を1段挟む（PCと同じ言葉）→ 成立
    await outCard.getByRole('button', { name: 'この内容で成立させる', exact: true }).click();
    const confirm = outCard.getByRole('group', { name: 'トレードの確認' });
    await confirm.waitFor();
    assert.match(await confirm.innerText(), /取り消せません/, 'スマホの確認に取り消せないことが無い');
    assert.ok(
      (await live()).trades.some((t) => t.offer[0] === takeOut.id),
      '確認の前に成立させている',
    );
    await confirm.getByRole('button', { name: '成立させる', exact: true }).click();
    await m
      .locator('.online-trade-result')
      .filter({ hasText: 'トレードが成立しました' })
      .waitFor();
    // 成立の知らせは1つだけ（共通の帯が枠の文の上に浮いて、同じ文が2つ重なっていた。再監査 F14）
    assert.deepEqual(
      await m.evaluate(() =>
        [...document.querySelectorAll('body *')]
          .filter(
            (n) =>
              n.checkVisibility() &&
              /トレードが成立しました/.test(n.innerText || '') &&
              ![...n.children].some((c) => /トレードが成立しました/.test(c.innerText || '')),
          )
          .map((n) => n.className),
      ),
      ['online-trade-result '],
      'スマホのトレードの返事で、成立の知らせが2つ出ている',
    );
    const afterAccept = await live();
    assert.ok(
      rosterOf(afterAccept, teamA).some((p) => p.id === takeOut.id) &&
        !rosterOf(afterAccept, teamA).some((p) => p.id === keepOut.id),
      'スマホで受けたのに選手が入れ替わっていない',
    );
    // 断る: スマホでは確認を挟む（押し違えやすく、断った提案は戻せない。アプリと同じ）
    await inCard.getByRole('button', { name: '断る', exact: true }).click();
    const rejectConfirm = inCard.getByRole('group', { name: '断る前の確認' });
    await rejectConfirm.waitFor();
    assert.ok(
      (await live()).trades.some((t) => t.offer[0] === takeIn.id),
      '確認の前に断っている',
    );
    await rejectConfirm.getByRole('button', { name: '戻る', exact: true }).click();
    await rejectConfirm.waitFor({ state: 'detached' });
    await inCard.getByRole('button', { name: '断る', exact: true }).click();
    await rejectConfirm.getByRole('button', { name: '断る', exact: true }).click();
    await m
      .locator('.online-trade-result')
      .filter({ hasText: 'からの提案を断りました' })
      .waitFor();
    assert.ok(
      !(await live()).trades.some((t) => t.offer[0] === takeIn.id),
      'スマホで断った提案が残っている',
    );
    await m.getByText('返事が必要な提案はありません。', { exact: true }).waitFor();
    await phone.close();
  }

  // --- スマホWeb: 届いた練習試合の申し込みに返事する（Q2） ---------------------------
  // ⚠ 以前はスマホWeb に練習試合の画面が無く、お知らせ・留守中のまとめで「申し込みが届いた」と
  //    知らせても受けられなかった。トレードの返事と同じく、ホームの帯から返事の画面へ行く
  {
    await send('b', sb, 'challenge', { toTeam: teamA, note: 'お手合わせを' });
    const phone = await browser.newContext({
      viewport: { width: 320, height: 760 },
      isMobile: true,
    });
    await routeToService(phone, { service, userId: 'a', sessionId: sa });
    await phone.route(`${base}/online`, (route) =>
      route.fulfill({ contentType: 'text/html', body: html }),
    );
    const m = await phone.newPage();
    m.on('pageerror', (e) => errors.push(e.message));
    await m.goto(`${base}/online`);
    const banner = m
      .getByRole('status')
      .filter({ hasText: '練習試合の申し込みが1件届いています' });
    await banner.waitFor();
    await banner.getByRole('button', { name: '返事する', exact: true }).click();
    const incoming = m.getByRole('region', { name: '届いた申し込み', exact: true });
    await incoming.getByText('「お手合わせを」', { exact: false }).waitFor();
    const fit = await m.evaluate(() => {
      const out = [];
      if (document.documentElement.scrollWidth > innerWidth + 1) out.push('横スクロール');
      for (const n of document.querySelectorAll('main *')) {
        if (!n.checkVisibility()) continue;
        const r = n.getBoundingClientRect();
        if (r.width && r.right > innerWidth + 1) out.push(`はみ出し ${n.className}`);
      }
      return [...new Set(out)].slice(0, 8);
    });
    assert.deepEqual(fit, [], '320px で練習試合の返事が幅に収まらない');
    await incoming.getByRole('button', { name: '受けて試合をする', exact: true }).click();
    await m.getByRole('region', { name: '練習試合の結果', exact: true }).locator('article').first().waitFor();
    await m.getByText('届いている申し込みはありません。', { exact: true }).waitFor();
    assert.ok(
      (await live()).exhibitions.some((e) => e.status === 'played' && e.fromTeam === teamB),
      'スマホで受けた練習試合が行われていない',
    );
    await m.getByRole('button', { name: 'ホーム', exact: true }).click();
    await m.locator('.online-mobile-overview').waitFor();
    assert.equal(await banner.count(), 0, '返事をしたのに練習試合の帯が残っている');
    await phone.close();
  }
  assert.deepEqual(errors, []);
  console.log(
    'online-trade-ui-check PASS（届いた提案を同じ列で比べる・交換後の構成 / 相手にCPU球団も出る・1部と2部に分けたマーク付きのカード / 相手へのメリット / 1枚の表で選ぶ・交換案 / 成り立たない交換は提案できない / 提案と逆提案の向き / 送る前の確認（選手・取り消せない・片側が空の注意） / CPU球団の答えを文で出す（断った・受けた） / CPUの見込みメーター / 相手の考えていること（弱い持ち場・出しやすい・出し渋る） / 補強から探す・余りを出す / 選手の詳細からトレード / スマホWebのホームで返事が必要な提案を知らせる / スマホWebで受ける・断る（どちらも確認つき） / スマホWebで練習試合の申し込みに返事する）',
  );
} catch (error) {
  await failureShots(browser, 'online-trade-ui');
  throw error;
} finally {
  await browser.close();
}
