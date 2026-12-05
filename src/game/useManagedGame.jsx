// ============================================================
// 采配の試合（一人用で自分で采配する試合）の state と処理
//
// 2026-11-24 に App.jsx から切り出した（中身は動かさず、そのまま移した）。
// App は前と同じ位置でこのフックを呼ぶので、フックの順番も effect の順番も変わらない。
// 画面は src/components/ManagedGameScreen.jsx。1球の計算は pitchEngine.js、
// CPU の采配は managedTactics.js → cpuTactics.js（どちらも自動の試合と同じ正本）。
// 2026-12-04 に大きな処理（1球・バント・選手交代）を src/game/managed/ へ場面ごとに分けた
// （中身は動かさず移した）。ここに残るのは state・小さな手続きと、それらを渡す managedCtx。
// ============================================================
import React, { useState, useEffect, useRef } from 'react';
import { createDecisionLog, observeDecisionLog } from './pitcherDecisions.js';
import { BALL_EFFECTS } from '../utils/constants.js';
import { TEAMS_DATA, LEAGUE_SETTINGS, normalizeMaxExtraInnings } from '../teams-data.js';
import { useGameStrategy } from './useGameStrategy.js';
import { createSequence } from './pitchSequence.js';
import { makeRunner } from './baseState.js';
import { executeResetGame, executeStartSimMode } from './gameControls.js';
import { executeSetupManagedGame, executeHandleManagedGameEnd } from './gameSetup.js';
import { createManagedTacticsMemory, runManagedTactics, staminaOf } from './managedTactics.js';
import { executeThrowPitch } from './managed/throwPitch.js';
import { executeBunt } from './managed/bunt.js';
import { executeSubstituteClick } from './managed/substitution.js';
import { useEscapeToClose } from '../components/useEscapeToClose.js';
import { setAutoManagerPref } from './managedGamePrefs.js';
import { appendGameLog } from './managed/gameLog.js';

