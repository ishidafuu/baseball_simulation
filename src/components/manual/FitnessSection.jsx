import React from 'react';
import { Entry } from './Entry.jsx';

// マニュアル（ManualScreen）の守備位置適性の項目。項目 id との対応は ManualScreen.jsx の SECTIONS

export const FitnessSection = () => (
  <div className="space-y-4">
    <Entry title="守備位置適性（positionFitness）" range="0〜100">
      各守備位置での適性度。メインポジションは100、関連ポジションは65〜90、それ以外は30。
    </Entry>
    <Entry title="適性倍率の計算式">
      <code className="bg-surface-2 px-2 py-1 rounded text-sm text-green-300 block mt-1">
        適性倍率 = 0.5 + (適性値 / 100) × 0.5
      </code>
      <ul className="list-disc list-inside text-sm space-y-1 mt-2">
        <li>適性100 → 倍率1.0（100%の能力発揮）</li>
        <li>適性70 → 倍率0.85（85%の能力発揮）</li>
        <li>適性30 → 倍率0.65（65%の能力発揮）</li>
        <li>適性0 → 倍率0.5（50%の能力発揮）</li>
      </ul>
    </Entry>
    <Entry title="関連ポジション（サブポジ適性が高め）">
      <ul className="list-disc list-inside text-sm space-y-1 mt-1">
        <li><b>捕手</b> → ファースト</li>
        <li><b>一塁手</b> → サード（高）、捕手（中）</li>
        <li><b>二塁手</b> → ショート（高）、サード（中）</li>
        <li><b>三塁手</b> → ファースト・ショート（高）、セカンド（中）</li>
        <li><b>遊撃手</b> → セカンド・サード（高）</li>
        <li><b>外野手</b> → 他の外野ポジション（高）</li>
      </ul>
    </Entry>
    <Entry title="守備分析タブ">
      ラインナップ設定画面の「守備分析」タブで、各選手の守備位置適性と能力値を視覚的に確認できる。
    </Entry>
  </div>
);
