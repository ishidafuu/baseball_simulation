import React from 'react';
import { Entry } from './Entry.jsx';

// マニュアル（ManualScreen）の打球と守備の項目。項目 id との対応は ManualScreen.jsx の SECTIONS

export const BattedBallSection = () => (
  <div className="space-y-4">
    <Entry title="打球の種類ごとに安打率が桁違いに違う">
      <b className="text-yellow-300">ライナーが最も安打になる打球</b>で、ゴロの3倍近い。
      <div className="bg-gray-700/50 rounded-lg p-2 mt-1">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">打球</th><th className="text-right py-1 px-2">発生率</th>
            <th className="text-right py-1 px-2">安打率</th><th className="text-right py-1 px-2">実データ</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2">ゴロ</td><td className="text-right px-2">42%</td><td className="text-right px-2">.235</td><td className="text-right px-2 text-gray-400">.240</td></tr>
            <tr><td className="py-0.5 px-2 text-green-400">ライナー</td><td className="text-right px-2">20%</td><td className="text-right px-2 text-green-400">.644</td><td className="text-right px-2 text-gray-400">.660</td></tr>
            <tr><td className="py-0.5 px-2">フライ（本塁打込）</td><td className="text-right px-2">31%</td><td className="text-right px-2">.229</td><td className="text-right px-2 text-gray-400">.210</td></tr>
            <tr><td className="py-0.5 px-2">ポップフライ</td><td className="text-right px-2">7%</td><td className="text-right px-2 text-red-400">.019</td><td className="text-right px-2 text-gray-400">.020</td></tr>
          </tbody>
        </table>
      </div>
    </Entry>
    <Entry title="投球コースが打球を決める">
      <div className="bg-gray-700/50 rounded-lg p-2 mt-1">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">来た球</th><th className="text-right py-1 px-2">引っ張り</th>
            <th className="text-right py-1 px-2">センター</th><th className="text-right py-1 px-2">流し</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2 text-orange-300">内角</td><td className="text-right px-2 text-orange-300">53.8%</td><td className="text-right px-2">38.6%</td><td className="text-right px-2">7.6%</td></tr>
            <tr><td className="py-0.5 px-2">真ん中</td><td className="text-right px-2">36.4%</td><td className="text-right px-2">50.9%</td><td className="text-right px-2">12.7%</td></tr>
            <tr><td className="py-0.5 px-2 text-blue-300">外角</td><td className="text-right px-2">24.3%</td><td className="text-right px-2">51.4%</td><td className="text-right px-2 text-blue-300">24.3%</td></tr>
          </tbody>
        </table>
      </div>
      <div className="bg-gray-700/50 rounded-lg p-2 mt-2">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">高さ</th><th className="text-right py-1 px-2">ゴロ率</th>
            <th className="text-right py-1 px-2">フライ率</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2">高め</td><td className="text-right px-2">35.1%</td><td className="text-right px-2 text-orange-300">40.9%</td></tr>
            <tr><td className="py-0.5 px-2">真ん中</td><td className="text-right px-2">46.4%</td><td className="text-right px-2">33.6%</td></tr>
            <tr><td className="py-0.5 px-2">低め</td><td className="text-right px-2 text-green-300">56.8%</td><td className="text-right px-2">25.2%</td></tr>
          </tbody>
        </table>
      </div>
      <p className="text-sm mt-2">
        速球→遅球の<b>緩急</b>も方向に効く（引っ張り率 45.4% 対 遅球→速球の 30.5%）。
      </p>
    </Entry>

    <h3 className="text-red-300 font-bold text-sm border-b border-red-800 pb-1 mt-6">失策</h3>
    <Entry title="守備力60が「プロの及第点」">
      60を基準に、下回るほど急激に、上回るほど緩やかに変化する。
      <div className="bg-gray-700/50 rounded-lg p-2 mt-1">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">守備力</th>
            <th className="text-right py-1 px-2">20</th><th className="text-right py-1 px-2">30</th>
            <th className="text-right py-1 px-2">40</th><th className="text-right py-1 px-2">50</th>
            <th className="text-right py-1 px-2">60</th><th className="text-right py-1 px-2">70</th>
            <th className="text-right py-1 px-2">80</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2 text-red-300">1機会あたり失策率</td>
              <td className="text-right px-2 text-red-400">12.2%</td><td className="text-right px-2">9.6%</td>
              <td className="text-right px-2">7.0%</td><td className="text-right px-2">4.4%</td>
              <td className="text-right px-2 text-yellow-300">1.8%</td><td className="text-right px-2">1.2%</td>
              <td className="text-right px-2 text-green-400">0.6%</td></tr>
            <tr><td className="py-0.5 px-2">1試合の失策（両チーム計）</td>
              <td className="text-right px-2">—</td><td className="text-right px-2">—</td>
              <td className="text-right px-2">3.42</td><td className="text-right px-2">2.13</td>
              <td className="text-right px-2">1.02</td><td className="text-right px-2">—</td>
              <td className="text-right px-2">0.48</td></tr>
          </tbody>
        </table>
      </div>
      <p className="text-sm mt-2">
        能力値の物差し: <b>20=小学生 / 30=中学生 / 40=高校生 / 50=大学生 / 60=プロの及第点</b>。
      </p>
    </Entry>
    <Entry title="送球エラーは「送り手の肩＋受け手の守備」">
      捕球ミスとは独立した判定。悪送球・中継ミスは走者が<b>余分に1つ進塁</b>する。
      <ul className="list-disc list-inside text-sm space-y-1 mt-1">
        <li>一塁への悪送球（一塁手の守備が受け手）</li>
        <li>外野からの中継ミス（遊撃・二塁がカットマン）</li>
        <li>盗塁阻止の捕手悪送球（二塁・三塁のカバーが受け手）</li>
        <li>肩60・受け手60で約1.2%、肩40・受け手40で約4.6%</li>
      </ul>
    </Entry>
    <Entry title="自責点は失策絡みを除外する">
      <ul className="list-disc list-inside text-sm space-y-1 mt-1">
        <li>失策で出塁した走者の生還は非自責</li>
        <li>失策が無ければ3アウトだった後の得点は非自責</li>
        <li>守備40のチームは防御率4.69に対して失点率3.62、
            守備60なら2.73に対して2.48と差が縮まる</li>
      </ul>
    </Entry>

    <h3 className="text-green-300 font-bold text-sm border-b border-green-800 pb-1 mt-6">走者の進塁と捕殺</h3>
    <Entry title="強肩の外野手は走者を自重させる">
      単打での積極進塁（1塁→3塁 / 2塁→本塁）は、走者の足と<b>実際に打球を処理した野手の肩</b>で決まる。
      <ul className="list-disc list-inside text-sm space-y-1 mt-1">
        <li>試行率: 2塁→本塁55% / 1塁→3塁22%（走力で増、外野の肩で減）</li>
        <li>狙って失敗すれば刺殺（捕殺）。成功率は肩60・カット60・走力55で約22%</li>
        <li><b className="text-yellow-300">強肩ほど捕殺数は伸びない</b>——走者が自重するため。
            ただし失点は明確に減る（肩40→7.0失点/試合、肩80→6.2）</li>
      </ul>
    </Entry>
    <Entry title="内野ゴロでも走者は動く">
      <ul className="list-disc list-inside text-sm space-y-1 mt-1">
        <li>三塁走者の生還（ゴロGO）約50%、二塁走者の三塁進塁（進塁打）約50%。内野の守備力で増減</li>
        <li><b>2アウトの走者が最も積極的</b>（打球を確認せずスタートを切るため）。
            単打での2塁走者生還は0アウト約5割 → 2アウト約8.5割</li>
        <li>二塁打でも1塁走者の約45%が生還する</li>
      </ul>
    </Entry>
    <Entry title="併殺">
      一塁に走者・2アウト未満・内野ゴロのアウトが条件。
      内野の守備力が高いほど、走者の足が遅いほど成立しやすい（守備50・足55で34%）。
      <p className="text-sm mt-1 text-gray-400">
        ※ 現状の併殺は0.65個/試合。実NPBの約0.70に近い水準。
      </p>
    </Entry>

    <h3 className="text-orange-300 font-bold text-sm border-b border-orange-800 pb-1 mt-6">球場と長打</h3>
    <Entry title="フェンスまでの距離">
      ポール際96m / 中間112m / センター119m。
      <ul className="list-disc list-inside text-sm space-y-1 mt-1">
        <li><b>フェンスを越える飛距離があり打出し角20〜45度なら原則そのまま本塁打</b>。
            塀際の好捕で稀に阻まれる（余裕5m未満で最大22%）</li>
        <li>引っ張った打球はフェンスが近いので、<b>詰まっても本塁打だけは増える</b></li>
        <li>本塁打はプロ野球と同じくらい（1試合0.55〜0.75本）出る</li>
      </ul>
    </Entry>
    <Entry title="盗塁">
      走力・盗塁スキル・捕手の肩・投手のクイック・左投手の牽制で決まる。
      目安は1試合0.4〜0.6個・成功率73〜77%（プロ野球は0.55個・72〜75%）。
    </Entry>
  </div>
);
