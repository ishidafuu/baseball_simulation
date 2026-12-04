// 自動の試合（`autoSimulation.js` の `simulateGame`）の開始前: 先発の選び方と、試合の状態の作り方。
// ⚠ 乱数を引く順番を変えない（固定の種の検査 `check:replay` が見ている）
import { TEAMS_DATA } from '../../teams-data.js';
import { isPitcherPlayer } from '../../utils/constants.js';
import { createDecisionLog } from '../pitcherDecisions.js';
import { nextRotationStarterId } from '../lineup.js';

// 投手疲労閾値: この値以上の疲労なら先発起用しない
export const PITCHER_REST_FATIGUE_THRESHOLD = 40;

// 投手ローテーションから先発投手を選択
export const selectStarterFromRotation = (teamData, teamName, { isCupGame, useDH }) => {
  const pitcherBattingOrder = useDH ? 0 : 9;
  const rotation = teamData.pitchingRotation;
  const userSelected = rotation?._userSelectedStarter;

  // ユーザー指定 or カスタムラインナップ: ローテの今の順番から先発する（疲労チェックなし）
  // ⚠ 先発は `nextRotationStarterId`（`ensureCompleteLineup` が DH制で打順から外す選手・
  //    非DH制で9番に入れる選手と**同じ決め方**）。以前は今の番の選手だけを見て、
  //    抹消中なら下の疲労チェック付きの選び方に落ちていた。すると次の番が疲れているとき
  //    別の選手が投げ、DH制では打順から外した選手は投げず、打順に残した二刀流の選手が
  //    投げて打順から抜け、8人で戦っていた。
  if ((userSelected || teamData.lineupSettings?.battingOrder?.length > 0) && rotation?.starters?.length > 0) {
    const starterId = nextRotationStarterId(teamData);
    const starter = starterId === undefined ? null : teamData.players.find(p => p.id === starterId);
    const index = starter ? rotation.starters.indexOf(starter.id) : -1;
    // _userSelectedStarter は非アクティブ時でも必ずクリア（無効指名が永続しないよう）
    const teamsRot = TEAMS_DATA[teamName]?.pitchingRotation;
    if (teamsRot) delete teamsRot._userSelectedStarter;
    if (starter) {
      // generateAILineupで既にindex進行済みの場合があるので、重複進行を防止
      // カップ戦はローテ進行しない（リーグ戦のインデックスを維持）
      if (teamsRot && !isCupGame) {
        teamsRot.currentStarterIndex = (index + 1) % rotation.starters.length;
      }
      teamData.players.forEach(p => {
        if (p.id === starter.id) {
          p.battingOrder = pitcherBattingOrder;
          p.position = 'pitcher';
        } else if (!useDH && p.battingOrder === 9 && p.id !== starter.id) {
          p.battingOrder = 0;
        }
      });
      return starter;
    }
  }

  // AIチーム / ローテーション未設定: 疲労チェック付きで先発を選択
  if (!rotation || !rotation.starters || rotation.starters.length === 0) {
    const fallback = teamData.players.filter(p => isPitcherPlayer(p) && p.isActive !== false).sort((a, b) => (a.fatigue || 0) - (b.fatigue || 0))[0];
    if (fallback) {
      fallback.battingOrder = pitcherBattingOrder;
      fallback.position = 'pitcher';
    }
    return fallback;
  }

  const isEligible = (p) => p && p.isActive !== false && (p.fatigue || 0) < PITCHER_REST_FATIGUE_THRESHOLD;
  // 全員疲労/ベンチ外のフォールバック: 最も疲労の少ない登録中の投手
  const getLeastTiredPitcher = () => {
    const all = teamData.players.filter(p => isPitcherPlayer(p) && p.isActive !== false);
    all.sort((a, b) => (a.fatigue || 0) - (b.fatigue || 0));
    return all[0];
  };

  let starter = null;

  if (isCupGame) {
    // カップ戦: ローテ上位（エース級）から疲労の少ない投手を選ぶ
    // ローテ進行なし（リーグ戦のローテに影響させない）
    const topCount = Math.min(3, rotation.starters.length);
    const candidates = rotation.starters
      .map((id, idx) => ({ id, idx, player: teamData.players.find(p => p.id === id) }))
      .filter(({ player }) => isEligible(player))
      .sort((a, b) => {
        const aTop = a.idx < topCount;
        const bTop = b.idx < topCount;
        if (aTop !== bTop) return aTop ? -1 : 1;
        return (a.player.fatigue || 0) - (b.player.fatigue || 0);
      });
    if (candidates.length > 0) {
      starter = candidates[0].player;
    } else {
      starter = getLeastTiredPitcher();
    }
    // カップ戦はローテ進行しない（リーグ戦のインデックスを維持）
  } else {
    // リーグ戦: ローテーション順に疲労・ベンチ外チェックして選択
    const index = rotation.currentStarterIndex || 0;
    let selectedIdx = index;

    for (let i = 0; i < rotation.starters.length; i++) {
      const candidateIdx = (index + i) % rotation.starters.length;
      const candidateId = rotation.starters[candidateIdx];
      const candidate = teamData.players.find(p => p.id === candidateId);
      if (isEligible(candidate)) {
        starter = candidate;
        selectedIdx = candidateIdx;
        break;
      }
    }

    if (!starter) starter = getLeastTiredPitcher();

    if (starter) {
      // selectedIdx+1 でローテを進める（選んだ投手の次から開始してスキップ連鎖を防ぐ）
      TEAMS_DATA[teamName].pitchingRotation.currentStarterIndex =
        (selectedIdx + 1) % rotation.starters.length;
    }
  }

  if (starter) {
    teamData.players.forEach(p => {
      if (p.id === starter.id) {
        p.battingOrder = pitcherBattingOrder;
        p.position = 'pitcher';
      } else if (!useDH && p.battingOrder === 9 && p.id !== starter.id) {
        p.battingOrder = 0;
      }
    });
  }

  return starter;
};

