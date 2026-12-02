// 球団間のトレードの検査。
//
// ⚠ 主目的は「**二重に成立しないこと**」と「**名簿を壊さないこと**」。
//    選手が動く操作なので、取り違えると記録の持ち主が分からなくなる。
// ⚠ 流れは 提案 → 受ける／逆提案／断る。逆提案は**1回だけ**で、
//    そのあとは受けるか断るかしかない（投げ返しが続くと終わらない）。
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FileStore } from '../../server/storage/fileStore.mjs';
import { LeagueService } from '../../server/leagueService.mjs';
import {
  rosterShortfall,
  rostersAfterTrade,
  canRespond,
  canCounter,
  cpuTradeDecision,
  CPU_ACCEPT_MARGIN,
  MAX_OPEN_TRADES,
  tradeShortfall,
  shortfallText,
} from '../../src/online/trades.js';
import { winWinTrades } from './trade-winwin-probe.mjs';
import {
  createLeague,
  defaultPhasePlan,
  loadLeagueWorld,
  submitPhase,
  tradeValueOf,
  cpuDecisionFor,
  counterAddPool,
} from '../../server/leagueEngine.mjs';
import {
  createTradeJudge,
  formFactor,
  needFactor,
  needFactors,
  NEED_LIMIT,
} from '../../server/tradeJudge.mjs';
import { comparisonFromPlayers } from '../../server/performanceLabels.mjs';
import { tradeFactorFor } from '../../server/coachEngine.mjs';
import { ROSTER_LIMIT } from '../../src/online/shared.js';
import { PACK_SIZE } from '../../src/online/rosterPack.js';
import { TEAMS_DATA } from '../../src/teams-data.js';
import { rosterGroup } from '../../src/utils/constants.js';
import {
  teamThoughts,
  thoughtsText,
  searchCandidates,
  leagueWeakSlots,
  rosterRoles,
} from '../../src/online/tradeThoughts.js';
import {
  bestSlot,
  teamUsage,
  fielderAssignment,
  pitchingStaff,
  rosterTops,
  setTradeValues,
  squadStrength,
  tradeStrengthGap,
  STRENGTH_GAP_LIMIT,
  playingTimeShare,
  playingTimeFactor,
  playingTimeShares,
  givingTradeValues,
  PLAYING_TIME_BONUS,
} from '../../src/online/tradeSearch.js';

const NOW = '2026-10-26T15:00:00.000Z';

// --- 規則だけの部分 -----------------------------------------------------
{
  const make = (n, position) =>
    Array.from({ length: n }, (_, i) => ({ id: `${position}${i}`, position }));
  // ⚠ **枠ちょうどの名簿を作る**。人数を直に書くと、枠を変えたときに
  //    「上限を超えても通している」の判定が効かなくなる
  const ok = [
    ...make(ROSTER_LIMIT - 10, 'pitcher'),
    ...make(2, 'catcher'),
    ...make(4, 'short'),
    ...make(4, 'left'),
  ];
  assert.equal(ok.length, ROSTER_LIMIT, '前提: 枠ちょうどの名簿');
  assert.deepEqual(rosterShortfall(ok), [], '成り立つ名簿を弾いている');
  // ⚠ 投手・捕手・野手8人は**トライアウトの解決と同じ条件**。緩めると
  //    トレードで捕手のいない球団を作れてしまう
  assert.ok(
    rosterShortfall(ok.filter((p) => p.position !== 'catcher')).length,
    '捕手が居なくても通している',
  );
  assert.ok(
    rosterShortfall(ok.filter((p) => p.position !== 'pitcher')).length,
    '投手が居なくても通している',
  );
  assert.ok(
    rosterShortfall([
      ...make(10, 'pitcher'),
      ...make(2, 'catcher'),
      ...make(5, 'left'),
    ]).length,
    '野手が8人を割っても通している',
  );
  assert.ok(
    rosterShortfall([...ok, ...make(1, 'left')]).length,
    `${ROSTER_LIMIT}人を超えても通している`,
  );

  // --- CPUの判断（規則だけ）--------------------------------------------
  // ⚠ 値段は作り物を渡す。本物の評価式に引きずられず、3つの分岐そのものを見る
  const price = { strong: 300, mid: 200, weak: 100 };
  const guy = (id, position, tier) => ({ id, position, tier });
  const valueOf = (p) => price[p.tier];
  const decide = (fromPlayers, toPlayers, offerIds, wantIds) =>
    cpuTradeDecision({ valueOf, fromPlayers, toPlayers, offerIds, wantIds });
  const humanRoster = [
    guy(1, 'pitcher', 'strong'),
    guy(2, 'pitcher', 'weak'),
    guy(3, 'left', 'mid'),
    guy(4, 'pitcher', 'mid'),
  ];
  const cpuRoster = [
    guy(11, 'pitcher', 'strong'),
    guy(12, 'pitcher', 'mid'),
    guy(13, 'pitcher', 'weak'),
    guy(14, 'left', 'mid'),
    guy(15, 'short', 'mid'),
    guy(16, 'left', 'weak'),
  ];
  // 一方的に得（もらうだけ）→ 受ける
  assert.equal(decide(humanRoster, cpuRoster, [1], []).action, 'accept');
  // ⚠ **釣り合っているだけでは受けない**。等価交換を通すと、少しだけ得な
  //    提案を繰り返して一方的に戦力を集められる
  assert.equal(decide(humanRoster, cpuRoster, [1], [11]).action, 'counter');
  // 上乗せがあれば受ける（strong 300 ≧ mid 200 × 1.05）
  assert.equal(decide(humanRoster, cpuRoster, [1], [12]).action, 'accept');
  // 釣り合わない要求 → 払える選手に差し替えて逆提案
  {
    // mid 200 で strong 300 を要求 → 予算 190 に収まる投手（weak 100）へ
    const d = decide(humanRoster, cpuRoster, [4], [11]);
    assert.equal(d.action, 'counter');
    // ⚠ **守備の括りは変えない**（内野を頼まれて投手を出さない）
    assert.deepEqual(d.want, [13], '予算に収まる投手へ差し替えていない');
    // ⚠ **予算に収まる中で最も価値が高い選手**を出す（安く見せかけない）
    const even = decide(humanRoster, cpuRoster, [1], [11]);
    assert.deepEqual(even.want, [12], '予算に収まる上の選手を出していない');
  }
  // ⚠ いちばん安い選手にも届かない額なら断る（weak 100 → 予算 95）
  assert.equal(decide(humanRoster, cpuRoster, [2], [11]).action, 'reject');
  // タダで要求 → 断る（払える選手が居ない）
  assert.equal(decide(humanRoster, cpuRoster, [], [11]).action, 'reject');
  // ⚠ 括りが違うと差し替えられない。野手を頼まれたが予算に収まる野手が居ない
  assert.equal(decide(humanRoster, cpuRoster, [2], [14]).action, 'reject');
  // --- 逆提案の持ち場（いしだ 2026-11-13「外野が欲しいのに内野を提案される」）
  // ⚠ **内野と外野を分けること**。以前は投手・捕手・野手の3つしかなく、外野手を
  //    頼むと内野手が返ってきた。
  {
    // 外野手（left mid）を mid で要求 → 予算190に収まる外野手（left weak）へ
    const out = decide(humanRoster, cpuRoster, [3], [14]);
    assert.equal(out.action, 'counter');
    assert.deepEqual(out.want, [16], '外野手を頼んだのに外野手で返していない');
    // 内野手（short mid）を mid で要求 → 予算に収まる内野手が居ないので断る。
    //    ⚠ ここで外野手（left weak）を返さないこと
    assert.equal(
      decide(humanRoster, cpuRoster, [3], [15]).action,
      'reject',
      '内野手を頼んだのに外野手で返している',
    );
  }
  // --- 自分が出す選手の値段だけ、球団の事情で変えられること（`valueOfOwn`）
  // ⚠ もらう選手にも同じ事情を掛けると、足りない持ち場へ弱い選手を押し込むだけで
  //    上乗せを満たせてしまう（`server/tradeJudge.mjs`）
  {
    const own = (p) => price[p.tier] * 1.5; // 主力は出し渋る、という見立て
    const decideOwn = (offerIds, wantIds) =>
      cpuTradeDecision({
        valueOf,
        valueOfOwn: own,
        fromPlayers: humanRoster,
        toPlayers: cpuRoster,
        offerIds,
        wantIds,
      });
    // 出し渋られると、同じ提案（strong 300 で mid 200）でも通らない（300 < 300×1.05）
    assert.equal(decide(humanRoster, cpuRoster, [1], [12]).action, 'accept');
    assert.notEqual(
      decideOwn([1], [12]).action,
      'accept',
      '出す選手の値段（valueOfOwn）が効いていない',
    );
    // 逆提案の予算も出す側の値段で見る（mid 300 は 285 に収まらず weak 150 へ）
    const d = decideOwn([1], [11]);
    assert.equal(d.action, 'counter');
    assert.deepEqual(d.want, [13], '逆提案の予算に出す側の値段を使っていない');
  }
  // ⚠ **同じ答えを返すこと**（乱数を使っていない）
  assert.deepEqual(
    decide(humanRoster, cpuRoster, [4], [11]),
    decide(humanRoster, cpuRoster, [4], [11]),
    '同じ提案に違う答えを返した',
  );

  // 入れ替えの計算。⚠ 元の配列を書き換えない
  const from = [{ id: 1, position: 'pitcher' }, { id: 2, position: 'left' }];
  const to = [{ id: 3, position: 'catcher' }];
  const after = rostersAfterTrade(from, to, [1], [3]);
  assert.deepEqual(after.from.map((p) => p.id).sort(), [2, 3]);
  assert.deepEqual(after.to.map((p) => p.id), [1]);
  assert.deepEqual(from.map((p) => p.id), [1, 2], '元の配列が書き換わっている');

  // 手番と逆提案
  const trade = { from: 'a', to: 'b', turn: 'to', countered: false };
  assert.ok(canRespond(trade, 'b') && !canRespond(trade, 'a'), '手番の判定がちがう');
  assert.ok(canCounter(trade, 'b'), '最初の返事で逆提案できない');
  assert.ok(!canCounter({ ...trade, countered: true }, 'b'), '逆提案が2回できる');
  assert.ok(
    !canCounter({ ...trade, turn: 'from', countered: true }, 'a'),
    '提案した側が逆提案を返せる（投げ返しが終わらない）',
  );
}

