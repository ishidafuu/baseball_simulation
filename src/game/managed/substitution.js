// ============================================================
// 采配の試合: 選手交代（控えの表のクリック）
//
// useManagedGame.jsx の handleSubstituteClick の中身（2026-12-04 に中身は動かさず移した）。
// ctx はフックが描画のたびに作る（managedCtx）。state の値はその描画の時点のもので、
// 前の内側の関数が見ていた値と同じ。
//
// ctx に要るもの:
//   homeTeam, awayTeam, setHomeTeam, setAwayTeam, gameStarted, isTopInning,
//   selectedSubstituteHome, selectedSubstituteAway, setSelectedSubstituteHome, setSelectedSubstituteAway
//
// 投手を代えたときのスタミナの棒は、ここでは書かない。useManagedGame.jsx の effect が両チームの
// state の変化を見て、計算と同じ `staminaOf`（投手ごとの帳簿）から描き直す。
// ⚠ 以前はここで setTimeout から別の式（最大値と疲労だけ）で書いていて、計算の値とずれることがあった
// ============================================================
import { getBestFitPosition } from '../../utils/physics.js';
import { TEAMS_DATA } from '../../teams-data.js';

export function executeSubstituteClick(ctx, teamType, playerId) {
  const {
    homeTeam, awayTeam, setHomeTeam, setAwayTeam, gameStarted, isTopInning,
    selectedSubstituteHome, selectedSubstituteAway, setSelectedSubstituteHome, setSelectedSubstituteAway,
  } = ctx;
  const setTeam = teamType === 'home' ? setHomeTeam : setAwayTeam;
  const team = teamType === 'home' ? homeTeam : awayTeam;
  const selectedSubstitute = teamType === 'home' ? selectedSubstituteHome : selectedSubstituteAway;
  const setSelectedSubstitute = teamType === 'home' ? setSelectedSubstituteHome : setSelectedSubstituteAway;

  // クリックされた選手を取得
  const clickedPlayer = team.players.find(p => p.id === playerId);

  // 試合中：交代済み選手は選択できない
  if (gameStarted && clickedPlayer && clickedPlayer.hasSubbedOut) {
    // 既に選択されている場合は解除
    if (selectedSubstitute !== null) {
      setSelectedSubstitute(null);
    }
    return;
  }

  if (selectedSubstitute === null) {
    // 最初の選手を選択
    setSelectedSubstitute(playerId);
  } else if (selectedSubstitute === playerId) {
    // 同じ選手をクリックしたらキャンセル
    setSelectedSubstitute(null);
  } else {
    // 2人目の選手をクリック：交代処理
    // まず現在のチーム状態から選手情報を取得して事前チェック
    const player1Current = team.players.find(p => p.id === selectedSubstitute);
    const player2Current = team.players.find(p => p.id === playerId);

    // 試合中：どちらかが交代済みなら処理しない
    if (gameStarted && (player1Current?.hasSubbedOut || player2Current?.hasSubbedOut)) {
      setSelectedSubstitute(null);
      return;
    }

    // 試合中：スタメン同士の打順変更は禁止（野球のルール）
    // ただし一方が投手、他方がリリーフ登録の野手なら二刀流交代を許可
    if (gameStarted && player1Current?.isStarter && player2Current?.isStarter) {
      const teamName = team.name;
      const pitcherRoles = TEAMS_DATA[teamName]?.pitchingRotation?.pitcherRoles || {};
      const RELIEF_ROLES = new Set(['closer', 'setup', 'ace_relief', 'onepoint', 'long', 'behind', 'mopup']);
      const p1IsPitcher = player1Current.position === 'pitcher';
      const p2IsPitcher = player2Current.position === 'pitcher';
      const p1HasReliefRole = RELIEF_ROLES.has(pitcherRoles[player1Current.id]);
      const p2HasReliefRole = RELIEF_ROLES.has(pitcherRoles[player2Current.id]);
      const isTwoWaySwap = (p1IsPitcher && !p2IsPitcher && p2HasReliefRole) ||
                           (p2IsPitcher && !p1IsPitcher && p1HasReliefRole);
      if (!isTwoWaySwap) {
        setSelectedSubstitute(null);
        return;
      }
    }

    setTeam(prev => {
      const players = prev.players.map(p => ({...p})); // ディープコピー
      const player1 = players.find(p => p.id === selectedSubstitute);
      const player2 = players.find(p => p.id === playerId);

      if (player1 && player2) {
        // 念のため再度チェック
        if (gameStarted && (player1.hasSubbedOut || player2.hasSubbedOut)) {
          return prev;
        }

        // スタメン同士の場合
        if (player1.isStarter && player2.isStarter) {
          // 試合中の二刀流リリーフ交代：野手→投手にポジションチェンジ
          if (gameStarted && (player1.position === 'pitcher' || player2.position === 'pitcher')) {
            swapTwoWayReliever({ players, player1, player2 });
          } else {
            // 試合前：打順のみ交換（守備位置はそのまま）
            const tempOrder = player1.battingOrder;
            player1.battingOrder = player2.battingOrder;
            player2.battingOrder = tempOrder;
          }
        }
        // スタメンと控えの場合：交代処理
        else {
          swapStarterAndBench({ player1, player2, gameStarted });
        }
      }
      return { ...prev, players };
    });
    setSelectedSubstitute(null);
  }
}

