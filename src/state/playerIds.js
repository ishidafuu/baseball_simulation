import { TEAMS_DATA, releasedPlayersPool } from '../teams-data.js';
import { universityPool, highSchoolPool } from './schoolPools.js';

let lastIssuedId = 0;

export const getPlayerIdCounter = () => lastIssuedId;

export const setPlayerIdCounter = value => {
  lastIssuedId = Number.isSafeInteger(value) && value >= 0 ? value : 0;
};

/**
 * 世界の選手（球団・高校・大学・自由契約）が使っている id の集合。`skipTeams` の球団の選手は数えない。
 * ⚠ 種から作る選手（オンラインの初期メンバーのセット）は世界と別に id を振るので、
 *    名簿に入れるときにこれと重ならないか確かめる（`renumberClashingIds`）。
 */
export const takenPlayerIds = ({ skipTeams = [] } = {}) => {
  const skip = new Set(skipTeams);
  const ids = new Set();
  const include = player => {
    if (Number.isSafeInteger(player?.id)) ids.add(player.id);
  };
  for (const [name, team] of Object.entries(TEAMS_DATA)) {
    if (skip.has(name)) continue;
    for (const player of team.players || []) include(player);
  }
  for (const player of highSchoolPool.players || []) include(player);
  for (const cohort of Object.values(universityPool)) {
    if (Array.isArray(cohort)) for (const entry of cohort) include(entry?.player || entry);
  }
  for (const player of releasedPlayersPool) include(player);
  return ids;
};

/**
 * `teamNames` の球団の選手のうち、世界のほかの選手と id が重なる人に新しい id を振る（重ならなければ何もしない）。
 * 同じ id の選手が2人居ると、トライアウトでクラブから来た人と同じ id になり「同じ選手が2球団」に見える
 * （10年シミュの種22。初期メンバーのセットの id は `種 × 1000 + 番号` で、企業・クラブの id と重なる）。
 * ⚠ 打順・投手起用は id で持つので、呼ぶ側は付け替えた**後で**作り直すこと。
 * @returns {number} 付け替えた人数
 */
export const renumberClashingIds = teamNames => {
  const used = takenPlayerIds({ skipTeams: teamNames });
  let next = null;
  let count = 0;
  for (const name of teamNames) {
    for (const player of TEAMS_DATA[name]?.players || []) {
      if (used.has(player.id)) {
        next ??= reservePlayerIds();
        player.id = next();
        count += 1;
      }
      used.add(player.id);
    }
  }
  return count;
};

// 未所属の候補も同一セッションでは再発行しない。ロード後は全所属先の最大値から再開する。
export const reservePlayerIds = (minimum = 0) => {
  let maxId = Math.max(lastIssuedId, minimum - 1);
  const include = player => {
    if (Number.isSafeInteger(player?.id) && player.id > maxId) maxId = player.id;
  };
  for (const team of Object.values(TEAMS_DATA)) {
    for (const player of team.players || []) include(player);
  }
  for (const player of highSchoolPool.players || []) include(player);
  for (const cohort of Object.values(universityPool)) {
    if (Array.isArray(cohort)) for (const entry of cohort) include(entry?.player || entry);
  }
  for (const player of releasedPlayersPool) include(player);
  lastIssuedId = maxId;
  return () => ++lastIssuedId;
};