// --- 2人のリーグで、通しで動かす ----------------------------------------
const dir = await mkdtemp(join(tmpdir(), 'pennant-trade-'));
try {
  const store = new FileStore(join(dir, 'state.gz'));
  const service = new LeagueService(store, {
    members: [{ userId: 'a', label: 'A' }],
    adminId: 'a',
    clock: () => NOW,
  });
  const sa = (await service.login('a')).sessionId;
  const sb = (await service.login('b')).sessionId;
  let seq = 0;
  const send = async (user, session, type, payload) => {
    const l = (await store.read()).league;
    seq += 1;
    return service.command(user, session, {
      requestId: `trade-${type}-${seq}`,
      revision: l?.revision ?? 0,
      type,
      payload,
    });
  };
  const live = () => store.read().then((b) => b.league);

  await send('a', sa, 'create');
  await send('b', sb, 'join', {});
  // 名簿を配る（セット選択を両方決める）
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
  const started = await live();
  const teamA = started.members.find((m) => m.userId === 'a').teamName;
  const teamB = started.members.find((m) => m.userId === 'b').teamName;
  const rosterOf = (l, name) => l.game.teams[name].players;
  // ⚠ セットは24人、枠は26人。**最初は2つ空いている**
  assert.equal(rosterOf(started, teamA).length, PACK_SIZE, '前提: セットの人数');
  assert.ok(PACK_SIZE < ROSTER_LIMIT, '前提: 枠に空きがある');

  // ⚠ **選手は評価額で選ぶ**（名簿の先頭から取らない）。相手（teamB）は参加者の
  //    球団なので応じるかは人が決めるが、この先の値段の差の検査が名簿の順に
  //    左右されないように、いちばん高い投手と安い投手で組む。
  //    リーグの種は作った時刻から決まるので、世界は固定ではない
  const pitchers = (l, name) =>
    rosterOf(l, name)
      .filter((p) => p.position === 'pitcher')
      .sort((x, y) => tradeValueOf(y) - tradeValueOf(x));
  const pickA = pitchers(started, teamA)[0]; // 自軍のいちばん高い投手を出す
  const pickB = pitchers(started, teamB).at(-1); // 相手のいちばん安い投手をもらう
  assert.ok(
    tradeValueOf(pickA) > tradeValueOf(pickB),
    `前提: 値段の差がある（${tradeValueOf(pickA)} / ${tradeValueOf(pickB)}）`,
  );

  // ⚠ 居ない球団は相手にできない
  await assert.rejects(
    () =>
      send('a', sa, 'tradeOffer', {
        to: '存在しない球団',
        offer: [pickA.id],
        want: [],
      }),
    /相手の球団が見つかりません/,
    '居ない球団に提案できた',
  );
  // ⚠ 自分の球団とはトレードできない
  await assert.rejects(
    () => send('a', sa, 'tradeOffer', { to: teamA, offer: [pickA.id], want: [] }),
    /自分の球団/,
    '自分の球団に提案できた',
  );
  // ⚠ 相手の名簿にいない選手は要求できない
  await assert.rejects(
    () =>
      send('a', sa, 'tradeOffer', {
        to: teamB,
        offer: [pickA.id],
        want: [pickA.id],
      }),
    /相手の名簿にいない/,
    '相手に居ない選手を要求できた',
  );
  // ⚠ 空の提案は出せない
  await assert.rejects(
    () => send('a', sa, 'tradeOffer', { to: teamB, offer: [], want: [] }),
    /1人以上/,
    '空の提案が通った',
  );

  // --- 提案 → 受ける ----------------------------------------------------
  await send('a', sa, 'tradeOffer', {
    to: teamB,
    offer: [pickA.id],
    want: [pickB.id],
  });
  const offered = await live();
  assert.equal(offered.trades.length, 1, '提案が残っていない');
  assert.equal(offered.trades[0].turn, 'to', '手番が相手になっていない');

  // ⚠ **提案した側は受けられない**。両方が受けられると二重に成立する
  await assert.rejects(
    () =>
      send('a', sa, 'tradeRespond', {
        tradeId: offered.trades[0].id,
        action: 'accept',
      }),
    /相手の返事待ち/,
    '提案した側が自分で受けられた',
  );
  // ⚠ 当事者でない人は触れない
  const sc = (await service.login('c')).sessionId;
  await assert.rejects(
    () =>
      send('c', sc, 'tradeRespond', {
        tradeId: offered.trades[0].id,
        action: 'accept',
      }),
    (e) => e.status === 403,
    '関係ない人が返事できた',
  );

  // ビューには当事者だけに見えること
  const viewA = await service.view('a', sa);
  const viewB = await service.view('b', sb);
  assert.equal(viewA.trades.length, 1, '提案した側に見えていない');
  assert.equal(viewB.trades.length, 1, '相手に見えていない');
  assert.equal(viewA.trades[0].myTurn, false, '提案した側が手番になっている');
  assert.equal(viewB.trades[0].myTurn, true, '相手の手番になっていない');
  assert.equal(viewB.trades[0].canCounter, true, '相手が逆提案できない');
  assert.equal(viewA.trades[0].offer[0].name, pickA.name, '選手名が渡っていない');

  await send('b', sb, 'tradeRespond', {
    tradeId: offered.trades[0].id,
    action: 'accept',
  });
  const done = await live();
  assert.equal(done.trades.length, 0, '成立したのに提案が残っている');
  assert.ok(
    rosterOf(done, teamB).some((p) => p.id === pickA.id),
    '出した選手が相手の名簿に入っていない',
  );
  assert.ok(
    rosterOf(done, teamA).some((p) => p.id === pickB.id),
    'もらった選手が自分の名簿に入っていない',
  );
  assert.ok(
    !rosterOf(done, teamA).some((p) => p.id === pickA.id),
    '出した選手が自分の名簿に残っている',
  );
  // ⚠ 1対1なので人数は変わらない（セットの24人のまま）
  assert.equal(rosterOf(done, teamA).length, PACK_SIZE, '人数が変わった');
  // ⚠ 打順を組み直すこと。出した選手が打順に残ると試合が組めない
  for (const name of [teamA, teamB]) {
    const order = done.game.teams[name].lineupSettings?.battingOrder || [];
    const ids = new Set(rosterOf(done, name).map((p) => p.id));
    assert.ok(
      order.length === 9 && order.every((e) => ids.has(e.playerId)),
      `${name} の打順に名簿外の選手がいる`,
    );
  }
  // ⚠ お知らせに残す
  const notice = done.notices.find((n) => n.type === 'trade');
  assert.ok(notice, 'トレードのお知らせが無い');
  assert.equal(notice.picks.length, 2, 'お知らせの人数がちがう');
  // ⚠ 経歴に残す（あとから「どの年にどこへ行ったか」を辿れるように）
  const moved = rosterOf(done, teamB).find((p) => p.id === pickA.id);
  assert.ok(
    (moved.careerHistory || []).some((h) => h.type === 'trade'),
    '経歴にトレードが残っていない',
  );

  // --- 提案 → 逆提案 → 受ける -------------------------------------------
  const a2 = rosterOf(done, teamA).filter((p) => p.position === 'pitcher');
  const b2 = rosterOf(done, teamB).filter((p) => p.position === 'pitcher');
  await send('a', sa, 'tradeOffer', {
    to: teamB,
    offer: [a2[0].id],
    want: [b2[0].id],
  });
  const t2 = (await live()).trades[0];
  await send('b', sb, 'tradeRespond', {
    tradeId: t2.id,
    action: 'counter',
    offer: [a2[1].id],
    want: [b2[0].id],
  });
  const countered = (await live()).trades[0];
  assert.equal(countered.turn, 'from', '逆提案で手番が戻っていない');
  assert.equal(countered.countered, true, '逆提案の印が付いていない');
  assert.deepEqual(countered.offer, [a2[1].id], '逆提案の中身が入っていない');
  // ⚠ **逆提案は1回だけ**。提案した側は受けるか断るかしかない
  await assert.rejects(
    () =>
      send('a', sa, 'tradeRespond', {
        tradeId: countered.id,
        action: 'counter',
        offer: [a2[2].id],
        want: [b2[0].id],
      }),
    /逆提案は1回まで/,
    '逆提案を投げ返せた',
  );
  // ⚠ 相手は手番を持っていないので受けられない
  await assert.rejects(
    () => send('b', sb, 'tradeRespond', { tradeId: countered.id, action: 'accept' }),
    /相手の返事待ち/,
    '手番でない側が受けられた',
  );
  await send('a', sa, 'tradeRespond', { tradeId: countered.id, action: 'accept' });
  const done2 = await live();
  assert.equal(done2.trades.length, 0, '逆提案が成立していない');
  assert.ok(
    rosterOf(done2, teamB).some((p) => p.id === a2[1].id),
    '逆提案で出した選手が移っていない',
  );
  assert.ok(
    rosterOf(done2, teamA).some((p) => p.id === a2[0].id),
    '逆提案で外した選手まで移っている',
  );

  // --- 断ると消える ------------------------------------------------------
  // ⚠ 人数の揃ったトレードにする（名簿の形を保つため）。
  const beforeReject = await live();
  const a3 = rosterOf(beforeReject, teamA).find((p) => p.position === 'pitcher');
  const b3 = rosterOf(beforeReject, teamB).find((p) => p.position === 'pitcher');
  await send('a', sa, 'tradeOffer', { to: teamB, offer: [a3.id], want: [b3.id] });
  const t3 = (await live()).trades[0];
  await send('b', sb, 'tradeRespond', { tradeId: t3.id, action: 'reject' });
  assert.equal((await live()).trades.length, 0, '断っても消えていない');
  assert.ok(
    rosterOf(await live(), teamA).some((p) => p.id === a3.id),
    '断ったのに選手が移った',
  );
  // ⚠ 消えたものに触れない
  await assert.rejects(
    () => send('b', sb, 'tradeRespond', { tradeId: t3.id, action: 'accept' }),
    /もうありません/,
    '消えたトレードを受けられた',
  );

  // ⚠ **提案した側からも断れる**（取り下げを兼ねる）
  await send('a', sa, 'tradeOffer', { to: teamB, offer: [a3.id], want: [b3.id] });
  const t4 = (await live()).trades[0];
  await send('a', sa, 'tradeRespond', { tradeId: t4.id, action: 'reject' });
  assert.equal((await live()).trades.length, 0, '提案した側が取り下げられない');

  // --- 名簿が成り立たなくなる提案は通さない -------------------------------
  // ⚠ 捕手を全部出すと、自分の名簿が成り立たなくなる
  const current = await live();
  const myCatchers = rosterOf(current, teamA)
    .filter((p) => p.position === 'catcher')
    .map((p) => p.id);
  const theirPitchers = rosterOf(current, teamB)
    .filter((p) => p.position === 'pitcher')
    .map((p) => p.id);
  assert.ok(myCatchers.length > 1, '前提: 捕手が2人以上居る');
  await assert.rejects(
    () =>
      send('a', sa, 'tradeOffer', {
        to: teamB,
        offer: myCatchers,
        want: theirPitchers.slice(0, myCatchers.length),
      }),
    /自球団の名簿が成り立ちません/,
    '捕手を全部出す提案が通った',
  );
  // ⚠ **相手の名簿も見る**。相手の捕手を全部もらう提案は通さない
  const theirCatchers = rosterOf(current, teamB)
    .filter((p) => p.position === 'catcher')
    .map((p) => p.id);
  const myPitchers = rosterOf(current, teamA)
    .filter((p) => p.position === 'pitcher')
    .map((p) => p.id);
  await assert.rejects(
    () =>
      send('a', sa, 'tradeOffer', {
        to: teamB,
        offer: myPitchers.slice(0, theirCatchers.length),
        want: theirCatchers,
      }),
    /相手の名簿が成り立ちません/,
    '相手の捕手を全部もらえた',
  );
  // ⚠ **人数が合わないと上限を超える**。空きの数より多くもらうと枠を割る
  const room = ROSTER_LIMIT - rosterOf(current, teamA).length;
  await assert.rejects(
    () =>
      send('a', sa, 'tradeOffer', {
        to: teamB,
        offer: [],
        want: theirPitchers.slice(0, room + 1),
      }),
    new RegExp(`${ROSTER_LIMIT}人を超えます`),
    '上限を超えるトレードが通った',
  );

  // --- 抱えられる提案の数に上限 ------------------------------------------
  assert.ok(
    myPitchers.length > MAX_OPEN_TRADES && theirPitchers.length > MAX_OPEN_TRADES,
    '前提: 上限より多い投手が両球団に居る',
  );
  for (let i = 0; i < MAX_OPEN_TRADES; i += 1)
    await send('a', sa, 'tradeOffer', {
      to: teamB,
      offer: [myPitchers[i]],
      want: [theirPitchers[i]],
    });
  await assert.rejects(
    () =>
      send('a', sa, 'tradeOffer', {
        to: teamB,
        offer: [myPitchers[MAX_OPEN_TRADES]],
        want: [theirPitchers[MAX_OPEN_TRADES]],
      }),
    new RegExp(`${MAX_OPEN_TRADES}件まで`),
    '上限を超えて提案できた',
  );

  // --- 打順に入っている選手を出したら、打順を組み直すこと -----------------
  // ⚠ 出した選手が打順に残ると**試合が組めない**。控えの投手を出しただけだと
  //    打順は元のままで通ってしまうので、**打順に入っている野手**で確かめる。
  {
    for (const t of (await live()).trades)
      await send('a', sa, 'tradeRespond', { tradeId: t.id, action: 'reject' });
    const before = await live();
    const order = before.game.teams[teamA].lineupSettings.battingOrder;
    assert.equal(order.length, 9, '前提: 打順が9人');
    // ⚠ **並び順は打順の番号で見る**。配列の順は保存されたままで、
    //    先頭が9番（投手）のことがある
    const entry = [...order]
      .sort((x, y) => x.battingOrder - y.battingOrder)
      .find((e) => e.position !== 'pitcher');
    const starter = rosterOf(before, teamA).find((p) => p.id === entry.playerId);
    // ⚠ ここで居なければ、**前のトレードで打順を組み直していない**
    assert.ok(
      starter,
      '打順に入っている野手が名簿に居ない（前のトレードで打順を組み直していない）',
    );
    // 同じ守備位置の相手の野手と交換する（名簿の形を保つため）
    const swap = rosterOf(before, teamB).find(
      (p) => p.position === starter.position,
    );
    assert.ok(swap, `前提: 相手に ${starter.position} が居る`);
    await send('a', sa, 'tradeOffer', {
      to: teamB,
      offer: [starter.id],
      want: [swap.id],
    });
    const t = (await live()).trades[0];
    await send('b', sb, 'tradeRespond', { tradeId: t.id, action: 'accept' });
    const after = await live();
    for (const name of [teamA, teamB]) {
      const ids = new Set(rosterOf(after, name).map((p) => p.id));
      const next = after.game.teams[name].lineupSettings?.battingOrder || [];
      assert.equal(next.length, 9, `${name} の打順が9人でない`);
      assert.ok(
        next.every((e) => ids.has(e.playerId)),
        `${name} の打順に名簿外の選手が残っている`,
      );
      // ⚠ 投手起用も同じ。出した投手が先発に残ると、その日の先発が立たない
      const rotation = after.game.teams[name].pitchingRotation?.starters || [];
      assert.ok(
        rotation.length > 0 && rotation.every((id) => ids.has(id)),
        `${name} の先発ローテーションに名簿外の選手が残っている`,
      );
    }
    assert.ok(
      !after.game.teams[teamA].lineupSettings.battingOrder.some(
        (e) => e.playerId === starter.id,
      ),
      '出した選手が打順に残っている',
    );
  }

  // --- 間に状況が変わっていたら成立させない -------------------------------
  // ⚠ 提案から返事までの間に、選手が別のトレードで移っていることがある。
  //    提案のときに見ただけだと、**居ない選手を動かして名簿が壊れる**。
  //    同じ選手を出す提案を2件作り、1件目を成立させてから2件目を受けてみる。
  {
    // いま残っている提案を片付ける
    for (const t of (await live()).trades)
      await send('a', sa, 'tradeRespond', { tradeId: t.id, action: 'reject' });
    assert.equal((await live()).trades.length, 0, '前提: 提案が残っていない');

    const now = await live();
    const mine = rosterOf(now, teamA).filter((p) => p.position === 'pitcher');
    const theirs = rosterOf(now, teamB).filter((p) => p.position === 'pitcher');
    const sameGuy = mine[0].id;
    await send('a', sa, 'tradeOffer', {
      to: teamB,
      offer: [sameGuy],
      want: [theirs[0].id],
    });
    await send('a', sa, 'tradeOffer', {
      to: teamB,
      offer: [sameGuy],
      want: [theirs[1].id],
    });
    const [first, second] = (await live()).trades;
    await send('b', sb, 'tradeRespond', { tradeId: first.id, action: 'accept' });
    assert.ok(
      !rosterOf(await live(), teamA).some((p) => p.id === sameGuy),
      '前提: 1件目で選手が移っている',
    );
    // ⚠ 2件目は、もう持っていない選手を出す提案。**成立させてはいけない**。
    //    成立した時点で取り下げられ（`pruneTrades`）、両方にお知らせが届く（2026-11-14 改善 A1）
    const after = await live();
    assert.ok(!after.trades.some((t) => t.id === second.id), '移った選手を出す提案が残っている');
    for (const name of [teamA, teamB]) {
      const member = after.members.find((m) => m.teamName === name);
      assert.ok(
        (member.inbox || []).some((n) => n.type === 'tradeWithdrawn' && /移籍・退団したため/.test(n.text)),
        `${name} に取り下げのお知らせが無い`,
      );
    }
    await assert.rejects(
      () => send('b', sb, 'tradeRespond', { tradeId: second.id, action: 'accept' }),
      /そのトレードはもうありません/,
      '移った選手を2度出せた',
    );
    // 名簿が壊れていないこと
    for (const name of [teamA, teamB]) {
      const players = rosterOf(await live(), name);
      assert.equal(players.length, PACK_SIZE, `${name} の人数が壊れた`);
      assert.equal(
        new Set(players.map((p) => p.id)).size,
        players.length,
        `${name} に同じ選手が2人いる`,
      );
    }
  }

  // --- 救援投手の欄を名簿に合わせること ------------------------------------
  // ⚠ 人の球団は先発ローテが揃っていれば編成を残す。以前は救援の欄を見て
  //    いなかったため、**出した守護神が欄に残り、もらった投手はどの欄にも
  //    入らず試合で1度も投げなかった**（画面には「おまかせ」の救援として出る）。
  {
    for (const t of (await live()).trades)
      await send('a', sa, 'tradeRespond', { tradeId: t.id, action: 'reject' });
    const before = await live();
    const relief = (name) => {
      const r = before.game.teams[name].pitchingRotation;
      const starters = new Set(r.starters || []);
      return rosterOf(before, name).filter(
        (p) => p.position === 'pitcher' && !starters.has(p.id),
      );
    };
    const rotA = before.game.teams[teamA].pitchingRotation;
    // 守護神が居ればその人を出す（欄に残るかを見たいので）
    const outgoing =
      relief(teamA).find((p) => p.id === rotA.closer) || relief(teamA)[0];
    const incoming = relief(teamB)[0];
    assert.ok(outgoing && incoming, '前提: 両球団に救援投手が居る');
    await send('a', sa, 'tradeOffer', {
      to: teamB,
      offer: [outgoing.id],
      want: [incoming.id],
    });
    const t = (await live()).trades[0];
    await send('b', sb, 'tradeRespond', { tradeId: t.id, action: 'accept' });
    const after = await live();
    for (const name of [teamA, teamB]) {
      const r = after.game.teams[name].pitchingRotation;
      const ids = new Set(rosterOf(after, name).map((p) => p.id));
      const bullpen = [
        ...(r.middleRelievers || []),
        ...(r.setupMen || []),
        ...(r.closer != null ? [r.closer] : []),
      ];
      assert.ok(
        bullpen.every((id) => ids.has(id)),
        `${name} の救援の欄に名簿外の投手が残っている`,
      );
      const starters = new Set(r.starters || []);
      for (const p of rosterOf(after, name))
        if (p.position === 'pitcher' && !starters.has(p.id))
          assert.ok(
            bullpen.includes(p.id),
            `${name} の ${p.name} がどの救援の欄にも入っていない（試合で投げない）`,
          );
    }
  }

  // --- CPU球団とのトレード（その場で答える）-----------------------------
  // ⚠ **1人で遊んでいる間もトレードが使えること**。以前は参加者の球団だけを
  //    相手にしていて、CPU11球団に対して何も出せなかった。
  {
    // ⚠ **相手は、いま誰も持っていない球団から選び直すこと**。上の節で人が
    //    増えると、最初に見つけた球団が参加者のものになっていることがある
    const held = new Set((await live()).members.map((m) => m.teamName));
    const cpu = (await live()).season.settings.teamNames.find(
      (n) => !held.has(n),
    );
    assert.ok(cpu, '前提: CPU球団が残っていない');
    // ⚠ 値段は**サーバーと同じ見立て**で見る（`openTrade` は `tradeJudge` の値段に
    //    監督の見る目を掛けて判断している）。素の `tradeValueOf` で見ると、逆提案の
    //    予算の検査がずれる（実測で 184.22 対 181.41 と、1.5%はみ出して落ちた）。
    // ⚠ **もらう選手と出す選手で値段が違う**。CPUは自分が出す選手にだけ球団の事情
    //    （抜けると穴が空く選手は高く）を掛ける（`valueOfOwn`）
    // ⚠ 値段は**1人1回だけ計算する**。評価式は重く、下の組み合わせ探しで何百回も呼ぶ
    const factor = tradeFactorFor(await live(), cpu);
    const judgeFor = (l) =>
      createTradeJudge(
        Object.fromEntries(
          [...new Set(l.season.settings.teamNames)].map((n) => [
            n,
            rosterOf(l, n),
          ]),
        ),
      );
    // ⚠ 名簿が動いたら作り直すこと（球団の事情は名簿から出すので、古いと値段がずれる）
    let judge = judgeFor(await live());
    const refreshJudge = async () => {
      judge = judgeFor(await live());
    };
    // こちらが出す選手の値段（相手の事情は掛からない。並べるときだけに使う）
    const value = (p) => judge.valueOf(p) * factor(p);
    // ⚠ CPUの判断は**サーバーの関数そのもの**で見る（`cpuDecisionFor`）。値段の式（出番の上乗せ・
    //    まとめて抜けた穴）を写すと、評価式を変えたときに検査がサーバーと食い違う
    const decide = (l, give, want) => {
      loadLeagueWorld(l);
      return cpuDecisionFor(l, TEAMS_DATA[teamA], cpu, give, want, judge);
    };
    // CPUが出す選手の値段（その球団の事情こみ）
    const ownValue = (p) => judge.valueOf(p, cpu) * factor(p);
    const kindOf = (p) => rosterGroup(p.position);

    // (1) 一方的に得な提案（もらうだけ）→ その場で成立する
    {
      const before = await live();
      const giveaway = [...rosterOf(before, teamA)]
        .filter((p) => p.position === 'pitcher')
        .sort((x, y) => value(y) - value(x))[0];
      await send('a', sa, 'tradeOffer', {
        to: cpu,
        offer: [giveaway.id],
        want: [],
      });
      const after = await live();
      assert.ok(
        rosterOf(after, cpu).some((p) => p.id === giveaway.id),
        'CPUが受けたのに選手が動いていない',
      );
      assert.ok(
        !rosterOf(after, teamA).some((p) => p.id === giveaway.id),
        '出した選手が自分の名簿に残っている',
      );
      // ⚠ **その場で終わること**。待ち状態が残ると、返事をしない相手を
      //    永久に待つことになる
      assert.equal(
        after.trades.filter((t) => t.toTeam === cpu).length,
        0,
        'CPUとのトレードが返事待ちで残っている',
      );
      assert.ok(
        after.notices.some((n) => n.type === 'trade'),
        'お知らせに残っていない',
      );
      // ⚠ 打順を組み直すこと（出した選手が打順に残ると試合が組めない）
      for (const name of [teamA, cpu]) {
        const ids = new Set(rosterOf(after, name).map((p) => p.id));
        for (const e of after.game.teams[name].lineupSettings?.battingOrder || [])
          assert.ok(ids.has(e.playerId), `${name} の打順に居ない選手が残った`);
      }
      // 名簿が動いたので、球団の事情から出す値段を作り直す
      await refreshJudge();
    }

    // (2) タダで要求 → 断る。**記録を残さない**（押し直せてしまう）
    {
      const l = await live();
      const target = [...rosterOf(l, cpu)].sort(
        (x, y) => ownValue(y) - ownValue(x),
      )[0];
      const open = (await live()).trades.length;
      await assert.rejects(
        () => send('a', sa, 'tradeOffer', { to: cpu, offer: [], want: [target.id] }),
        /応じませんでした/,
        'CPUがタダで選手を渡した',
      );
      assert.equal(
        (await live()).trades.length,
        open,
        '断られた提案が残っている',
      );
      assert.ok(
        rosterOf(await live(), cpu).some((p) => p.id === target.id),
        '断ったのに選手が動いた',
      );
    }

    // (3) 釣り合わない提案 → 逆提案が返り、こちらが受けると成立する
    {
      const l = await live();
      const mine = rosterOf(l, teamA);
      const theirs = rosterOf(l, cpu);
      // ⚠ 組み合わせは**同じ物差しで探す**。値段を決め打ちすると、評価式を
      //    変えたときに「逆提案にならない提案」を送って検査が無意味になる
      let pair = null;
      for (const give of mine) {
        for (const ask of theirs) {
          if (kindOf(give) !== kindOf(ask)) continue;
          const d = decide(l, [give.id], [ask.id]);
          if (d.action === 'counter') {
            pair = { give, ask };
            break;
          }
        }
        if (pair) break;
      }
      assert.ok(pair, '前提: 逆提案になる組み合わせが見つからない');
      await send('a', sa, 'tradeOffer', {
        to: cpu,
        offer: [pair.give.id],
        want: [pair.ask.id],
      });
      const countered = (await live()).trades.find((t) => t.toTeam === cpu);
      assert.ok(countered, '逆提案が残っていない');
      assert.equal(countered.countered, true, '逆提案の印が無い');
      // ⚠ 手番が**こちら**に戻ること。相手の返事待ちだと誰も進めない
      assert.equal(countered.turn, 'from', '手番が戻っていない');
      assert.notDeepEqual(
        countered.want,
        [pair.ask.id],
        '頼んだ選手がそのまま返ってきた（逆提案になっていない）',
      );
      const chosen = theirs.find((p) => p.id === countered.want[0]);
      assert.ok(chosen, '逆提案の選手が名簿にいない');
      assert.equal(kindOf(chosen), kindOf(pair.ask), '守備の括りが変わった');
      // ⚠ **逆提案は、受けるときの測り直しで通る形だけ**（監査 2026-11-24）。出番の上乗せは
      //    出ていく選手を抜いた名簿で測るので、顔ぶれを替えると値段が変わる。頼まれた顔ぶれの
      //    値段で組むと、受けた途端に「もう応じません」になった
      assert.equal(
        decide(l, [pair.give.id], countered.want).action,
        'accept',
        'CPUが自分で出した逆提案を、受けるときの判断で断る',
      );
      // ⚠ CPUの逆提案に**こちらは逆提案で返せない**（投げ返しが続くと終わらない）
      await assert.rejects(
        () =>
          send('a', sa, 'tradeRespond', {
            tradeId: countered.id,
            action: 'counter',
            offer: [pair.give.id],
            want: [pair.ask.id],
          }),
        /逆提案は1回/,
        'CPUの逆提案に投げ返せた',
      );
      // ⚠ **受けるときにCPUが測り直す**。提案に期限は無いので、逆提案を取っておいて名簿や
      //    値段が変わってから受けると、戦力の開きの線や値段を回り込めた（監査 2026-11-14）。
      //    中身を「CPUが応じない形」（頼んだ選手そのまま）に差し替えて、受けられないことを確かめる
      await store.transaction((bundle) => {
        bundle.league.trades.find((t) => t.id === countered.id).want = [pair.ask.id];
        bundle.league.revision += 1;
      });
      await assert.rejects(
        () => send('a', sa, 'tradeRespond', { tradeId: countered.id, action: 'accept' }),
        /もう応じません/,
        'CPUが応じない中身の逆提案を、受けるだけで成立させた',
      );
      assert.ok(
        rosterOf(await live(), cpu).some((p) => p.id === pair.ask.id),
        '応じないのに選手が動いた',
      );
      await store.transaction((bundle) => {
        bundle.league.trades.find((t) => t.id === countered.id).want = countered.want;
        bundle.league.revision += 1;
      });
      await send('a', sa, 'tradeRespond', {
        tradeId: countered.id,
        action: 'accept',
      });
      const done = await live();
      assert.ok(
        rosterOf(done, teamA).some((p) => p.id === chosen.id),
        '逆提案を受けたのに選手が来ていない',
      );
      assert.ok(
        rosterOf(done, cpu).some((p) => p.id === pair.give.id),
        '逆提案を受けたのに選手を出していない',
      );
      assert.equal(
        done.trades.filter((t) => t.toTeam === cpu).length,
        0,
        '成立したのに残っている',
      );
    }
  }
  // --- 初期メンバーへの入れ替えを待っている球団とはトレードしない -----------
  // ⚠ 途中参加した人の名簿は次のキャンプで選んだセットに丸ごと置き換わる。
  //    その前にトレードすると、受け取った選手は置き換えで消え、出した選手だけが
  //    相手に残る（選手がリーグから消える）。
  {
    for (const t of (await live()).trades)
      await send('a', sa, 'tradeRespond', { tradeId: t.id, action: 'reject' });
    const sc = (await service.login('c')).sessionId;
    await send('c', sc, 'join', {});
    const l = await live();
    const joiner = l.members.find((m) => m.userId === 'c');
    assert.ok(joiner?.packSeed, '前提: 途中参加した人はセットを待っている');
    const theirs = rosterOf(l, joiner.teamName).find(
      (p) => p.position === 'pitcher',
    );
    const mine = rosterOf(l, teamA).find((p) => p.position === 'pitcher');
    await assert.rejects(
      () =>
        send('a', sa, 'tradeOffer', {
          to: joiner.teamName,
          offer: [mine.id],
          want: [theirs.id],
        }),
      /初期メンバーへ入れ替わる/,
      'セットを待っている球団とトレードできた',
    );
  }
} finally {
  await rm(dir, { recursive: true, force: true });
}