// 試合に出る形の選手（その日のスタミナと、その試合の成績の入れ物を付けた写し）
const playerForGame = (p) => {
  const maxStamina = p.pitching?.stamina || 100;
  const fatigue = p.fatigue || 0;
  // 疲労によりスタミナ上限が低下（最低50%まで）
  const startStamina = Math.max(Math.floor(maxStamina * 0.5), maxStamina - fatigue);
  return {
    ...p,
    currentStamina: startStamina,
    gameStats: {
      batting: { atBats: 0, hits: 0, homeruns: 0, rbis: 0, walks: 0, hitByPitch: 0, strikeouts: 0, stolenBases: 0, caughtStealing: 0 },
      pitching: { outs: 0, runsAllowed: 0, earnedRuns: 0, strikeouts: 0, walks: 0, hitBatters: 0, pitches: 0, wildPitches: 0 },
      fielding: { chances: 0, errors: 0, assists: 0 },
    },
  };
};

// 試合状態の初期化
export const createAutoGameState = (homeTeamData, awayTeamData, homeStarter, awayStarter) => ({
  // 回ごとの得点（表＝away、裏＝home）。サヨナラの回は決まった時点までの得点
  lineScore: { away: [], home: [] },
  inning: 1,
  isTopInning: true,
  outs: 0,
  bases: [false, false, false],
  // 自責点判定用: そのイニングで失策により免れたアウト数（本来なら発生していたアウト）
  inningErrorOuts: 0,
  score: { home: 0, away: 0 },
  count: { balls: 0, strikes: 0 },
  homeTeam: { ...homeTeamData, currentBatterOrder: 1, players: homeTeamData.players.map(playerForGame) },
  awayTeam: { ...awayTeamData, currentBatterOrder: 1, players: awayTeamData.players.map(playerForGame) },
  // リリーフ投手追跡（登板制限用）
  reliefTracking: {
    home: {
      starterLeftInning: null,  // 先発が降板したイニング
      currentRelieverId: null,  // 現在のリリーフ投手ID
      relieverOutsPitched: 0,   // 現在のリリーフの投球アウト数
      relieverBattersFaced: 0   // 現在のリリーフの対戦打者数
    },
    away: {
      starterLeftInning: null,
      currentRelieverId: null,
      relieverOutsPitched: 0,
      relieverBattersFaced: 0
    }
  },
  // イニング開始時の失点記録（イニング失点計算用）
  inningStartRuns: { home: 0, away: 0 },
  // 先発投手のダメージポイント積算（降板判定用）
  // 単打/四球=4点、長打=6点、失点=10点。イニングまたぎで-10（最低0）
  starterDamagePoints: { home: 0, away: 0 },
  // 投手登板記録（セーブ・ホールド判定用）
  pitcherAppearances: { home: [], away: [] },
  // 守り終えた直後に決めた継投を、次に守る直前まで持ち越す（攻撃中に投手を代えない）
  pendingPitcherChange: { home: null, away: null },
  // 投手交代記録（理由表示用）
  pitcherChanges: [],
  // 現在の投手ID（DH制で複数pitcher判別用）
  currentPitcherId: { home: homeStarter?.id || null, away: awayStarter?.id || null },
  // 交代で退いた選手（再出場させない）。⚠ battingOrder=0 だけだと控えと区別できず、
  //    代打で退いた選手が次の打席でまた代打に出てこられた
  removedIds: new Set(),
  // 投手に代打を出したチーム → { slot, phId, phPos }。イニング終了処理で必ず継投する
  //    （⚠ 以前は代打に position='pitcher' を渡すだけで currentPitcherId が変わらず、
  //       打順から外れた投手がそのまま投げ続けていた）
  pitcherPinchHit: { home: null, away: null },
  // 勝敗・セーブ・ホールドの判定用（登板順とリードの移り変わり。pitcherDecisions.js）
  decisionLog: createDecisionLog()
});