export function useManagedGame(app) {
  const {
    allTeams,
    seasonData,
    selectedMonth,
    setManagementView,
    setScreenMode,
    setSeasonData,
    setSelectedMonth,
    userTeamName,
  } = app;

  // 変化球の効果設定（外部ファイルから読み込み）
  const ballEffects = BALL_EFFECTS;

  // 試合状態（先に定義が必要）
  const [isTopInning, setIsTopInning] = useState(true);
  const [inning, setInning] = useState(1);
  const [score, setScore] = useState({ home: 0, away: 0 });
  const [gameOver, setGameOver] = useState(false);  // 試合終了フラグ
  // 試合終了の欄。
  // ⚠ 以前は終わったら欄まで送っていた（「結果確定・翌日へ」が欄のいちばん下にあり、1280×720 では
  //    画面の下に隠れていたため）。確定ボタンは進行の列（1球の場所）へ移した（UI点検 S3）ので送らない。
  //    送ると、押す場所（進行の列）が画面の上へ出ていく
  const gameEndPanelRef = useRef(null);
  const [gameStarted, setGameStarted] = useState(false);  // 試合開始フラグ
  const [selectedBatterAway, setSelectedBatterAway] = useState(null);  // 打順変更用（アウェイ）
  const [selectedBatterHome, setSelectedBatterHome] = useState(null);  // 打順変更用（ホーム）
  const [selectedPositionAway, setSelectedPositionAway] = useState(null);  // 守備位置変更用（アウェイ）
  const [selectedPositionHome, setSelectedPositionHome] = useState(null);  // 守備位置変更用（ホーム）
  const [selectedSubstituteAway, setSelectedSubstituteAway] = useState(null);  // 選手交代用（アウェイ）
  const [selectedSubstituteHome, setSelectedSubstituteHome] = useState(null);  // 選手交代用（ホーム）
  const [showBenchAway, setShowBenchAway] = useState(false);  // ベンチ表示切り替え（アウェイ）
  const [showBenchHome, setShowBenchHome] = useState(false);  // ベンチ表示切り替え（ホーム）
  const [autoManagerMode, setAutoManagerMode] = useState(true);  // 監督AI自動采配モード
  const [showSubModal, setShowSubModal] = useState(false);  // 選手交代モーダル
  const [subModalSelected, setSubModalSelected] = useState(null);  // モーダル内選択中選手ID
  useEscapeToClose(() => { setShowSubModal(false); setSubModalSelected(null); }, showSubModal);
  const isSubstituting = React.useRef(false);  // 交代処理中フラグ（二重実行防止）
  // 采配モード（日程進行から起動した試合）
  const [managedGameInfo, setManagedGameInfo] = useState(null);  // { gameId, home, away, otherGames }
  const managedGameInfoRef = useRef(null);
  // レギュレーション設定（拡張可能な設定）
  // 延長最大回数。規定（seasonData.settings.maxExtraInnings）に従う。
  // ⚠ 以前は12で固定の state で、規定を変えても采配試合に効かなかった
  // ⚠ 大会の試合（`isTournament`）は規定を使わず12回まで。自動の大会試合
  //    （`autoSimulateGame` の `isCupGame`）と同じ。規定を9回にしていると、
  //    自分で采配した大会の試合だけ9回で打ち切られ、勝敗がコイン投げで決まっていた
  const maxExtraInnings = managedGameInfo?.isTournament
    ? 12
    : normalizeMaxExtraInnings(seasonData?.settings?.maxExtraInnings ?? 12);
  // 勝敗・セーブ・ホールドの判定用（登板順とリードの移り変わり。自動シミュと同じ帳簿）
  const decisionLogRef = useRef(createDecisionLog());
  // イニングごとの得点（9回まで）
  const [inningScores, setInningScores] = useState({
    away: [null, null, null, null, null, null, null, null, null],
    home: [null, null, null, null, null, null, null, null, null]
  });
  // 延長イニングの得点（10回以降）
  const [extraInningScores, setExtraInningScores] = useState({
    away: [],
    home: []
  });
  // チーム別安打・エラー
  const [teamHits, setTeamHits] = useState({ home: 0, away: 0 });
  const [teamErrors, setTeamErrors] = useState({ home: 0, away: 0 });
  const [count, setCount] = useState({ balls: 0, strikes: 0 });
  const [bases, setBases] = useState([false, false, false]);
  const [outs, setOuts] = useState(0);
  const [remainingPitches, setRemainingPitches] = useState(0);  // 残り投球数（自動投球用）
  // 采配 state（打撃方針/守備シフト/盗塁/エンドラン/敬遠）を1箇所に集約。
  // 詳細は src/game/useGameStrategy.js 参照。
  const strategy = useGameStrategy();
  const {
    battingApproach, pitchAim, pitchTypeIndex,
    setBattingApproach, setPitchAim, setPitchTypeIndex,
    triggerSteal, triggerHitAndRun, triggerIntentionalWalk,
    batGuessType, batGuessZone, setBatGuessType, setBatGuessZone,
  } = strategy;   // 〜Ref は managed/ の各場面が ctx.strategy から読む
  const [simMode, setSimMode] = useState(null); // 'out' | 'end' | null
  const outOccurredRef = React.useRef(false); // アウト発生フラグ
  // 打席ごとの配球メモリ（前球の位置・球速・引き出し）。自動シミュレーションと同じ
  // モデルを共有する（src/game/pitchSequence.js）。打者が変わったら作り直す。
  const pitchSeqRef = React.useRef({ key: null, seq: createSequence() });

  // --- 自責点（防御率）判定用 ---
  // 自動シミュと同じ追い方。(a) **失策で出塁した走者本人**（塁に置いた走者の
  // `onError`。塁を移っても値ごと動くので追随する）の生還と、
  // (b) 失策が無ければ既に3アウトだった後の得点 を非自責とする。
  // ⚠ かつては「失策で出塁した走者の在塁数」をイニング単位で数える近似で、
  //    誰が還ったかを見ていなかった（失策の走者が残塁して別の走者が還っても非自責になった）。
  // (b) の「免れたアウト数」だけはイニング単位で持つ（自動シミュの `inningErrorOuts` と同じ）。
  const inningErrorOutsRef = React.useRef(0);
  // イニング開始時に呼ぶ
  const resetEarnedRunTracking = () => {
    inningErrorOutsRef.current = 0;
  };
  // 失点のうち自責点となる数を返す。unearned は生還した走者のうち失策出塁だった数
  const takeEarnedRuns = (runs, currentOuts, unearned = 0) => {
    if (runs <= 0) return 0;
    if ((currentOuts + inningErrorOutsRef.current) >= 3) return 0; // (b) 想定3アウト後は全て非自責
    return Math.max(0, runs - unearned);                            // (a) 失策出塁の走者ぶん
  };
  // 犠飛・暴投・スクイズ等の失点を現在の投手の個人成績にも反映する。
  // （これらは従来ボックススコア用の集計にしか加算されておらず、
  //   個人の失点・防御率に載っていなかった）
  const recordRunsToCurrentPitcher = (runs, currentOuts, unearned = 0) => {
    if (runs <= 0) return;
    const p = getCurrentPitcher();
    if (!p) return;
    const defenseTeamType = isTopInning ? 'home' : 'away';
    const earned = takeEarnedRuns(runs, currentOuts, unearned);
    updatePitcherStats(p.id, defenseTeamType, {
      runsAllowed: runs,
      earnedRuns: earned,
    });
  };
  
  // チームシステム（ホーム vs アウェイ対戦機能）
  const [homeTeam, setHomeTeam] = useState({
    name: "",
    players: [],
    currentBatterOrder: 1
  });

  const [awayTeam, setAwayTeam] = useState({
    name: "",
    players: [],
    currentBatterOrder: 1
  });

  // TEAMS_DATAからチームデータを初期化（allTeamsを使用）
  useEffect(() => {
    if (TEAMS_DATA && allTeams.length >= 2) {
      const homeTeamName = allTeams[0];
      const awayTeamName = allTeams[1];
      const homeTeamData = TEAMS_DATA[homeTeamName];
      const awayTeamData = TEAMS_DATA[awayTeamName];

      if (homeTeamData && homeTeamData.players && homeTeamData.players.length > 0) {
        setHomeTeam({
          name: homeTeamName,
          players: homeTeamData.players.map(p => ({
            ...p,
            isStarter: (p.battingOrder > 0 && p.battingOrder <= 9) || (LEAGUE_SETTINGS.useDH && p.position === 'pitcher' && p._isStartingPitcher),
            hasSubbedOut: false,
            originalPosition: p.position
          })),
          currentBatterOrder: 1
        });
      }

      if (awayTeamData && awayTeamData.players && awayTeamData.players.length > 0) {
        setAwayTeam({
          name: awayTeamName,
          players: awayTeamData.players.map(p => ({
            ...p,
            isStarter: (p.battingOrder > 0 && p.battingOrder <= 9) || (LEAGUE_SETTINGS.useDH && p.position === 'pitcher' && p._isStartingPitcher),
            hasSubbedOut: false,
            originalPosition: p.position
          })),
          currentBatterOrder: 1
        });
      }
    }
  }, [allTeams]);
  
  
  // 選手成績更新関数（元の定義を維持）
  // ⚠ **増分を渡すこと**（`{ atBats: 1 }`）。以前は呼び出し側が「描画時点の値 + 1」を
  //    絶対値で渡しており、1球の中で2回更新すると後の更新が前を上書きしていた
  //    （併殺の2つ目のアウト・スクイズの走者と打者の2アウトが投手に付かなかった）。
  //    ここで state の最新値に足す
  const addDeltas = (base, deltas) => {
    const next = { ...(base || {}) };
    for (const [k, v] of Object.entries(deltas)) next[k] = (next[k] || 0) + (v || 0);
    return next;
  };
  const updateBatterStats = (playerId, teamType, statDeltas) => {
    const setTeam = teamType === 'home' ? setHomeTeam : setAwayTeam;
    setTeam(prev => ({
      ...prev,
      players: prev.players.map(p =>
        p.id === playerId
          ? {
              ...p,
              stats: { ...(p.stats || {}), batting: addDeltas(p.stats?.batting, statDeltas) },
              gameStats: addDeltas(p.gameStats, statDeltas)
            }
          : p
      )
    }));
  };

  const addAtBatResult = (playerId, teamType, label) => {
    const setTeam = teamType === 'home' ? setHomeTeam : setAwayTeam;
    setTeam(prev => ({
      ...prev,
      players: prev.players.map(p =>
        p.id === playerId
          ? { ...p, gameStats: { ...(p.gameStats || {}), atBatResults: [...(p.gameStats?.atBatResults || []), label] } }
          : p
      )
    }));
  };

  const updatePitcherStats = (playerId, teamType, statUpdates) => {   // 増分（上の⚠）
    const setTeam = teamType === 'home' ? setHomeTeam : setAwayTeam;
    setTeam(prev => ({
      ...prev,
      players: prev.players.map(p =>
        p.id === playerId
          ? { ...p, stats: { ...(p.stats || {}), pitching: addDeltas(p.stats?.pitching, statUpdates) } }
          : p
      )
    }));
  };

  // 打順変更関数（クリックベース）
  const handleBatterClick = (teamType, battingOrder) => {
    const setTeam = teamType === 'home' ? setHomeTeam : setAwayTeam;
    const selectedBatter = teamType === 'home' ? selectedBatterHome : selectedBatterAway;
    const setSelectedBatter = teamType === 'home' ? setSelectedBatterHome : setSelectedBatterAway;

    if (selectedBatter === null) {
      // 1人目を選択
      setSelectedBatter(battingOrder);
    } else if (selectedBatter === battingOrder) {
      // 同じ選手をクリック -> 選択解除
      setSelectedBatter(null);
    } else {
      // 2人目をクリック -> 打順のみ入れ替え（守備位置は選手に付いたまま）
      setTeam(prev => {
        const players = prev.players.map(p => {
          if (p.battingOrder === selectedBatter) {
            // player1: 打順のみ変更、守備位置はそのまま
            return { ...p, battingOrder: battingOrder };
          } else if (p.battingOrder === battingOrder) {
            // player2: 打順のみ変更、守備位置はそのまま
            return { ...p, battingOrder: selectedBatter };
          }
          return p;
        });

        return { ...prev, players };
      });
      setSelectedBatter(null);
    }
  };

  // 守備位置変更関数（クリックベース）
  const handlePositionClick = (teamType, playerId) => {
    const setTeam = teamType === 'home' ? setHomeTeam : setAwayTeam;
    const selectedPosition = teamType === 'home' ? selectedPositionHome : selectedPositionAway;
    const setSelectedPosition = teamType === 'home' ? setSelectedPositionHome : setSelectedPositionAway;

    if (selectedPosition === null) {
      // 1人目を選択
      setSelectedPosition(playerId);
    } else if (selectedPosition === playerId) {
      // 同じ選手をクリック -> 選択解除
      setSelectedPosition(null);
    } else {
      // 2人目をクリック -> 守備位置を入れ替え
      setTeam(prev => {
        const players = [...prev.players];
        const player1 = players.find(p => p.id === selectedPosition);
        const player2 = players.find(p => p.id === playerId);

        if (player1 && player2) {
          const tempPosition = player1.position;
          player1.position = player2.position;
          player2.position = tempPosition;
          // ⚠ DH は守備位置ではなく `_isDH` の印で持つ（position は本来の守備位置のまま）。
          //    印も入れ替えないと、DH と野手を入れ替えても表の上で何も変わらない
          const p1DH = !!player1._isDH;
          if (player2._isDH) player1._isDH = true; else delete player1._isDH;
          if (p1DH) player2._isDH = true; else delete player2._isDH;
        }

        return { ...prev, players };
      });
      setSelectedPosition(null);
    }
  };

  // [SECTION: SUBSTITUTE] 選手交代ハンドラー → managed/substitution.js
  const handleSubstituteClick = (teamType, playerId) => executeSubstituteClick(managedCtx, teamType, playerId);

  // 現在の打者・投手・捕手管理（対戦モード対応）
  
  // 攻撃チームを取得
  const getOffenseTeam = () => isTopInning ? awayTeam : homeTeam;
  const getDefenseTeam = () => isTopInning ? homeTeam : awayTeam;
  
  // 現在の打順を取得
  const currentBatterOrder = isTopInning ? awayTeam.currentBatterOrder : homeTeam.currentBatterOrder;
  
  // 現在の打者を取得（攻撃チームから）
  const getCurrentBatter = () => {
    const team = getOffenseTeam();
    return team.players.find(p => p.battingOrder === team.currentBatterOrder) || team.players[0];
  };
  
  // 打者を塁に置くときの走者（誰が塁に居るかを識別する。baseState.js）
  const batterAsRunner = (onError = false) => makeRunner(getCurrentBatter(), isTopInning ? 'away' : 'home', onError);

  // 現在の投手を取得（守備チームから）
  const getCurrentPitcher = () => {
    const team = getDefenseTeam();
    return team.players.find(p => p.isStarter && p.position === 'pitcher') || team.players[8];
  };

  // 現在の捕手を取得（守備チームから）
  const getCurrentCatcher = () => {
    const team = getDefenseTeam();
    return team.players.find(p => p.isStarter && p.position === 'catcher' && !p._isDH) || team.players[7];
  };

  // CPU の采配（代打・守備固め・継投）は自動の試合と同じ決まり（cpuTactics.js）。
  // 帳簿（救援の記録・先発のダメージ・投手ごとのスタミナ）は1試合のあいだこの ref に持つ。
  // ⚠ 以前は aiManager.js の別の決まりで、「おまかせ」を切ると CPU の球団まで
  //    一度も投手を代えなかった。いまは CPU の球団はいつも、自分の球団は「おまかせ」のときだけ
  const tacticsMemoryRef = useRef(createManagedTacticsMemory());
  // 投げる前に CPU の采配を走らせる。交代があれば true（その球は投げずに交代だけを反映する）
  const applyCpuTactics = () => {
    const { changed, updates, messages } = runManagedTactics({
      memory: tacticsMemoryRef.current, homeTeam, awayTeam, inning, isTopInning, outs, score, bases,
      controls: {
        home: homeTeam.name !== userTeamName || autoManagerMode,
        away: awayTeam.name !== userTeamName || autoManagerMode,
      },
    });
    const patch = (map) => (prev) => (map.size === 0 ? prev : {
      ...prev,
      players: prev.players.map(p => (map.has(p.id) ? { ...p, ...map.get(p.id) } : p)),
    });
    if (updates.home.size) setHomeTeam(patch(updates.home));
    if (updates.away.size) setAwayTeam(patch(updates.away));
    if (messages.length) {
      setGameLog(prev => appendGameLog(prev, ...messages.map(description => ({ description, isSpecial: true }))));
    }
    return changed;
  };

  // 次の打者に進む（攻撃チームの打順を進める）
  const advanceBatter = () => {
    if (isTopInning) {
      setAwayTeam(prev => ({
        ...prev,
        currentBatterOrder: prev.currentBatterOrder >= 9 ? 1 : prev.currentBatterOrder + 1
      }));
    } else {
      setHomeTeam(prev => ({
        ...prev,
        currentBatterOrder: prev.currentBatterOrder >= 9 ? 1 : prev.currentBatterOrder + 1
      }));
    }
  };
  
  // 現在のスタミナを管理
  const [currentStamina, setCurrentStamina] = useState(200);

  const [gameLog, setGameLog] = useState([]);
  const [lastResult, setLastResult] = useState(null);
  const [isAutoSimulating, setIsAutoSimulating] = useState(false);
  
  
  // ⚠ ここに **打者・投手・捕手の成績3種**（batterStats / pitcherStats /
  //    catcherStats）の useState が31行あったが、**書き込み52箇所・読み出し0**で
  //    一度も描画されていなかったので除去した。1球ごとに setState していたので、
  //    誰も見ないデータのために再描画コストだけ払っていたことになる
  //    （`lastGameResults` / 打球統計4種 と同じ defect。これで3度目）。
  //    ⚠ 選手ごとの成績は `updateBatterStats` / `updatePitcherStats`（別物・現役）が
  //    `player.stats` に積んでおり、画面もシーズン集計もそちらを読む。
  //
  // ⚠ ここに打球統計4種（battedBallStats / …Type / …Direction / …Area）の
  //    useState が58行あったが、**一度も描画されていなかった**ので除去した。
  //    2つは打球のたびに setState していて、誰も見ないデータのために
  //    再描画コストだけ払っていた（`lastGameResults` と同じ defect）。
  //    リセット側（gameControls.js）にも同じ形が52行あり、二重定義でもあった。
  //    復活させるなら**描く場所を先に決めてから**にすること。

  // [SECTION: GAME_HANDLERS] 投球・バントの処理 → managed/ に場面ごとに抽出済み（ここは ctx とラッパーのみ）
  //   1球の計算（pitchEngine.js へ人の指示を渡す）   managed/simulatePitch.js
  //   1球の結果（ボール〜アウト）                    managed/pitchResult.js・runners.js（安打の進塁・守備の記録）
  //   暴投・盗塁                                    managed/wildPitchSteal.js
  //   3アウト・サヨナラ                              managed/pitchInningEnd.js
  //   バント                                        managed/bunt.js
  //   選手交代                                      managed/substitution.js
  // ⚠ managedCtx は**描画のたびに**作り直す（ref に入れて持ち越さない）。中の state の値は
  //    その描画の時点のもので、前の内側の関数（throwPitch など）が閉じ込めていた値と同じ。
  //    自動投球の effect は、その描画の throwPitch（＝その描画の managedCtx）を setTimeout で呼ぶ
  const managedCtx = {
    // state の値（この描画の時点）
    count, outs, bases, score, inning, isTopInning, gameOver, gameStarted,
    inningScores, extraInningScores, homeTeam, awayTeam, maxExtraInnings, userTeamName, ballEffects,
    selectedSubstituteHome, selectedSubstituteAway,
    // setter
    setCount, setOuts, setBases, setScore, setInning, setIsTopInning, setGameOver,
    setInningScores, setExtraInningScores, setTeamHits, setTeamErrors,
    setGameLog, setLastResult, setHomeTeam, setAwayTeam, setCurrentStamina,
    setSelectedSubstituteHome, setSelectedSubstituteAway,
    // ref と采配（useGameStrategy）
    strategy, pitchSeqRef, tacticsMemoryRef, outOccurredRef, inningErrorOutsRef,
    // フックの中の手続き（この描画の state を閉じ込めたもの）
    getCurrentBatter, getCurrentPitcher, getCurrentCatcher, getDefenseTeam, batterAsRunner,
    applyCpuTactics, advanceBatter,
    updateBatterStats, updatePitcherStats, addAtBatResult,
    takeEarnedRuns, recordRunsToCurrentPitcher, resetEarnedRunTracking,
  };

  // [SECTION: THROW_PITCH] → managed/throwPitch.js（投球シミュレーション本体）
  const throwPitch = () => executeThrowPitch(managedCtx);

  // [SECTION: BUNT] バント実行ハンドラー（手動操作モード用）→ managed/bunt.js
  const handleBunt = () => executeBunt(managedCtx);

  // ゲームコントロール関数（gameControls.jsからインポート済み、stateバインド用ラッパー）
  const gameControlsCtx = {
    isSubstituting, setCount, setBases, setOuts, setInning, setScore,
    setGameOver, setRemainingPitches, setSimMode, outOccurredRef,
    setInningScores, setExtraInningScores,
    setTeamHits, setTeamErrors, setIsTopInning,
    setGameLog, setLastResult,
    setHomeTeam, setAwayTeam, setCurrentStamina,
    setIsAutoSimulating
  };
  // [SECTION: GAME_CONTROLS] → gameControls.js に抽出済み（ラッパーのみ）
  // 1試合のあいだだけ持つ ref を作り直す（試合をまたいで持ち越さない）。
  // ⚠ 以前は CPU の采配の帳簿だけを作り直し、自責点の「免れたアウト数」と配球の記憶は
  //    前の試合の最後の回のものが次の試合の1回に残っていた（同じ打者が先頭なら配球も続きから）
  const resetPerGameRefs = () => {
    tacticsMemoryRef.current = createManagedTacticsMemory();
    inningErrorOutsRef.current = 0;
    pitchSeqRef.current = { key: null, seq: createSequence() };
  };
  const resetGame = () => {
    resetPerGameRefs();
    executeResetGame(gameControlsCtx);
  };
  const startSimMode = (mode) => executeStartSimMode(gameControlsCtx, mode);

  // 残り投球数がある場合は自動的に投球を続ける
  React.useEffect(() => {
    if (remainingPitches > 0 && !gameOver) {
      const timer = setTimeout(() => {
        throwPitch();
        setRemainingPitches(prev => prev - 1);
      }, 1);  // 1msごとに投球
      return () => clearTimeout(timer);
    } else if (remainingPitches === 0 && isAutoSimulating && !simMode) {
      setIsAutoSimulating(false);
    }
  }, [remainingPitches, gameOver]);

  // simMode による自動投球ループ
  React.useEffect(() => {
    if (!simMode || gameOver) {
      if (simMode) {
        setSimMode(null);
        setIsAutoSimulating(false);
      }
      return;
    }
    if (simMode === 'out' && outOccurredRef.current) {
      // アウト発生で停止
      setSimMode(null);
      setIsAutoSimulating(false);
      outOccurredRef.current = false;
      return;
    }
    const timer = setTimeout(() => {
      throwPitch();
      // throwPitch内でoutOccurredRefが更新される → 次のレンダーで判定
    }, 1);
    return () => clearTimeout(timer);
  });

  // AccordionSection, Sidebar: GameUIComponentsからimport済み

  // 采配モード: 試合セットアップ（DateProgressScreenから呼ばれる）
  // 采配モード関数（gameSetup.jsからインポート済み、stateバインド用ラッパー）
  const gameSetupCtx = {
    setCount, setBases, setOuts, setInning, setScore, setGameOver,
    setGameStarted, setRemainingPitches, setSimMode, outOccurredRef,
    setInningScores, setExtraInningScores,
    setTeamHits, setTeamErrors, setIsTopInning,
    setGameLog, setLastResult,
    setHomeTeam, setAwayTeam, setCurrentStamina,
    setManagedGameInfo, managedGameInfoRef, setScreenMode
  };
  // [SECTION: GAME_SETUP] → gameSetup.js に抽出済み（ラッパーのみ）
  // 試合を始める（以前は試合前のスタメン画面の「試合開始」だけが呼んでいた）
  const startManagedGame = () => {
    // ⚠ 帳簿は effect（gameStarted の変化）に頼らず、ここで作り直す。2試合目は準備の
    //    setGameStarted(false) とこの true が同じ描画にまとまり、値が変わらないので effect が走らない
    //    （前の試合の投手・先発の印・リードが残り、勝敗投手を誤った。監査16）
    decisionLogRef.current = createDecisionLog();
    setGameStarted(true);
    setSelectedBatterAway(null);
    setSelectedBatterHome(null);
    setSelectedPositionAway(null);
    setSelectedPositionHome(null);
    // 各選手のgameStatsを初期化
    const freshStats = (prev) => ({
      ...prev,
      players: prev.players.map(p => ({
        ...p,
        gameStats: { atBats: 0, hits: 0, homeruns: 0, rbis: 0, strikeouts: 0, atBatResults: [],
          fieldingChances: 0, fieldErrors: 0, assists: 0 }
      }))
    });
    setAwayTeam(freshStats);
    setHomeTeam(freshStats);
  };
  // `gameInfo.autoManager`: 試合前の窓で選んだ「おまかせ采配」の入／切。
  // `gameInfo.startNow`: 試合前の窓でスタメンを決めてきたので、2つ目のスタメン画面を出さずに始める
  //   （UI点検 S9。以前はここで「野球シミュレーター」の見出しの画面がもう一度スタメンを並べ、
  //   試合前の窓へ戻る手段も無かった）
  const setupManagedGame = (gameInfo) => {
    // CPU の采配の帳簿・自責点・配球の記憶は1試合ごとに作り直す
    resetPerGameRefs();
    const { autoManager, startNow, ...info } = gameInfo || {};
    if (typeof autoManager === 'boolean') setAutoManagerMode(autoManager);
    const ready = executeSetupManagedGame(gameSetupCtx, info);
    // ⚠ 準備（両チームの state を作り直す）のあとに積むこと。`startManagedGame` の更新は関数の形なので、
    //    同じ描画の中で準備の値の上に重なる
    if (startNow && ready) startManagedGame();
  };
  // 試合中に切り替えた入／切も、次の試合前の窓の初期値にする
  useEffect(() => { setAutoManagerPref(autoManagerMode); }, [autoManagerMode]);

  // 試合中の両チームの投手とリードを記録する（帳簿は startManagedGame で作り直す）。
  // ⚠ 以前の采配モードは「先発が5回以上なら先発の勝ち」「最少アウトの投手＝最後の投手」
  //    という推定で勝敗を付けており、0-0で5回に降りた先発に勝ちが付いていた
  const currentPitcherIdOf = (team) =>
    team?.players?.find(p => p.isStarter && p.position === 'pitcher')?.id ?? null;
  // 画面のスタミナの棒は、いま守っている投手のもの（スタミナは投手ごとに帳簿に持つ）。
  // 人の継投・CPU の継投・攻守交代のどれでも、ここが計算と同じ `staminaOf` から描き直す。
  // ⚠ `pitching` の無い選手（野手を投手の位置に入れた）でも計算は `staminaOf` の既定値で投げるので、
  //    ここで飛ばすと前の投手の棒が残っていた
  useEffect(() => {
    if (!gameStarted) return;
    const p = getCurrentPitcher();
    // `getCurrentPitcher` は投手が見つからないと9番目の選手を返すので、投手の位置に居る選手に限る
    if (p?.position === 'pitcher') setCurrentStamina(staminaOf(tacticsMemoryRef.current, p));
  }, [gameStarted, isTopInning, homeTeam, awayTeam]);
  useEffect(() => {
    if (!gameStarted) return;
    observeDecisionLog(decisionLogRef.current, {
      score, pitcherIds: { home: currentPitcherIdOf(homeTeam), away: currentPitcherIdOf(awayTeam) },
    });
  }, [gameStarted, score.home, score.away, homeTeam, awayTeam]);

  const handleManagedGameEnd = () => executeHandleManagedGameEnd({
    managedGameInfoRef, score, homeTeam, awayTeam, decisionLog: decisionLogRef.current,
    seasonData, setSeasonData, selectedMonth, setSelectedMonth,
    setManagedGameInfo, setScreenMode, setManagementView
  });

  return {
    autoManagerMode,
    awayTeam,
    ballEffects,
    bases,
    batGuessType,
    batGuessZone,
    battingApproach,
    count,
    currentBatterOrder,
    currentStamina,
    decisionLogRef,
    extraInningScores,
    gameEndPanelRef,
    gameLog,
    gameOver,
    gameStarted,
    getCurrentBatter,
    getCurrentCatcher,
    getCurrentPitcher,
    handleBatterClick,
    handleBunt,
    handleManagedGameEnd,
    handlePositionClick,
    handleSubstituteClick,
    homeTeam,
    inning,
    inningScores,
    isAutoSimulating,
    isTopInning,
    lastResult,
    managedGameInfo,
    outs,
    pitchAim,
    pitchSeqRef,
    pitchTypeIndex,
    resetGame,
    score,
    selectedBatterAway,
    selectedBatterHome,
    selectedPositionAway,
    selectedPositionHome,
    selectedSubstituteAway,
    selectedSubstituteHome,
    setAutoManagerMode,
    setAwayTeam,
    setBatGuessType,
    setBatGuessZone,
    setBattingApproach,
    setCurrentStamina,
    setGameLog,
    setGameStarted,
    setHomeTeam,
    setIsAutoSimulating,
    setPitchAim,
    setPitchTypeIndex,
    setRemainingPitches,
    setSelectedBatterAway,
    setSelectedBatterHome,
    setSelectedPositionAway,
    setSelectedPositionHome,
    setShowBenchAway,
    setShowBenchHome,
    setShowSubModal,
    setSimMode,
    setSubModalSelected,
    setupManagedGame,
    startManagedGame,
    showBenchAway,
    showBenchHome,
    showSubModal,
    startSimMode,
    subModalSelected,
    teamErrors,
    teamHits,
    throwPitch,
    triggerHitAndRun,
    triggerIntentionalWalk,
    triggerSteal,
  };
}
