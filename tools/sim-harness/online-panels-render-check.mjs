// リーグ便り・順位表を、サーバー描画（renderToString）で実際に描いてみる検査。
//
// ⚠ **画面の部品は node から直接読めない**（JSX）。そのため、ここでは esbuild
//    （vite が使っているもの）で部品を1本にまとめてから読み込む。
// ⚠ 主目的は「**1年目の年度更新を越えても画面が落ちないこと**」。
//    年度更新で昇降格のお知らせ（`{ type: 'promotion', moves }`）が積まれるが、
//    リーグ便りが全件に `n.picks.length` を読んでいて TypeError で落ち、
//    PC・スマホとも「画面を表示できませんでした」だけになっていた。
//    ブラウザの検査は1年目の終わりまで進めないので、ここで部品を直接描く。
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { delegationSettles, staffModesDoneText } from '../../src/online/notices.js';
import { PYRAMID_LEAGUES } from '../../src/online/pyramidLeague.js';
import { FORM_PITCH_SYNERGY } from '../../src/utils/constants.js';
import { FORM_PITCH_AFFINITY } from '../../src/season/campTraining.js';

const here = dirname(fileURLToPath(import.meta.url));
const entry = `
import React from 'react';
import { renderToString } from 'react-dom/server';
import {
  Notices,
  Standings,
  Results,
  formatDeadline,
} from '../../src/online/LeaguePanels.jsx';
import { formatTurn, turnLabel, turnOfDate } from '../../src/online/shared.js';
import { nextAdvanceText } from '../../src/online/api.js';
import DesktopTactics from '../../src/online/DesktopTactics.jsx';
import PackSelect from '../../src/online/PackSelect.jsx';
import CampPlanner, { CompletedCamp, subTargetChoices } from '../../src/online/CampPlanner.jsx';
import { setTeamLabels } from '../../src/online/gameText.js';
import TryoutPlanner from '../../src/online/TryoutPlanner.jsx';
import YearSummary from '../../src/online/YearSummary.jsx';
import ProDraftResult from '../../src/online/ProDraftResult.jsx';
import PlayerDetailBody from '../../src/online/PlayerDetailBody.jsx';
import { LeagueTopics } from '../../src/online/Chronicle.jsx';
import { AbilityGrade } from '../../src/online/PlayerPerformance.jsx';
import { Homeruns } from '../../src/online/LeagueBoard.jsx';
import LeagueHistory from '../../src/online/LeagueHistory.jsx';
import { StarterPicksPage, ExhibitionPage, ExhibitionBox } from '../../src/online/SocialPages.jsx';
export {
  StarterPicksPage,
  ExhibitionPage,
  ExhibitionBox,
  TryoutPlanner,
  LeagueTopics,
  React,
  renderToString,
  Notices,
  Standings,
  Results,
  DesktopTactics,
  formatDeadline,
  formatTurn,
  turnLabel,
  turnOfDate,
  nextAdvanceText,
  setTeamLabels,
  PackSelect,
  CompletedCamp,
  CampPlanner,
  subTargetChoices,
  AbilityGrade,
  Homeruns,
  YearSummary,
  ProDraftResult,
  PlayerDetailBody,
  LeagueHistory,
};
`;
const result = await build({
  stdin: { contents: entry, resolveDir: here, loader: 'jsx' },
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  jsx: 'automatic',
  loader: { '.js': 'jsx', '.css': 'empty' },
  logLevel: 'error',
  // react-dom/server が node の組み込み（stream など）を require するので通す
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
});
const dir = await mkdtemp(join(tmpdir(), 'pennant-panels-'));
try {
  const file = join(dir, 'panels.mjs');
  await writeFile(file, result.outputFiles[0].text);
  const {
    React,
    renderToString,
    Notices,
    Standings,
    formatDeadline,
    setTeamLabels,
    PackSelect,
    CompletedCamp,
    YearSummary,
    ProDraftResult,
    PlayerDetailBody,
    CampPlanner,
    subTargetChoices,
    DesktopTactics,
    Results,
    formatTurn,
    turnLabel,
    turnOfDate,
    nextAdvanceText,
    TryoutPlanner,
    LeagueTopics,
    AbilityGrade,
    Homeruns,
    StarterPicksPage,
    ExhibitionPage,
    ExhibitionBox,
    LeagueHistory,
  } = await import(pathToFileURL(file).href);
  const h = React.createElement;
  // React が文字の継ぎ目に入れる印（<!-- -->）を外して、見える文面で比べる
  const render = (element) => renderToString(element).replaceAll('<!-- -->', '');

  const completed = render(h(CompletedCamp, { view: {
    phase: null,
    roster: [{ id: 1, name: '練習した選手', position: 'short' }],
    lastCamp: {
      year: 2,
      rounds: 4,
      gains: { 1: { 'positionFitness.short': 8, 'personality.mental': 1 } },
      events: { 1: ['新球種を習得'] },
      last: { round: 4, gains: { 1: { 'personality.mental': 1 } }, events: {} },
    },
  } }));
  assert.match(completed, /2年目のキャンプ結果/, '手続き終了後の成果を表示できない');
  // ⚠ **年が替わったら出さない**（年度更新のあとは「その年のまとめ」だけ。いしだ 2026-11-18）
  assert.equal(
    render(h(CompletedCamp, { view: {
      phase: null, year: 3,
      roster: [{ id: 1, name: '練習した選手', position: 'short' }],
      lastCamp: { year: 2, rounds: 4, gains: {}, events: {}, last: { round: 4, gains: {}, events: {} } },
    } })),
    '',
    '年が替わったのに前の年のキャンプの結果が出ている',
  );
  // ⚠ 先方指摘「キャンプ結果の表示をキャンプ直後に」「各選手1行にし、チームメイトと比べられるように」。
  //    ホームにはその年のキャンプ結果を出し（閉じるまで）、成果は1人1行の表（項目ごとの列）
  {
    const camp = {
      year: 2,
      rounds: 1,
      gains: { 1: { 'batting.meet': 2 }, 2: { 'pitching.control': 3, 'batting.meet': -1 } },
      events: {},
      byRound: [{ round: 1, gains: { 1: { 'batting.meet': 2 }, 2: { 'pitching.control': 3, 'batting.meet': -1 } } }],
    };
    const roster = [
      { id: 1, name: '野手の甲', position: 'short' },
      { id: 2, name: '投手の乙', position: 'pitcher' },
    ];
    const home = render(h(CompletedCamp, { view: { year: 2, teamName: 't', roster, lastCamp: camp }, onHome: true }));
    assert.match(home, /閉じる/, 'ホームのキャンプ結果に「閉じる」が無い');
    // ⚠ ホームはまとめの1行と「表を開く」だけ（1画面に収める）。表は手続きの下と同じもの
    assert.match(home, /人が伸びました/, 'ホームのキャンプ結果にまとめが無い');
    assert.match(home, /選手ごとの表を開く/, 'ホームのキャンプ結果に表を開くボタンが無い');
    const full = render(h(CompletedCamp, { view: { year: 2, teamName: 't', roster, lastCamp: camp } }));
    assert.equal((full.match(/<tr>/g) || []).length, 3, `成果の表が1人1行になっていない: ${full}`);
    assert.match(full, /ミート/, '項目の列（ミート）が無い');
    assert.match(full, /制球/, '項目の列（制球）が無い');
    // ⚠ シーズン中の「現在の手続き」では**畳んでおく**（P2 2026-11-25）。まとめの1行と
    //    「選手ごとの伸びを開く」だけで、20列の表は出さない（開くと選手ごとに伸びた項目だけ1行）
    const season = render(h(CompletedCamp, { view: { year: 2, teamName: 't', roster, lastCamp: camp, stage: { key: 'season' } } }));
    assert.match(season, /人が伸びました/, 'シーズン中のキャンプ結果にまとめが無い');
    assert.match(season, /選手ごとの伸びを開く/, 'シーズン中のキャンプ結果に開くボタンが無い');
    assert.doesNotMatch(season, /<table/, 'シーズン中のキャンプ結果が畳まれていない');
    const nextYear = render(h(CompletedCamp, { view: { year: 3, teamName: 't', roster, lastCamp: camp }, onHome: true }));
    assert.equal(nextYear, '', '年が替わってもホームに前の年のキャンプ結果が出る');
  }

  // ⚠ 指導者の案・締め切りの標準案の方針は `{ mode: 'recommended' }` だけで、方向と段階を
  //    持たない。そこから「全員同じ方針」に切り替えた状態（方向・段階の無い mode: 'team'）で、
  //    説明が「undefined／undefined」になり、方針のボタンがどれも選ばれていなかった
  const campPlanner = render(h(CampPlanner, {
    view: {
      phase: { id: 'camp-check', kind: 'camp', camp: { rounds: 0, total: 4, plan: { policy: { mode: 'team' } } } },
      roster: [
        { id: 1, name: '野手の選手', position: 'short' },
        { id: 2, name: '投手の選手', position: 'pitcher' },
      ],
    },
    busy: false,
    run: () => {},
    command: () => {},
  }));
  assert.doesNotMatch(campPlanner, /undefined/, 'キャンプの方針の説明に undefined が出る');
  assert.match(campPlanner, /aria-pressed="true"[^>]*>[^<]*全体を伸ばす/, '方向の無い方針で育成方針のボタンがどれも選ばれていない');
  // 「おすすめ」（選手ごと）のときに「いまは『全体を伸ばす×技術』です」と出さない
  const recommendedCamp = render(h(CampPlanner, {
    view: {
      phase: { id: 'camp-check-rec', kind: 'camp', camp: { rounds: 0, total: 4, suggested: { policy: { mode: 'recommended' } } } },
      roster: [{ id: 1, name: '野手の選手', position: 'short' }],
    },
    busy: false,
    run: () => {},
    command: () => {},
  }));
  assert.doesNotMatch(recommendedCamp, /いまは「全体を伸ばす×技術」です/, '選手ごとの決め方なのに全員同じ方針の説明が出る');

  // ⚠ 球団史・リーグの話題の年は「N年目」。「2年」だと西暦や在籍年数に読める。
  //    節目は月日だけでなく年も出す（何年目の話か分からなかった）
  const topics = render(
    h(LeagueTopics, {
      view: {
        races: [],
        chronicle: {
          milestones: [{ year: 2, month: 5, day: 3, name: '節目の選手', team: 'x', kind: 'career', label: '通算100安打' }],
          world: [{ year: 2, kind: 'koshien', champion: '優勝校', runnerUp: '準優勝校' }],
        },
      },
    }),
  );
  assert.match(topics, /2年目 5月3日 節目の選手/, '節目に年が出ない');
  assert.match(topics, /2年目 夏の甲子園/, '裏の大会の年が「N年目」でない');
  assert.match(completed, /遊撃適性\+8/, '通算の守備適性が成果に出ない');
  assert.match(completed, /精神\+1/, '通算の精神が成果に出ない');
  assert.match(completed, /新球種を習得/, '通算の出来事が成果に出ない');
  assert.equal(render(h(CompletedCamp, { view: { roster: [] } })), '', '記録の無い過去キャンプを表示した');

  // --- その年のまとめ（年度更新〜開幕の間だけ。`YearSummary.jsx`）-----------
  // ⚠ いしだ 2026-11-18「キャンプの結果やオフの成長は要りません。その年の順位、
  //    入退団の選手、主なトピックに止めて下さい」
  {
    const summary = {
      year: 2,
      league: '2部',
      rank: 1,
      record: { wins: 70, losses: 50, draws: 0 },
      standings: [
        { rank: 1, team: '三陸', label: '三陸アトラス', wins: 70, losses: 50, draws: 0, mine: true },
        { rank: 2, team: '庄内', label: '庄内ミラージュ', wins: 60, losses: 60, draws: 0 },
      ],
      champion: '三陸アトラス',
      move: { to: '1部', up: true },
      joined: [{ side: 'in', how: '入団', name: '新人一郎', position: 'pitcher', other: null, year: 2 }],
      left: [{ side: 'out', how: 'プロ入り', name: 'プロ八郎', position: 'center', other: '中日', year: 2 }],
      topics: ['プレーオフ優勝', '1部へ昇格'],
    };
    // ⚠ 年度更新のあとは**1月1日**から（`advanceToNextYear` が日付を戻す）。開幕は4月
    const view = { year: 3, currentDate: { year: 2027, month: 1, day: 1 }, yearSummary: summary };
    const html = render(h(YearSummary, { view }));
    for (const text of ['2年目のまとめ', '順位', '入退団', '主なトピック', '三陸アトラス', '新人一郎', 'プロ八郎', 'プレーオフ優勝'])
      assert.ok(html.includes(text), `まとめに「${text}」が出ない`);
    // ⚠ 自球団の行に印（どこに居たかが一目で分かるように）
    assert.match(html, /data-mine="true"/, '順位に自球団の印が無い');
    // ⚠ **キャンプの結果・オフの成長は出さない**
    assert.ok(!/伸び|衰え|クール/.test(html), `まとめに成長・キャンプの話が出ている: ${html.slice(0, 200)}`);
    // 出すのは年度更新から**開幕した月の終わり**まで（監査 2026-11-20 Q1。キャンプの約27時間
    // だけだと、日曜に開かなかった人は一度も見られなかった）
    assert.ok(
      render(h(YearSummary, { view: { ...view, currentDate: { year: 2027, month: 4, day: 20 } } })).includes('2年目のまとめ'),
      '開幕した月にまとめが出ない（キャンプで見逃した人が見られない）',
    );
    assert.equal(
      render(h(YearSummary, { view: { ...view, currentDate: { year: 2027, month: 5, day: 1 } } })),
      '',
      'シーズン中もまとめが出ている',
    );
    // ⚠ 次の年の11月（ストーブリーグ）に、去年のまとめが戻ってこないこと
    assert.equal(
      render(h(YearSummary, { view: { ...view, currentDate: { year: 2027, month: 11, day: 20 } } })),
      '',
      '次のストーブリーグで去年のまとめが出ている',
    );
    // 終わった年のものだけ（古い年のまとめは球団史で見る）
    assert.equal(
      render(h(YearSummary, { view: { ...view, year: 5 } })),
      '',
      '古い年のまとめが出ている',
    );
    assert.equal(render(h(YearSummary, { view: { year: 3 } })), '', 'まとめが無いのに枠だけ出ている');
  }

  // --- NPBドラフトの発表（指名から年度更新まで。`ProDraftResult.jsx`）---------
  // ⚠ いしだ 2026-11-19「指名の演出もほしいです。契約更改前、160ターンが終わった段階で、
  //    誰が指名されたかを表示しましょう」。中身は `view.chronicle.proDrafted` の今年の行
  {
    const view = {
      year: 3,
      teamName: '三陸',
      chronicle: {
        proDrafted: [
          // ⚠ `player` は指名した時点の能力の写し（`server/proDraft.mjs` の `draftSnapshot`）。
          //    これがある行は名前を押せる
          {
            year: 3, team: '三陸', name: '抜かれ太郎', position: 'pitcher', age: 19,
            npbTeam: '中日ドラゴンズ', round: 4, reason: '19歳の将来性',
            player: {
              id: 7, name: '抜かれ太郎', age: 19, position: 'pitcher', number: 18,
              batting: { meet: 30, power: 20, eye: 40, bats: 'right' },
              pitching: { velocity: 152, control: 60, stamina: 120, spinRate: 70, form: 'overhand', arsenal: [{ id: 1, type: 'straight', level: 100 }, { id: 2, type: 'slider', level: 60 }] },
              fielding: { defense: 50 },
              physical: { speed: 60, arm: 70, throws: 'right', bodyStamina: 70, recovery: 60, muscle: 55, dexterity: 60, build: 'medium' },
              personality: { discipline: 60, mental: 55 },
              positionFitness: { pitcher: 100, catcher: 10, first: 20, second: 20, third: 20, short: 20, left: 20, center: 20, right: 20 },
              growthPotential: 1.2,
            },
          },
          { year: 3, team: '庄内', name: '育成次郎', position: 'center', age: 20, npbTeam: '西武ライオンズ', round: 2, ikusei: true, reason: '能力を評価' },
          { year: 2, team: '三陸', name: '去年三郎', position: 'pitcher', age: 21, npbTeam: '阪神タイガース', round: 7, reason: '能力を評価' },
        ],
      },
    };
    const html = render(h(ProDraftResult, { view }));
    for (const text of ['3年目のNPBドラフト', '抜かれ太郎', '4位', '中日ドラゴンズ', '育成次郎', '育成2位', '19歳の将来性'])
      assert.ok(html.includes(text), `ドラフトの発表に「${text}」が出ない`);
    assert.ok(html.includes('2人がNPBへ'), `指名人数が出ない: ${html.slice(0, 200)}`);
    // ⚠ **去年の指名は混ぜない**（古い指名は球団史・記録の「リーグからプロへ」で見る）
    assert.ok(!html.includes('去年三郎'), '去年の指名が混ざっている');
    // ⚠ 自球団から抜かれた選手に印（いちばん知りたいこと）。ご褒美の案内も出す
    assert.match(html, /data-mine="true"/, '自球団の指名に印が無い');
    assert.ok(html.includes('プロ意識+5'), 'チームメイトのご褒美の案内が無い');
    // ⚠ 年度更新で `view.year` が進んだら消える
    assert.equal(render(h(ProDraftResult, { view: { ...view, year: 4 } })), '', '年が替わったのに去年の指名が出ている');
    // ⚠ ホーム（`whenEmpty` なし）では0人の年に何も出さない。契約更改の手続きでは出す
    assert.equal(render(h(ProDraftResult, { view: { year: 3, teamName: '三陸' } })), '', '指名が無いのに枠だけ出ている');
    const none = render(h(ProDraftResult, { view: { year: 3, teamName: '三陸' }, whenEmpty: true }));
    assert.ok(none.includes('指名された選手はいませんでした'), `0人の年の文が出ない: ${none.slice(0, 200)}`);
    // ⚠ **能力の写しがある行だけ名前を押せる**（いしだ 2026-11-20「選手名をクリックすると、
    //    その選手の詳細能力が見られるように」）。写しの無い行は名前のまま
    assert.match(html, /抜かれ太郎の選手情報を見る/, '能力の写しがあるのに名前を押せない');
    assert.ok(!/育成次郎の選手情報を見る/.test(html), '能力の写しが無いのに名前を押せる');
    // ⚠ 写しだけで**選手情報の中身が組めること**（成績が無くても落ちない）。
    //    小窓は押してから開くので、中身（`PlayerDetailBody`）をここで組んで確かめる
    {
      const snap = view.chronicle.proDrafted[0].player;
      const detail = render(h(PlayerDetailBody, { player: snap, shown: snap, periodLabel: '今季' }));
      // ⚠ 成績は無い（「—」）が、**能力は全部出る**こと
      // ⚠ 「成長係数」は「自然成長」に替えた（いしだ 2026-11-20「表示を自然成長の平均と
      //    合わせたい」）。写しにはサーバーの `naturalGrowth` が無いので、その行は出ない
      for (const text of ['球速', '152', 'スライダー', '守備適性'])
        assert.ok(detail.includes(text), `能力の写しから選手情報に「${text}」が出ない`);
      assert.ok(detail.length > 400, `選手情報の中身が薄い: ${detail.length}文字`);
    }
    // ⚠ 名前の付いた高校と並んでいる仮の「高校卒」は経歴に出さない（判断3より前に作ったリーグに
    //    残っていて「… ← 高校卒（高校） ← 〇〇高（高校）」と出ていた。2026-11-20 監査）。
    //    高校が仮の1つだけなら残す
    {
      const snap = view.chronicle.proDrafted[0].player;
      const careerOf = (careerHistory) =>
        render(h(PlayerDetailBody, { player: { ...snap, careerHistory }, shown: snap, periodLabel: '今季' })).match(
          /<p class="online-career">([\s\S]*?)<\/p>/,
        )?.[1] || '';
      const both = careerOf([
        { type: 'highschool', year: null, label: '札幌第一高' },
        { type: 'highschool', label: '高校卒' },
        { type: 'join', year: 1, label: '三陸' },
      ]);
      assert.ok(both.includes('札幌第一高') && !both.includes('高校卒'), `名前の付いた高校の横に仮の「高校卒」が出ている: ${both}`);
      const only = careerOf([{ type: 'highschool', label: '高校卒' }, { type: 'join', year: 1, label: '三陸' }]);
      assert.ok(only.includes('高校卒') && only.includes('三陸'), `高校が仮の1つだけのときに消している: ${only}`);
    }
  }

  // --- トライアウトの注意は文を句点で区切る（u1 低20） ----------------------
  // ⚠ 以前は行頭の全角空白で区切っていて、JSX がそれを落とすので
  //    「…4人未満ですこの位置は…」と文がつながって出ていた
  {
    const person = (id, position) => ({
      id,
      name: `選手${id}`,
      age: 20,
      position,
      batting: {},
      fielding: {},
      pitching: {},
    });
    const tryout = (roster, candidates, rankedIds) =>
      render(
        h(TryoutPlanner, {
          plan: { count: rankedIds.length, rankedIds },
          candidates,
          roster,
          maxCount: 5,
          busy: false,
          onChange: () => {},
          onReset: () => {},
        }),
      );
    // 野手8・投手1・捕手は候補から1人 → 決定はできるが、獲得後も投手が少ない（注意）
    const roster = [
      person(1, 'pitcher'),
      ...['first', 'second', 'third', 'short', 'left', 'center', 'right', 'first'].map(
        (pos, i) => person(10 + i, pos),
      ),
    ];
    const warned = tryout(roster, [person(100, 'catcher')], [100]);
    assert.match(
      warned,
      /獲得後も投手が5人未満です。人数が足りない位置は自動で埋められます。/,
      'トライアウトの注意が出ない',
    );
    // ⚠ **注意も獲得したあとの名簿で数える**（再監査 B3）。以前は獲得予定（捕手1人）だけを
    //    数えて、名簿に内野5人・外野3人いても「内野手が4人未満です」と出ていた
    assert.doesNotMatch(
      warned,
      /内野手が4人未満|外野手が3人未満/,
      'トライアウトの注意が獲得予定だけを数えている（名簿に足りている区分にも出る）',
    );
    // 3つ出るときは句点で区切る
    const thin = [
      person(1, 'pitcher'),
      ...['catcher', 'first', 'second', 'third', 'left', 'center'].map((pos, i) =>
        person(10 + i, pos),
      ),
    ];
    assert.match(
      tryout(thin, [person(100, 'catcher'), person(101, 'catcher')], [100, 101]),
      /獲得後も投手が5人未満です。獲得後も内野手が4人未満です。獲得後も外野手が3人未満です。人数が足りない位置は自動で埋められます。/,
      'トライアウトの注意の文が句点で区切られていない',
    );
    // 年末のふつうの名簿（投8・捕2・内4・外4）に、投3・内2を足す案では注意を出さない
    const yearEnd = [
      ...Array.from({ length: 8 }, (_, i) => person(200 + i, 'pitcher')),
      ...['catcher', 'catcher', 'first', 'second', 'third', 'short', 'left', 'center', 'right', 'left'].map(
        (pos, i) => person(220 + i, pos),
      ),
    ];
    const picks = [
      person(300, 'pitcher'),
      person(301, 'pitcher'),
      person(302, 'pitcher'),
      person(303, 'second'),
      person(304, 'short'),
    ];
    const usual = tryout(yearEnd, picks, picks.map((p) => p.id));
    assert.match(usual, /獲得後の名簿 投11\/11 捕2\/2 内6\/6 外4\/7/, '前提: 獲得後の名簿の内訳');
    assert.doesNotMatch(usual, /未満です/, 'ふつうの年末の案に「投手が5人未満です」などの注意が出る');
    // ⚠ 見出しの内訳は**獲得したあとの名簿**の人数で、目標（名簿全体）と比べる。
    //    以前は分子が獲得予定だけで「投0/11」と出て、あと11人取れるように読めた
    assert.match(
      warned,
      /獲得後の名簿 投1\/11 捕1\/2 内5\/6 外3\/7/,
      'トライアウトの内訳が獲得後の名簿の人数で出ていない',
    );
    // 名簿が空 → 交渉だけでは足りない（理由と、自動で補うこと・どうすればよいか）
    // ⚠ **「決定できません」とは書かない**。サーバーは足りない守備位置を補って決定を通すので、
    //    同じ画面の「獲得しません…補います」と食い違っていた（レビュー指摘）
    const blocked = tryout([], [person(100, 'catcher')], [100]);
    assert.match(
      blocked,
      /交渉した選手だけでは足りません: [^<]*（8人以上必要）[^<]*。足りない守備位置は自動で補います/,
      '足りない理由と次の文が句点で区切られていない',
    );
    assert.ok(!blocked.includes('決定できません'), '決定できるのに「決定できません」と出ている');
  }

  // --- 新球種の対象に「おすすめ」の印が付く ------------------------------
  // ⚠ **覚えやすさは球種の名前から分からない**（いしだ指摘: おすすめ球種が
  //    表示されない）。フォーム適性（`FORM_PITCH_AFFINITY`）と緩急の補完
  //    （`secondAffinity`）で成功率が変わるので、一人用のキャンプ画面と
  //    同じ印を添える（★フォーム適性 / ◆緩急適性）。
  {
    // アンダースローはシンカーに適性がある（`FORM_PITCH_AFFINITY.submarine`）
    const player = {
      id: 1,
      name: '検査投手',
      position: 'pitcher',
      pitching: {
        form: 'submarine',
        secondAffinity: 'curve',
        arsenal: [{ type: 'straight', level: 50 }],
      },
    };
    const labels = Object.fromEntries(subTargetChoices('newpitch', player));
    assert.ok(labels.sinker?.includes('★'), `フォーム適性の印が無い: ${labels.sinker}`);
    assert.ok(labels.curve?.includes('◆'), `緩急適性の印が無い: ${labels.curve}`);
    assert.ok(
      !labels.cutter?.includes('★') && !labels.cutter?.includes('◆'),
      `適性の無い球種に印が付いている: ${labels.cutter}`,
    );
    // ⚠ 印は**試合の表（`FORM_PITCH_SYNERGY`）と同じ**（以前のキャンプの表は
    //    アンダーの適性を changeup・twoSeam としていて、試合では×0.88に下がっていた）
    assert.ok(labels.curve?.includes('★'), `試合の表の適性球に印が無い: ${labels.curve}`);
    assert.ok(!labels.changeup?.includes('★'), `試合の表で適性外の球に★: ${labels.changeup}`);
    for (const [form, list] of Object.entries(FORM_PITCH_SYNERGY))
      assert.deepEqual(Object.keys(FORM_PITCH_AFFINITY[form] || {}), list,
        `キャンプの適性が試合の表と食い違う: ${form}`);
    // ⚠ 持っている球種は新球種の対象に出さない（選んでも1クール捨てる）
    const owned = {
      ...player,
      pitching: {
        ...player.pitching,
        arsenal: [
          { type: 'straight', level: 50 },
          { type: 'sinker', level: 40 },
        ],
      },
    };
    assert.ok(
      !subTargetChoices('newpitch', owned).some(([k]) => k === 'sinker'),
      '持っている球種を新球種の対象に出している',
    );
  }

  // --- 能力の色は低い値どうしでも見分けがつく --------------------------
  // ⚠ **段位Fの帯が広すぎる**。初期メンバーセット480人の表示値を数えると
  //    F 44.8% / E 19.3% / D 17.0% / C 11.8% / B 5.7% / A 1.3% / S 0.0% で、
  //    7色のうち1色に4割が入っていた。「3」と「39」が同じ灰色では見比べられない
  //    （いしだ指摘: 視認性を高めるため相応の色付けを）。
  // ⚠ S〜Eの色は**変えない**（一人用の `getRankColor` と同じ色を保つ）。
  {
    const toneOf = (value, props = {}) => {
      const html = render(h(AbilityGrade, { value, ...props }));
      return (html.match(/class="online-ability-grade ([^"]+)"/) || [])[1] || null;
    };
    const low = [5, 25, 35].map((v) => toneOf(v));
    assert.equal(
      new Set(low).size,
      3,
      `低い値（5/25/35）が同じ色になっている: ${JSON.stringify(low)}`,
    );
    // S〜E はこれまでどおり（一人用と同じ `text-*` の色）
    assert.equal(toneOf(45), 'text-blue-400', 'E（40〜49）の色が変わっている');
    assert.equal(toneOf(55), 'text-green-400', 'D（50〜59）の色が変わっている');
    assert.equal(toneOf(95), 'text-pink-400', 'S（90以上）の色が変わっている');
    // ⚠ 球速とスタミナは0〜100ではない。物差しを揃えてから色を決める
    assert.equal(
      toneOf(120, { velocity: true }),
      toneOf(12),
      '球速の色が0〜100の物差しに揃っていない',
    );
    assert.equal(
      toneOf(60, { stamina: true }),
      toneOf(30),
      'スタミナの色が0〜100の物差しに揃っていない',
    );
  }

  // --- ホームの「リーグの話題」は件数に上限がある ----------------------
  // ⚠ ホームは1画面（1000px）に収める決まりで、右の列は順位表とこのカードだけ。
  //    ここが件数ぶん伸びると順位表ごと画面から出る
  //    （実測: 話題1件で898px、3件で1046px）。続きは「リーグ史」で読める。
  // ⚠ ブラウザの検査（`online-lineup-board-ui-check` の「ホームが縦に長い」）でも
  //    捕まえるが、そちらは落ちても原因が分からない。ここで件数を直に見る
  {
    const many = (n, make) => Array.from({ length: n }, (_, i) => make(i));
    const topics = render(
      h(LeagueTopics, {
        view: {
          teamName: '宮崎アトラス',
          races: many(6, (i) => ({
            kind: 'first',
            team: '宮崎アトラス',
            rival: '新潟ブルズ',
            leagueName: '1部',
            magic: 10 + i,
            left: 5,
          })),
          chronicle: {
            milestones: many(6, (i) => ({
              year: 2,
              team: '宮崎アトラス',
              name: `選手${i}`,
              kind: 'homerun',
              value: 100 + i,
            })),
            world: many(6, (i) => ({
              year: 2,
              kind: 'koshien',
              champion: `高校${i}`,
              championPref: '東京',
              runnerUp: '準優勝校',
            })),
          },
        },
      }),
    );
    const articles = (topics.match(/<article/g) || []).length;
    assert.ok(
      articles > 0,
      'リーグの話題が1件も出ていない（上限で全部落としている）',
    );
    // ⚠ 3つの区分（マジック・節目・球界の外）に6件ずつ＝18件渡している。
    //    上限が効いていれば区分ごとに2件まで＝6件に収まる
    assert.ok(
      articles <= 6,
      `リーグの話題の件数に上限が無い: ${articles}件（18件渡した）`,
    );
    assert.match(topics, /リーグ史/, '続きの案内が出ていない');
  }

  setTeamLabels({
    宮崎アトラス: { label: '湘南サンズ', short: '湘南サ' },
    新潟ブルズ: { label: '新潟ブルズ', short: 'NB' },
  });

  // --- 昇降格のお知らせで落ちないこと ---------------------------------
  const view = {
    notices: [
      {
        type: 'promotion',
        year: 1,
        moves: [
          { teamId: '宮崎アトラス', from: 'B', to: 'A' },
          { teamId: '新潟ブルズ', from: 'A', to: 'B' },
        ],
      },
      {
        type: 'draft',
        year: 1,
        picks: [{ name: '指名選手', team: '宮崎アトラス', npbTeam: '東京', round: 1 }],
      },
    ],
    history: [],
  };
  let html = '';
  assert.doesNotThrow(() => {
    html = render(h(Notices, { view }));
  }, '昇降格のお知らせがあるとリーグ便りが落ちる');
  assert.match(html, /昇格・降格/, 'お知らせの見出しに種類が出ていない');
  assert.match(html, /2球団/, '昇降格の件数が出ていない');
  // 本文は付けた球団名（表示名）で出す。内部名は出さない
  assert.match(html, /湘南サンズ/, '昇格した球団の表示名が出ていない');
  assert.match(html, /2部 → 1部/, '移動の向きが出ていない');
  assert.match(html, /（昇格）/);
  assert.match(html, /（降格）/);
  assert.doesNotMatch(html, /宮崎アトラス/, '内部の球団名が出ている');
  // スマホ（compact）でも落ちない
  assert.doesNotThrow(() => renderToString(h(Notices, { view, compact: true })));
  // ⚠ 知らない種類のお知らせが来ても落とさない（種類を足したときの保険）
  assert.doesNotThrow(() =>
    renderToString(
      h(Notices, { view: { notices: [{ type: 'unknown', year: 2 }], history: [] } }),
    ),
  );

  // --- 順位表は部ごとに分けて出す ---------------------------------------
  const standings = [
    // ⚠ 2部の首位が全体の1位、という並び（実測で起きた形）
    { team: '宮崎アトラス', wins: 63, losses: 30, winRate: 0.677 },
    { team: '新潟ブルズ', wins: 50, losses: 43, winRate: 0.538 },
    { team: 'A2', wins: 40, losses: 53, winRate: 0.43 },
    { team: 'B2', wins: 30, losses: 63, winRate: 0.323 },
  ];
  const table = render(
    h(Standings, {
      view: {
        standings,
        teamName: '宮崎アトラス',
        teamLeagues: { 宮崎アトラス: 'B', B2: 'B', 新潟ブルズ: 'A', A2: 'A' },
      },
    }),
  );
  assert.ok(
    table.indexOf('1部') >= 0 && table.indexOf('1部') < table.indexOf('2部'),
    '1部・2部の見出しが無いか、順番が逆',
  );
  assert.ok(
    table.indexOf('新潟ブルズ') < table.indexOf('湘南サンズ'),
    '1部の表より先に2部の球団が出ている',
  );
  assert.match(table, /昇格圏/, '2部の1位に昇格圏の印が無い');
  assert.match(table, /降格圏/, '1部の最下位に降格圏の印が無い');
  // --- 直近の試合の本塁打（自軍の印）-------------------------------------
  // ⚠ 実画面（`online-lineup-board-ui-check`）では確かめられない。直近の
  //    試合で自軍に本塁打が出るかは日程しだいで、リーグの世界は作るたびに
  //    変わる（実測で「自軍の本塁打の印が無い」と落ちた）
  {
    const list = [
      { name: '自軍の人', team: '甲', number: 12 },
      { name: '相手の人', team: '乙', number: 3 },
    ];
    const html = render(h(Homeruns, { list, ownTeam: '甲' }));
    assert.match(html, /is-own[^>]*>自軍の人/, '自軍の本塁打に印が付かない');
    assert.equal(
      (html.match(/is-own/g) || []).length,
      1,
      '相手の本塁打にも自軍の印が付いている',
    );
    assert.match(html, /12号/, '何号かが出ていない');
    // ⚠ 本塁打が0の試合でも**枠を出す**（行の高さをそろえるため）。
    //    記録そのものが無い試合（null）だけ出さない
    assert.match(
      render(h(Homeruns, { list: [], ownTeam: '甲' })),
      /online-slot-homeruns/,
      '本塁打0の試合で枠が出ない',
    );
    assert.equal(
      render(h(Homeruns, { list: null, ownTeam: '甲' })),
      '',
      '記録の無い試合にも枠が出ている',
    );
    // ⚠ 多すぎたら切って数を添える（ホームの枠は決まっている）
    const many = render(
      h(Homeruns, {
        list: Array.from({ length: 6 }, (_, i) => ({
          name: `打者${i}`, team: '乙', number: i + 1,
        })),
        ownTeam: '甲',
      }),
    );
    // ⚠ 出すのは2人まで（12px にしたので3人だと「ほかN本」が次の行に回り、
    //    その試合の行だけ4行になって行の高さが揃わない）
    assert.match(many, /ほか4本/, '多いときに残りの数が出ない');
    assert.doesNotMatch(many, /打者2/, '上限を超えて出している');
  }

  // --- 順位表の色（スポーツニュースの見え方。いしだ要望）-----------------
  // ⚠ **1位・2位・3位でバッジの色を変える**。12球団の表は数字だけだと
  //    どこが表彰台なのかを数えて探すことになる
  {
    // ⚠ 表彰台は**1つの部に3球団以上**要る。上の `standings` は部ごとに
    //    2球団しかなく、3位のバッジが出ない
    const rows = [
      { team: '甲', wins: 63, losses: 30, winRate: 0.677 },
      { team: '乙', wins: 50, losses: 43, winRate: 0.538 },
      { team: '丙', wins: 45, losses: 48, winRate: 0.484 },
      { team: '丁', wins: 30, losses: 63, winRate: 0.323 },
      { team: '戊', wins: 55, losses: 38, winRate: 0.591 },
      { team: '己', wins: 35, losses: 58, winRate: 0.376 },
    ];
    const [tierA, tierB] = PYRAMID_LEAGUES;
    const colored = render(
      h(Standings, {
        view: {
          standings: rows,
          teamName: '丙',
          teamLeagues: {
            甲: tierA.id, 乙: tierA.id, 丙: tierA.id, 丁: tierA.id,
            戊: tierB.id, 己: tierB.id,
          },
          // ⚠ 打率・防御率は**部ごと**に最良を決める（1部と2部を通すと、
          //    2部の表に印がひとつも付かない）。1部の最良は乙、2部は己
          teamStats: {
            甲: { average: 0.26, era: 3.1 },
            乙: { average: 0.3, era: 2.4 },
            丙: { average: 0.24, era: 3.9 },
            丁: { average: 0.21, era: 4.2 },
            戊: { average: 0.22, era: 3.3 },
            己: { average: 0.27, era: 2.8 },
          },
        },
      }),
    );
    for (const place of [1, 2, 3])
      assert.match(
        colored,
        new RegExp(`online-rank[^"]*is-podium-${place}`),
        `${place}位のバッジに色が付いていない`,
      );
    // ⚠ 勝率は**帯の長さ**でも見せる。長さは行ごとに違うこと
    const rates = [...colored.matchAll(/--rate:([^";]+)/g)].map((m) => m[1]);
    assert.equal(rates.length, rows.length, '勝率の帯が出ていない行がある');
    assert.ok(new Set(rates).size > 1, '勝率の帯がどの行も同じ長さ');
    // ⚠ 最良の印は**部ごとに1つずつ**（打率と防御率で計4つ）
    const best = (colored.match(/is-best/g) || []).length;
    assert.equal(best, 4, `部ごとの最良の印の数がちがう: ${best}`);
    // ⚠ 2部の最良（己）にも印が付くこと。通しで比べていると付かない
    const tierBRows = colored.slice(colored.indexOf('戊'));
    assert.match(tierBRows, /is-best/, '2部の最良に印が無い');
    // ⚠ 勝ちと負けの列は色を分ける
    assert.match(colored, /class="is-win"/, '勝の列に色の印が無い');
    assert.match(colored, /class="is-loss"/, '敗の列に色の印が無い');
  }
  // ⚠ 同率のときは、昇降格を決める順（勝率→勝利数→球団名）で並べる。
  //    全体の並びのまま出すと、昇格圏の印と実際に昇格する球団が食い違っていた
  const tied = render(
    h(Standings, {
      view: {
        standings: [
          { team: 'Z球団', wins: 40, losses: 30, winRate: 40 / 70 },
          { team: 'C球団', wins: 40, losses: 30, winRate: 40 / 70 },
        ],
        teamName: 'x',
        teamLeagues: { Z球団: 'B', C球団: 'B' },
      },
    }),
  );
  assert.ok(tied.indexOf('C球団') < tied.indexOf('Z球団'), '同率の並びが昇降格の判定と違う');
  // ⚠ 部の情報（`teamLeagues`）が無い古いビュー向けの1つの表は外した（版9から必ず載る。2026-12-02）

  // ⚠ 「差」の列は狭いスマホ（370px 以下）で列ごと隠す（`online.css` の `.online-standings-gap`）。
  //    見出しにも同じ印が無いと見出しだけ残って列がずれる。過去の順位の表で見出しに付け忘れていた
  //    （2026-11-20 監査）。いまの順位表と過去の順位の表の両方で、見出しと各行の印の数を比べる
  {
    const gapCells = (html) =>
      [...html.matchAll(/<table[^>]*class="[^"]*online-standings[^"]*"[^>]*>([\s\S]*?)<\/table>/g)].map(([, table]) => {
        const [head = '', body = ''] = table.split('<tbody');
        const count = (s) => (s.match(/class="[^"]*online-standings-gap/g) || []).length;
        return { head: count(head), rows: body.split('<tr').slice(1).map(count) };
      });
    const past = render(
      h(LeagueHistory, {
        initial: 'standings',
        view: {
          teamName: 'A球団',
          history: [
            {
              year: 1,
              standings: [
                { team: 'A球団', wins: 40, losses: 30 },
                { team: 'B球団', wins: 35, losses: 35 },
              ],
              leagues: { A球団: 'A', B球団: 'A' },
            },
          ],
        },
      }),
    );
    const now = render(h(Standings, { view: { standings, teamName: 'x', teamLeagues: Object.fromEntries(standings.map((r) => [r.team, 'A'])) } }));
    for (const [name, html] of [['過去の順位', past], ['順位表', now]]) {
      const tables = gapCells(html);
      assert.ok(tables.length > 0 && tables.every((t) => t.rows.length > 0), `${name}の表が描けていない`);
      for (const t of tables)
        assert.ok(
          t.rows.every((n) => n === t.head),
          `${name}の「差」の見出しと列の印が揃っていない（見出し ${t.head}・行 ${t.rows}）`,
        );
    }
  }

  // --- 始める手順（セットを選ぶ → 名前 → 決定） -------------------------
  // ⚠ **名前を決める欄が出ること**。`PackSelect` は `view` と `command` を
  //    受け取れなかったら欄ごと出さないので、親が渡し忘れても画面は
  //    操作できたまま、名前だけ付けられない状態になる（気づけない）。
  {
    const pack = {
      id: 'pack-1',
      name: 'セット1',
      counts: { pitcher: 12, catcher: 2, infield: 6, outfield: 4 },
      twoWay: 2,
      averageAge: 21.5,
      players: [
        {
          id: 1,
          name: '試験 太郎',
          rank: 'A',
          age: 21,
          position: 'pitcher',
          isTwoWay: false,
          batting: { meet: 40, power: 40, eye: 55 },
          physical: { speed: 50, arm: 60, bodyStamina: 55 },
          fielding: { defense: 50 },
          pitching: { velocity: 140, control: 50, stamina: 120 },
        },
      ],
    };
    const packView = {
      teamName: '宮崎アトラス',
      members: [
        { teamName: '宮崎アトラス', displayName: '湘南サンズ', label: '管理者' },
      ],
      // 地域名とチーム名は分けて載る（先方要望 #13。名前を変える小窓と同じ欄）
      teamLabels: { 宮崎アトラス: { label: '湘南サンズ', short: '湘南', city: '湘南', nickname: 'サンズ' } },
    };
    const html = render(
      h(PackSelect, {
        packs: [pack],
        plan: null,
        busy: false,
        onChange: () => {},
        view: packView,
        run: () => {},
        command: () => {},
      }),
    );
    // ⚠ **代表的な能力を落とさないこと**（いしだ指摘: 体力・肩・足といった
    //    代表的な能力すら出ていない）。24人を見比べて1セット選ぶ画面なので、
    //    足りないと選手名を1人ずつ押して回ることになる。
    //    ⚠ サーバーの `packView`（`server/projection.mjs`）と対。片方だけだと
    //       列は出るのに中身が「—」になる（そちらは `online-pack-check` が見る）
    for (const label of ['肩', '体力', '選球眼', 'スタミナ', '走力'])
      assert.ok(
        html.includes(`title="${label}"`),
        `名簿に「${label}」の列が無い`,
      );
    assert.ok(
      html.includes('>55<') && html.includes('>60<'),
      `能力の数字が出ていない（「—」になっている）: ${html.slice(html.indexOf('<tbody'), html.indexOf('<tbody') + 400)}`,
    );
    assert.match(html, /球団名とプレイヤー名/, '名前を決める欄が出ていない');
    assert.match(html, /この名前にする/, '名前を保存するボタンが無い');
    // ⚠ 保存済みの名前が入っていること（空欄だと毎回打ち直しになる）
    assert.match(html, /value="湘南"/, '保存済みの地域名が入っていない');
    assert.match(html, /value="サンズ"/, '保存済みのチーム名が入っていない');
    assert.match(html, /地域名/, '球団名が地域名とチーム名に分かれていない');
    assert.match(html, /value="管理者"/, '保存済みのプレイヤー名が入っていない');
    // ⚠ **名前はセットの下**。手順が「セットを選ぶ → 名前 → 決定」なので、
    //    上に置くと名前から始まることになる
    assert.ok(
      html.indexOf('online-pack-list') < html.indexOf('online-identity'),
      '名前の欄がセットより上にある',
    );
    // ⚠ 渡されなかったときは欄を出さない
    const bare = render(
      h(PackSelect, { packs: [pack], plan: null, busy: false, onChange: () => {} }),
    );
    assert.doesNotMatch(bare, /球団名とプレイヤー名/, '渡していないのに欄が出る');
    // ⚠ **説明の年齢の幅はセットの中身から**（版3で19〜32歳に広げたとき、「19〜24歳」のまま残った）
    assert.match(bare, /年齢は21〜21歳です/, '説明の年齢の幅がセットの中身と違う');
    const wide = {
      ...pack,
      players: [
        { ...pack.players[0], id: 2, age: 19 },
        { ...pack.players[0], id: 3, age: 32 },
      ],
    };
    assert.match(
      render(h(PackSelect, { packs: [wide], plan: null, busy: false, onChange: () => {} })),
      /年齢は19〜32歳です/,
      '19〜32歳のセットなのに説明の年齢の幅が違う',
    );

    // ⚠ **親が渡し忘れていないこと**を、呼び出し元の字面で見る。
    //    部品だけ描いても親の渡し忘れは写らない。渡し忘れると欄が黙って
    //    消えるだけで、画面は操作できたまま名前が付けられない
    //    （`CLAUDE.md` の「引けないと戻るだけ」と同じ落とし穴）。
    //    `PhasePanel` 自体は下書きの保存や通信を抱えていて素で描けないので、
    //    ここは字面で押さえる。
    const panels = await readFile(
      join(here, '..', '..', 'src', 'online', 'LeaguePanels.jsx'),
      'utf8',
    );
    const call = panels.slice(
      panels.indexOf('<PackSelect'),
      panels.indexOf('/>', panels.indexOf('<PackSelect')),
    );
    assert.ok(call, '`PackSelect` を呼んでいる所が見つからない');
    for (const prop of ['view=', 'run=', 'command='])
      assert.ok(
        call.includes(prop),
        `PackSelect に ${prop} を渡していない（名前の欄が黙って消える）`,
      );
  }

  // --- 方針・采配（PC。`DesktopTactics`） ---------------------------------
  // ⚠ **打順・守備・先発・投手の役割をここに残さないこと**。移植した
  //    「スタメン設定／投手起用／守備分析」と丸ごと被り、同じことを2か所で
  //    設定できる状態になる（どちらが効くのか分からない）。
  {
    const lineupView = {
      teamName: '宮崎アトラス',
      roster: [
        {
          id: 1, name: '投手 一郎', position: 'pitcher', age: 24, fatigue: 0,
          pitching: { velocity: 140, control: 50, stamina: 50 },
        },
        {
          id: 2, name: '野手 二郎', position: 'left', age: 23, fatigue: 0,
          batting: { meet: 50, power: 50 },
        },
      ],
      lineup: {
        battingOrder: [{ playerId: 2, battingOrder: 1, position: 'left' }],
        starters: [1],
        strategy: {},
        pitcherRoles: {},
        autoTactics: {},
      },
    };
    const html = render(
      h(DesktopTactics, {
        view: lineupView,
        busy: false,
        run: () => {},
        command: () => {},
      }),
    );
    assert.match(html, /方針・采配/, '見出しが変わっていない');
    assert.match(html, /基本方針/, '基本方針が出ていない');
    assert.match(html, /自動采配/, '自動采配が出ていない');
    // ⚠ 自動采配は「バント」「代打・守備固め・休養」「継投」の3つに分けて左右に配る（P3 2026-11-25）
    // ⚠ 名前はスマホと同じ表（`tactics.js` の `TACTIC_GROUPS`。先方要望 #10-7）
    for (const title of ['バント', '代打・守備固め・休養', '継投'])
      assert.match(html, new RegExp(`aria-label="自動采配: ${title}"`), `自動采配の「${title}」のまとまりが無い`);
    // ⚠ 区分の切り替え（タブ）を置かない。項目は2つだけなので要らない。
    //    ボタンを並べた選択肢（`Choice`）は `online-segments` を使うので、
    //    **どの並びも選択肢の中にある**ことで見る
    const segments = html.match(/class="online-segments"/g)?.length ?? 0;
    const choices = html.match(/class="online-choice"/g)?.length ?? 0;
    assert.ok(choices > 0, '選択肢がボタンで出ていない');
    assert.equal(segments, choices, '区分の切り替えが残っている');
    // ⚠ スタメン設定と被る**操作**を出さない。文面での案内は残してよい
    //    （「打順は『スタメン設定』で」と書いてある）ので、見出しと部品で見る
    const headings = [...html.matchAll(/<h2[^>]*>(.*?)<\/h2>/g)].map((m) => m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
    assert.deepEqual(
      headings,
      // 作戦別成績は見るだけ（操作は無い。B2）。自動采配は3つに分けた（P3。左の列に継投、右にバント・代打・守備固め・休養）
      ['基本方針', '自動采配 継投', '自動采配 バント', '自動采配 代打・守備固め・休養', '作戦別成績'],
      `小見出しがちがう: ${headings.join('・')}`,
    );
    // 打順の行・先発のチェック欄そのものを出さない（PCは移植画面で設定する）
    assert.doesNotMatch(html, /class="online-lineup"/, 'PCに打順の行が残っている');
    assert.doesNotMatch(html, /online-check-info/, 'PCに先発のチェック欄が残っている');
  }

  // --- 進行はターンで出す（ゲーム内の日付を出さない） ---------------------
  // ⚠ オンラインは**ターンで進む**（1ターン＝実時間1時間＝ゲーム内1日）。
  //    ゲーム内の日付は進行の副産物でしかなく、出すと「4/18って何試合目？」と
  //    数え直すことになる。
  // ⚠ 実時間の締め切り（`formatDeadline`）は別もの。こちらは消さない——
  //    次にいつ進むかが分からなくなる。
  {
    assert.equal(
      turnOfDate({ year: 2024, month: 4, day: 1 }),
      1,
      '開幕が第1ターンでない',
    );
    assert.equal(turnOfDate({ year: 2024, month: 4, day: 18 }), 18);
    // ⚠ 数は**そのまま書く**（`SEASON_TURNS` から導くと何も確かめない）。
    //    ターン数を変えたらここも直す: 160ターンなら 4/1 の159日後＝9/7 が最終
    assert.equal(
      turnOfDate({ year: 2024, month: 9, day: 7 }),
      160,
      '最終ターンがちがう',
    );
    assert.equal(
      turnOfDate({ year: 2024, month: 9, day: 8 }),
      null,
      '範囲の外を数えている',
    );
    // ⚠ **「次の進行」は、時刻が無い理由まで書くこと**。手続き中は進行の時刻を
    //    持たない（決定で動く）ので、止まっているのと同じ「停止中」と出ていた。
    //    実際に「再開はどこ？」と聞かれた——止まっていないのに探すことになる
    assert.equal(
      nextAdvanceText({ nextAdvanceAt: null, phase: { kind: 'camp' } }),
      '手続きの決定待ち',
    );
    assert.equal(
      nextAdvanceText({ nextAdvanceAt: null, phase: null }),
      '停止中',
    );
    assert.match(
      nextAdvanceText({ nextAdvanceAt: '2026-11-08T03:45:00.000Z', phase: null }),
      /11\/8/,
      '時刻があるのに出していない',
    );
    // ⚠ 手続き中でも**時刻があるならそちらを出す**（決定後に再開した直後など）
    assert.match(
      nextAdvanceText({
        nextAdvanceAt: '2026-11-08T03:45:00.000Z',
        phase: { kind: 'camp' },
      }),
      /11\/8/,
      '時刻があるのに決定待ちと出している',
    );
    assert.match(formatTurn({ year: 2024, month: 1, day: 1 }), /開幕前/);
    // ⚠ 一覧は総数（/160）を出さない。6試合並ぶと同じ数字が6回出る
    assert.equal(turnLabel({ year: 2024, month: 4, day: 18 }), '第18ターン');
    assert.equal(formatTurn({ year: 2024, month: 4, day: 18 }), '第18ターン / 160');
    // ⚠ **総数は渡した値で出すこと**。進行中のリーグ（120ターンの日程）に
    //    新しい総数を当てると、日程に無い「第121ターン / 160」が出る
    assert.equal(
      formatTurn({ year: 2024, month: 4, day: 18 }, 120),
      '第18ターン / 120',
    );
    assert.equal(turnOfDate({ year: 2024, month: 9, day: 7 }, 120), null);
    assert.match(formatTurn({ year: 2024, month: 11, day: 10 }), /シーズン終了/);

    const resultsView = {
      teamName: '宮崎アトラス',
      results: [
        {
          gameId: 1,
          date: { year: 2024, month: 4, day: 18 },
          home: '宮崎アトラス',
          away: '新潟ブルズ',
          homeScore: 3,
          awayScore: 1,
          decisions: null,
        },
      ],
      upcoming: [],
    };
    const html = render(h(Results, { view: resultsView }));
    assert.match(html, /第18ターン/, '試合結果にターンが出ていない');
    // ⚠ ゲーム内の日付を出さない
    assert.doesNotMatch(html, /4\/18/, '試合結果にゲーム内の日付が出ている');
  }

  // --- 締め切りの表示（日本時間） ---------------------------------------
  assert.equal(formatDeadline('2026-11-07T15:00:00.000Z'), '11/8(日) 0:00');

  // --- 最後の1人が手続きを任せるときの確認と知らせ（再監査 A2。`notices.js`）------------
  // ⚠ サーバーは待たれている最後の1人が手続きの分野を「任せる」にした瞬間に手続きを進める
  //    （`updateStaffModes`）。画面はその条件のときだけ保存の前に確認を挟む
  {
    const view = (kind, members, phase = {}) => ({
      teamName: 'A',
      phase: { id: `1:${kind}`, kind, ...phase },
      members: members.map(([teamName, flags]) => ({ teamName, ...flags })),
    });
    const others = [['B', { ready: true }], ['C', { cpu: true }], ['D', { ready: true, delegated: true }]];
    assert.equal(
      delegationSettles(view('tryout', [['A', {}], ...others]), { tryout: 'delegate' }),
      'トライアウト',
      'ほかが全員決めているのに、任せる前の確認を出さない',
    );
    assert.equal(delegationSettles(view('contract', [['A', {}]]), { release: 'delegate' }), '契約更改', '1人リーグの契約更改');
    assert.equal(delegationSettles(view('camp', [['A', {}]]), { camp: 'delegate', tactics: 'delegate' }), 'キャンプ');
    // 決まらない変更には出さない
    assert.equal(delegationSettles(view('tryout', [['A', {}], ['B', {}]]), { tryout: 'delegate' }), null, 'ほかに決めていない人がいるのに確認を出す');
    assert.equal(delegationSettles(view('tryout', [['A', {}]]), { release: 'delegate' }), null, '手続きと関係の無い分野で確認を出す');
    assert.equal(delegationSettles(view('tryout', [['A', {}]]), { tryout: 'advice' }), null);
    assert.equal(delegationSettles(view('tryout', [['A', { ready: true }]]), { tryout: 'delegate' }), null, '決定済みの人に確認を出す');
    assert.equal(delegationSettles(view('tryout', [['A', { ready: true, delegated: true }]], { delegated: true }), { tryout: 'delegate' }), null);
    assert.equal(delegationSettles(view('offseason', [['A', {}]]), { tryout: 'delegate' }), null);
    assert.equal(delegationSettles({ teamName: 'A', members: [] }, { tryout: 'delegate' }), null, '手続きが無いときに確認を出す');
    // 知らせ: 手続きが終わったときだけ言い分ける
    const before = view('tryout', [['A', {}]]);
    assert.equal(
      staffModesDoneText({ modes: { tryout: 'delegate' } }, before, { phase: null }),
      '任せ方を変えました。トライアウトは指導者の案で決まりました',
    );
    assert.equal(staffModesDoneText({ modes: { tryout: 'delegate' } }, before, before), '任せ方を変えました');
    assert.equal(staffModesDoneText({ modes: { lineup: 'delegate' } }, before, { phase: null }), '任せ方を変えました');
    assert.equal(staffModesDoneText({ modes: { tryout: 'delegate' } }, { phase: null }, { phase: null }), '任せ方を変えました');
  }

  // --- 操作が済んだときの文（`OnlineApp.jsx` の `COMMAND_MESSAGES`） ------------
  // ⚠ **サーバーが受ける命令ごとに文があること**。無いと「保存しました」だけになり、
  //    決定したのか下書きなのか、トレードが成立したのか申し込んだだけなのか分からなかった。
  //    文の表は画面の部品の中にあるので、字面で押さえる
  {
    const service = await readFile(join(here, '..', '..', 'server', 'leagueService.mjs'), 'utf8');
    const app = await readFile(join(here, '..', '..', 'src', 'online', 'OnlineApp.jsx'), 'utf8');
    const types = [...new Set([...service.matchAll(/command\.type === '([a-zA-Z]+)'/g)].map((m) => m[1]))];
    const table = app.slice(app.indexOf('const COMMAND_MESSAGES = {'), app.indexOf('\n};', app.indexOf('const COMMAND_MESSAGES = {')));
    assert.ok(types.length > 10 && table, '命令の一覧か文の表が見つからない');
    const missing = types.filter((type) => !new RegExp(`^  ${type}:`, 'm').test(table));
    assert.deepEqual(missing, [], `済んだときの文が無い命令がある（「保存しました」だけになる）: ${missing.join(', ')}`);
  }
  // --- 予告先発・練習試合（`SocialPages.jsx`） --------------------------------
  {
    const { STARTER_SKIP_FATIGUE } = await import('../../src/online/shared.js');
    const { EXHIBITIONS_PER_DAY, MAX_OPEN_CHALLENGES } = await import('../../src/online/social.js');
    // ⚠ 指名した投手がローテを外れても、指名は印の付いた行で見せる（以前は「ローテの順」と出た）。
    //    確定のターン数はビューの `lockTurns`、疲れの印はサーバーと同じ STARTER_SKIP_FATIGUE
    const roster = [
      { id: 1, name: 'ローテの投手', position: 'pitcher', fatigue: STARTER_SKIP_FATIGUE },
      { id: 2, name: '外れた投手', position: 'pitcher', fatigue: 0 },
      { id: 3, name: '元気な投手', position: 'pitcher', fatigue: STARTER_SKIP_FATIGUE - 1 },
    ];
    const picks = render(h(StarterPicksPage, {
      view: {
        teamName: 'A',
        roster,
        lineup: { starters: [1, 3] },
        starterPlan: {
          canPick: true,
          lockTurns: 5,
          picks: { 7: 2 },
          games: [{ id: 7, home: 'A', away: 'B', date: { year: 2024, month: 4, day: 3 } }],
        },
      },
      busy: false,
      run: () => {},
      command: () => {},
    }));
    assert.match(picks, /試合の5ターン前に確定/, '予告先発の確定のターン数がビューの lockTurns でない');
    assert.match(picks, /<option value="2" disabled="" selected="">外れた投手（ローテ外）<\/option>/, 'ローテを外れた指名が選ばれた行として出ない');
    assert.match(picks, />ローテの投手（疲れ）</, '疲れの印が STARTER_SKIP_FATIGUE で付かない');
    assert.doesNotMatch(picks, />元気な投手（疲れ）</, '疲れの印の境目がサーバーとちがう');

    // ⚠ 申し込みの決まり（同じ相手と1日の試合数・出しておける件数）を、押す前に見せる
    const nowIso = new Date().toISOString();
    const member = (team) => ({ teamName: team, label: team });
    const result = { home: 'A', away: 'B', homeScore: 1, awayScore: 0, teams: {} };
    const played = (id, other) => ({ id, status: 'played', mine: true, fromTeam: 'A', toTeam: other, playedAt: nowIso, result });
    const exhibition = (extra) =>
      render(h(ExhibitionPage, {
        view: { teamName: 'A', members: ['A', 'B', 'C', 'D', 'E', 'F'].map(member), ...extra },
        busy: false,
        run: () => {},
        command: () => {},
      }));
    const today = Array.from({ length: EXHIBITIONS_PER_DAY }, (_, i) => played(`p${i}`, 'B'));
    const daily = exhibition({ exhibitions: today });
    assert.match(daily, new RegExp(`今日はこの相手と${EXHIBITIONS_PER_DAY}試合しました`), '1日の試合数に達した相手へ申し込めてしまう');
    assert.equal((daily.match(/<button disabled="">申し込む<\/button>/g) || []).length, 1, '1日の試合数に達した相手だけを止める');
    const offered = exhibition({
      exhibitions: [...today, { id: 'in', status: 'offered', mine: false, fromTeam: 'B', toTeam: 'A' }],
    });
    assert.match(offered, /<button class="online-primary" disabled="" title="[^"]*">今日はもう試合しました<\/button>/, '1日の試合数に達した相手の申し込みを受けられてしまう');
    const full = exhibition({
      exhibitions: Array.from({ length: MAX_OPEN_CHALLENGES }, (_, i) => ({ id: `o${i}`, status: 'offered', mine: true, fromTeam: 'A', toTeam: ['C', 'D', 'E', 'F'][i] })),
    });
    assert.match(full, new RegExp(`出しておける申し込みは${MAX_OPEN_CHALLENGES}件までです`), '申し込みの件数の上限を見せていない');
    assert.match(full, /<button disabled="">申し込む<\/button>/, '上限に達しても申し込めてしまう');
    assert.doesNotMatch(exhibition({ exhibitions: [] }), /<button disabled="">申し込む/, '何も無いのに申し込めない');

    // ⚠ 練習試合の結果: 回ごとの得点と勝敗投手を出し、箱に無い列（打席・犠飛・守備機会など）は出さない
    const prevWindow = globalThis.window;
    globalThis.window = { matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }) };
    try {
      const pitcher = (id, name) => ({
        id, name, battingOrder: 0,
        batting: {},
        pitching: { runsAllowed: 0, earnedRuns: 0, strikeouts: 5, hits: 3, walks: 1, homeruns: 0, pitches: 90, inningsPitched: 27 },
      });
      const batter = (id, name) => ({
        id, name, battingOrder: 1,
        batting: { atBats: 4, hits: 2, homeruns: 0, rbis: 1, walks: 0, strikeouts: 1, doubles: 1, triples: 0, stolenBases: 0 },
        pitching: {},
      });
      const box = render(h(ExhibitionBox, {
        view: { teamName: 'A' },
        ex: {
          id: 'ex-9',
          result: {
            home: 'A', away: 'B', homeScore: 2, awayScore: 1, walkOff: true,
            lineScore: { away: [0, 0, 1, 0, 0, 0, 0, 0, 0], home: [0, 0, 0, 0, 0, 0, 0, 1, 1] },
            decisions: { winningPitcher: { id: 1, name: '勝った投手' }, losingPitcher: { id: 5, name: '負けた投手' }, savePitcher: null },
            scoring: [],
            teams: { A: [batter(2, '打った選手'), pitcher(1, '勝った投手')], B: [pitcher(5, '負けた投手')] },
          },
        },
      }));
      assert.match(box, /aria-label="回ごとの得点"/, '練習試合の回ごとの得点が無い');
      assert.match(box, /<td>1x<\/td>/, 'サヨナラの回に x が付かない');
      assert.match(box, /<b>勝<\/b> 勝った投手/, '練習試合の勝ち投手が出ない');
      assert.match(box, /<b>敗<\/b> 負けた投手/, '練習試合の負け投手が出ない');
      assert.doesNotMatch(box, /<b>S<\/b>/, 'セーブの無い試合にSが出る');
      assert.match(box, /安打で並べ替え/);
      for (const label of ['打席', '犠飛', '守備機会', '死球', '盗塁死'])
        assert.doesNotMatch(box, new RegExp(`aria-label="${label}で並べ替え"`), `練習試合の箱に無い「${label}」の列が出る`);
      assert.doesNotMatch(box, />—</, '練習試合の成績に「—」の列が残っている');
    } finally {
      globalThis.window = prevWindow;
    }
  }
} finally {
  await rm(dir, { recursive: true, force: true });
}

console.log(
  '■ 画面の描画: OK（予告先発のローテ外の指名・確定のターン数・疲れの印 / 練習試合の申し込みの決まり・結果の回ごとの得点と勝敗投手・載っている列だけ / 昇降格のお知らせで落ちない / 表示名で出す / 順位表を部ごとに分ける / 順位表に中継の色が付く / 直近の本塁打に自軍の印が付く / 締め切りを日本時間で出す / 進行をターンで出す / セットの下に名前を決める欄が出る / 方針・采配は2項目だけ / どの命令にも済んだときの文がある / トライアウトの注意の文を句点で区切る / 内訳と注意は獲得後の名簿の人数 / 最後の1人が任せる前の確認 / ホームのリーグの話題に件数の上限がある / 新球種の対象におすすめの印が付く / 初期セットの名簿に代表的な能力が並ぶ / 低い能力どうしも色で見分けられる）',
);
console.log('■ キャンプ結果: OK（ホームに伸びた人数と上位3人・開くと1人1行の表）');
