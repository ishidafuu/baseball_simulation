// 日程画面の右列の開け閉め・タブの state（大会のタブ・地域のタブ・大学リーグ・社会人の大会・ほかの球界）。
// DateProgressScreen.jsx から切り出したフック。
// ⚠ 大会が終わったら畳む effect は `useTournamentAutoCollapse` に分けてある。画面の effect の順番
//    （采配後の再開・次の試合まで・早送りの後）を変えないため、呼ぶ側は元の位置で呼ぶ。
import { useState, useEffect } from 'react';
import { WORLD_DATA } from '../../corporate/worldData.js';

export function useTournamentPanels(seasonData) {
  const [selectedRegionTab, setSelectedRegionTab] = useState(null);
  const [selectedBracketTab, setSelectedBracketTab] = useState('main');
  const [selectedRtRegionTab, setSelectedRtRegionTab] = useState(null);
  const [activeTournamentTab, setActiveTournamentTab] = useState(null);
  const [showOtherLeagues, setShowOtherLeagues] = useState(false);
  const [showCorporateTournaments, setShowCorporateTournaments] = useState(() => {
    const ct = WORLD_DATA.corporateToshitaikou;
    const cn = WORLD_DATA.corporateNihonSenshuken;
    const cc = WORLD_DATA.corporateClubSenshuken;
    const cr = WORLD_DATA.corporateRegionalTournament;
    return (
      (cr?.generated && cr?.phase !== 'done') ||
      (ct?.generated && !ct?.mainDone) ||
      (cn?.generated && !cn?.done) ||
      (cc?.generated && !cc?.done)
    ) || false;
  });
  const [showUniversityLeagues, setShowUniversityLeagues] = useState(false);
  const [showUcTournament, setShowUcTournament] = useState(() => {
    const uc = seasonData?.universityChampionship;
    return !!uc?.generated && !uc?.champion;
  });
  const [showMjTournament, setShowMjTournament] = useState(() => {
    const mj = seasonData?.meijiJingu;
    return !!mj?.generated && !mj?.champion;
  });
  const [expandedUniLeagues, setExpandedUniLeagues] = useState({});
  const [uniStandingsTab, setUniStandingsTab] = useState('fall'); // 'spring' | 'fall'
  const [expandedCorpTournaments, setExpandedCorpTournaments] = useState({});
  const [uniRtRegionTab, setUniRtRegionTab] = useState(null);
  // 右列の「ほかの球界」（自分のモードに関係しない大会・リーグ）。既定は畳む
  const [showOtherWorlds, setShowOtherWorlds] = useState(false);
  return {
    selectedRegionTab, setSelectedRegionTab,
    selectedBracketTab, setSelectedBracketTab,
    selectedRtRegionTab, setSelectedRtRegionTab,
    activeTournamentTab, setActiveTournamentTab,
    showOtherLeagues, setShowOtherLeagues,
    showCorporateTournaments, setShowCorporateTournaments,
    showUniversityLeagues, setShowUniversityLeagues,
    showUcTournament, setShowUcTournament,
    showMjTournament, setShowMjTournament,
    expandedUniLeagues, setExpandedUniLeagues,
    uniStandingsTab, setUniStandingsTab,
    expandedCorpTournaments, setExpandedCorpTournaments,
    uniRtRegionTab, setUniRtRegionTab,
    showOtherWorlds, setShowOtherWorlds,
  };
}

// 大会が終わったら畳み、始まったら開く（大学の大会・背景の社会人の大会）
export function useTournamentAutoCollapse(seasonData, { setShowUcTournament, setShowMjTournament, setShowCorporateTournaments }) {
  // 大学トーナメント終了時に自動折り畳み
  useEffect(() => {
    if (seasonData?.universityChampionship?.champion) setShowUcTournament(false);
    else if (seasonData?.universityChampionship?.generated) setShowUcTournament(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seasonData?.universityChampionship?.champion, seasonData?.universityChampionship?.generated]);

  useEffect(() => {
    if (seasonData?.meijiJingu?.champion) setShowMjTournament(false);
    else if (seasonData?.meijiJingu?.generated) setShowMjTournament(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seasonData?.meijiJingu?.champion, seasonData?.meijiJingu?.generated]);

  // 社会人トーナメント（背景世界）全終了時に自動折り畳み
  useEffect(() => {
    const ct = WORLD_DATA.corporateToshitaikou;
    const cn = WORLD_DATA.corporateNihonSenshuken;
    const cc = WORLD_DATA.corporateClubSenshuken;
    const cr = WORLD_DATA.corporateRegionalTournament;
    const anyGenerated = cr?.generated || ct?.generated || cn?.generated || cc?.generated;
    const anyActive = (
      (cr?.generated && cr?.phase !== 'done') ||
      (ct?.generated && !ct?.mainDone) ||
      (cn?.generated && !cn?.done) ||
      (cc?.generated && !cc?.done)
    );
    if (anyGenerated && !anyActive) setShowCorporateTournaments(false);
    else if (anyActive) setShowCorporateTournaments(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seasonData?.currentDate?.month, seasonData?.currentDate?.day]);
}
