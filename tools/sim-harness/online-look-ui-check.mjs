// 新しい見た目の画面検査。配布HTML（dist/index.html）を開く。サーバー不要（先に vite build）。
//   npm run check:online:look-ui
//
// 見ること:
//   - 既定は切。切のときは絵（`.online-look-art`）を1つも描かず、調子は今までの絵文字のまま
//   - PC の見出しの「新しい見た目」で入にすると、順位表・左メニューに球団マーク、
//     スタメン設定に選手の顔、選手の詳細に顔と段位の字、調子は自前の顔になる
//   - 入／切は端末に覚える（開き直しても入のまま）。リーグの球団でない名前にはマークを描かない
//   - スマホはメニュー（☰）から切り替えられる
//   - 字: 入のときだけ見出しが LookHead・本文が LookNum（数字と英字）＋LookJP（日本語）。見出しの中の注記と新聞は今までの字のまま。
//     字（public/fonts/。日本語は1つ約450KB）は配布HTMLに埋め込まず、入にするまで1つも読まない
//   - 段3: 入のときだけホームの頭に今日の一戦の札、試合の小窓に打席速報（送ると場面が進む）
//   - 動きで見る: 入のときだけ試合の小窓に出る。球場と選手を canvas に描き、動きが終わると自動で次の打席へ
//   - 段4: 入のときだけホームに番記者のメモ。優勝などが決まったら球団の出来事の場面を1度だけ出す
//   - ブラウザっぽさを減らす（`look/feel.css`・`chrome.js`・`motion.js`・`statGrade.js`）: 入のときだけ
//     アドレスバーの色と「ホーム画面に追加」の印、自前の矢印のプルダウン、選手成績の S〜F の札
//     （リーグ平均比）・並べ替えた列の棒・列のまとまり。切のときは何も足さない
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { withDeadline } from './lib/deadline.mjs';
import { launchBrowser, distHtml } from './lib/browser.mjs';
import { seasonService, routeToService } from './lib/serviceRoute.mjs';

const html = await distHtml();
const base = 'http://localhost:3000';
const browser = await launchBrowser();
const errors = [];
// 新しい見た目の字（public/fonts/）。読んだ回数を名前ごとに数える
const fontLoads = {};
const loadedFonts = () => Object.keys(fontLoads).sort();
const fontOf = (p, selector) => p.evaluate((sel) => getComputedStyle(document.querySelector(sel)).fontFamily, selector);
const EMOJI = /[🔥😊😐😞😰]/u;
const LOOK_FONTS = [
  'look-alfaslab.woff2',
  'look-body-bold.woff2',
  'look-body-regular.woff2',
  'look-graduate.woff2',
  'look-head.woff2',
  'look-num-bold.woff2',
  'look-num-regular.woff2',
  'look-yellowtail.woff2',
];
// ⚠ 字を配布HTMLに埋め込むと、切の人まで重くなる
assert.doesNotMatch(html, /font\/woff2;base64|LookGraduate[^}]*data:/, '新しい見た目の字が配布HTMLに埋め込まれた');

/**
 * @param patchView ビューを書き換える（場面を出すために、決まったレースを足すなど）
 */
async function open(contextOptions, { patchView = null } = {}) {
  const fixture = await seasonService({ days: 6 });
  if (patchView) {
    const view = fixture.service.view.bind(fixture.service);
    fixture.service.view = async (...args) => patchView(await view(...args));
  }
  const context = await browser.newContext(contextOptions);
  await routeToService(context, fixture);
  await context.route(`${base}/online`, (route) =>
    route.fulfill({ contentType: 'text/html', body: html }),
  );
  await context.route(`${base}/fonts/*.woff2`, async (route) => {
    const name = new URL(route.request().url()).pathname.split('/').pop();
    fontLoads[name] = (fontLoads[name] ?? 0) + 1;
    const body = await readFile(new URL(`../../public/fonts/${name}`, import.meta.url));
    return route.fulfill({ contentType: 'font/woff2', body });
  });
  // 球団ロゴの絵の形（public/look/。大きい球団マークを描くときに読む。`online-logo-ui-check` が詳しく見る）
  await context.route(`${base}/look/logo-icons.json`, async (route) =>
    route.fulfill({
      contentType: 'application/json',
      body: await readFile(new URL('../../public/look/logo-icons.json', import.meta.url)),
    }),
  );
  const p = await context.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(`${base}/online`);
  return { p, context };
}