// 試合中の二刀流リリーフ交代（スタメン同士で一方が投手）。players は setTeam の中で写した配列で、直接書き換える
function swapTwoWayReliever({ players, player1, player2 }) {
  const pitcher = player1.position === 'pitcher' ? player1 : player2;
  const fielder = player1.position === 'pitcher' ? player2 : player1;
  const oldFieldPos = fielder.position;
  const oldFieldOrder = fielder.battingOrder;
  const pitcherOldOrder = pitcher.battingOrder;

  pitcher.isStarter = false;
  pitcher.hasSubbedOut = true;
  pitcher.battingOrder = 0;
  pitcher.position = getBestFitPosition(pitcher);

  fielder.battingOrder = pitcherOldOrder;
  fielder.position = 'pitcher';

  // 空いた野手スロットにベンチから最適な野手を補充
  const benchFielders = players.filter(p =>
    !p.isStarter && !p.hasSubbedOut && p.position !== 'pitcher' && p.id !== fielder.id
  );
  if (benchFielders.length > 0) {
    benchFielders.sort((a, b) =>
      (b.positionFitness?.[oldFieldPos] || 0) - (a.positionFitness?.[oldFieldPos] || 0)
    );
    const replacement = benchFielders[0];
    replacement.isStarter = true;
    replacement.battingOrder = oldFieldOrder;
    replacement.position = oldFieldPos;
  }
}

/**
 * 退く選手（out）の守りの場所を入る選手（inn）に渡す。
 * ⚠ DH は守備位置ではなく `_isDH` の印で持つ（position は本来の守備位置のまま。lineup.js）。
 *    以前は position だけ写して印を渡さなかったので、DH に代わって入った選手が本来の野手と同じ守備位置に
 *    重なり、守備の記録が二重に付く・捕手が二人に見える、が起きていた。印も渡す（監査24）。
 *    position は今までどおり写す（控えの投手が DH に入ったとき、自分の 'pitcher' のままだと
 *    `position === 'pitcher'` で探す所が投手を2人と見る。守備の検索はどれも `!_isDH` で DH を外す）
 */
export function takeOverFieldSpot(out, inn) {
  inn.position = out.position;
  if (out._isDH) {
    inn._isDH = true;
    delete out._isDH;
  } else {
    delete inn._isDH;
  }
}

// スタメンと控えの交代。player1 / player2 は setTeam の中で写した選手で、直接書き換える
function swapStarterAndBench({ player1, player2, gameStarted }) {
  // スタメンフラグを交換
  const tempStarter = player1.isStarter;
  player1.isStarter = player2.isStarter;
  player2.isStarter = tempStarter;

  // 試合中：ベンチに下がった選手にフラグを設定
  if (gameStarted) {
    if (tempStarter) {
      // player1が元々スタメンだった → player1がベンチに下がった
      player1.hasSubbedOut = true;
    } else {
      // player2が元々スタメンだった → player2がベンチに下がった
      player2.hasSubbedOut = true;
    }
  }

  // スタメンと控えの交代：控えがスタメンの打順・ポジションを引き継ぐ
  if (tempStarter) {
    // player1がスタメンだった → player2がスタメンになる
    player2.battingOrder = player1.battingOrder;
    takeOverFieldSpot(player1, player2);
    player1.battingOrder = 0;
    // ベンチに下がる選手の守備位置を最高適正ポジションに戻す
    player1.position = getBestFitPosition(player1);
  } else {
    // player2がスタメンだった → player1がスタメンになる
    player1.battingOrder = player2.battingOrder;
    takeOverFieldSpot(player2, player1);
    player2.battingOrder = 0;
    // ベンチに下がる選手の守備位置を最高適正ポジションに戻す
    player2.position = getBestFitPosition(player2);
  }
}