// --- CPUの値段（素質・いまの力・成績・球団の事情）-------------------------
// 【なぜ】いしだ 2026-11-13「CPUのトレードがアホすぎる。弱い選手で強い選手が
//   取れる」。以前はドラフトの物差し（能力の偏差値）だけで値段を決めており、
//   スカウトの見立てなので**いまの力とも成績とも噛み合っていなかった**。
// ⚠ ここは**釣り合いの検査**（`check:season` と同じ性格）。1組ずつの正解ではなく、
//    12球団の総当たりで「弱い選手で強い選手が取れる」組の割合を見る。
{
  const l = createLeague({ members: [{ userId: 'a' }], now: NOW });
  for (const m of l.members)
    submitPhase(
      l,
      m.userId,
      { phaseId: l.phase.id, plan: defaultPhasePlan(l, m.teamName), ready: true },
      NOW,
    );
  loadLeagueWorld(l);
  const names = [...new Set(l.season.settings.teamNames)];
  const teams = Object.fromEntries(
    names.map((name) => [name, TEAMS_DATA[name].players]),
  );
  const judge = createTradeJudge(teams);
  const rows = [];
  for (const [team, players] of Object.entries(teams))
    for (const p of players) {
      const best = bestSlot(p);
      if (!best) continue;
      rows.push({
        team,
        player: p,
        strength: best.strength,
        // こちらが出す値段（相手の事情は掛からない）と、その球団が出す値段
        value: judge.valueOf(p),
        own: judge.valueOf(p, team),
        old: tradeValueOf(p),
      });
    }
  assert.ok(rows.length > 200, `前提: 12球団ぶんの名簿（${rows.length}人）`);

  // ① **明らかに弱い選手で、強い選手は取れないこと**。
  //    「持ち場での力が3以上下の選手の値段が、相手の選手の `CPU_ACCEPT_MARGIN` 倍
  //    以上（＝CPUが受ける額）」になる組を数える。
  // ⚠ 0 にはならない（持ち場が違えば力は直接比べられないし、素質も混ぜている）。
  //    見るのは**桁**。実測: 直す前 13.7% → 直したあと 0.5%
  const inversion = (price) => {
    let pairs = 0;
    let bad = 0;
    for (const a of rows)
      for (const b of rows) {
        if (a === b || a.team === b.team) continue;
        if (b.strength >= a.strength - 3) continue; // b が明らかに弱い
        pairs += 1;
        if (b[price.give] >= a[price.get] * CPU_ACCEPT_MARGIN) bad += 1;
      }
    return bad / pairs;
  };
  const rate = inversion({ give: 'value', get: 'own' });
  const before = inversion({ give: 'old', get: 'old' });
  assert.ok(
    rate <= 0.03,
    `弱い選手で強い選手が取れる組が多すぎる: ${(rate * 100).toFixed(1)}%`,
  );
  // ⚠ **直す前より良くなっていること**を見る（物差しを戻したら落ちる）
  assert.ok(
    rate < before / 3,
    `ドラフトの物差しだけの頃（${(before * 100).toFixed(1)}%）から良くなっていない: ${(rate * 100).toFixed(1)}%`,
  );

  // ② 成績が効くこと（規定に届いていれば ±、届いていなければ等倍）
  {
    const withStats = rows
      .map((r) => r.player)
      .filter((p) => p.seasonStats?.batting || p.seasonStats?.pitching);
    const baseline = comparisonFromPlayers(
      rows.map((r) => ({
        seasonStats: {
          batting: { atBats: 400, hits: 100, doubles: 18, triples: 2, homeruns: 10, walks: 30, strikeouts: 80, sacrificeBunts: 5, hitByPitch: 2 },
          pitching: { inningsPitched: 450, strikeouts: 120, walks: 45, homeruns: 15, earnedRuns: 60 },
        },
      })),
    );
    const batter = (hits, homeruns) => ({
      position: 'left',
      seasonStats: {
        batting: { atBats: 400, hits, doubles: 20, triples: 2, homeruns, walks: 40, strikeouts: 70, sacrificeBunts: 3, hitByPitch: 2 },
      },
    });
    assert.ok(
      formFactor(batter(140, 30), baseline) > formFactor(batter(70, 2), baseline),
      '打者の成績が値段に効いていない',
    );
    // ⚠ 規定に届かない選手は成績で判断しない（数試合の当たり外れで値段が動く）
    const few = {
      position: 'left',
      seasonStats: {
        batting: { atBats: 20, hits: 12, doubles: 2, triples: 0, homeruns: 4, walks: 2, strikeouts: 3, sacrificeBunts: 0, hitByPitch: 0 },
      },
    };
    assert.equal(formFactor(few, baseline), 1, '打席が少ないのに成績で値段を動かした');
    const pitcher = (earnedRuns) => ({
      position: 'pitcher',
      seasonStats: {
        pitching: { inningsPitched: 450, strikeouts: 150, walks: 30, homeruns: 10, earnedRuns },
      },
    });
    assert.ok(
      formFactor(pitcher(20), baseline) > formFactor(pitcher(120), baseline),
      '投手の成績が値段に効いていない',
    );
    assert.ok(withStats.length >= 0); // 名簿の形が変わったら気づけるように読んでおく
  }

  // ③ 球団の事情（抜けると穴が空く選手は高く、代わりが居る選手は等倍）
  {
    const team = names[0];
    const players = teams[team];
    const tops = rosterTops(players);
    const ace = tops.sp.holder;
    assert.ok(ace, '前提: 先発の一番手が居る');
    assert.ok(
      needFactor(players, ace) > 1 + NEED_LIMIT / 2,
      `先発の一番手を出し渋っていない: ${needFactor(players, ace)}`,
    );
    // 起用の枠の外（控えが厚い持ち場の最後尾）は等倍
    const spare = [...players]
      .filter((p) => p.position === 'pitcher')
      .sort((x, y) => needFactor(players, x) - needFactor(players, y))[0];
    assert.equal(
      needFactor(players, spare),
      1,
      '代わりが居る選手にも上乗せしている',
    );
    // ⚠ 他球団の選手には掛けない（名簿に居なければ等倍）
    assert.equal(
      needFactor(players, teams[names[1]][0]),
      1,
      '他球団の選手に自軍の事情を掛けている',
    );
    // ⚠ 上乗せは `NEED_LIMIT` まで（際限なく高くしない）
    const most = Math.max(...players.map((p) => needFactor(players, p)));
    assert.ok(most <= 1 + NEED_LIMIT + 1e-9, `上乗せが ${most} 倍になっている`);
  }

  // ③'' **画面に出す「相手の考えていること」が、CPUの判断と食い違わないこと**
  //    （いしだ 2026-11-13「相手の考えていることを表示するのはどうでしょう？例えば、
  //    外野が足りない、投手が余ってるなど」。画面は `ThoughtsPanel`、式は `tradeThoughts.js`）。
  // ⚠ 文の飾りにしないこと。出す3つはCPUが実際に使っている値と同じでなければならない:
  //    「出しやすい」＝ 上乗せが等倍（`needOf` が1）／「出し渋る」＝ 上乗せが乗る／
  //    「弱い持ち場」＝ 持ち場ごとの一番手の力（`rosterTops`）がリーグの下から3分の1
  //    （そこを埋めると自分の伸びが大きくなり、戦力の開き `tradeStrengthGap` で通りやすくなる）
  {
    for (const team of names.slice(0, 4)) {
      const players = teams[team];
      const others = Object.fromEntries(
        Object.entries(teams).filter(([n]) => n !== team),
      );
      const t = teamThoughts(players, others);
      assert.ok(t, '相手の事情が出ない');
      assert.equal(t.teams, names.length, `順位の母数が球団数と違う: ${t.teams}`);
      // 「出しやすい」と数えた人数ぶん、上乗せが等倍の選手が居ること
      for (const g of t.spares) {
        const inGroup = players.filter((p) => rosterGroup(p.position) === g.id);
        const even = inGroup.filter((p) => judge.needOf(team, p) === 1).length;
        assert.equal(
          g.spare,
          even,
          `${team}の${g.label}: 画面は余り${g.spare}人、CPUの上乗せが等倍なのは${even}人`,
        );
      }
      // 「出し渋る」と出す括り（いちばん痛い抜け方）の選手には、実際に上乗せが乗る
      const hold = t.spares.slice().sort((a, b) => b.hurt - a.hurt)[0];
      if (hold?.hurt) {
        const worst = players
          .filter((p) => rosterGroup(p.position) === hold.id)
          .reduce((a, b) => (judge.needOf(team, b) > judge.needOf(team, a) ? b : a));
        assert.ok(
          judge.needOf(team, worst) > 1,
          `${team}の${hold.label}を出し渋ると出しているのに、上乗せが等倍`,
        );
        assert.ok(
          Math.abs(hold.factor - judge.needOf(team, worst)) < 1e-9,
          `画面の上乗せ（${hold.factor}）とCPUの上乗せ（${judge.needOf(team, worst)}）が違う`,
        );
      }
      // 「弱い持ち場」は、そこの一番手がリーグで下の方に居ること
      for (const w of t.weak)
        assert.ok(
          w.rank > t.teams * 2 / 3,
          `${team}の${w.slot.label}を弱いと出しているのに${w.rank}位`,
        );
      // 文が組めること（球団名・順位・持ち場が入る）
      const text = thoughtsText(t, team);
      assert.ok(text.includes(team) && text.includes(`${t.strengthRank}位`), `文が組めていない: ${text}`);
    }
    // ⚠ 名簿が無ければ出さない（読み込み中に空の枠を出さない）
    assert.equal(teamThoughts([], {}), null, '空の名簿で事情を出している');

    // 補強から探すの候補の行（要望 #11）: CPU球団の「出しやすい／出し渋る」と上乗せは、
    // CPUが値段に掛けている出し渋りそのもの。人の球団には出さない
    const mine = names[0];
    const others = Object.fromEntries(Object.entries(teams).filter(([n]) => n !== mine));
    const humans = new Set([names[1]]);
    const weak = leagueWeakSlots(teams, names.length);
    assert.ok(weak && Object.keys(weak).length === names.length, '全球団の弱い持ち場が出ない');
    assert.equal(leagueWeakSlots(others, names.length), null, '読み終えていないのに弱い持ち場を出している');
    for (const name of names.slice(0, 4)) {
      const t = teamThoughts(teams[name], Object.fromEntries(Object.entries(teams).filter(([n]) => n !== name)));
      assert.deepEqual(
        weak[name].map((w) => w.slot.key),
        t.weak.map((w) => w.slot.key),
        `${name}の欲しい持ち場が「相手の考えていること」と違う`,
      );
    }
    let checked = 0;
    for (const slot of ['sp', 'center', 'catcher']) {
      const { rows, total } = searchCandidates(slot, teams[mine], teamUsage(null), others, { humans, weak, limit: 60 });
      assert.ok(rows.length && total >= rows.length, `${slot}の候補が無い`);
      for (const c of rows) {
        if (c.human) {
          assert.equal(c.drop, null, `人の球団の候補に出し渋りを出している: ${c.team}`);
          continue;
        }
        const need = judge.needOf(c.team, c.player);
        assert.ok(
          Math.abs(c.drop.factor - need) < 1e-9 && c.drop.spare === (need === 1),
          `${c.team}の${c.player.name}: 画面の出し渋り ${c.drop.factor}・CPUの上乗せ ${need}`,
        );
        checked++;
      }
      // 主力（名簿からの推定）は CPU の値段の見方と同じ: 守備位置の一番手・ローテ・抑え
      const main = rows.filter((c) => c.role === 'main');
      for (const c of main) {
        const roster = others[c.team];
        const top = Object.values(fielderAssignment(roster)).some((e) => e.holder?.id === c.player.id);
        const { rotation, pen } = pitchingStaff(roster);
        assert.ok(
          top || rotation.some((p) => p.id === c.player.id) || pen[0]?.id === c.player.id,
          `${c.team}の${c.player.name}を主力と出しているが、起用の推定に入っていない`,
        );
      }
      // 絞り込み: 主力を除く・25歳以下・CPU球団だけ
      const narrowed = searchCandidates(slot, teams[mine], teamUsage(null), others, {
        humans, weak, role: 'notMain', age: '25', owner: 'cpu', limit: 999,
      });
      assert.ok(narrowed.total <= total, '絞り込んだのに候補が増えた');
      assert.ok(
        narrowed.rows.every((c) => c.role !== 'main' && c.player.age <= 25 && !c.human),
        `${slot}の絞り込みが効いていない`,
      );
    }
    assert.ok(checked > 20, `出し渋りを確かめた候補が少ない: ${checked}`);
    // 立場は名簿の全員に付く（登録を外れた選手も「余り」）
    const roles = rosterRoles(teams[mine]);
    assert.equal(roles.size, new Set(teams[mine].map((p) => p.id)).size, '立場の付かない選手が居る');
  }

  // ③' まとめて出すときは、まとめて空く穴で値段を付ける（監査 2026-11-13）。
  //    1人ずつ「ほかは残る」として測ると、レギュラー2人をまとめてもらっても
  //    小さな穴2つにしかならなかった
  {
    const team = names[0];
    const players = teams[team];
    const tops = rosterTops(players);
    const pair = [tops.left.holder, tops.right.holder].filter(Boolean);
    assert.equal(pair.length, 2, '前提: 左翼・右翼の一番手が居る');
    const together = needFactors(players, pair);
    for (const p of pair)
      assert.ok(
        together.get(p.id) >= needFactor(players, p) - 1e-9,
        `まとめて出すほうが安い: ${together.get(p.id)} < ${needFactor(players, p)}`,
      );
    assert.ok(
      Math.max(...together.values()) <= 1 + NEED_LIMIT + 1e-9,
      '上乗せが上限を超えた',
    );
    // 外野を全員まとめて出すと、1人ずつ足すより確かに高い（控えで埋まらない）
    const outfield = players.filter((p) => ['left', 'center', 'right'].includes(p.position));
    const sumAlone = outfield.reduce((a, p) => a + judge.valueOf(p, team), 0);
    const sumTogether = judge.setValuesOf(outfield, team).reduce((a, v) => a + v, 0);
    assert.ok(
      sumTogether > sumAlone,
      `外野をまとめて出しても値段が上がらない: ${sumTogether} / ${sumAlone}`,
    );
    // 1人なら前と同じ値段。画面の式（`setTradeValues` に事情を抜いた値段）とも同じ
    for (const p of pair)
      assert.equal(judge.setValuesOf([p], team)[0], judge.valueOf(p, team));
    assert.deepEqual(
      setTradeValues(players, outfield, (p) => judge.valueOf(p)),
      judge.setValuesOf(outfield, team),
      '画面の見込みとサーバーの値段がずれた',
    );
    // 判断も、まとめた値段（`lossOf`）で見る
    const decideSet = (lossOf) =>
      cpuTradeDecision({
        valueOf: (p) => judge.valueOf(p),
        valueOfOwn: (p) => judge.valueOf(p, team),
        lossOf,
        fromPlayers: teams[names[1]],
        toPlayers: players,
        offerIds: [],
        wantIds: outfield.map((p) => p.id),
      });
    const without = decideSet(null);
    const withSet = decideSet((list) => judge.setValuesOf(list, team));
    assert.ok(withSet.loss > without.loss, 'まとめた値段が判断に使われていない');
  }

  // ⑤ 値段が釣り合っても、提案した側ばかり強くなる交換は断る（いしだ 2026-11-14
  //    「2年目に人の球団が勝ちすぎる」）。値段は1人ずつの合計なので、弱い2人で
  //    強い1人を取る交換が通り、人が得な交換を選び続けると2年目の勝率が平均 .69 になった
  //    （`human-trade-probe.mjs`）。線を当てると .54（トレードしないときは .53）。
  {
    const mineName = l.members[0].teamName;
    const mine = teams[mineName];
    const base = squadStrength(mine);
    // 抜けても痛くない（落差の小さい）12人から2人の組を作る
    const cheap = mine
      .map((p) => ({ p, drop: base - squadStrength(mine.filter((q) => q.id !== p.id)) }))
      .sort((a, b) => a.drop - b.drop || a.p.id - b.p.id)
      .slice(0, 12)
      .map((x) => x.p);
    const pairs = [];
    for (let i = 0; i < cheap.length; i += 1)
      for (let j = i + 1; j < cheap.length; j += 1) pairs.push([cheap[i], cheap[j]]);
    let blocked = null;
    let fair = null;
    for (const to of names) {
      if (to === mineName || (blocked && fair)) continue;
      const theirs = teams[to];
      const factor = tradeFactorFor(l, to);
      const decide = (offer, want, gap) =>
        cpuTradeDecision({
          valueOf: (p) => judge.valueOf(p) * factor(p),
          valueOfOwn: (p) => judge.valueOf(p, to) * factor(p),
          lossOf: (ps) => judge.setValuesOf(ps, to).map((v, i) => v * factor(ps[i])),
          fromPlayers: mine,
          toPlayers: theirs,
          offerIds: offer.map((p) => p.id),
          wantIds: [want.id],
          strengthGap: gap
            ? (give, get) => tradeStrengthGap(mine, theirs, give, get)
            : null,
        });
      for (const want of theirs) {
        for (const offer of [...mine.map((p) => [p]), ...pairs]) {
          if (blocked && fair) break;
          if (rosterShortfall(rostersAfterTrade(mine, theirs, offer.map((p) => p.id), [want.id]).to).length)
            continue;
          if (decide(offer, want, false).action !== 'accept') continue;
          const gap = tradeStrengthGap(mine, theirs, offer.map((p) => p.id), [want.id]);
          if (!blocked && gap > STRENGTH_GAP_LIMIT) blocked = { offer, want, to, gap, decide };
          if (!fair && gap <= STRENGTH_GAP_LIMIT && gap > -STRENGTH_GAP_LIMIT)
            fair = { offer, want, to, gap, decide };
        }
      }
    }
    assert.ok(blocked, '前提: 値段だけなら受ける、戦力の開く交換がある');
    const no = blocked.decide(blocked.offer, blocked.want, true);
    assert.equal(no.action, 'reject', `戦力が ${blocked.gap.toFixed(1)} 点開く交換を受けた`);
    assert.equal(no.reason, 'lopsided', '断った理由が戦力の開きになっていない');
    // 両方の穴が埋まる交換までは止めない（トレードが死なない）
    assert.ok(fair, '前提: 戦力の開かない交換もある');
    assert.equal(
      fair.decide(fair.offer, fair.want, true).action,
      'accept',
      '戦力の開かない交換まで断った',
    );
    // ⚠ 逆提案の顔ぶれが開きすぎて断るときは、理由を「戦力の開き」にしない。出した形は
    //    開いていないので「そちらの戦力ばかり上がる」は誤り（監査 2026-11-14）
    {
      const ask = [...teams[fair.to]]
        .filter((p) => rosterGroup(p.position) === rosterGroup(fair.want.position))
        .sort((x, y) => judge.valueOf(y, fair.to) - judge.valueOf(x, fair.to))[0];
      const factor = tradeFactorFor(l, fair.to);
      const counterOnly = cpuTradeDecision({
        // 値段は1未満に切り上がる（`Math.max(1, …)`）ので、出す側を10にして控えを払えるようにする
        valueOf: () => 10,
        valueOfOwn: (p) => (p.id === ask.id ? 1000 : 1) * factor(p),
        fromPlayers: mine,
        toPlayers: teams[fair.to],
        offerIds: [fair.offer[0].id],
        wantIds: [ask.id],
        // 出した形は開いていない、組み直した形だけが開く
        strengthGap: (give, get) => (get.length === 1 && get[0] === ask.id ? 0 : 99),
      });
      assert.equal(counterOnly.action, 'reject', '前提: 組み直した形が開くので断る');
      assert.equal(counterOnly.reason, undefined, '開いていない提案に「戦力ばかり上がる」理由を付けた');
    }
    // 画面の式（`tradeStrengthGap`）は、サーバーの交換後の名簿（`rostersAfterTrade`）で測った差と同じ
    const after = rostersAfterTrade(
      mine,
      teams[blocked.to],
      blocked.offer.map((p) => p.id),
      [blocked.want.id],
    );
    assert.ok(
      Math.abs(
        squadStrength(after.from) - squadStrength(mine) -
          (squadStrength(after.to) - squadStrength(teams[blocked.to])) -
          blocked.gap,
      ) < 1e-9,
      '画面とサーバーで戦力の差の測り方がずれた',
    );
  }

  // ④ 同じ名簿なら同じ値段（乱数を使っていない）
  {
    const again = createTradeJudge(teams);
    const p = rows[0].player;
    assert.equal(
      again.valueOf(p, rows[0].team),
      judge.valueOf(p, rows[0].team),
      '同じ名簿で値段が変わった',
    );
  }
}