await withDeadline(
  (async () => {
    // --- 見た目はいつも新しい見た目（いしだ 2026-11-29「新しい見た目で確定、古い見た目削除」） ---
    // 前に覚えた入／切の鍵（'old' でも）は読まずに、開いたときに消す
    {
      const { p, context } = await (async () => {
        const opened = await open({ viewport: { width: 1440, height: 1000 } });
        return opened;
      })();
      await p.locator('.online.online-look').waitFor();
      assert.equal(await p.locator('.online-nav-account').getByRole('button', { name: /新しい見た目/ }).count(), 0, '入／切の切替が残っている');
      await p.evaluate(() => localStorage.setItem('baseball-online-look-v1', 'old'));
      await p.reload();
      await p.locator('.online.online-look').waitFor();
      assert.equal(await p.evaluate(() => localStorage.getItem('baseball-online-look-v1')), null, '前の入／切の鍵が残っている');
      // 今日の一戦の札は1枚で、1枚目は自分の試合（2026-11-28「自分の試合のところを切り替わってほしい」）
      await p.locator('.online-today-game').first().waitFor();
      assert.equal(await p.locator('.online-today-game').count(), 1, '今日の一戦の札が1枚でない');
      assert.equal(await p.locator('.online-today-others, .online-today-other').count(), 0, 'ほかの試合の小さい札が残っている');
      assert.match(await p.locator('.online-today-page:not(.is-leaving) > header strong').textContent(), /^(今日|次)の一戦/, '1枚目が自分の試合でない');
      await context.close();
      for (const name of Object.keys(fontLoads)) delete fontLoads[name];
    }
    // --- PC -------------------------------------------------------------
    {
      const { p, context } = await open({ viewport: { width: 1440, height: 1000 } });
      const nav = p.locator('.online-page-nav');
      await nav.getByRole('button', { name: 'スタメン設定', exact: true }).waitFor();
      // ⚠ PCは**上の見出しの帯を出さない**。一人用・ログアウトは左メニューの下（P5 2026-11-25）
      assert.equal(await p.locator('.online-header').count(), 0, 'PCに見出しの帯が残っている');
      await p.locator('.online-nav-account').getByRole('link', { name: '一人用', exact: true }).waitFor();
      await p.locator('.online-nav-account').getByRole('button', { name: 'ログアウト', exact: true }).waitFor();
      await p.locator('.online.online-look').waitFor();
      // 左メニューの自球団と、順位表の12球団にマーク
      assert.equal(await p.locator('.online-nav-context .online-team-mark').count(), 1);
      assert.equal(await p.locator('.online-standings .online-team-mark').count(), 12);
      // 左メニューの絵（ホーム・13ページ・リーグ管理）と、シーズンの進み具合の棒
      assert.ok((await nav.locator('.online-nav-icon').count()) >= 14, '左メニューに絵が無い');
      assert.match(
        await p.locator('.online-season-progress').evaluate((e) => e.style.getPropertyValue('--progress')),
        /^\d+(\.\d)?%$/,
        'シーズンの進み具合の棒が無い',
      );
      assert.ok(
        await nav.evaluate((n) => n.scrollHeight <= n.clientHeight),
        '左メニューが画面からはみ出した',
      );
      // 自球団の色が CSS に渡っている
      const c2 = await p.evaluate(() =>
        getComputedStyle(document.querySelector('.online')).getPropertyValue('--team-c2').trim(),
      );
      assert.match(c2, /^#[0-9a-f]{6}$/, '自球団の色が渡っていない');
      // マークの字が空でない（英字か漢字）
      const monos = await p.locator('.online-standings .online-team-mark text').allTextContents();
      assert.equal(monos.length, 12);
      assert.equal(new Set(monos).size, 12, `12球団の字が重なった: ${monos}`);
      // 字: 見出しと数字。見出しの中の注記は本文の字に戻す
      assert.match(await fontOf(p, '.online'), /^LookNum,/);
      assert.match(await fontOf(p, '.online h2'), /^LookHead,/);
      assert.match(await fontOf(p, '.online h2 small'), /^LookNum,/, '見出しの中の注記まで見出しの字になった');
      // 球団マークの字（Graduate・Alfa Slab・Yellowtail のどれか）も、描いたものは読む
      const markFonts = await p
        .locator('.online-standings .online-team-mark text')
        .evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute('font-family').split(',')[0]))]);
      const wanted = ['16px LookHead', '16px LookJP', 'bold 16px LookJP', '16px LookNum'];
      for (const f of markFonts) if (f.startsWith('Look')) wanted.push(`16px ${f}`);
      await p.waitForFunction((list) => list.every((f) => document.fonts.check(f)), wanted);
      for (const name of ['look-body-bold.woff2', 'look-body-regular.woff2', 'look-head.woff2', 'look-num-regular.woff2'])
        assert.ok(loadedFonts().includes(name), `入なのに ${name} を読んでいない`);
      for (const name of loadedFonts()) assert.ok(LOOK_FONTS.includes(name), `知らない字を読んだ: ${name}`);
      // 新聞は新聞の字のまま
      await p.locator('.online-paper-open').click();
      await p.locator('.online-paper h2').first().waitFor();
      assert.doesNotMatch(await fontOf(p, '.online-paper h2'), /LookHead/, '新聞の見出しまで変わった');
      await p.keyboard.press('Escape');
      await p.locator('.online-paper-dialog[open]').waitFor({ state: 'hidden' });

      // 段3: ホームの頭に今日の一戦の札（球場の夜景・両球団のマーク・先発の顔）
      const today = p.locator('.online-today-game');
      await today.waitFor();
      assert.equal(await today.locator('.online-stadium-art').count(), 1, '札に球場の絵が無い');
      assert.equal(await today.locator('.online-today-side .online-team-mark').count(), 2, '札に両球団のマークが無い');
      assert.ok((await today.locator('.online-today-starter .online-face').count()) >= 1, '札に先発の顔が無い');
      // 縦を詰めた（先方要望 #8）。前は 320px
      assert.ok((await today.boundingBox()).height <= 230, `今日の一戦の札が縦に長い: ${(await today.boundingBox()).height}px`);
      // ⚠ **札は1枚で、中身が 自分の試合 → 同じ日のほかの試合 → … と切り替わる**（2026-11-28。
      //    前は札の下に、ほかの試合を小さい札で重ねてめくっていたが、球団と先発を2回並べていた）
      // ⚠ 切り替えのときは前の1枚を上に重ねてめくる（`.is-leaving`。2026-12-01）。見るのは下の今の1枚だけ
      const page = today.locator('.online-today-page:not(.is-leaving)');
      const sides = () => page.locator('.online-today-vs .online-today-side strong').allTextContents();
      const cta = page.locator('.online-today-cta:not(.is-empty)');
      const dots = today.locator('.online-today-dots button');
      assert.ok((await dots.count()) >= 2, `切り替える試合が ${await dots.count()} 件`);
      assert.match(await page.locator('> header strong').textContent(), /^(今日|次)の一戦/, '1枚目が自分の試合でない');
      assert.equal(await cta.count(), 1, '自分の試合に「スタメンを見る」が無い');
      const ownSides = await sides();
      const ownHeight = (await today.boundingBox()).height;
      // 点を押すとその試合へ。ほかの試合も先発の顔と今季成績を出す（2026-12-01。「スタメンを見る」は自分の試合だけ）
      await dots.nth(1).click();
      // めくる1枚が重なって、上へめくれて消える（動きを減らす設定でなければ）
      await today.locator('.online-today-page.is-leaving').waitFor();
      await today.locator('.online-today-page.is-leaving').waitFor({ state: 'detached' });
      assert.notDeepEqual(await sides(), ownSides, '点を押しても試合が切り替わらない');
      assert.match(await page.locator('> header strong').textContent(), /^ほかの試合/, '2枚目がほかの試合でない');
      assert.equal(await cta.count(), 0, 'ほかの試合に「スタメンを見る」が出ている');
      assert.equal(await page.locator('.online-today-starter .online-face').count(), 2, 'ほかの試合の先発に顔が無い');
      assert.equal(
        (await page.locator('.online-today-starter span').allTextContents()).filter((t) => /\d+勝\d+敗 防/.test(t)).length,
        2,
        'ほかの試合の先発に今季成績が無い',
      );
      // 切り替えても札の高さは変わらない（変わると下の画面が数秒ごとに上下に揺れる）
      assert.equal((await today.boundingBox()).height, ownHeight, '切り替えると札の高さが変わる');
      // 乗せていないと数秒ごとに次の試合へ進む
      await p.mouse.move(0, 0);
      const second = JSON.stringify(await sides());
      await p.waitForFunction(
        (text) => JSON.stringify([...document.querySelectorAll('.online-today-page:not(.is-leaving) .online-today-vs .online-today-side strong')].map((e) => e.textContent)) !== text,
        second,
        { timeout: 9000 },
      );
      // 段4: 番記者のメモ（背広の顔とひとこと）
      const memo = p.locator('.online-reporter-memo');
      await memo.waitFor();
      assert.equal(await memo.locator('.online-face').count(), 1, '番記者の顔が無い');
      assert.match(await memo.locator('small').textContent(), /番　\S/, '番記者の名前が無い');
      assert.ok((await memo.locator('p').count()) >= 1, '番記者のひとことが無い');
      // 試合の小窓に打席速報。送ると場面が進む
      await p.locator('.online-slot-record').first().click();
      await p.getByRole('button', { name: '打席速報' }).click();
      const live = p.locator('.online-live');
      await live.waitFor();
      assert.equal(await live.locator('.online-field-art').count(), 1, '打席速報に球場の図が無い');
      assert.ok((await live.locator('.online-live-telop strong').textContent()).trim(), '実況の文が無い');
      await live.getByRole('button', { name: '次の打席 ▶' }).click();
      assert.match(await live.locator('.online-live-controls small').textContent(), /^2 \//, '打席が進まない');
      // 最後の打席まで送ると、試合終了のまとめ（要望 #17 の3段目）
      const next = live.getByRole('button', { name: '次の打席 ▶' });
      for (let i = 0; i < 200 && (await next.isEnabled()); i++) await next.click();
      const final = live.locator('[data-testid="live-final"]');
      await final.waitFor();
      assert.match(await final.textContent(), /試合終了.*\d+ - \d+/, '試合終了のまとめに点が無い');
      assert.match(await final.textContent(), /勝.*敗|引き分け/, '試合終了のまとめに勝敗投手が無い');
      if (process.env.LOOK_SHOTS) await live.screenshot({ path: `${process.env.LOOK_SHOTS}/live-final.png` });
      await live.getByRole('button', { name: '◀ 前の打席' }).click();
      assert.equal(await final.count(), 0, '最後の打席でないのに試合終了のまとめが出ている');
      // 動きで見る: canvas に球場が描かれ、自動にすると動きが終わってから次の打席へ進む
      await p.getByRole('button', { name: '動きで見る' }).click();
      const motion = p.locator('.online-live[data-motion]');
      await motion.waitFor();
      const canvas = motion.locator('canvas.online-motion-canvas');
      await canvas.waitFor();
      // 結果の文は、動きが終わるまで出さない（⚠ 絵を待つ前に見る。待つ間に短い打席の動きが終わることがある）
      assert.equal(await motion.locator('.online-live-telop[data-wait]').count(), 1, '動きが終わる前に結果の文が出ている');
      // 状況の数字（要望 #17 の8）: 打者の紹介の下に、この投手との対戦（初めてなら「今季初対戦」）
      assert.match(await motion.locator('[data-testid="live-facts"]').textContent(), /対 .+ (今季初対戦|\d+打数\d+安打|\d+打席)/, '状況の数字が無い');
      // 絵は字を読んでから描きはじめる（待つのは最大1.2秒）
      const colorsOf = () =>
        canvas.evaluate((c) => {
          const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
          const colors = new Set();
          for (let i = 0; i < d.length; i += 4 * 97) colors.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
          return colors.size;
        });
      let painted = 0;
      for (let i = 0; i < 25 && painted <= 50; i++) {
        await p.waitForTimeout(200);
        painted = await colorsOf();
      }
      assert.ok(painted > 50, `動きで見るの絵が描かれていない（色${painted}）`);
      // いつも出ている情報欄（投手・打者・走者。先方 Issue #15）
      const board = motion.locator('.online-live-board');
      assert.match(await board.textContent(), /投手.*打者/, '情報欄に投手・打者が無い');
      // 走者の表示はスコアボードの菱形1つ（情報欄に「走者」の行を置かない。先方 Issue #21）
      assert.doesNotMatch(await board.textContent(), /走者/, '情報欄に走者の行が残っている');
      assert.equal(await motion.locator('.online-live-bug .online-live-diamond').count(), 1, 'スコアボードに走者の菱形が無い');
      // BSO は1つの欄（O はいつも出る）
      assert.match(await motion.locator('[data-testid="live-bso"]').getAttribute('aria-label'), /\dアウト$/, 'BSO の欄が無い');
      if (process.env.LOOK_SHOTS) await motion.screenshot({ path: `${process.env.LOOK_SHOTS}/motion-pc.png` });
      await motion.getByRole('button', { name: '×2' }).click();
      await motion.locator('.online-live-telop:not([data-wait])').waitFor({ timeout: 20000 });
      assert.equal(await motion.locator('.online-live-flow li[data-now]').count(), 1, '動きが終わっても結果の行が出ない');
      if (process.env.LOOK_SHOTS) await motion.screenshot({ path: `${process.env.LOOK_SHOTS}/motion-pc-after.png` });
      // 実況の一言（要望 #17 の7）。結果が出たら、打席のある場面に出る
      if (await motion.locator('.online-live-flow li[data-now] b').evaluate((b) => !['走', '刺'].includes(b.textContent)))
        assert.equal(await motion.locator('[data-testid="live-call"]').count(), 1, '実況の一言が無い');
      // リプレイ（要望 #17 の6）: 見どころだけを送り、本塁打・勝ち越し・好守のあとにスローで流れる
      await motion.getByRole('button', { name: '見どころだけ' }).click();
      let replayed = false;
      for (let i = 0; i < 14 && !replayed; i++) {
        await motion.getByRole('button', { name: '次の打席 ▶' }).click();
        // 勝負所の帯（要望 #17 の9）は打席の前に出る。写真だけ撮る（出る場面は試合しだい）
        if (process.env.LOOK_SHOTS && (await motion.locator('[data-testid="live-clutch"]').count()))
          await motion.screenshot({ path: `${process.env.LOOK_SHOTS}/motion-clutch.png` });
        // 得点圏の数字（打者の紹介の下）。写真だけ撮る
        if (process.env.LOOK_SHOTS && /得点圏/.test((await motion.locator('[data-testid="live-facts"]').allTextContents()).join('')))
          await motion.screenshot({ path: `${process.env.LOOK_SHOTS}/motion-facts.png` });
        const seen = await p
          .waitForFunction(
            () => {
              const live = document.querySelector('.online-live[data-motion]');
              if (live?.querySelector('canvas[data-replay]')) return 'replay';
              // 結果が出て、リプレイの札が無いまま少し経った
              return live?.querySelector('.online-live-telop:not([data-wait])') && !live.querySelector('canvas[data-replay]') && live.dataset.waited ? 'none' : (live && live.querySelector('.online-live-telop:not([data-wait])') ? ((live.dataset.waited = '1'), false) : false);
            },
            null,
            { timeout: 25000, polling: 700 },
          )
          .then((h) => h.jsonValue());
        await motion.evaluate((el) => delete el.dataset.waited);
        // 今季N号のテロップ（要望 #17 の3段目）。写真だけ撮る（本塁打が出るかは試合しだい）
        if (process.env.LOOK_SHOTS && (await motion.locator('[data-testid="live-milestone"]').count()))
          await motion.screenshot({ path: `${process.env.LOOK_SHOTS}/motion-homer.png` });
        if (seen === 'replay') {
          replayed = true;
          await p.waitForTimeout(1200);
          if (process.env.LOOK_SHOTS) await motion.screenshot({ path: `${process.env.LOOK_SHOTS}/motion-replay.png` });
          await motion.getByRole('button', { name: 'リプレイを飛ばす' }).click();
          assert.equal(await motion.locator('canvas[data-replay]').count(), 0, 'リプレイを飛ばせない');
        }
      }
      assert.ok(replayed, '見どころを送ってもリプレイが流れない');
      await motion.getByRole('button', { name: '見どころだけ' }).click();
      await motion.getByRole('button', { name: '▶ 自動' }).click();
      await p.waitForFunction(
        () => /^[2-9]|^\d{2}/.test(document.querySelector('.online-live[data-motion] .online-live-controls small')?.textContent || ''),
        null,
        { timeout: 20000 },
      );
      await p.keyboard.press('Escape');
      await motion.waitFor({ state: 'detached' });

      // ブラウザの枠: アドレスバーの色・ホーム画面に追加の印・暗い画面の宣言・自前の矢印
      assert.equal(await p.locator('head meta[name="theme-color"][data-look]').getAttribute('content'), '#293b4f');
      assert.equal(await p.locator('head link[rel="manifest"][data-look]').getAttribute('href'), '/online.webmanifest');
      assert.equal(await p.evaluate(() => getComputedStyle(document.documentElement).colorScheme), 'dark');
      // 選手成績: 成績の S〜F の札（リーグ平均比）・列のまとまり・並べ替えた列の棒
      await nav.getByRole('button', { name: 'チーム分析', exact: true }).click();
      await p.locator('.online-page-tabs').getByRole('button', { name: '選手成績', exact: true }).click();
      await p.locator('.online-roster-row').first().waitFor();
      assert.equal(
        await p.evaluate(() => getComputedStyle(document.querySelector('.online select')).appearance),
        'none',
        'プルダウンがブラウザの矢印のまま',
      );
      const graded = p.locator('.online-roster-values .online-stat-graded');
      assert.ok((await graded.count()) >= 3, '成績に S〜F の札が付いていない');
      assert.match(await graded.first().getAttribute('title'), /リーグ平均と比べて[SABCDEF]/);
      assert.ok((await graded.first().locator('.online-rank-chip').count()) === 1, '札の字が無い');
      assert.deepEqual(
        await p.locator('.online-roster-columns .online-look-section').evaluateAll((els) => els.map((e) => e.dataset.section)),
        ['出場', '打撃', '指標', '選球'],
      );
      assert.equal(await p.locator('.online-look-bar').count(), 0, '並べ替える前から棒が出ている');
      await p.getByRole('button', { name: 'OPSで並べ替え' }).click();
      assert.ok((await p.locator('.online-look-bar').count()) >= 9, '並べ替えた列に棒が無い');
      // 行の高さがそろっている（型の札で2行にならない）
      const heights = await p.locator('.online-compact-roster .online-roster-rows article').evaluateAll((els) => [...new Set(els.map((e) => e.offsetHeight))]);
      assert.deepEqual(heights, [44], `選手成績の行の高さがそろっていない: ${heights}`);

      // 数える項目の 0 は沈ませる
      assert.ok((await p.locator('.online-roster-values > .is-zero').count()) >= 1, '0 を沈ませていない');
      // 説明のふきだし: 乗せると自前のふきだしが出て、ブラウザの title は預かる。離すと戻す
      const tipTarget = graded.first();
      const tipText = await tipTarget.getAttribute('title');
      // ⚠ 並べ替えで行が滑っている間に乗せると、乗せた先が動いてふきだしが出ないことがある
      //    （ほかの検査と同時に回して重いときに落ちた）。動きが止まってから乗せる
      await p.evaluate(() =>
        Promise.all(
          document
            .getAnimations()
            .filter((a) => a.effect?.getTiming().iterations !== Infinity)
            .map((a) => a.finished.catch(() => {})),
        ),
      );
      // ⚠ 先に見える所へ送り、送りの知らせ（scroll）が届き終わってから乗せる。乗せる操作が送りながら乗せると、
      //    送りの知らせがふきだしを出す前に届いて消し（`tips.js` は送ったら消す）、ときどき出なかった（2026-12-01）
      await tipTarget.scrollIntoViewIfNeeded();
      await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      await p.mouse.move(2, 2);
      await tipTarget.hover();
      const tip = p.locator('.online-look-tip');
      await tip.waitFor();
      assert.equal(await tip.textContent(), tipText, 'ふきだしの字が title と違う');
      assert.equal(await tipTarget.getAttribute('title'), null, 'ブラウザのふきだしも出る（title が残っている）');
      await p.mouse.move(2, 2);
      await tip.waitFor({ state: 'detached' });
      assert.equal(await tipTarget.getAttribute('title'), tipText, '離しても title が戻らない');

      // どの表でも同じ部品: 守備位置の色の札・成績と能力の S〜F の札・順位の札・平均との差
      const tabs = p.locator('.online-page-tabs');
      await tabs.getByRole('button', { name: 'スタメン・投手陣', exact: true }).click();
      await p.locator('.online-team-lineup').first().waitFor();
      assert.ok((await p.locator('.online-team-lineup .online-pos-chip.has-pos').count()) >= 8, 'スタメンの守備位置が色の札でない');
      assert.ok((await p.locator('.online-team-lineup .online-stat-graded').count()) >= 3, 'スタメン・投手陣の成績に札が無い');
      await tabs.getByRole('button', { name: '守備分析', exact: true }).click();
      await p.locator('.online-defense-table').waitFor();
      assert.ok((await p.locator('.online-defense-table .online-pos-chip').count()) >= 8, '守備分析の守備位置が色の札でない');
      assert.ok((await p.locator('.online-defense-table .online-rank-chip').count()) >= 16, '守備分析の守備範囲・能力に札が無い');
      await tabs.getByRole('button', { name: 'チーム能力・成績', exact: true }).click();
      await p.locator('.online-radar-table').waitFor();
      assert.equal(await p.locator('.online-radar-table .online-place-chip').count(), 6, 'チーム能力値の順位が札でない');
      assert.equal(await p.locator('.online-radar-table .online-delta').count(), 6, 'チーム能力値に平均との差が無い');
      await tabs.getByRole('button', { name: '年齢構成', exact: true }).click();
      await p.locator('.online-age-core').waitFor();
      assert.ok((await p.locator('.online-age-core .online-tone-chip').count()) >= 1, '年齢構成の見込みが札でない');
      // 各球団の指導者: 球団マークと顔
      await nav.getByRole('button', { name: '指導者', exact: true }).click();
      await p.locator('.online-staff-table').waitFor();
      assert.equal(await p.locator('.online-staff-table .online-team-mark').count(), 12, '各球団の指導者に球団マークが無い');
      assert.ok((await p.locator('.online-staff-table .online-face').count()) >= 12, '各球団の指導者に顔が無い');
      // 折りたたみの三角は自前（ブラウザの印を消している）
      assert.equal(
        await p.locator('.online-staff-more summary').first().evaluate((e) => getComputedStyle(e).listStyleType),
        'none',
        '折りたたみがブラウザの三角のまま',
      );

      // スタメン設定: 顔・調子の顔
      await nav.getByRole('button', { name: 'スタメン設定', exact: true }).click();
      await p.locator('.online-lineup-person').first().waitFor();
      assert.ok((await p.locator('.online-lineup-person .online-face').count()) >= 9, '選手の顔が出ていない');
      const conditionText = await p.locator('.online-lineup-person .online-condition').first().textContent();
      assert.doesNotMatch(conditionText, EMOJI, '入なのに調子が絵文字のまま');
      assert.ok(await p.locator('.online-lineup-person .online-condition-face').count());

      // 選手の詳細: 顔と段位の字
      await p.locator('.online-lineup-person .online-player-name').first().click();
      const dialog = p.locator('.online-player-dialog[open]');
      await dialog.waitFor();
      assert.equal(await dialog.locator('header .online-face').count(), 1);
      const chips = await dialog.locator('.online-rank-chip').allTextContents();
      assert.ok(chips.length >= 10, '段位の字が出ていない');
      for (const c of chips) assert.match(c, /^[SABCDEF]$/);
      await p.keyboard.press('Escape');

      // 開き直しても新しい見た目のまま
      await p.reload();
      await nav.getByRole('button', { name: 'スタメン設定', exact: true }).waitFor();
      await p.locator('.online.online-look').waitFor();
      await context.close();
    }

    // --- 段4: 球団の出来事の場面（優勝が決まったビュー）。閉じたら2度は出さない ----
    {
      const won = (v) => ({
        ...v,
        races: [{ league: 'A', leagueName: '1部', kind: 'first', team: v.teamName, magic: 0, clinched: true, rival: null, left: 0 }],
      });
      const { p, context } = await open({ viewport: { width: 1440, height: 1000 } }, { patchView: won });
      const scene = p.getByRole('dialog', { name: '1部優勝！' });
      await scene.waitFor();
      assert.equal(await scene.locator('.online-stadium-art').count(), 1, '場面に球場の絵が無い');
      assert.ok((await scene.locator('.online-face').count()) >= 1, '場面に顔が無い');
      assert.ok((await scene.locator('.online-event-talk p').textContent()).trim(), '場面の台詞が無い');
      await scene.getByRole('button', { name: '閉じる' }).click();
      await scene.waitFor({ state: 'detached' });
      await p.reload();
      await p.locator('.online-today-game').waitFor();
      assert.equal(await p.locator('.online-event-scene').count(), 0, '見た場面がもう1度出た');
      await context.close();
    }
    // --- スマホ -----------------------------------------------------------
    {
      const { p, context } = await open({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      });
      await p.locator('.online.online-look').waitFor();
      // メニューに入／切の切替は無い
      await p.getByRole('button', { name: 'メニュー', exact: true }).click();
      await p.locator('.online-mobile-menu-panel').waitFor();
      assert.equal(await p.locator('.online-mobile-menu-panel').getByRole('button', { name: /新しい見た目/ }).count(), 0, 'スマホのメニューに切替が残っている');
      await p.getByRole('button', { name: 'メニューを閉じる', exact: true }).click();
      await p.locator('.online-mobile-menu-panel').waitFor({ state: 'detached' });
      // ホームの球団名にマーク
      assert.equal(await p.locator('.online-mobile-overview .online-team-mark').count(), 1);
      // 下の帯は絵と小さな字、ホームの近道にも絵
      assert.deepEqual(await p.locator('.online-mobile-controls button').allTextContents(), ['戻る', 'ホーム', 'メニュー']);
      assert.equal(await p.locator('.online-mobile-controls .online-nav-icon').count(), 3);
      assert.ok((await p.locator('.online-home-actions .online-nav-icon').count()) >= 5, 'ホームの近道に絵が無い');
      // 試合の「結果／日程」の切り替え: 帯は中身の幅だけ（画面いっぱいに伸びない）
      await p.getByRole('button', { name: '試合', exact: true }).first().click();
      const seg = p.locator('.online-segments').first();
      await seg.waitFor();
      assert.ok((await seg.evaluate((e) => e.offsetWidth)) < 200, '切り替えの帯が画面いっぱいに伸びた');
      await p.getByRole('button', { name: 'ホーム', exact: true }).click();
      // スマホの順位表は名前を1行に保つためマークを出さない
      const shown = await p
        .locator('.online-standings .online-team-mark')
        .evaluateAll((els) => els.filter((el) => getComputedStyle(el).display !== 'none').length);
      assert.equal(shown, 0, 'スマホの順位表にマークが出ている');
      // 打順: 顔
      await p.getByRole('button', { name: '打順', exact: true }).first().click();
      await p.locator('.online-tap-name').first().waitFor();
      assert.ok((await p.locator('.online-tap-line1 .online-face').count()) >= 9);
      await context.close();
    }
  })(),
  'online-look-ui-check',
  180_000,
);
await browser.close();
assert.deepEqual(errors, [], `画面のエラー: ${errors.join('\n')}`);
console.log('online-look-ui-check: ok');
