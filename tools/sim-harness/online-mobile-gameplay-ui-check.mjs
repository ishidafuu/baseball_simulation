// 実試合の記録とサーバーprojectionを配布HTMLへ接続。通信/Authのみfixture。
// ⚠ 観戦記録は本番では残さない（容量）。この検査が使う fixture は
//    `online-records-check` 側で明示的に記録を有効にして作っている。
//    ここで `process.env` を立てても **ESM の import が先に走るので間に合わない**。
import assert from 'node:assert/strict';
import { buildRecordedFixture } from './lib/recordedFixture.mjs';
import {
  projectLeague,
  projectGameInfo,
  projectGames,
  projectPlayerInfo,
  projectTeamInfo,
} from '../../server/projection.mjs';
import { saveLineup } from '../../server/lineupCommand.mjs';
import { TACTIC_DEFAULTS } from '../../src/online/tactics.js';
import { launchBrowser, distHtml } from './lib/browser.mjs';
import { shortLastLines } from './lib/textWrap.mjs';
import { failureShots } from './lib/failureShots.mjs';

let fixture = null;
const recordedFixture = () => (fixture ??= buildRecordedFixture());
const html = await distHtml();
const base = 'http://localhost:3000';
const browser = await launchBrowser();
const noScroll = async (locator, message) => {
  const size = await locator.evaluate((node) => ({
    height: [node.scrollHeight, node.clientHeight],
    width: [node.scrollWidth, node.clientWidth],
  }));
  assert.ok(
    size.height[0] <= size.height[1] + 1 && size.width[0] <= size.width[1] + 1,
    `${message}（中身/枠 縦${size.height.join('/')} 横${size.width.join('/')}）`,
  );
};
try {
  for (const width of [320, 360, 390, 767]) {
    const league = structuredClone(recordedFixture());
    const team = league.game.teams[league.members[0].teamName];
    // PCで設定した値を、スマホから一部変更しても失わない。
    team.onlineTactics = {
      ...TACTIC_DEFAULTS,
      pinchHitFrom: 8,
      defenseFrom: 9,
    };
    team.pitchingRotation.pitcherRoles = Object.fromEntries(
      team.players
        .filter((p) => p.position === 'pitcher' && p.isActive !== false)
        .map((p) => [
          p.id,
          team.pitchingRotation.starters[0] === p.id
            ? 'complete'
            : team.pitchingRotation.starters.includes(p.id)
              ? 'auto_s'
              : 'auto_r',
        ]),
    );
    const initial = projectLeague(
      { league, sessions: { a: 'fixture' } },
      'a',
      'fixture',
      'a',
    );
    let commands = 0,
      attempts = 0,
      failOnce = true;
    const errors = [];
    const context = await browser.newContext({
      viewport: { width, height: 640 },
      deviceScaleFactor: width === 360 ? 3 : 1,
    });
    await context.addInitScript(() =>
      localStorage.setItem(
        'baseball-online-auth-v1',
        JSON.stringify({
          userId: 'a',
          sessionId: 'fixture',
          accessToken: 'fixture',
        }),
      ),
    );
    await context.route(`${base}/**`, async (route) => {
      if (route.request().resourceType() === 'document')
        return route.fulfill({ contentType: 'text/html', body: html });
      const url = new URL(route.request().url()),
        action = url.searchParams.get('action');
      let data;
      if (action === 'config') data = { local: true };
      else if (action === 'view') {
        data = projectLeague(
          { league, sessions: { a: 'fixture' } },
          'a',
          'fixture',
          'a',
        );
        // ⚠ この fixture は記録（`records`）だけで、今季の結果（`season.results`）が空。
        //    試合のカードから小窓を開く検査のため、記録の試合をカードにも並べる
        if (!data.results.length)
          data.results = projectGames({ league }, 'a', {
            year: data.year,
            scope: 'league',
          }).games;
      }
      else if (action === 'game')
        data = projectGameInfo(
          { league },
          'a',
          url.searchParams.get('id'),
          url.searchParams.get('year'),
        );
      else if (action === 'games')
        data = projectGames(
          { league },
          'a',
          Object.fromEntries(url.searchParams),
        );
      else if (action === 'player')
        data = projectPlayerInfo({ league }, 'a', url.searchParams.get('id'));
      else if (action === 'team')
        data = projectTeamInfo({ league }, 'a', url.searchParams.get('team'));
      else if (action === 'presence') data = { ok: true };
      else if (action === 'command') {
        attempts++;
        if (failOnce) {
          failOnce = false;
          return route.fulfill({
            status: 409,
            contentType: 'application/json',
            body: JSON.stringify({
              error: '編成の保存に失敗しました。変更内容を確認してください',
            }),
          });
        }
        const command = route.request().postDataJSON();
        assert.equal(command.type, 'lineup');
        saveLineup(league, 'a', command.payload);
        league.revision++;
        commands++;
        data = { ok: true, revision: league.revision };
      } else throw new Error(`unexpected action: ${action}`);
      return route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify(data),
      });
    });
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${base}/online`);
    // ⚠ 順位表の見出しは折り返さない。自球団の行（持ち主の名前と昇格圏の印）が
    //    長いと、360px で「打率」が「打／率」の2行に割れた
    await page.locator('.online-standings').first().waitFor();
    assert.deepEqual(
      await shortLastLines(page, '.online-standings thead th'),
      [],
      `${width}px 順位表の見出しが1文字ずつに割れる`,
    );
    // ⚠ ゲーム差の列は幅の狭いスマホ（370px 以下）では出さない（長い球団名が割れる。監査 2026-11-20）
    assert.equal(
      await page.locator('.online-standings thead th.online-standings-gap').first().isVisible(),
      width > 370,
      `${width}px 順位表の「差」の列の出し分けが違う`,
    );
    await page.getByRole('button', { name: '打順', exact: true }).click();
    await page.getByRole('button', { name: '方針・采配', exact: true }).click();
    let panel = page.getByRole('dialog', { name: '方針・采配', exact: true });
    await panel.waitFor();
    for (const group of ['basic', 'bunt', 'bench', 'pitching', 'roles']) {
      await panel.getByLabel('見る設定').selectOption(group);
      await noScroll(panel, `${width}px 采配パネルが画面に収まる`);
      await noScroll(
        panel.locator('.online-mobile-panel-content'),
        `${width}px ${group}で長いスクロールを要求しない`,
      );
      if (group === 'roles') {
        assert.equal(
          await panel.getByRole('combobox').count(),
          1,
          '投手役割はスマホから変更しない',
        );
        // ⚠ 投手は**全員を出す**（X1 2026-11-25。以前は4人ごとのページ送り）。
        //    一覧の枠の中を縦に送り、小窓全体は伸びない（上の noScroll）
        assert.equal(await panel.locator('.online-pager').count(), 0, '投手の役割にページ送りが残っている');
        assert.ok((await panel.locator('article').count()) > 4, '投手が全員出ていない');
        await panel.locator('article button').first().click();
        await page
          .getByRole('button', { name: '選手成績を閉じる', exact: true })
          .click();
        assert.ok(await panel.isVisible(), '投手詳細を閉じたら采配へ戻る');
      }
    }
    await panel.getByLabel('見る設定').selectOption('basic');
    await panel.getByLabel('走塁方針', { exact: true }).selectOption('never');
    await panel.getByLabel('見る設定').selectOption('bunt');
    await panel.getByLabel('送りバント', { exact: true }).selectOption('never');
    await panel.getByLabel('見る設定').selectOption('pitching');
    await panel
      .getByLabel('先発の球数上限', { exact: true })
      .selectOption('80');
    await panel
      .getByRole('button', { name: '打順に戻る', exact: true })
      .click();
    await page
      .getByRole('button', { name: '投手・控えを含む選手成績 →', exact: true })
      .click();
    await page.getByRole('button', { name: '戻る', exact: true }).click();
    if (width === 360) {
      await page.setViewportSize({ width: 1440, height: 1000 });
      // ⚠ PCの方針と自動采配は左メニューの「方針・采配」。選択肢はボタンの列で、
      //    下書きはスマホの「打順」カードと同じもの（`lineup.*`）を使う
      await page.getByRole('button', { name: '方針・采配', exact: true }).click();
      assert.equal(
        (
          await page
            .getByRole('group', { name: '送りバント', exact: true })
            .locator('[aria-pressed="true"]')
            .innerText()
        ).trim(),
        'しない',
        'PC表示にも同じ下書きが反映される',
      );
      await page.setViewportSize({ width, height: 640 });
    }
    await page.reload();
    await page.getByRole('button', { name: '打順', exact: true }).click();
    await page.getByRole('button', { name: '方針・采配', exact: true }).click();
    panel = page.getByRole('dialog', { name: '方針・采配', exact: true });
    await panel.getByLabel('見る設定').selectOption('bunt');
    assert.equal(
      await panel.getByLabel('送りバント', { exact: true }).inputValue(),
      'never',
      '移動・再読込しても下書きを維持',
    );
    assert.equal(attempts, 0, '閲覧や変更だけでは自動送信しない');
    await panel
      .getByRole('button', { name: '保存', exact: true })
      .click();
    await panel.getByRole('alert').waitFor();
    assert.equal(
      await panel.getByLabel('送りバント', { exact: true }).inputValue(),
      'never',
      '保存失敗時も下書きを保持',
    );
    await noScroll(
      panel.locator('.online-mobile-panel-content'),
      '保存失敗をパネル内に表示',
    );
    await panel
      .getByRole('button', { name: '保存', exact: true })
      .click();
    await panel.getByText('保存済みの設定', { exact: true }).waitFor();
    assert.equal(commands, 1);
    const saved = projectLeague(
      { league, sessions: { a: 'fixture' } },
      'a',
      'fixture',
      'a',
    ).lineup;
    assert.equal(saved.strategy.baseRunning, 'never');
    assert.equal(saved.tactics.sacrificeBunt, 'never');
    assert.equal(saved.tactics.starterLimit, 80);
    assert.equal(saved.tactics.pinchHitFrom, 8);
    assert.equal(saved.tactics.defenseFrom, 9);
    for (const field of ['pitcherRoles', 'starters', 'battingOrder'])
      assert.deepEqual(
        saved[field],
        initial.lineup[field],
        `${field}をスマホ保存で失わない`,
      );
    await page.screenshot({
      path: `/tmp/baseball-online-mobile-tactics-${width}.png`,
      fullPage: false,
    });
    await panel
      .getByRole('button', { name: '打順に戻る', exact: true })
      .click();
    await page.getByRole('button', { name: 'ホーム', exact: true }).click();
    await page.getByRole('button', { name: '選手成績', exact: true }).click();
    await page
      .getByLabel('閲覧する球団')
      .selectOption(league.members[1].teamName);
    await page.getByText(/今季・閲覧/).waitFor();
    // ⚠ 選手成績は**全員を出し、一覧の枠の中を縦に送る**（M1 2026-11-25。以前は画面の高さで
    //    人数を決めたページ送り）。枠そのものは画面に収まり、ページ送りは無い
    {
      const rowsBox = await page.locator('.online-roster-rows').boundingBox();
      const viewport = page.viewportSize();
      assert.ok(
        rowsBox.y + rowsBox.height <= viewport.height + 1,
        `他球団一覧の枠も画面に収まる（下端 ${Math.round(rowsBox.y + rowsBox.height)} / 画面 ${viewport.height}）`,
      );
      assert.equal(await page.locator('.online-pager').count(), 0, '選手成績にページ送りが残っている');
      assert.ok(
        await page.locator('.online-roster-rows').evaluate((n) => getComputedStyle(n).overflowY === 'auto'),
        '他球団一覧の枠の中を縦に送れない',
      );
    }
    await page.locator('.online-roster-rows article button').first().click();
    const detail = page.getByRole('dialog');
    await detail.waitFor();
    await detail
      .getByRole('button', { name: '選手成績を閉じる', exact: true })
      .click();
    await page.getByRole('button', { name: 'ホーム', exact: true }).click();
    await page.getByRole('button', { name: '試合', exact: true }).click();
    // ⚠ **試合のカードから開いた試合経過も1列に並ぶ**。小窓をカード（`.online-score`）の
    //    中に描いていて、カードの3列の grid がプレーの一覧まで当たり、ボタンが
    //    3列に散っていた
    await page
      .locator('.online-score')
      .getByRole('button', { name: /の試合成績$/ })
      .first()
      .click();
    const cardBox = page.getByRole('dialog', { name: '試合成績', exact: true });
    await cardBox.getByRole('button', { name: '試合経過', exact: true }).click();
    const cardProgress = cardBox.getByRole('region', {
      name: '試合経過',
      exact: true,
    });
    await cardProgress.waitFor();
    const playRows = await cardProgress
      .getByRole('listitem')
      .getByRole('button')
      .evaluateAll((list) =>
        list.map((n) => {
          const r = n.getBoundingClientRect();
          const box = n.closest('.online-mobile-play-list').getBoundingClientRect();
          return [Math.round(r.left - box.left), Math.round(box.width - r.width)];
        }),
      );
    assert.ok(
      playRows.length > 1 && playRows.every(([x, rest]) => x === 0 && rest <= 2),
      `${width}px 試合のカードから開いた試合経過も1列: ${JSON.stringify(playRows)}`,
    );
    await cardBox
      .getByRole('button', { name: '試合成績を閉じる', exact: true })
      .click();
    await page
      .getByRole('button', { name: '過去の試合・個人成績', exact: true })
      .click();
    const history = page.getByRole('dialog', { name: '試合記録', exact: true });
    await history
      .getByRole('button', { name: /の試合成績$/ })
      .first()
      .click();
    const box = page.getByRole('dialog', { name: '試合成績', exact: true });
    // ⚠ 表はスコアボードと個人成績の2つ（先方指摘でスコアボードを足した）。個人成績の表を待つ
    await box.locator('table.online-record-table').waitFor();
    await box.getByRole('figure', { name: 'スコアボード' }).waitFor();
    // 小窓が開く動き（新しい見た目）と字の読み込みが終わってから測る
    await box.evaluate(async (el) => {
      await document.fonts.ready;
      await Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => {})));
    });
    // ⚠ スコアボードの高さぶんは縦に送ってよい（盤は横に収まること・個人成績と切替は今までどおり収まること）
    const board = await box.getByRole('figure', { name: 'スコアボード' }).evaluate((n) => ({
      height: n.getBoundingClientRect().height + parseFloat(getComputedStyle(n).marginBottom),
      fits: n.scrollWidth <= n.clientWidth + 1,
      sizes: `${n.scrollWidth}/${n.clientWidth}`,
    }));
    assert.ok(board.fits, `${width}px スコアボードが横に収まる（${board.sizes}）`);
    assert.ok(
      await box.evaluate(
        (node, extra) =>
          node.scrollHeight - extra <= node.clientHeight + 1 && node.scrollWidth <= node.clientWidth + 1,
        board.height,
      ),
      `${width}px 個人成績に経過切替を追加しても縦に収まる（スコアボードの分を除く）`,
    );
    // ⚠ 個人成績の高さの床（タブを変えても高さを変えない）は**PCだけ**。スマホはページ送りで
    //    行数が決まっているので当てない（2026-11-20 監査: 測った床がスマホにも当たっていた。
    //    床は描き直したときに測るので、球団を切り替えてから見る）
    {
      const teamTabs = box.locator('[aria-label="試合成績の球団"] button');
      await teamTabs.last().click();
      await teamTabs.first().click();
      assert.equal(
        await box.locator('.online-record-area').evaluate((n) => n.style.minHeight),
        '',
        `${width}px スマホの個人成績に高さの床が当たっている`,
      );
    }
    await box.getByRole('button', { name: '試合経過', exact: true }).click();
    const progress = box.getByRole('region', { name: '試合経過', exact: true });
    await progress.waitFor();
    await noScroll(box, `${width}px 試合経過は縦横スクロール不要`);
    const closeBounds = await box
      .getByRole('button', { name: '試合成績を閉じる', exact: true })
      .boundingBox();
    assert.ok(
      closeBounds.y > 520 && closeBounds.y + closeBounds.height <= 640,
      '試合経過の閉じる操作は下部に置く',
    );
    await page.screenshot({
      path: `/tmp/baseball-online-mobile-progress-start-${width}.png`,
      fullPage: false,
    });
    const game = league.records.seasons[1].games[1];
    const checkFrame = async () => {
      const i = Number(
        await progress
          .locator('.online-mobile-play-state')
          .getAttribute('data-frame-index'),
      );
      const frame = game.replay.frames[i];
      assert.ok(frame);
      assert.match(
        await progress.getByLabel('経過のスコア').innerText(),
        new RegExp(`${frame.awayScore} – ${frame.homeScore}`),
      );
      assert.equal(await progress.locator('[aria-current=true]').count(), 1);
      return frame;
    };
    await checkFrame();
    const pa = await progress.getByRole('listitem').count();
    await progress.getByRole('button', { name: '全投球', exact: true }).click();
    await progress.getByRole('listitem').last().getByRole('button').click();
    await checkFrame();
    assert.ok((await progress.getByRole('listitem').count()) >= pa);
    const selectedHalf = await progress.getByLabel('経過を見る回').inputValue(),
      seen = [];
    for (;;) {
      for (const button of await progress
        .getByRole('listitem')
        .getByRole('button')
        .all()) {
        await button.click();
        seen.push(
          Number(
            await progress
              .locator('.online-mobile-play-state')
              .getAttribute('data-frame-index'),
          ),
        );
      }
      if (
        !(await progress
          .getByRole('button', { name: '次のページ', exact: true })
          .isEnabled())
      )
        break;
      await progress
        .getByRole('button', { name: '次のページ', exact: true })
        .click();
    }
    for (const [index, f] of game.replay.frames.entries()) {
      if (
        `${f.inning}:${f.top ? 1 : 0}` === selectedHalf &&
        ['pitch', 'bunt'].includes(f.kind)
      )
        assert.ok(
          seen.includes(index),
          `全投球でバント・ファウルを含む投球${index}を落とさない`,
        );
    }
    assert.equal(
      new Set(seen).size,
      seen.length,
      'ページ間で経過を重複させない',
    );
    await progress.getByLabel('経過を見る回').selectOption({
      index:
        (await progress.getByLabel('経過を見る回').locator('option').count()) -
        1,
    });
    while (
      await progress
        .getByRole('button', { name: '次のページ', exact: true })
        .isEnabled()
    )
      await progress
        .getByRole('button', { name: '次のページ', exact: true })
        .click();
    await progress.getByRole('listitem').last().getByRole('button').click();
    const last = await checkFrame();
    assert.equal(last.awayScore, game.awayScore);
    assert.equal(last.homeScore, game.homeScore);
    if (width === 360) {
      const index = await progress
        .locator('.online-mobile-play-state')
        .getAttribute('data-frame-index');
      await page.setViewportSize({ width, height: 560 });
      await noScroll(box, 'ブラウザーの表示領域が縮んでも経過が収まる');
      assert.equal(
        await progress
          .locator('.online-mobile-play-state')
          .getAttribute('data-frame-index'),
        index,
        '高さが変わっても選択プレーとページ位置を維持する',
      );
      await page.setViewportSize({ width, height: 640 });
      assert.equal(
        await progress
          .locator('.online-mobile-play-state')
          .getAttribute('data-frame-index'),
        index,
      );
    }
    await noScroll(box, '最後の投球まで画面内で閲覧できる');
    await page.evaluate(() =>
      document.dispatchEvent(new Event('visibilitychange')),
    );
    await page.waitForLoadState('networkidle');
    assert.ok(await box.isVisible(), '定期更新で経過を閉じない');
    await page.screenshot({
      path: `/tmp/baseball-online-mobile-progress-${width}.png`,
      fullPage: false,
    });
    await box
      .getByRole('button', { name: '試合成績を閉じる', exact: true })
      .click();
    await history
      .getByRole('button', { name: '試合記録を閉じる', exact: true })
      .click();
    assert.equal(attempts, 2, '経過の閲覧で追加コマンドを送らない');
    assert.deepEqual(errors, []);
    await context.close();
  }
  console.log(
    'online-mobile-gameplay-ui-check PASS（320/360×640 DPR3/390/767px・采配の下書き/保存失敗/保存・PC設定保持・他球団・全投球/回/ページ/得点・長いスクロールなし / 通信はfixture）',
  );
} catch (error) {
  await failureShots(browser, 'online-mobile-gameplay-ui');
  throw error;
} finally {
  await browser.close();
}
