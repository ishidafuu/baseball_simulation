// 自動の試合のバント: するかどうか（CPU の判断）と、転がした結果
import { tacticalChance } from '../../online/tactics.js';
import { classifyBuntContact, rollBuntQuality, buntFieldDefense, buntThrowOutChance, squeezeHomeThrowChance } from '../bunting.js';

// バント実行（結果判定）
export const executeBunt = (buntType, batterPlayer, pitcherPlayer, catcherPlayer, defense, bases, outs) => {
  const buntSkill = batterPlayer.batting?.bunt || 30;
  const meet = batterPlayer.batting?.meet || 50;
  const speed = batterPlayer.physical?.speed || 50;

  // Step 1: フェア/ファウル/フライ判定（式は `bunting.js` で采配モードと共有）
  const contact = classifyBuntContact(Math.random() * 100, buntSkill, meet);
  if (contact === 'popup') return { type: 'bunt_popup' };
  if (contact === 'foul') return { type: 'bunt_foul' };

  // Step 2: バントの質
  const quality = rollBuntQuality(buntSkill, meet);

  // Step 3: 守備の送球アウト判定
  const avgFieldDef = buntFieldDefense(
    defense.pitcher?.defense, defense.first?.defense,
    defense.third?.defense, catcherPlayer?.fielding?.defense);
  const batterOut = Math.random() * 100 < buntThrowOutChance(buntType, speed, quality, avgFieldDef);

  // スクイズ時の本塁送球判定（3塁走者のセーフ/アウト）
  let squeezeRunnerSafe = true;
  if (buntType === 'squeeze' && bases[2]) {
    squeezeRunnerSafe = Math.random() * 100 >= squeezeHomeThrowChance(quality, avgFieldDef);
  }

  return { type: 'bunt_fair', batterOut, quality, buntType, squeezeRunnerSafe };
};

// バントAI判定
export const decideBunt = (batter, offenseTeam, gameState) => {
  const { bases, outs } = gameState;
  const myScore = gameState.isTopInning ? gameState.score.away : gameState.score.home;
  const oppScore = gameState.isTopInning ? gameState.score.home : gameState.score.away;
  const scoreDiff = myScore - oppScore;
  const isCloseGame = Math.abs(scoreDiff) <= 2;
  const buntSkill = batter.batting?.bunt || 30;
  const batterTotal = (batter.batting?.meet || 0) + (batter.batting?.power || 0);
  const batterSpeed = batter.physical?.speed || 50;
  // ⚠ 「投手が打席に立っている」は**その試合の守備位置**で見る。登録や能力
  //    （`isPitcherPlayer` はスタミナ100以上も投手とみなす）で見ると、野手で出ている
  //    二刀流の投手まで投手扱いになり、送りバントや代打の対象になっていた
  const isPitcherBatter = batter.position === 'pitcher';

  // スクイズ: 3塁ランナー、1アウト、接戦、バント能力40以上
  if (bases[2] && outs === 1 && isCloseGame && buntSkill >= 40) {
    const squeezeChance = isPitcherBatter ? 0.60 :
                          (buntSkill >= 60 && batterTotal < 110) ? 0.40 :
                          (buntSkill >= 50) ? 0.25 : 0.10;
    if (Math.random() < tacticalChance(squeezeChance, offenseTeam.onlineTactics?.squeeze)) return 'squeeze';
  }

  // 犠打: 1塁or2塁ランナー、0-1アウト、弱打者or投手
  if ((bases[0] || bases[1]) && !bases[2] && outs <= 1) {
    const shouldSacrifice = isPitcherBatter ||
                            (batterTotal < 100 && buntSkill >= 35) ||
                            (buntSkill >= 60 && batterTotal < 120);
    if (shouldSacrifice) {
      const sacChance = isPitcherBatter ? 0.70 :
                        (gameState.inning >= 7 && isCloseGame) ? 0.50 : 0.35;
      if (Math.random() < tacticalChance(sacChance, offenseTeam.onlineTactics?.sacrificeBunt)) return 'sacrifice';
    }
  }

  // セーフティ: 俊足+バント巧者、0-1アウト
  if (batterSpeed >= 75 && buntSkill >= 55 && outs <= 1) {
    if (!bases[0] || (bases[0] && !bases[1] && !bases[2])) {
      const safetyChance = 0.05 + (batterSpeed - 75) * 0.003 + (buntSkill - 55) * 0.002;
      if (Math.random() < tacticalChance(safetyChance, offenseTeam.onlineTactics?.safetyBunt)) return 'safety';
    }
  }

  return null;
};