// ============================================================
// 【活躍の場】いしだ 2026-11-24「トレードは戦力の充実はもちろんですが、選手に活躍の場を
// 与える場にすべきです。もっとも得点が高いのは、余剰戦力が相手チームでレギュラーに
// なれる場合です」。受け取る側で持ち場の一番になれる選手は値段が上がる。
// ============================================================
{
  const fit = 90;
  const mk = (id, v) => ({
    id, name: `場${id}`, position: 'shortstop', isActive: true,
    batting: { meet: v, power: v, eye: v, steal: 30, bunt: 30, bats: 'right' },
    physical: { speed: v, arm: v, build: 'medium' },
    fielding: { defense: v },
    positionFitness: { catcher: 20, first: fit, second: fit, short: fit, third: fit, left: fit, center: fit, right: fit },
  });
  // ⚠ **持ち場を埋めた名簿で測ること**。3人だけの名簿は8つの持ち場のうち5つが空いていて、
  //    どんな選手でも「持ち場の一番」になってしまう（実測で控え級でも 0.98）。
  //    空きがある球団なら控え級でも上乗せが付くのは**狙いどおり**（出番のある球団に行く）で、
  //    ここで見たいのは「埋まっている球団に押し込んでも上乗せが付かない」ほう
  const weak = Array.from({ length: 10 }, (_, i) => mk(i + 1, 30));
  const strong = Array.from({ length: 10 }, (_, i) => mk(i + 1, 80));
  const star = mk(99, 80);
  const scrub = mk(98, 20);
  // ⚠ 測っているのは「**持ち場の一番になって、どれだけ新しい力になるか**」。
  //    弱い球団（30）に強い選手（80）が入ると 50/80 = 0.625。満額(1)は持ち場が空のときだけ。
  //    この形だと「持ち場を取る」と「ちゃんと上積みになる」の両方が要るので、
  //    控え級を押し込むだけでは上乗せが付かない
  assert.ok(playingTimeShare(weak, star) > 0.5, `強い選手が持ち場の一番にならない（${playingTimeShare(weak, star)}）`);
  // 同じ選手でも、すでに強い球団なら上乗せは小さい（出番が無い）
  assert.ok(
    playingTimeShare(strong, star) < playingTimeShare(weak, star) / 2,
    '強い球団でも上乗せが変わらない（出番を見ていない）',
  );
  // ⚠ **弱い選手を押し込んでも上乗せは小さい**（上乗せはその選手自身の力に比例する）。
  //    ここが崩れると「足りない持ち場へ安い選手を放り込んで値段を満たす」抜け道になる
  assert.ok(playingTimeShare(strong, scrub) < 0.1, `控え止まりに上乗せが付く（${playingTimeShare(strong, scrub)}）`);
  assert.equal(playingTimeFactor(strong, scrub), 1, '控え止まりで倍率が1でない');
  // 持ち場が空なら満額
  assert.ok(
    Math.abs(playingTimeFactor([], star) - (1 + PLAYING_TIME_BONUS)) < 0.05,
    `空いた持ち場で倍率が満額にならない（${playingTimeFactor([], star)}）`,
  );
  assert.ok(PLAYING_TIME_BONUS > 0, '活躍の場の上乗せが切れている');
  assert.ok(playingTimeShare([], star) > 0.9, '空の名簿で一番にならない');
  assert.equal(playingTimeShare(weak, { id: 0, name: '守れない' }), 0, '守れない選手に上乗せが付く');

  // ⚠ **同じ持ち場に何人か出しても、上乗せは本当の上積みぶんだけ**（監査 2026-11-24）。
  //    1人ずつ元の名簿と比べると、2人とも「一番になれる」と数えて二重に付いた
  {
    const a = mk(201, 80);
    const b = mk(202, 80);
    const shares = playingTimeShares(weak, [a, b]);
    const credited = shares[0] * bestSlot(a).strength + shares[1] * bestSlot(b).strength;
    const real = squadStrength([...weak, a, b]) - squadStrength(weak);
    assert.ok(
      Math.abs(credited - real) < 1e-6,
      `同じ持ち場の2人に上乗せが二重に付く（上乗せの元 ${credited} / 本当の上積み ${real}）`,
    );
    // 1人だけなら今までと同じ
    assert.equal(playingTimeShares(weak, [a])[0], playingTimeShare(weak, a), '1人のときの度合いが変わった');
    // 渡す並びで答えが変わらない（画面とサーバーで並びが違ってもよい）
    assert.deepEqual(
      playingTimeShares(weak, [b, a]).reverse(),
      playingTimeShares(weak, [a, b]),
      '渡す並びで出番の度合いが変わる',
    );
    const values = givingTradeValues(weak, [a, b], () => 100);
    assert.ok(
      values.reduce((x, y) => x + y, 0) < 200 * (1 + PLAYING_TIME_BONUS) - 1,
      `2人とも満額近い上乗せになる（${values}）`,
    );
  }

  // ⚠ **CPUが出した逆提案は、受けるときの測り直しでも通る**（監査 2026-11-24）。
  //    出番の上乗せは「CPUが出す選手を抜いた名簿」で測るので、頼まれた選手（遊撃の主力）を
  //    抜いた名簿で組んだ予算のまま安い控えを返すと、受けたときには主力が残っていて
  //    上乗せが消え、CPU自身が断っていた
  {
    const F = (id, pos, v) => ({
      id, position: pos, isActive: true,
      batting: { meet: v, power: v, eye: v }, physical: { speed: v, arm: v }, fielding: { defense: v },
      positionFitness: { [pos === 'shortstop' ? 'short' : pos]: 100 }, subPositions: [],
    });
    let n = 300;
    const cpuRoster = ['catcher', 'catcher', 'first', 'second', 'third', 'left', 'center', 'right'].map((p) => F(n++, p, 60));
    const Y = F(n++, 'shortstop', 60);
    const Z = F(n++, 'shortstop', 40);
    cpuRoster.push(Y, Z);
    const X = F(n++, 'shortstop', 62);
    const base = (p) => (p.id === X.id ? 100 : p.id === Y.id ? 140 : p.id === Z.id ? 110 : 50);
    const decideFor = (want) =>
      cpuTradeDecision({
        valueOf: base,
        giveValuesOf: (players, ids) =>
          givingTradeValues(cpuRoster.filter((p) => !ids.includes(p.id)), players, base),
        fromPlayers: [X],
        toPlayers: cpuRoster,
        offerIds: [X.id],
        wantIds: want,
      });
    const first = decideFor([Y.id]);
    if (first.action === 'counter')
      assert.equal(decideFor(first.want).action, 'accept', 'CPUが自分で出した逆提案を、受けるときに断る');
    // 頼んだ遊撃の主力では足りず、控えの遊撃を出すと上乗せが消えて足りない＝逆提案にしない
    assert.equal(first.action, 'reject', `受けない逆提案を返した（${JSON.stringify(first)}）`);
  }
}

