import React, { useState } from 'react';
import { ScreenShell } from './GameUIComponents.jsx';
import { BattingSection, PhysicalSection, FieldingSection, PitchingSection } from './manual/AbilitySections.jsx';
import { ConditionSection } from './manual/ConditionSection.jsx';
import { FatigueSection } from './manual/FatigueSection.jsx';
import { FitnessSection } from './manual/FitnessSection.jsx';
import { PitchRolesSection, PitchSubstitutionSection } from './manual/PitcherUsageSections.jsx';
import { PitchCallingSection } from './manual/PitchCallingSection.jsx';
import { BatterReadSection } from './manual/BatterReadSection.jsx';
import { BallTypesSection } from './manual/BallTypesSection.jsx';
import { BattedBallSection } from './manual/BattedBallSection.jsx';
import { TraitsSection } from './manual/TraitsSection.jsx';
import { CampMainSection, CampSubSection, CampGrowthSection, CampDispatchSection } from './manual/CampSections.jsx';
import { GrowthSection } from './manual/GrowthSection.jsx';
import { CareerSection } from './manual/CareerSection.jsx';
import { GameflowSection } from './manual/GameflowSection.jsx';

const CATEGORIES = [
  { id: 'batting', label: '打撃能力' },
  { id: 'physical', label: '身体能力' },
  { id: 'fielding', label: '守備能力' },
  { id: 'pitching', label: '投手能力' },
  { id: 'condition', label: 'コンディション' },
  { id: 'fatigue', label: '体力・スタミナ・疲労' },
  { id: 'fitness', label: '守備位置適性' },
  { id: 'pitchRoles', label: '投手起用ロール' },
  { id: 'pitchSubstitution', label: '降板ルール' },
  { id: 'pitchCalling', label: '配球とコース' },
  { id: 'batterRead', label: '打者の読みと振り方' },
  { id: 'ballTypes', label: '球種と持ち球' },
  { id: 'battedBall', label: '打球と守備' },
  { id: 'traits', label: '選手特性' },
  { id: 'campMain', label: 'キャンプ：メイン練習' },
  { id: 'campSub', label: 'キャンプ：サブ練習' },
  { id: 'campGrowth', label: 'キャンプ：成長システム' },
  { id: 'campDispatch', label: 'キャンプ：派遣' },
  { id: 'growth', label: '年次成長' },
  { id: 'career', label: '進路とドラフト' },
  { id: 'gameflow', label: 'ゲームフロー' },
];

// 項目 id → 本文の部品。本文は src/components/manual/ に場面ごとに分けてある
const SECTIONS = {
  batting: BattingSection,
  physical: PhysicalSection,
  fielding: FieldingSection,
  pitching: PitchingSection,
  condition: ConditionSection,
  fatigue: FatigueSection,
  fitness: FitnessSection,
  pitchRoles: PitchRolesSection,
  pitchSubstitution: PitchSubstitutionSection,
  pitchCalling: PitchCallingSection,
  batterRead: BatterReadSection,
  ballTypes: BallTypesSection,
  battedBall: BattedBallSection,
  traits: TraitsSection,
  campMain: CampMainSection,
  campSub: CampSubSection,
  campGrowth: CampGrowthSection,
  campDispatch: CampDispatchSection,
  growth: GrowthSection,
  career: CareerSection,
  gameflow: GameflowSection,
};

const ManualContent = ({ category }) => {
  const Section = SECTIONS[category];
  return Section ? <Section /> : null;
};

const ManualScreen = ({ onBack }) => {
  const [selectedCategory, setSelectedCategory] = useState('batting');

  return (
    <ScreenShell width="mid" className="text-white">
        {/* ヘッダー。⚠ 見出しは地色（明るい紙）の上なので text-ink / text-ink-sub。
            白・gray-300 のままだと 2.2:1 / 1.3:1 でほとんど見えなかった */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-baseline gap-3">
            <h1 className="text-xl font-bold text-ink">マニュアル</h1>
            <span className="text-ink-sub text-sm">ゲーム辞典</span>
          </div>
          <button
            onClick={onBack}
            className="btn-secondary px-4 py-2 rounded-lg transition"
          >
            ← 戻る
          </button>
        </div>

        <div className="flex gap-4">
          {/* カテゴリナビ */}
          <div className="w-44 shrink-0">
            <div className="flex flex-col gap-1">
              {CATEGORIES.map(cat => (
                <button
                  key={cat.id}
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`text-left px-3 py-2 rounded-lg text-sm transition ${
                    selectedCategory === cat.id
                      ? 'seg-on font-bold' : 'seg'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          {/* コンテンツ */}
          <div className="flex-1 min-w-0">
            {/* ⚠ 本文のカードは不透明（bg-surface-2）にする。半透明（gray-800/60）だと
                明るい地色が透けて灰色になり、本文の gray-300/400 が 2.5:1 前後まで落ちていた */}
            <div className="bg-surface-2 rounded-xl p-4 border border-gray-700/50">
              <h2 className="text-lg font-bold mb-4 text-blue-300 border-b border-gray-700 pb-2">
                {CATEGORIES.find(c => c.id === selectedCategory)?.label}
              </h2>
              <ManualContent category={selectedCategory} />
            </div>
          </div>
        </div>
    </ScreenShell>
  );
};

export default ManualScreen;
