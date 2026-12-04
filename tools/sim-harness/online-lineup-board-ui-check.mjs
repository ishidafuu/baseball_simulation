// PC版のスタメン設定（`src/online/LineupBoard.jsx`）と投手起用（`src/online/PitchingBoard.jsx`）を
// 実画面で操作する。
// オンラインの配布HTML（dist/online.html）を開き、通信はこの検査の中のリーグへつなぐ
// （`lib/serviceRoute.mjs`。サーバーもシーズンの進行も要らない）。
//
// 見ること:
//  - 守備分析は左メニューに無い（スタメン設定の表に入れた）
//  - 控えの野手の括り（捕手・内野・外野）に投手を出さない。投手は最後の別の括り（二刀流）。
//    スタメン8行＋投手の9番
//  - 行を選ぶ → 控えがその守備位置の候補になる → 押すと交代（打順と守備位置を引き継ぐ）
//  - 守備位置のバッジ同士で守備を入れ替える。ドラッグで打順を入れ替える・控えと交代する
//  - 守備位置を選ぶと成績の列の場所に守備図が開く。図の位置を押しても入れ替わる
//  - 元に戻す／やり直す（Ctrl+Z / Ctrl+Shift+Z）、未保存の印
//  - 投手起用: 先発と救援の入れ替え（登板順と型を引き継ぐ）・役割の一覧でクローザーを替える・
//    先発どうしのドラッグ・ローテから外す。次の先発の印は、並びを変えたら先頭へ
//  - ⚠ **投手起用（別のページ）を先に保存しても、スタメン設定の未保存の編集は保存できる**
//    （PCでは打順と投手起用を別々に保存する。`lineupBridge.js` の受け持ち項目）
//  - ⚠ スマホの幅に変えて戻しても、保存していない編集が残る（横向き⇔縦向きの切り替え）
//  - 保存して読み直しても残る
import assert from 'node:assert/strict';
import { launchBrowser, distHtml } from './lib/browser.mjs';
import { seasonService, routeToService } from './lib/serviceRoute.mjs';
import { failureShots } from './lib/failureShots.mjs';