// --- 両方の戦力が上がる交換は、持ち場が違っても受ける（要望 #12 案A・C） ----------
// ⚠ 以前は CPU が出す選手の穴を「抜けた穴」だけで満額（+20%）取り、もらう選手が別の穴を埋める分は
//    出番の上乗せでしか数えなかったので、持ち場の違う交換（遊撃手を出して投手をもらう）は正味で
//    戦力が上がっても値段で断っていた（両方上がる1対1で 61.8%）。穴は交換の後の名簿で測る
{
  const r = winWinTrades();
  const rate = r.winwinAccepted / r.winwin;
  assert.ok(r.winwin > 100, `前提: 両方の戦力が上がる1対1が少ない（${r.winwin}件）`);
  assert.ok(rate >= 0.7, `両方の戦力が上がる1対1をCPUが受ける割合が ${(rate * 100).toFixed(1)}%（70%以上のはず）`);
  // CPUの戦力が下がる交換まで広く受けるようにはしない（戦力の開きの線・受ける線は変えていない）
  // 案B: あと少しの交換は、もらう選手はそのままで控えを1人足してもらう逆提案。足せば受ける
  assert.ok(r.added > 0, '控えを1人足してもらう逆提案が1件も出ない');
  assert.deepEqual(r.addedBroken, [], '足してもらう逆提案が、足した形で受けない／もらう選手が変わっている');
  assert.ok(r.cpuLosesAccepted / r.cpuLoses < 0.1, `CPUの戦力が下がる交換を ${r.cpuLosesAccepted}/${r.cpuLoses} 受ける`);
  // 案B で足してもらう控えに、人が実際に起用している選手（打順・先発ローテ・抑え）を入れない（監査 2026-11-29）。
  // 推定（`rosterRoles`）では控えでも、人が打順に入れた野手・ローテに入れた投手は足す候補にしない
  {
    const team = { players: Object.values(TEAMS_DATA)[0].players };
    const pool = counterAddPool(team);
    const [bat, arm, close] = [
      pool.find((p) => p.position !== 'pitcher'),
      pool.find((p) => p.position === 'pitcher'),
      pool.filter((p) => p.position === 'pitcher')[1],
    ];
    assert.ok(bat && arm && close, '前提: 推定で控えの野手・投手が居ない');
    const used = {
      ...team,
      lineupSettings: { battingOrder: [{ playerId: bat.id, battingOrder: 1, position: bat.position }] },
      pitchingRotation: { starters: [arm.id], closer: close.id },
    };
    const ids = new Set(counterAddPool(used).map((p) => p.id));
    for (const p of [bat, arm, close]) assert.ok(!ids.has(p.id), `実際に起用している選手（${p.id}）を足してもらう候補に入れた`);
    assert.equal(ids.size, pool.length - 3, '実際の起用に居ない控えまで候補から外れた');
  }
  // 入ってくる選手が無ければ、穴の測り方は前と同じ
  const roster = Object.values(TEAMS_DATA)[0].players;
  const two = roster.slice(0, 2);
  assert.deepEqual([...needFactors(roster, two, [])], [...needFactors(roster, two)], '入ってくる選手が無いのに穴が変わる');
  // 内訳（案C）: 足りないときだけ文が出て、足りる分は0以下
  const enough = tradeShortfall({ gain: 110, loss: 100, gainBase: 100, lossBase: 100 });
  assert.ok(enough.short < 0 && shortfallText(enough) === '', '足りているのに内訳の文が出る');
  const lacking = tradeShortfall({ gain: 100 * 1.1, loss: 100 * 1.2, gainBase: 100, lossBase: 100 });
  assert.equal(
    shortfallText(lacking),
    '値段があと15%足りません（相手に空く穴 +20%、そちらの選手が相手で出番を得る分 +10%）',
    '内訳の文が違う',
  );
}

console.log(
  '■ トレード: OK（提案→受ける／逆提案は1回だけ→受ける／断ると消える・手番を持つ側だけ返事できる・両球団の名簿を守る・打順を組み直す・CPU球団はその場で受ける/逆提案/断る・逆提案は同じ持ち場から・弱い選手で強い選手は取れない・成績と球団の事情が値段に効く・相手でレギュラーになれる選手は値段が上がる・提案した側ばかり強くなる交換は断る・両方の戦力が上がる交換は持ち場が違っても7割以上受ける・足りない値段の内訳）',
);
