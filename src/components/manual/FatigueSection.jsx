import React from 'react';
import { Entry } from './Entry.jsx';

// マニュアル（ManualScreen）の体力・スタミナ・疲労の項目。項目 id との対応は ManualScreen.jsx の SECTIONS

export const FatigueSection = () => (
  <div className="space-y-4">
    <Entry title="3つのパラメータの関係">
      選手のスタミナ管理には「体力」「スタミナ」「疲労」の3つのパラメータが関わる。
      それぞれ役割が異なり、相互に影響し合う。
      <div className="bg-gray-700/50 rounded-lg p-3 mt-2">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-600 text-gray-300">
              <th className="text-left py-1 px-2">パラメータ</th>
              <th className="text-left py-1 px-2">対象</th>
              <th className="text-left py-1 px-2">概要</th>
            </tr>
          </thead>
          <tbody className="text-gray-300">
            <tr className="border-b border-gray-700"><td className="py-1.5 px-2 text-green-300 font-bold">体力</td><td className="px-2">全選手</td><td className="px-2">試合で溜まる疲労の量を抑える</td></tr>
            <tr className="border-b border-gray-700"><td className="py-1.5 px-2 text-blue-300 font-bold">スタミナ</td><td className="px-2">投手</td><td className="px-2">1試合内で投げ続けられる球数の目安</td></tr>
            <tr><td className="py-1.5 px-2 text-red-300 font-bold">疲労</td><td className="px-2">全選手</td><td className="px-2">試合ごとに蓄積し、能力を低下させる</td></tr>
          </tbody>
        </table>
      </div>
    </Entry>

    <h3 className="text-green-300 font-bold text-sm border-b border-green-800 pb-1 mt-4">体力（bodyStamina）</h3>
    <Entry title="体力とは" range="1〜99">
      シーズンを通した体の丈夫さを表す身体能力。値が高いほど1試合で溜まる疲労が少ない。
      体力自体は試合ごとに変動しない固定パラメータで、キャンプ練習（ランニング）などで成長する。
    </Entry>
    <Entry title="体力と1試合あたりの疲労量（野手）">
      スタメン出場（3打席以上）した野手は、体力に応じた疲労が蓄積する。代打や守備固めでは疲労は溜まらない。
      <code className="bg-surface-2 px-2 py-1 rounded text-sm text-green-300 block mt-1">
        1試合の疲労 = 15 - 体力 ÷ 100 × 8
      </code>
      <div className="bg-gray-700/50 rounded-lg p-2 mt-2">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">体力</th>
            <th className="text-right py-1 px-2">100</th><th className="text-right py-1 px-2">80</th>
            <th className="text-right py-1 px-2">60</th><th className="text-right py-1 px-2">40</th>
            <th className="text-right py-1 px-2">20</th><th className="text-right py-1 px-2">1</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr>
              <td className="py-0.5 px-2 text-green-300">1試合の疲労</td>
              <td className="text-right px-2 text-green-400">7</td><td className="text-right px-2">9</td>
              <td className="text-right px-2">10</td><td className="text-right px-2">12</td>
              <td className="text-right px-2">13</td><td className="text-right px-2 text-red-400">15</td>
            </tr>
          </tbody>
        </table>
      </div>
    </Entry>
    <Entry title="死球は打席数に関わらず疲労が乗る">
      当てられた痛みは<b className="text-yellow-300">故障ではなく疲労で表現される</b>。
      代打の1打席で当たっても乗る（通常の野手疲労は3打席以上が条件だが、死球は別枠）。
      <div className="bg-gray-700/50 rounded-lg p-2 mt-2">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">投手の球速＼体力</th>
            <th className="text-right py-1 px-2">30</th><th className="text-right py-1 px-2">50</th>
            <th className="text-right py-1 px-2">70</th><th className="text-right py-1 px-2">90</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2">125km/h</td><td className="text-right px-2">14</td><td className="text-right px-2">12</td><td className="text-right px-2">11</td><td className="text-right px-2">9</td></tr>
            <tr><td className="py-0.5 px-2">140km/h</td><td className="text-right px-2">18</td><td className="text-right px-2">16</td><td className="text-right px-2">14</td><td className="text-right px-2">12</td></tr>
            <tr><td className="py-0.5 px-2">160km/h</td><td className="text-right px-2 text-red-400">24</td><td className="text-right px-2">21</td><td className="text-right px-2">18</td><td className="text-right px-2">16</td></tr>
          </tbody>
        </table>
      </div>
      <p className="text-sm mt-2">スタメン1試合ぶんが7〜15なので、<b>1球で1.5〜2.5試合ぶん</b>。数日は本調子でなくなる。</p>
    </Entry>

    <h3 className="text-blue-300 font-bold text-sm border-b border-blue-800 pb-1 mt-4">スタミナ（stamina）</h3>
    <Entry title="スタミナとは" range="30〜150">
      投手専用の能力。1試合内で投げ続けられる体力を表す。投球するたびに1ずつ減少し、イニング間に3回復する。
    </Entry>
    <Entry title="疲労によるスタミナ低下">
      試合開始時のスタミナは、蓄積した疲労の分だけ最大値から差し引かれる（最低でも最大値の50%は確保）。
      <code className="bg-surface-2 px-2 py-1 rounded text-sm text-green-300 block mt-1">
        開始スタミナ = max(最大スタミナ × 0.5, 最大スタミナ - 疲労値)
      </code>
      <div className="bg-gray-700/50 rounded-lg p-2 mt-2">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">例: スタミナ120の投手</th>
            <th className="text-right py-1 px-2">開始スタミナ</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2">疲労 0（完全回復）</td><td className="text-right px-2 text-green-400">120</td></tr>
            <tr><td className="py-0.5 px-2">疲労 20</td><td className="text-right px-2 text-yellow-300">100</td></tr>
            <tr><td className="py-0.5 px-2">疲労 50</td><td className="text-right px-2 text-orange-300">70</td></tr>
            <tr><td className="py-0.5 px-2">疲労 80以上</td><td className="text-right px-2 text-red-400">60（下限）</td></tr>
          </tbody>
        </table>
      </div>
    </Entry>
    <Entry title="スタミナ低下によるパフォーマンス悪化">
      試合中にスタミナが50%を切ると、球速と制球が急激に低下する（二次曲線）。
      残りスタミナが25%を切ると降板となる。
      <div className="bg-gray-700/50 rounded-lg p-2 mt-2">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">残スタミナ率</th>
            <th className="text-right py-1 px-2">球速低下</th><th className="text-right py-1 px-2">制球低下</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2">50%以上</td><td className="text-right px-2 text-green-400">なし</td><td className="text-right px-2 text-green-400">なし</td></tr>
            <tr><td className="py-0.5 px-2">40%</td><td className="text-right px-2 text-yellow-300">-1</td><td className="text-right px-2 text-yellow-300">-1</td></tr>
            <tr><td className="py-0.5 px-2">30%</td><td className="text-right px-2 text-orange-300">-3</td><td className="text-right px-2 text-orange-300">-5</td></tr>
            <tr><td className="py-0.5 px-2 text-red-400">25%（降板）</td><td className="text-right px-2 text-red-400">-5</td><td className="text-right px-2 text-red-400">-8</td></tr>
            <tr><td className="py-0.5 px-2">10%</td><td className="text-right px-2 text-red-400">-13</td><td className="text-right px-2 text-red-400">-19</td></tr>
            <tr><td className="py-0.5 px-2">0%</td><td className="text-right px-2 text-red-400">-20</td><td className="text-right px-2 text-red-400">-30</td></tr>
          </tbody>
        </table>
      </div>
    </Entry>

    <h3 className="text-red-300 font-bold text-sm border-b border-red-800 pb-1 mt-4">疲労（fatigue）</h3>
    <Entry title="疲労とは">
      試合に出場するたびに蓄積し、能力を低下させる値。休養日に回復する。
      疲労が高い状態で出場し続けると、打撃・投球ともにパフォーマンスが大きく落ちる。
    </Entry>
    <Entry title="疲労の蓄積">
      投手の疲労も<b className="text-yellow-300">体力（bodyStamina）で割る</b>ので、体力が高いほど溜まりにくい。
      <code className="bg-surface-2 px-2 py-1 rounded text-sm text-green-300 block mt-1">
        先発 = 球数 ÷ (1.5 + 体力/100 × 1.5) + 30　　リリーフ = max(11, 球数 ÷ (3 + 体力/100 × 1.5))
      </code>
      <div className="bg-gray-700/50 rounded-lg p-2 mt-2">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">例</th>
            <th className="text-right py-1 px-2">体力40</th><th className="text-right py-1 px-2">体力70</th>
            <th className="text-right py-1 px-2">体力100</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2 text-blue-300">先発100球</td><td className="text-right px-2 text-red-400">+77</td><td className="text-right px-2">+69</td><td className="text-right px-2 text-green-400">+63</td></tr>
            <tr><td className="py-0.5 px-2 text-green-300">リリーフ20球</td><td className="text-right px-2">+11</td><td className="text-right px-2">+11</td><td className="text-right px-2">+11</td></tr>
            <tr><td className="py-0.5 px-2 text-green-300">リリーフ45球</td><td className="text-right px-2">+12</td><td className="text-right px-2">+11</td><td className="text-right px-2">+11</td></tr>
          </tbody>
        </table>
      </div>
      <ul className="list-disc list-inside text-sm space-y-1 mt-2">
        <li>先発は<b>1イニング以上投げると一律+30</b>（登板そのものの負荷）。1回持たずに降板した場合は付かない</li>
        <li>リリーフには<b>下限11</b>があり、球数が少なくても連投すれば溜まる</li>
        <li>代打（1〜2打席）や守備固めでは疲労は蓄積しない（ただし回復もしない）</li>
      </ul>
    </Entry>
    <Entry title="疲労による能力低下">
      疲労は打者・投手の両方に影響する。ペナルティは二次曲線で増加し、疲労が高いほど加速度的に悪化する。
      <b className="text-yellow-300">投手のほうが重い</b>（割る数が小さい）。
      <code className="bg-surface-2 px-2 py-1 rounded text-sm text-green-300 block mt-1">
        打者 = 疲労² ÷ 1200　　投手 = 疲労² ÷ 670（どちらも小数点以下四捨五入）
      </code>
      <div className="bg-gray-700/50 rounded-lg p-2 mt-2">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">疲労値</th>
            <th className="text-right py-1 px-2">0</th><th className="text-right py-1 px-2">20</th>
            <th className="text-right py-1 px-2">40</th><th className="text-right py-1 px-2">60</th>
            <th className="text-right py-1 px-2">80</th><th className="text-right py-1 px-2">100</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr>
              <td className="py-0.5 px-2 text-red-300">打者</td>
              <td className="text-right px-2 text-green-400">0</td>
              <td className="text-right px-2 text-green-400">0</td>
              <td className="text-right px-2 text-yellow-300">-1</td>
              <td className="text-right px-2 text-yellow-300">-3</td>
              <td className="text-right px-2 text-orange-300">-5</td>
              <td className="text-right px-2 text-red-400">-8</td>
            </tr>
            <tr>
              <td className="py-0.5 px-2 text-red-300">投手</td>
              <td className="text-right px-2 text-green-400">0</td>
              <td className="text-right px-2 text-yellow-300">-1</td>
              <td className="text-right px-2 text-yellow-300">-2</td>
              <td className="text-right px-2 text-orange-300">-5</td>
              <td className="text-right px-2 text-red-400">-10</td>
              <td className="text-right px-2 text-red-400">-15</td>
            </tr>
          </tbody>
        </table>
      </div>
      <ul className="list-disc list-inside text-sm space-y-1 mt-2">
        <li><b>打者</b>: ミート・パワー・走力に上記ペナルティ、選球眼はその半分（切り捨て）</li>
        <li><b>投手</b>: 球速・制球に上記ペナルティ（スタミナ低下とは別に適用）</li>
      </ul>
    </Entry>
    <Entry title="疲労の回復">
      <b className="text-yellow-300">その日に出場した選手は回復しない。</b>疲労が抜けるのは休養日だけ。
      回復量の式は野手と投手で違う。
      <code className="bg-surface-2 px-2 py-1 rounded text-sm text-green-300 block mt-1">
        野手 = 体力 × (0.25 + 回復力/100 × 0.60)　　投手 = 20 × (0.7 + 回復力/100 × 0.6)
      </code>
      <div className="bg-gray-700/50 rounded-lg p-2 mt-2">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">回復力</th>
            <th className="text-right py-1 px-2">20</th><th className="text-right py-1 px-2">40</th>
            <th className="text-right py-1 px-2">50</th><th className="text-right py-1 px-2">70</th>
            <th className="text-right py-1 px-2">90</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2 text-green-300">野手（体力50）</td>
              <td className="text-right px-2">19</td><td className="text-right px-2">25</td>
              <td className="text-right px-2">28</td><td className="text-right px-2">34</td>
              <td className="text-right px-2">40</td></tr>
            <tr><td className="py-0.5 px-2 text-green-300">野手（体力80）</td>
              <td className="text-right px-2">30</td><td className="text-right px-2">39</td>
              <td className="text-right px-2">44</td><td className="text-right px-2">54</td>
              <td className="text-right px-2">63</td></tr>
            <tr><td className="py-0.5 px-2 text-blue-300">投手</td>
              <td className="text-right px-2">16</td><td className="text-right px-2">19</td>
              <td className="text-right px-2">20</td><td className="text-right px-2">22</td>
              <td className="text-right px-2">25</td></tr>
          </tbody>
        </table>
      </div>
      <p className="text-sm mt-2">
        <b>野手の回復は体力にも比例する</b>ので、体力の高い選手は「溜まりにくく、抜けやすい」の二重に得をする。
        スタッフの体調管理能力でさらに最大+20%。
      </p>
    </Entry>
    <Entry title="運用のポイント">
      <ul className="list-disc list-inside text-sm space-y-1 mt-1">
        <li>先発投手は100球で疲労+63〜77。回復力50なら完全回復に<b>3〜4日</b>必要（＝中4日〜5日のローテ）</li>
        <li>野手は1試合+7〜15に対して休養日1日で+19〜63回復するので、<b>週に1日休めればほぼ抜ける</b>。
            ただし連戦が続く時期は抜けきらず、シーズンの終わりにはレギュラーの野手で疲労26前後（多い選手で69）残る</li>
        <li>疲労が高い投手はスタミナも減った状態で登板するため、早期降板のリスクが高まる</li>
        <li>リリーフは球数が少なくても<b>1登板あたり最低11</b>溜まる。連投には注意</li>
        <li>疲労40以上の先発投手は登板を飛ばされ、次の順番の投手が投げる（簡易スタメンで自分で先発を指名した日を除く）</li>
        <li className="text-yellow-300">疲労41以上でスタメン出場（投手は10球以上の登板）すると、その選手の<b>出場による変動が下がり、自然成長が早く衰える側へずれる</b>。41〜60で-0.01、61〜80で-0.02、81以上で-0.03（1試合ごと。0.1で年齢曲線が0.8歳前にずれる）</li>
      </ul>
    </Entry>
  </div>
);