const html = await distHtml();
const base = 'http://localhost:3000';
const browser = await launchBrowser();
const errors = [];
try {
  const fixture = await seasonService({ days: 6 });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  await routeToService(context, fixture);
  await context.route(`${base}/online`, (route) =>
    route.fulfill({ contentType: 'text/html', body: html }),
  );
  const p = await context.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(`${base}/online`);
  const nav = p.locator('.online-page-nav');
  // ⚠ 選手成績・通算成績はチーム分析の中、能力ランキングはリーグ史の中（先方要望 2026-11-20）
  const MERGED = { 選手成績: 'チーム分析', 通算成績: 'チーム分析', 能力ランキング: 'リーグ史' };
  const go = async (label) => {
    await nav.getByRole('button', { name: MERGED[label] || label, exact: true }).click();
    if (MERGED[label])
      await p.locator('.online-page-tabs').getByRole('button', { name: label, exact: true }).click();
  };
  await nav
    .getByRole('button', { name: 'スタメン設定', exact: true })
    .waitFor();
  assert.equal(
    await nav.getByRole('button', { name: '守備分析', exact: true }).count(),
    0,
    '守備分析が左メニューに残っている',
  );
  // ホーム: 順位表の球団名を押すと、その球団のスタメン（8人）と投手陣が出る。
  //         個人成績ランキングの名前を押すと、選手の小窓（能力つき）が出る（先方要望 2026-11）
  {
    const own = await p
      .locator('.online-standings tr.online-own .online-team-name')
      .innerText();
    const teams = p.locator('.online-standings .online-team-name');
    const names = await teams.allInnerTexts();
    await teams.nth(names.findIndex((n) => n !== own)).click();
    const dialog = p.locator('.online-team-dialog');
    await dialog.locator('.online-team-lineup').first().waitFor();
    assert.equal(
      await dialog.locator('.online-team-lineup').first().locator('tbody tr').count(),
      8,
      '順位表から開いた他球団のスタメンが8人でない',
    );
    assert.ok(
      (await dialog.locator('td', { hasText: /^先発1/ }).count()) > 0,
      '順位表から開いた他球団の先発ローテが出ない',
    );
    await dialog.getByRole('button', { name: '球団の起用を閉じる' }).click();
    await p.locator('.online-leader-name .online-player-name').first().click();
    await p.locator('#online-player-title').waitFor();
    assert.ok(
      (await p.locator('.online-player-dialog').getByText('ミート').count()) > 0,
      'ランキングの選手の小窓に能力が出ない',
    );
    await p.getByRole('button', { name: '選手成績を閉じる' }).click();
  }
  // --- 能力ランキング: 名前・球団・値の3つの欄（いしだ 2026-11-20「名前のあとに
  //     半角スペースを入れてください。ポジションはいらないです」）--------------
  {
    await go('能力ランキング');
    const row = p.locator('.online-leader-box li').first();
    await row.waitFor();
    const text = await row.innerText();
    // ⚠ 守備位置を出さない（「川崎·遊」と続いて名前と地続きに見えていた）
    assert.ok(!/[·・]/.test(text), `能力ランキングに守備位置が残っている: ${text}`);
    // ⚠ 名前と球団は別の欄。くっつけない
    const gap = await row.evaluate((li) => {
      const name = li.querySelector('.online-leader-name');
      const team = li.querySelector('.online-leader-team');
      if (!name || !team) return null;
      return Math.round(team.getBoundingClientRect().left - name.getBoundingClientRect().right);
    });
    assert.ok(gap !== null, `能力ランキングに名前か球団の欄が無い: ${text}`);
    assert.ok(gap >= 3, `名前と球団が詰まりすぎ: ${gap}px`);
  }
  await go('スタメン設定');
  const slots = () =>
    p
      .locator('tbody[aria-label="スタメン"] tr[data-slot]')
      .evaluateAll((rows) =>
        rows.map(
          (r) =>
            `${r.querySelector('.online-lineup-pos').textContent}:${r.querySelector('.online-player-name').textContent}`,
        ),
      );
  const benchNames = () =>
    p
      .locator('tbody[aria-label="控え"] tr[data-bench] .online-player-name')
      .allInnerTexts();
  const click = (name) => p.getByRole('button', { name, exact: true }).click();
  await p
    .locator('tbody[aria-label="スタメン"] tr[data-slot]')
    .first()
    .waitFor();
  const saved = await slots();
  assert.equal(saved.length, 8, 'スタメンの野手が8行でない');
  assert.equal(
    await p.locator('tr.is-pitcher').count(),
    1,
    '投手の9番の行が無い',
  );
  const pitcherIds = new Set(
    (await fixture.service.view(fixture.userId, fixture.sessionId)).roster
      .filter((pl) => pl.position === 'pitcher')
      .map((pl) => pl.id),
  );
  const benchRows = () =>
    p.locator('tbody[aria-label="控え"] tr[data-bench]').evaluateAll((rows) =>
      rows.map((r) => ({
        id: Number(r.dataset.bench),
        group: r.dataset.benchGroup,
      })),
    );
  const benchIds = (await benchRows())
    .filter((r) => r.group !== 'pitcher')
    .map((r) => r.id);
  assert.ok(benchIds.length > 0, '控え野手が出ていない');
  assert.ok(
    !benchIds.some((id) => pitcherIds.has(id)),
    '控え野手の括りに投手が出ている',
  );
  // 二刀流: 投手は最後の括りに。「全員を出す」で野手の枠に入っていない投手が全員並ぶ
  {
    const all = p.getByRole('button', { name: /投手を全員出す/ });
    if (await all.count()) await all.click();
    const shown = (await benchRows()).filter((r) => r.group === 'pitcher');
    assert.equal(
      shown.length,
      pitcherIds.size,
      '控えの投手の括りに投手が全員並ばない',
    );
    assert.ok(shown.every((r) => pitcherIds.has(r.id)));
    const fold = p.getByRole('button', { name: '守れる投手だけにする' });
    if (await fold.count()) await fold.click();
  }
  // スタメンの行にも、控えの行と同じく「ほかに守れる位置」が出る
  const starterPlayable = await p
    .locator(
      'tbody[aria-label="スタメン"] tr[data-slot] .online-lineup-playable',
    )
    .count();
  assert.equal(starterPlayable, 8, 'スタメンの行にほかに守れる位置の欄が無い');
  const starterSubs = await p
    .locator(
      'tbody[aria-label="スタメン"] tr[data-slot] .online-lineup-playable',
    )
    .evaluateAll((cells) =>
      cells.map((c) => c.querySelectorAll(':scope > span').length),
    );
  assert.ok(
    starterSubs.every((n) => n <= 2),
    `スタメンのほかに守れる位置が3つ以上出ている: ${starterSubs}`,
  );
  assert.ok(
    starterSubs.some((n) => n > 0),
    'スタメンの誰にもほかに守れる位置が出ていない',
  );
  // 古い画面の操作が残っていない（自動設定・✕で外す・守備位置のコンボボックス・比較の印）
  const board = p.locator('.online-lineup-board');
  assert.equal(
    await board.locator('select, input[type="checkbox"]').count(),
    0,
    'コンボボックス・チェックボックスが残っている',
  );
  assert.equal(
    await board.getByRole('button', { name: /自動/ }).count(),
    0,
    '自動設定が残っている',
  );

  // 行を選ぶ → 控えが候補に → 交代
  await click('2番を選ぶ');
  assert.match(
    await p.locator('.online-lineup-group').first().innerText(),
    /交代候補/,
    '行を選んでも控えが候補の並びにならない',
  );
  const candidate = (await benchNames())[0];
  await click(`${candidate}と交代する`);
  const replaced = await slots();
  assert.equal(
    replaced[1],
    `${saved[1].split(':')[0]}:${candidate}`,
    '交代で打順と守備位置を引き継がない',
  );
  assert.ok(
    (await benchNames()).includes(saved[1].split(':')[1]),
    '交代した選手が控えに戻らない',
  );
  await nav
    .getByRole('button', { name: 'スタメン設定', exact: true })
    .getByLabel('保存していない変更')
    .waitFor();

  // 守備位置のバッジ同士で守備を入れ替える（打順はそのまま）
  const field = p.locator('aside[aria-label="守備図"]');
  assert.equal(await field.count(), 0, '守備図が最初から開いている');
  await p.getByRole('button', { name: /^1番の守備位置/ }).click();
  // 守備位置を選ぶと、成績の列の場所に守備図が開く
  await field.waitFor();
  assert.equal(
    await p.locator('.online-lineup-table th.is-stat:visible').count(),
    0,
    '守備図を開いても成績の列が残っている（横にはみ出す）',
  );
  await p.getByRole('button', { name: /^3番の守備位置/ }).click();
  const swapped = await slots();
  assert.equal(
    swapped[0].split(':')[0],
    replaced[2].split(':')[0],
    '守備位置が入れ替わらない',
  );
  assert.equal(
    swapped[0].split(':')[1],
    replaced[0].split(':')[1],
    '守備の入れ替えで打順が動いた',
  );
  // 守備図の位置を押しても入れ替わる（表のバッジと同じ）。重ねると入れ替え後の適性が出る
  const onField = (slot) =>
    field.getByRole('button', {
      name: new RegExp(`^.. ${swapped[slot].split(':')[1]}（`),
    });
  await onField(0).click();
  await onField(1).hover();
  assert.match(
    await p.locator('.online-lineup-field-preview').innerText(),
    /⇄/,
    '守備図で相手に重ねても入れ替え後の適性が出ない',
  );
  await onField(1).click();
  const fieldSwapped = await slots();
  assert.equal(
    fieldSwapped[0],
    `${swapped[1].split(':')[0]}:${swapped[0].split(':')[1]}`,
    '守備図で守備位置が入れ替わらない',
  );
  await onField(0).click();
  await onField(1).click();
  assert.deepEqual(await slots(), swapped, '守備図で入れ替えを戻せない');
  // 見出しの「守備図」で閉じる（成績の列が戻る）
  await click('守備図');
  assert.equal(await field.count(), 0, '守備図が閉じない');
  assert.ok(
    (await p.locator('.online-lineup-table th.is-stat:visible').count()) > 0,
    '守備図を閉じても成績の列が戻らない',
  );

  // ドラッグ: 8番を1番へ（2人の入れ替え。間の選手は動かない）
  await p.locator('tr[data-slot="8"]').dragTo(p.locator('tr[data-slot="1"]'));
  const dragged = await slots();
  assert.deepEqual(
    dragged,
    [swapped[7], ...swapped.slice(1, 7), swapped[0]],
    'ドラッグで2人の打順が入れ替わらない（間の選手がずれた）',
  );
  // ドラッグ: 控えを6番へ（交代）
  const benchFirst = (await benchNames())[0];
  await p
    .locator('tbody[aria-label="控え"] tr[data-bench]')
    .first()
    .dragTo(p.locator('tr[data-slot="6"]'));
  const dropped = await slots();
  assert.equal(
    dropped[5],
    `${dragged[5].split(':')[0]}:${benchFirst}`,
    '控えのドラッグで交代しない',
  );

  // 元に戻す／やり直す
  await p.keyboard.press('Control+z');
  assert.deepEqual(await slots(), dragged, 'Ctrl+Zで戻らない');
  await p.keyboard.press('Control+Shift+z');
  assert.deepEqual(await slots(), dropped, 'Ctrl+Shift+Zで進まない');
  await click('元に戻す');
  await click('やり直す');
  assert.deepEqual(await slots(), dropped);

  // ページを移っても編集が残る
  await go('選手成績');
  // ⚠ 列の多い区分（主要成績）でも「選手名」の見出しは左寄せ（下の選手名とそろえる）
  {
    const roster = p.locator('.online-compact-roster[data-wide="true"]').first();
    await roster.waitFor();
    const head = roster.locator('.online-roster-columns > button').first();
    const name = roster.locator('.online-roster-rows article').first();
    const [headX, nameX] = await Promise.all([
      head.evaluate((b) => {
        const r = document.createRange();
        r.selectNodeContents(b);
        return r.getBoundingClientRect().left;
      }),
      name.evaluate((a) => a.getBoundingClientRect().left),
    ]);
    assert.ok(
      Math.abs(headX - nameX) <= 12,
      `主要成績の「選手名」の見出しが左に寄っていない（見出し${Math.round(headX)}・選手名${Math.round(nameX)}）`,
    );
  }
  await go('スタメン設定');
  assert.deepEqual(await slots(), dropped, 'ページ移動で編集が消えた');

  // ---- 投手起用
  await go('投手起用');
  const rotation = () =>
    p
      .locator('tbody[aria-label="先発ローテーション"] tr[data-starter]')
      .evaluateAll((rows) =>
        rows.map(
          (r) =>
            `${r.querySelector('.online-role-chip').textContent}:${r.querySelector('.online-player-name').textContent}`,
        ),
      );
  const relief = () =>
    p
      .locator('tbody[aria-label="救援"] tr[data-reliever]')
      .evaluateAll((rows) =>
        rows.map(
          (r) =>
            `${r.querySelector('.online-role-chip').textContent}:${r.querySelector('.online-player-name').textContent}`,
        ),
      );
  const nextMark = () =>
    p
      .locator('.online-pitch-next')
      .evaluate(
        (e) => e.closest('tr').querySelector('.online-player-name').textContent,
      );
  await p.locator('tr[data-starter]').first().waitFor();
  const savedRotation0 = await rotation();
  const savedRelief0 = await relief();
  assert.ok(
    savedRotation0.length >= 2 && savedRelief0.length >= 2,
    '先発・救援が出ていない',
  );
  assert.equal(
    await board.locator('select, input[type="checkbox"]').count(),
    0,
  );
  // 先発の最後を選んで救援の先頭と入れ替え: 救援が登板順と型を、先発が役割を引き継ぐ
  const last = savedRotation0.length - 1;
  const [lastType, lastName] = savedRotation0[last].split(':');
  const [firstRole, firstName] = savedRelief0[0].split(':');
  await click(`先発${last + 1}番手を選ぶ`);
  await click(`${firstName}と入れ替える`);
  assert.equal(
    (await rotation())[last],
    `${lastType}:${firstName}`,
    '救援が先発の登板順と型を引き継がない',
  );
  assert.ok(
    (await relief()).includes(`${firstRole}:${lastName}`),
    '先発が救援の役割を引き継がない',
  );
  await nav
    .getByRole('button', { name: '投手起用', exact: true })
    .getByLabel('保存していない変更')
    .waitFor();
  // 役割の一覧からクローザーを選ぶ: 前のクローザーはこの投手の前の役割へ
  const reliefNow = await relief();
  const closer = reliefNow.find((r) => r.startsWith('クローザー:'));
  const [otherRole, otherName] = reliefNow
    .find((r) => !r.startsWith('クローザー:'))
    .split(':');
  await p
    .getByRole('button', {
      name: `${otherName}の役割（${otherRole}）を選び直す`,
    })
    .click();
  await p
    .getByRole('dialog', { name: `${otherName}の役割` })
    .getByRole('button', { name: /^クローザー/ })
    .click();
  const afterCloser = await relief();
  assert.ok(
    afterCloser.includes(`クローザー:${otherName}`),
    '役割の一覧でクローザーにならない',
  );
  assert.equal(
    afterCloser.filter((r) => r.startsWith('クローザー:')).length,
    1,
    'クローザーが2人になった',
  );
  if (closer)
    assert.ok(
      afterCloser.includes(`${otherRole}:${closer.split(':')[1]}`),
      '前のクローザーが役割を引き継がない',
    );
  // 同じ役割の中の順番（▲▼）。いしだ 2026-11-20「リリーフ投手が同じロールだった場合、
  // 並びが上の選手が優先して使われてしまいます。同じロール内で順番を入れ替えられるように」
  {
    // 同じ役割を2人作る（既定の名簿は役割が1人ずつ）
    const before = await relief();
    assert.ok(before.length >= 3, `前提: 救援が少ない: ${JSON.stringify(before)}`);
    const [keepRole, keepName] = before[2].split(':');
    const [moveRole, moveName] = before[3 < before.length ? 3 : 1].split(':');
    await p
      .getByRole('button', { name: `${moveName}の役割（${moveRole}）を選び直す` })
      .click();
    await p
      .getByRole('dialog', { name: `${moveName}の役割` })
      .getByRole('button', { name: new RegExp(`^${keepRole}`) })
      .click();
    const rows = await relief();
    const at = rows.findIndex(
      (r, i) => i > 0 && r.split(':')[0] === rows[i - 1].split(':')[0],
    );
    assert.ok(at > 0, `前提: 同じ役割が2人以上並んでいない: ${JSON.stringify(rows)}`);
    const [role, upper] = rows[at - 1].split(':');
    const lower = rows[at].split(':')[1];
    assert.ok(role === keepRole && [keepName, moveName].includes(upper), '前提: 作った括りが違う');
    // ⚠ 1人しか居ない役割には▲▼を出さない（押しても動かないボタンを置かない）
    const alone = rows.find(
      (r, i) =>
        r.split(':')[0] !== rows[i - 1]?.split(':')[0] &&
        r.split(':')[0] !== rows[i + 1]?.split(':')[0],
    );
    if (alone)
      assert.equal(
        await p
          .locator('tbody[aria-label="救援"] tr[data-reliever]')
          .filter({ hasText: alone.split(':')[1] })
          .locator('.online-pitch-order button')
          .count(),
        0,
        '1人だけの役割に並べ替えのボタンが出ている',
      );
    await p.getByRole('button', { name: `${upper}を${role}の中で下へ` }).click();
    const afterMove = await relief();
    assert.equal(afterMove[at - 1], `${role}:${lower}`, '▼で入れ替わらない');
    assert.equal(afterMove[at], `${role}:${upper}`, '▼で入れ替わらない');
    // ⚠ 並べ替えただけでも保存できる（未保存の印が出る）
    await nav
      .getByRole('button', { name: '投手起用', exact: true })
      .getByLabel('保存していない変更')
      .waitFor();
    // ⚠ 端の投手は動かせない（入れ替えで先頭に来た方の「上へ」は押せない）
    assert.equal(
      await p.getByRole('button', { name: `${lower}を${role}の中で上へ` }).isDisabled(),
      true,
      '先頭なのに上へ動かせる',
    );
    // 動かした方は戻せる
    assert.equal(
      await p.getByRole('button', { name: `${upper}を${role}の中で上へ` }).isDisabled(),
      false,
      '動かした投手を戻せない',
    );
    // 戻しておく（このあとの検査は元の並びを前提にしている）
    await p.getByRole('button', { name: `${upper}を${role}の中で上へ` }).click();
    assert.deepEqual(await relief(), rows, '元の並びに戻らない');
    await p
      .getByRole('button', { name: `${moveName}の役割（${keepRole}）を選び直す` })
      .click();
    await p
      .getByRole('dialog', { name: `${moveName}の役割` })
      .getByRole('button', { name: new RegExp(`^${moveRole}`) })
      .click();
    assert.deepEqual(await relief(), before, '役割を戻せない');
  }

  // 先発どうしのドラッグ: 1番手と3番手を入れ替える（間は動かない）。次の先発の印は先頭へ
  const beforeDrag = await rotation();
  await p
    .locator('tr[data-starter]')
    .nth(0)
    .dragTo(p.locator('tr[data-starter]').nth(2));
  const dragged2 = await rotation();
  assert.deepEqual(
    dragged2,
    [beforeDrag[2], beforeDrag[1], beforeDrag[0], ...beforeDrag.slice(3)],
    'ドラッグで2人の登板順が入れ替わらない（間の投手がずれた）',
  );
  assert.equal(
    await nextMark(),
    dragged2[0].split(':')[1],
    '並びを変えたのに次の先発の印が先頭に無い',
  );
  // 先発を「救援」の見出しへ落とす: ローテから外れて「おまかせ」に
  const removed = dragged2[dragged2.length - 1].split(':')[1];
  await p
    .locator('tr[data-starter]')
    .last()
    .dragTo(p.locator('tbody[aria-label="救援"] tr.online-lineup-bench-head'));
  assert.equal(
    (await rotation()).length,
    dragged2.length - 1,
    'ローテから外れない',
  );
  assert.ok(
    (await relief()).includes(`おまかせ:${removed}`),
    '外した先発が救援（おまかせ）にならない',
  );
  await p.keyboard.press('Control+z');
  assert.deepEqual(await rotation(), dragged2, 'Ctrl+Zで戻らない');
  const editedRotation = await rotation();
  const editedRelief = await relief();

  // ⚠ スマホの幅に変えて戻しても、保存していない編集が残る（両方のページ）
  await p.setViewportSize({ width: 600, height: 900 });
  await p.locator('.online-lineup-portal').waitFor();
  await p.setViewportSize({ width: 1440, height: 1000 });
  await go('投手起用');
  assert.deepEqual(
    await rotation(),
    editedRotation,
    '幅を変えて戻ったら投手起用の編集が消えた',
  );
  assert.deepEqual(await relief(), editedRelief);
  await go('スタメン設定');
  assert.deepEqual(
    await slots(),
    dropped,
    '幅を変えて戻ったらスタメン設定の編集が消えた',
  );

  // ⚠ 投手起用を先に保存しても、スタメン設定の未保存の編集が保存できる
  await go('投手起用');
  await p
    .locator('.online-page:visible')
    .getByRole('button', { name: '保存', exact: true })
    .click();
  await p.getByText('編成を保存しました', { exact: true }).first().waitFor();
  await nav
    .getByRole('button', { name: '投手起用', exact: true })
    .getByLabel('保存していない変更')
    .waitFor({ state: 'detached' });
  const savedRotation = await rotation();
  assert.deepEqual(savedRotation, editedRotation);
  await go('スタメン設定');
  assert.deepEqual(
    await slots(),
    dropped,
    '投手起用の保存でスタメン設定の編集が消えた',
  );
  await p
    .locator('.online-page:visible')
    .getByRole('button', { name: '保存', exact: true })
    .click();
  await p.waitForFunction(
    () => !document.querySelector('.online-lineup-board[inert]'),
  );
  assert.equal(
    await p
      .getByText('編成がほかの画面で更新されています。', { exact: false })
      .count(),
    0,
    '投手起用を保存した後、スタメン設定が保存できない',
  );
  await nav
    .getByRole('button', { name: 'スタメン設定', exact: true })
    .getByLabel('保存していない変更')
    .waitFor({ state: 'detached' });
  // 「編成を保存しました」は見出しの保存ボタンの左に出し、表に重ねない
  //    （毎晩チェック 2026-11-30: 右下に浮いて最後の行の打点・出塁率・OPS を隠していた）
  {
    const note = p.getByRole('status').filter({ hasText: '編成を保存しました' });
    await note.waitFor();
    const at = await note.boundingBox();
    const save = await p
      .locator('.online-page:visible')
      .getByRole('button', { name: '保存', exact: true })
      .boundingBox();
    // ⚠ 表の上端とは比べない。見出し（`.online-page-head`）は貼り付き（sticky）で地を塗ってあり、表はその下に
    //    送られて隠れる。表の上端の位置は送り具合で変わり（実測 y=61 と 97）、検査がときどき落ちていた（2026-12-01）。
    //    「表の行に重ならない」＝知らせが見出しの中に収まること、で確かめる
    const head = await p.evaluate(() => {
      const el = [...document.querySelectorAll('.online-page-head')].find((e) => e.offsetParent !== null);
      const r = el.getBoundingClientRect();
      return { y: r.y, bottom: r.bottom, sticky: getComputedStyle(el).position === 'sticky' };
    });
    assert.ok(at.x + at.width <= save.x, '保存の知らせが保存ボタンの左に無い');
    assert.ok(head.sticky, '前提: 見出しが貼り付き（sticky）でない（表の上に重ならないことを見出しの中で確かめている）');
    assert.ok(at.y >= head.y && at.y + at.height <= head.bottom + 0.5, '保存の知らせが編成の表に重なる（見出しの外にはみ出す）');
  }
  await p.screenshot({
    path: '/tmp/baseball-online-lineup-board.png',
    fullPage: true,
  });
  // ⚠ 保存したら、スマホの幅にしても古い編集を開き直さない（開き直すと保存で食い違う）
  await p.setViewportSize({ width: 600, height: 900 });
  await p.getByRole('button', { name: /投手起用を開く/ }).waitFor();
  assert.equal(
    await p.locator('.online-lineup-portal').count(),
    0,
    '保存したのにスマホで古い編集が開き直された',
  );
  await p.setViewportSize({ width: 1440, height: 1000 });

  // 読み直しても両方残る
  await p.reload();
  await go('スタメン設定');
  await p
    .locator('tbody[aria-label="スタメン"] tr[data-slot]')
    .first()
    .waitFor();
  assert.deepEqual(await slots(), dropped, '保存したスタメンが残らない');
  await go('投手起用');
  await p.locator('tr[data-starter]').first().waitFor();
  assert.deepEqual(
    await rotation(),
    savedRotation,
    'スタメンの保存で投手起用が古い値に戻った',
  );

  // ⚠ 保存済みの先発が抹消された（名簿には居る）。役割を持たないので、行の札を
  //    描こうとして画面ごと落ちていた。崩れた行として出し、救援との入れ替えで直せる
  const inactiveId = await fixture.store.transaction((bundle) => {
    const league = bundle.league;
    const member = league.members.find((m) => m.userId === fixture.userId);
    const team = league.game.teams[member.teamName];
    const id = team.pitchingRotation.starters[1];
    team.players.find((pl) => pl.id === id).isActive = false;
    league.revision++;
    return { value: id };
  });
  await p.reload();
  await go('投手起用');
  const inactiveRow = p.locator(`tr[data-starter="${inactiveId}"]`);
  assert.match(
    await inactiveRow.innerText(),
    /今は起用できません/,
    '抹消された先発を崩れた行として出さない',
  );
  await inactiveRow.getByRole('button').first().click();
  await p
    .locator('tr[data-reliever]')
    .first()
    .getByRole('button')
    .first()
    .click();
  assert.equal(
    await p.locator(`tr[data-starter="${inactiveId}"]`).count(),
    0,
    '抹消された先発の行を救援で埋められない',
  );
  await click('変更を取り消す');

  // ---- 列と、疲労で名前に付く色 ----------------------------------------
  // ⚠ **投と打を別の列で出すこと**。以前は打の列のマウスオーバーにだけ
  //    投げる手が入っていて、右投左打かどうかが一覧で分からなかった。
  //    ⚠ 打の列を**置き換えない**こと（実際にやって表が1列ずれた）
  // ⚠ **疲労は名前にも色を付ける**。数字の列にも色はあるが、選ぶときに
  //    目で追っているのは名前なので、数字まで目が行かない。
  //    黄＝成長が鈍り始める（41〜）、赤＝鈍り方が最も大きい（81〜）
  {
    // 疲労を仕込む。⚠ 実際の試合で81以上を作るには何十ターンもかかる
    await fixture.store.transaction((bundle) => {
      const team = bundle.league.game.teams[bundle.league.members[0].teamName];
      const fielders = team.players.filter((x) => x.position !== 'pitcher');
      fielders[0].fatigue = 0;
      fielders[1].fatigue = 50;
      fielders[2].fatigue = 95;
      // ⚠ 抹消中の投手を選ばない（上で先発の1人を抹消してある。抹消中は崩れた行に
      //    なって名前の欄が無く、名簿の並びによってはこの検査が落ちた）
      const pitchers = team.players.filter(
        (x) => x.position === 'pitcher' && x.isActive !== false,
      );
      pitchers[0].fatigue = 95;
      bundle.league.revision++;
      return { value: null };
    });
    await go('スタメン設定');
    await click('更新');
    const headers = async () =>
      (await p.locator('thead th:visible').allInnerTexts()).map((t) => t.trim());
    const lineupHeaders = await headers();
    assert.ok(
      lineupHeaders.includes('投') && lineupHeaders.includes('打'),
      `投と打の列が揃っていない: ${lineupHeaders.join('/')}`,
    );
    assert.ok(
      lineupHeaders.indexOf('投') < lineupHeaders.indexOf('打'),
      '投が打より後ろにある',
    );
    // ⚠ **見出しと本文の列数が揃っていること**。ずれると値が1列ずれて並ぶ
    assert.deepEqual(
      await p.evaluate(() => {
        const t = [...document.querySelectorAll('table')].find(
          (x) => x.offsetParent,
        );
        const body = [...t.querySelectorAll('tbody tr')].find(
          (r) => r.querySelectorAll('td').length > 3,
        );
        return [
          t.querySelectorAll('thead th').length,
          body.querySelectorAll('td').length,
        ];
      }),
      (() => {
        const n = lineupHeaders.length;
        return [n, n];
      })(),
      'スタメン設定の見出しと本文で列数が違う',
    );
    // ⚠ **見えている表から取ること**。2つのページは隠して残してあるので
    //    （`BoardPage` の `hidden`）、`:visible` を付けないと裏の表に当たる
    const toneOf = (name) =>
      p
        .locator('td.online-lineup-person:visible', { hasText: name })
        .first()
        .getAttribute('class');
    const live = (await fixture.store.read()).league;
    const own = live.game.teams[live.members[0].teamName].players;
    const fielders = own.filter((x) => x.position !== 'pitcher');
    assert.match(await toneOf(fielders[0].name), /online-fatigue-none/, '疲労0に色が付いている');
    assert.match(await toneOf(fielders[1].name), /online-fatigue-warn/, '疲労50が黄色でない');
    assert.match(await toneOf(fielders[2].name), /online-fatigue-heavy/, '疲労95が赤でない');
    // ⚠ **色だけに頼らない**。読み上げとマウスオーバーに意味を出す
    assert.match(
      await p
        .locator('td.online-lineup-person:visible', { hasText: fielders[2].name })
        .first()
        .getAttribute('title'),
      /疲れ/,
      '色の意味が文字で出ていない',
    );

    // ---- 投手起用: フォームの列と、同じ色
    await go('投手起用');
    const pitchHeaders = await headers();
    assert.ok(
      pitchHeaders.includes('フォーム'),
      `投手起用にフォームの列が無い: ${pitchHeaders.join('/')}`,
    );
    const forms = (
      await p.locator('td.online-pitch-form:visible').allInnerTexts()
    ).map((t) => t.trim());
    assert.ok(forms.length > 0, 'フォームの欄が1つも出ていない');
    // ⚠ 名前（オーバー/スリクォ/サイド/アンダー）で出すこと。内部のキーを出さない
    assert.ok(
      forms.every((f) => ['オーバー', 'スリクォ', 'サイド', 'アンダー', '—'].includes(f)),
      `フォームの書き方がちがう: ${[...new Set(forms)].join('/')}`,
    );
    assert.ok(
      forms.some((f) => f !== '—'),
      'フォームが全部「—」（投影に載っていない）',
    );
    const tiredPitcher = own.find((x) => x.position === 'pitcher' && x.fatigue === 95);
    assert.match(
      await toneOf(tiredPitcher.name),
      /online-fatigue-heavy/,
      '投手起用で疲労95が赤でない',
    );
  }
  // ---- 二刀流: 野手を投手起用に加える・投手を野手の枠に入れる ------------------
  // ⚠ 加えていない野手は投手起用に出ない（畳んだ一覧から「加える」で入る）
  {
    await go('投手起用');
    const staffIds = () =>
      p
        .locator('tr[data-starter]:visible, tr[data-reliever]:visible')
        .evaluateAll((rows) =>
          rows.map((r) => Number(r.dataset.starter || r.dataset.reliever)),
        );
    const before = await staffIds();
    await p.getByRole('button', { name: '野手を出す' }).click();
    const candidateRow = p.locator('tr[data-staff-candidate]:visible').first();
    const candidateId = Number(
      await candidateRow.getAttribute('data-staff-candidate'),
    );
    assert.ok(!before.includes(candidateId), '加えていない野手が投手起用に居る');
    await candidateRow.getByRole('button', { name: /を投手起用に加える/ }).click();
    assert.ok(
      (await staffIds()).includes(candidateId),
      '加えた野手が救援に並ばない',
    );
    assert.match(
      await p.locator(`tr[data-reliever="${candidateId}"]`).innerText(),
      /野手・/,
      '加えた野手に野手の印が無い',
    );
    await click('変更を取り消す');
    // スタメン設定: 控えの投手を野手の枠へ（交代）。保存できる形のまま
    await go('スタメン設定');
    const all = p.getByRole('button', { name: /投手を全員出す/ });
    if (await all.count()) await all.click();
    const pitcherRow = p
      .locator('tbody[aria-label="控え"] tr[data-bench-group="pitcher"]:visible')
      .first();
    const pitcherId = await pitcherRow.getAttribute('data-bench');
    const pitcherName = (
      await pitcherRow.locator('.online-player-name').innerText()
    ).trim();
    // ⚠ 行を選ぶと控えは「交代候補」の並びに変わる（括りの印も変わる）ので、選手のidで探す
    await click('8番を選ぶ');
    await p
      .locator(`tbody[aria-label="控え"] tr[data-bench="${pitcherId}"]`)
      .getByRole('button')
      .first()
      .click();
    const eighth = await p.locator('tr[data-slot="8"]:visible').innerText();
    assert.ok(eighth.includes(pitcherName), '控えの投手が野手の枠に入らない');
    assert.match(eighth, /投手/, '野手の枠に入れた投手に投手の印が無い');
    // 保存できる形のまま（保存のボタンが押せる）
    assert.ok(
      await p
        .locator('.online-page-actions button.online-primary:visible, button.online-primary:visible')
        .filter({ hasText: '保存' })
        .first()
        .isEnabled(),
      '投手を野手の枠に入れると保存できない',
    );
    await click('変更を取り消す');
  }

  // ---- 通算成績（情報 → 通算成績）--------------------------------------
  // ⚠ **1年で終わるゲームではない**。育てた選手がこのリーグで何をしたかが
  //    残らないと、育てた意味が見えない。
  // ⚠ 通算は**球団ごとの読み込み**に載る（ビューには載せない）。自球団でも
  //    読み直さないと空欄になる（`TeamRoster` の `always`）
  {
    await go('通算成績');
    await p
      .locator('.online-page-tabs button[aria-pressed="true"]')
      .filter({ hasText: '通算成績' })
      .waitFor();
    // ⚠ 期間の名前は**表の脇にも出すこと**（今季の表と同じ見た目なので、
    //    どちらを見ているのか分からなくなる）
    assert.match(
      await p.locator('.online-roster-toolbar small:visible').first().innerText(),
      /通算/,
      '表の脇に期間（通算）が出ていない',
    );
    // ⚠ **起用の順では並べない**（1試合の投手が先頭に来る）。出場量の多い順
    await p.getByText('並び：打席（大きい順）', { exact: false }).waitFor();
    const live = (await fixture.store.read()).league;
    const own = live.members[0].teamName;
    const info = await fixture.service.teamInfo('admin', own);
    // ⚠ 通算は**選手の詳細と同じ期間**から読む（同じ数字を2通り持たない）
    const careerOf = (x) => (x.periods || []).find((y) => y.id === 'career');
    const pa = (x) => careerOf(x)?.seasonStats?.batting?.plateAppearances || 0;
    const top = info.roster
      .filter((x) => pa(x) > 0)
      .sort((x, y) => pa(y) - pa(x))[0];
    assert.ok(top, '前提: 通算の打席がある選手が居ない');
    const row = p
      .locator('.online-roster-rows article')
      .filter({ hasText: top.name })
      .first();
    await row.waitFor();
    // ⚠ **サーバーが出した合計をそのまま出すこと**（画面で足し直さない）
    const cells = (await row.locator('.online-roster-values > span').allInnerTexts()).map(
      (t) => t.trim(),
    );
    assert.ok(
      cells.includes(String(pa(top))),
      `通算の打席が出ていない: ${cells.join('/')}`,
    );
    // ⚠ 今季の表と**同じ列・同じ操作**にすること（別の表を作らない）
    await p
      .getByRole('button', { name: '本塁打で並べ替え', exact: true })
      .click();
    await p.getByText('並び：本塁打（大きい順）', { exact: false }).waitFor();
    // ⚠ 他球団も見られること（球団を選ぶ）
    const other = live.season.settings.teamNames.find((n) => n !== own);
    await p.getByLabel('閲覧する球団').selectOption(other);
    await p.getByText('通算・閲覧 · ', { exact: false }).waitFor();
    assert.ok(
      (await p.locator('.online-roster-rows article').count()) > 0,
      '他球団の通算成績が出ない',
    );
    // ⚠ 読み込み中・失敗の間も見出し（チーム分析）と切り替えの列を出したまま（監査 2026-11-20）。
    //    以前は選択欄と文言だけになり、見出しが消えて跳ねる・失敗したまま別の切り替えへ移れなかった
    const third = live.season.settings.teamNames.find((n) => n !== own && n !== other);
    let release;
    const gate = new Promise((resolve) => (release = resolve));
    let fail = true;
    const isThird = (url) => {
      const u = new URL(url);
      return u.searchParams.get('action') === 'team' && u.searchParams.get('team') === third;
    };
    await p.route(isThird, async (route) => {
      await gate;
      if (!fail) return route.fallback();
      return route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: '検査で失敗させた', code: 'server' }),
      });
    });
    const head = async (when) => {
      assert.deepEqual(
        await p.locator('.online-page-head:visible h1').allInnerTexts(),
        ['チーム分析'],
        `${when}に見出し（チーム分析）が消えた`,
      );
      assert.equal(
        await p.locator('.online-page-tabs:visible button').count(),
        6,
        `${when}に切り替えの列が消えた`,
      );
    };
    await p.getByLabel('閲覧する球団').selectOption(third);
    await p.getByText('球団情報を読み込んでいます…').waitFor();
    await head('読み込み中');
    release();
    await p.getByText('検査で失敗させた').waitFor();
    await head('読み込みの失敗');
    // 失敗したままでも別の切り替えへ移れる
    await p.locator('.online-page-tabs').getByRole('button', { name: '選手成績', exact: true }).click();
    await p
      .locator('.online-page-tabs button[aria-pressed="true"]')
      .filter({ hasText: '選手成績' })
      .waitFor();
    fail = false;
    await p.getByRole('button', { name: '再取得' }).click();
    await p.locator('.online-roster-rows article:visible').first().waitFor();
    await p.unroute(isThird);
    await p.getByLabel('閲覧する球団').selectOption(own);
  }
  // ---- ホーム（直近の5ターン / 今後の5ターン）--------------------------
  // ⚠ **ターンで出す**。オンラインはターンで進むので、画面のどこを見ても
  //    同じ単位になっていないと「いまどこか」が読めない。
  // ⚠ **休養日も出す**。抜けていると、次の試合まで何ターンあるのか
  //    （疲労がどれだけ抜けるのか）が分からない。
  // ⚠ **見出しを出さない**。左メニューで「ホーム」を押した先にもう一度
  //    「ホーム / SEASON 1」と出ていて、場所を取るだけだった。
  {
    await go('ホーム');
    const recent = p.locator('.online-slots').filter({ hasText: '直近の5ターン' });
    const next = p.locator('.online-slots').filter({ hasText: '今後の5ターン' });
    await recent.waitFor();
    await next.waitFor();
    // ⚠ 編成の2ページは隠して残してあるので `:visible` で絞る
    assert.equal(
      await p.locator('.online-page-head:visible').count(),
      0,
      'ホームに見出しの帯が残っている（上に詰まらない）',
    );
    assert.equal(
      await p.locator('.online-page:visible').getByText('SEASON').count(),
      0,
      'SEASON の表示が残っている',
    );
    // ⚠ **横に並べる**（縦に積むと順位表までスクロールすることになる）
    const [a, b] = await Promise.all([recent.boundingBox(), next.boundingBox()]);
    assert.ok(
      Math.abs(a.y - b.y) < 20 && a.x < b.x,
      `直近と今後が横に並んでいない: ${JSON.stringify({ a, b })}`,
    );
    const text = `${await recent.innerText()}\n${await next.innerText()}`;
    assert.match(text, /第\d+ターン/, 'ターンで出していない');
    assert.doesNotMatch(text, /試合目/, '「○試合目」が残っている');
    // ⚠ 休養日は続きをまとめる（「第48〜52ターン」）が、1ターンぶんなら
    //    そのまま出る。6ターン回せば必ず1回は入る（4ターンに1回が休養）
    assert.match(text, /休養日/, '休養日が出ていない');
    const rest = p.locator('.online-slot.is-rest');
    assert.ok((await rest.count()) > 0, '休養日の行が無い');
    // ⚠ **休養日も入れて5つ**（いしだ要望）。試合だけ5つ出すと、間の休養日の
    //    ぶんだけ縦が伸び、何ターン前の試合なのかも読みにくい
    for (const [name, box] of [['直近', recent], ['今後', next]]) {
      const slots = await box.locator('li').count();
      assert.ok(slots <= 5, `${name}が5つを超えている: ${slots}行`);
      assert.ok(slots >= 3, `${name}が少なすぎる: ${slots}行`);
    }
    // ⚠ **直近は勝敗・セーブの投手まで出す**（いしだ要望）。点差だけでは
    //    誰が投げて決まったのかが分からない
    const decided = recent.locator('.online-slot-decision');
    assert.ok(
      (await decided.count()) > 0,
      '直近の試合に勝敗・セーブの投手が出ていない',
    );
    assert.match(
      await recent.innerText(),
      /勝.+敗/s,
      '勝ち投手と負け投手がそろっていない',
    );
    // ⚠ **直近は本塁打を打った人と「何号」まで出す**（いしだ要望）。
    //    縦幅が今後より短かったので、空いた行に情報を入れている
    const played = recent.locator('.online-slot:not(.is-rest)');
    const playedCount = await played.count();
    assert.ok(playedCount > 0, '直近に試合の行が無い');
    // ⚠ **本塁打が0の試合でも枠を出す**。出し分けると行の高さが試合ごとに
    //    変わり、直近と今後の縦幅がそろわない（出し分けていた頃は 50px と 71px）
    assert.equal(
      await recent.locator('.online-slot-homeruns').count(),
      playedCount,
      '本塁打の枠が出ていない試合がある（行の高さがそろわない）',
    );
    // ⚠ **直近の試合の行を、今後の試合の行より低くしない**（いしだ要望:
    //    縦幅をそろえたい）。本塁打の行を足す前は 50px と 64px で、直近の
    //    カードだけ 69px 短かった。カード全体の高さは休養日の数で動くので、
    //    行の高さで見る
    const rowHeights = async (box, sel) =>
      box.locator(sel).evaluateAll((els) =>
        els.map((el) => el.getBoundingClientRect().height),
      );
    const playedRows = await rowHeights(recent, '.online-slot:not(.is-rest)');
    const nextRows = await rowHeights(next, '.online-slot.is-next');
    assert.ok(nextRows.length > 0, '今後に試合の行が無い');
    assert.ok(
      Math.min(...playedRows) >= Math.min(...nextRows) - 4,
      `直近の試合の行が今後より低い: ${JSON.stringify({
        直近: playedRows.map(Math.round),
        今後: nextRows.map(Math.round),
      })}`,
    );
    // ⚠ **5つの行はすべて同じ高さ**（いしだ要望: まとまりを良くする）。
    //    休養日の行だけ低いと、2枚のカードの大きさもそろわない
    const allRows = [
      ...(await rowHeights(recent, '.online-slot')),
      ...(await rowHeights(next, '.online-slot')),
    ].map(Math.round);
    // ⚠ **1pxの差は許す**。字の形（選手名）や端数の丸めで1pxずれることがあり、
    //    選手の作り方を変えて名簿が入れ替わるたびに落ちていた（実測 [64,65,64,…]）。
    //    見たいのは「休養日の行だけ低い」のような**目に見える差**
    assert.ok(
      Math.max(...allRows) - Math.min(...allRows) <= 1,
      `直近・今後の行の高さがそろっていない: ${JSON.stringify(allRows)}`,
    );
    // ⚠ **2枚のカードは同じ大きさ**。注記を下に1行置くと今後だけ27px高い
    assert.ok(
      Math.abs(a.height - b.height) <= 2,
      `直近と今後のカードの大きさが違う: ${Math.round(a.height)}px / ${Math.round(b.height)}px`,
    );
    // ⚠ **文字の大きさは個人成績ランキングと同じ**（いしだ要望）。10px だと
    //    同じホームの中で左のランキングだけ大きく見え、まとまりが無かった
    const sizeOf = (sel) =>
      p.locator(sel).first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    const leaderSize = await sizeOf('.online-leaders li');
    for (const [name, sel] of [
      ['決着投手', '.online-slot-decisions'],
      ['本塁打', '.online-slot-homeruns'],
      ['先発', '.online-slot-starters'],
    ]) {
      const size = await sizeOf(sel);
      assert.equal(
        size,
        leaderSize,
        `${name}の字がランキングと違う: ${size}px / ${leaderSize}px`,
      );
    }
    assert.match(
      await recent.innerText(),
      /本\n[^\n]*\d+号/,
      '本塁打の「何号」が出ていない',
    );
    // ⚠ 自軍の本塁打に色を付けることは**ここでは見ない**。直近の試合で
    //    自軍に本塁打が出るかは日程しだいで、リーグの世界は作るたびに
    //    変わる。`online-panels-render-check` が直に描いて見ている
    // ⚠ **今後は自軍と相手の先発を縦に1人ずつ**（いしだ要望: 見やすく）。
    //    横に「vs」で繋ぐと、どちらが自軍かを毎回読み取ることになり、
    //    右端の防御率も切れていた
    const own = next.locator('.online-slot-starter.is-own');
    assert.ok((await own.count()) > 0, '今後の試合に自軍の先発の印が無い');
    assert.match(
      await next.innerText(),
      /\d+勝\d+敗/,
      '先発の勝敗が出ていない',
    );
    assert.match(await next.innerText(), /防\d|防—/, '先発の防御率が出ていない');
    // ⚠ 字が切れていないこと（枠が決まったぶん、2行に割っている）
    assert.deepEqual(
      await p.locator('.online-slots').evaluateAll((boxes) =>
        boxes.flatMap((box) =>
          [...box.querySelectorAll('*')]
            .filter(
              (el) =>
                !el.children.length &&
                el.clientWidth > 0 &&
                el.scrollWidth > el.clientWidth + 1,
            )
            .map((el) => `${el.className} 「${(el.textContent || '').trim().slice(0, 20)}」`),
        ),
      ),
      [],
      '直近・今後で字が切れている',
    );
    // ⚠ **縦に詰める**。1画面（1000px）に収まること
    // ⚠ 上の今日の一戦の札と番記者メモ（新しい見た目。いしだ 2026-11-28「そのまま採用」）は
    //    目安の外に置く。それより下の表の並びで 1画面に収める
    const height = await p.locator('.online-page:visible').evaluate((el) => {
      const extra = [...el.querySelectorAll('.online-today-game, .online-reporter-memo')].reduce(
        (sum, n) => sum + n.getBoundingClientRect().height + parseFloat(getComputedStyle(n).marginBottom || 0),
        0,
      );
      return Math.round(el.scrollHeight - extra);
    });
    // ⚠ 目安は**1画面（1000px）**。字の形（選手名）で行が1pxずつ動くので、
  //    数pxの端数は許す（選手の作り方を変えるたびに落ちていた。実測1001px）。
  //    ここが大きく超えるときは、ホームに何かを足しすぎている
  assert.ok(height <= 1008, `ホームが縦に長い: ${height}px`);
    // ⚠ 直近の試合は**スコアを押すと**試合成績の小窓が開く。以前は押せず、
    //    「試合結果」を開き直して同じ試合を探していた
    await recent.locator('.online-slot-record').first().click();
    const box = p.getByRole('dialog', { name: '試合成績', exact: true });
    await box.locator('tbody tr').first().waitFor();
    await box
      .getByRole('button', { name: '試合成績を閉じる', exact: true })
      .click();
    await box.waitFor({ state: 'detached' });
    // ⚠ **1280×800 でも左メニューの最後の項目が画面に入る**。以前は 863px あり、
    //    一番下（「リーグ管理」）がメニューをスクロールしないと見えなかった
    await p.setViewportSize({ width: 1280, height: 800 });
    const lastNav = await p
      .locator('.online-page-nav button:visible')
      .last()
      .boundingBox();
    assert.ok(
      lastNav.y + lastNav.height <= 800,
      `1280×800 で左メニューの最後の項目が画面の外: ${JSON.stringify(lastNav)}`,
    );
    await p.setViewportSize({ width: 1440, height: 1000 });
  }

  // ---- 自球団の選手の詳細から守備位置を変える ---------------------------
  // ⚠ 野手と投手のコンバートはPC版から消えていた（一人用の画面にしかなかった）。
  //    ⚠ **他球団では出さない**（サーバーも弾く）
  {
    await go('選手成績');
    const row = p.locator('.online-roster-rows article').first();
    await row.waitFor();
    const name = (await row.getByRole('button').first().innerText())
      .trim()
      .split('\n')[0];
    await row.getByRole('button').first().click();
    const dialog = p.getByRole('dialog');
    const convert = dialog.locator('.online-convert');
    await convert.waitFor();
    await convert
      .getByRole('button', { name: '守備位置を変える', exact: true })
      .click();
    // ⚠ **守備適性を添える**。どこなら守れるのかが分からないと選べない
    const picks = convert.locator('.online-segments button');
    assert.equal(await picks.count(), 9, '守備位置が9つ出ていない');
    assert.match(
      await picks.first().innerText(),
      /%/,
      '守備適性が添えられていない',
    );
    // ⚠ **何が起きるかを先に書く**（知らずに押すと「設定が消えた」と見える）
    assert.match(
      await convert.innerText(),
      /打順と投手起用が組み直されます/,
      '組み直されることを書いていない',
    );
    await picks.nth(0).click(); // 投手
    // ⚠ **詳細を開いている間に定期の読み直しで版が上がっても、最新の版で送ること**。
    //    選手の詳細へ渡す命令（`actions`）は作り直しを減らすため使い回していて、
    //    作った時点の古い版を送り「他の操作で更新されました」になっていた。
    //    定期の読み直しは忙しさ（`busy`）を変えないので、命令は作り直されない
    {
      const before = await fixture.store.transaction((bundle) => {
        bundle.league.revision++;
        return { value: bundle.league.revision };
      });
      const polled = p.waitForResponse(
        (r) => r.url().includes('action=view'),
      );
      await p.evaluate(() =>
        document.dispatchEvent(new Event('visibilitychange')),
      );
      await polled;
      await p.waitForTimeout(200);
      assert.ok(before > 0);
    }
    await convert.getByRole('button', { name: '投手へ変える', exact: true }).click();
    await p.waitForTimeout(300);
    assert.doesNotMatch(
      await convert.innerText(),
      /他の操作で更新されました/,
      '定期の読み直しの後に守備位置を変えると古い版を送っている',
    );
    await convert.getByText('いまの登録: 投手', { exact: false }).waitFor();
    await p.keyboard.press('Escape');
    // ⚠ 投手起用に入ること（入らないと試合で1度も投げない）
    await go('投手起用');
    await p
      .locator('td.online-lineup-person:visible')
      .filter({ hasText: name })
      .first()
      .waitFor();
  }
  assert.deepEqual(errors, []);
  console.log(
    'online-lineup-board-ui-check PASS（順位表の球団→スタメンと投手陣・ランキングの選手→能力 / 守備分析なし / 控えの野手に投手なし・投手は別の括り / 選んで交代・守備の入れ替え / 守備図 / ドラッグ / 元に戻す / ページ移動 / 投手起用の入れ替え・クローザー・同じ役割の中の順番・ローテから外す / 二刀流（野手を投手起用に・投手を野手の枠に） / スマホの幅をまたぐ編集 / 別々に保存 / 読み直し / 投と打の列・フォームの列・疲労で名前に色 / 通算成績・読み込み中と失敗でも見出しと切り替えが残る / 選手成績の「選手名」の見出しが左寄せ / ホームの直近と今後をターンで横並び・休養日も入れて5つ・勝敗/セーブの投手・自軍と相手の先発・行の高さと字の大きさがそろう / 守備位置の変更（定期の読み直しで版が上がった後も））',
  );
} catch (error) {
  await failureShots(browser, 'online-lineup-board-ui');
  throw error;
} finally {
  await browser.close();
}
