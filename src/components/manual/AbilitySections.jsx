import React from 'react';
import { Entry } from './Entry.jsx';

// マニュアル（ManualScreen）の選手の能力値（打撃・身体・守備・投手）の項目。項目 id との対応は ManualScreen.jsx の SECTIONS

export const BattingSection = () => (
  <div className="space-y-4">
    <Entry title="ミート（meet）" range="1〜99">
      バットにボールを当てる技術。値が高いほどバットの芯でボールを捉えやすく、ヒット性の打球が出やすい。
      <b className="text-yellow-300">コンディションにより±10</b>の補正あり（好不調の影響が最も大きい能力）。
    </Entry>
    <Entry title="パワー（power）" range="1〜99">
      打球の飛距離を決める能力。値が高いほど長打・ホームランの確率が上がる。
      コンディションにより<b>±5</b>の補正あり（パワーは少しの差で本塁打の数が大きく変わるので、
      ミートの半分の幅）。
    </Entry>
    <Entry title="選球眼（eye）" range="1〜99">
      ストライクとボールを見極める能力。値が高いほど四球を選びやすく、ボール球を振りにくい。
      <b>コンディションの影響は受けない</b>（見極めは調子で変わらない）。
    </Entry>
    <Entry title="盗塁（steal）" range="1〜99">
      盗塁の成功率に関わる能力。スタートの速さや走塁判断力を表す。走力とあわせて盗塁成功率が決まる。
    </Entry>
    <Entry title="打席タイプ（bats）" range="右打 / 左打 / 両打">
      打席の左右。両打（スイッチヒッター）は投手の左右に応じて有利な打席に立てる。
    </Entry>
  </div>
);

export const PhysicalSection = () => (
  <div className="space-y-4">
    <Entry title="走力（speed）" range="1〜99">
      足の速さ。内野安打の可能性、走塁での進塁判断、守備での守備範囲にも影響する。
      外野手・遊撃手・二塁手では特に重要。
    </Entry>
    <Entry title="肩力（arm）" range="1〜99">
      送球の強さ。外野からの返球、内野での送球精度に影響する。
      捕手の盗塁阻止率にも関係する。
    </Entry>
    <Entry title="体力（bodyStamina）" range="1〜99">
      シーズン通しての体力。値が低いと疲労がたまりやすく、パフォーマンスが低下する。
      体力バーの色は値に応じて緑→黄緑→黄→橙→赤と変化する。
    </Entry>
    <Entry title="回復力（recovery）" range="1〜99">
      疲労からの回復速度。値が高いほど試合後の疲労回復が早い。
      連戦時に差が出る能力。
    </Entry>
    <Entry title="投球腕（throws）" range="右投 / 左投">
      投球する腕の左右。左投手は左打者に有利、右投手は右打者に有利。
    </Entry>
  </div>
);

export const FieldingSection = () => (
  <div className="space-y-4">
    <Entry title="守備力（defense）" range="1〜99">
      守備全般の巧さ。捕球・送球の正確性、守備範囲の広さに影響する。
      守備位置適性（fitnessMult）を掛けて最終的な守備力が決まる。
    </Entry>
    <Entry title="守備位置ごとの重要ステータス">
      <ul className="list-disc list-inside text-sm space-y-1 mt-1">
        <li><b>捕手</b>: 守備力50% + 肩力50%</li>
        <li><b>一塁手</b>: 守備力が最重要</li>
        <li><b>二塁手</b>: 守備力 + 走力</li>
        <li><b>三塁手</b>: 守備力50% + 肩力50%</li>
        <li><b>遊撃手</b>: 守備力 + 走力 + 肩力</li>
        <li><b>中堅手</b>: 守備力30% + 走力50% + 肩力20%</li>
        <li><b>左翼手・右翼手</b>: 守備力 + 肩力</li>
      </ul>
    </Entry>
  </div>
);

export const PitchingSection = () => (
  <div className="space-y-4">
    <Entry title="球速（velocity）" range="110km/h 〜 肩力による">
      ストレートの最高球速。速いほど打者の反応時間が削られ、空振りが取れる。
      <b className="text-yellow-300">上限は肩力で決まる</b>——生成でも成長でも次の式を超えない。
      <code className="bg-surface-2 px-2 py-1 rounded text-sm text-green-300 block mt-1">
        球速の上限 = 130 + (肩力 - 50) × 0.7
      </code>
      <ul className="list-disc list-inside text-sm space-y-1 mt-2">
        <li>肩力50 → 130km/h まで／肩力80 → 151km/h まで／肩力100 → 165km/h まで</li>
        <li>肩力に対して球速が遅い投手は<b>球速の伸びにボーナス</b>が付く（投げ方の改善）</li>
        <li>160km/hは10年に1人、155km/hは年2〜3人の水準</li>
      </ul>
    </Entry>
    <Entry title="制球力（control）" range="1〜99">
      <b className="text-yellow-300">「ストライクが入る率」ではなく「狙ったところへ投げられる再現性」</b>。
      捕手が要求したマスからのばらつき（σ）が制球で決まる。
      コンディションにより±10の補正あり。
      <div className="bg-gray-700/50 rounded-lg p-2 mt-2">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">制球</th>
            <th className="text-right py-1 px-2">20</th><th className="text-right py-1 px-2">40</th>
            <th className="text-right py-1 px-2">60</th><th className="text-right py-1 px-2">80</th>
            <th className="text-right py-1 px-2">100</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2 text-green-300">9回あたり四球</td>
              <td className="text-right px-2 text-red-400">7.3</td><td className="text-right px-2">5.2</td>
              <td className="text-right px-2">3.5</td><td className="text-right px-2">2.1</td>
              <td className="text-right px-2 text-green-400">0.69</td></tr>
            <tr><td className="py-0.5 px-2">ストライク率</td>
              <td className="text-right px-2">56%</td><td className="text-right px-2">60%</td>
              <td className="text-right px-2">63%</td><td className="text-right px-2">68%</td>
              <td className="text-right px-2">76%</td></tr>
          </tbody>
        </table>
      </div>
      <p className="text-sm mt-2">制球が良い投手は<b>ボール球もストライクに見える</b>ため、打者に振ってもらいやすい。</p>
    </Entry>
    <Entry title="スタミナ（stamina）" range="30〜150">
      1試合での投球持続力。投球ごとに1減り、イニング間に3回復する。
      スタミナが50%を切ると球速・制球が急激に落ち、25%で降板となる。
    </Entry>
    <Entry title="回転（spinRate）" range="1〜99">
      球の回転量。<b className="text-yellow-300">主戦場はストレート</b>で、
      高回転ならホップ成分で打者の予測軌道とズレて空振りが増え、打たれてもフライになりやすい
      （低回転はゴロが増える）。
      <ul className="list-disc list-inside text-sm space-y-1 mt-2">
        <li>回転0→100でストレートの空振りが<b>+30.8pt</b>、変化球は<b>+9.6〜11.9pt</b>と控えめ</li>
        <li>変化球には「実質の変化量が最大±8される」形で効く。空振りだけでなく<b>制球・球速差・釣り球の効き</b>も少し動く</li>
        <li><b>遅い球ほど増幅される</b>（滞空時間が長く、回転が変化量に変わる時間がある）</li>
        <li>平均は38前後。60を超えると明確な武器になる</li>
      </ul>
    </Entry>
    <Entry title="出どころ（deception）" range="1〜99">
      球持ちの長さ・体の陰から腕が出る度合い。<b className="text-yellow-300">球速を上げるのとは別の軸</b>で、
      打者の反応時間を削るうえに<b>球種そのものを見分けにくくする</b>（速いだけの球は「何が来るか」までは隠せない）。
      <ul className="list-disc list-inside text-sm space-y-1 mt-2">
        <li>平均50・分布は9〜91。「見えない」「丸見え」は各5%程度</li>
        <li>出どころ30→80で防御率が約0.42改善（捕手のリードと同程度の重み）</li>
        <li><b>遅い投手ほどよく効く</b>（132km -0.44 / 150km -0.38）</li>
        <li>球速135・制球78・出どころ82の技巧派が、球速148の速球派を上回ることがある</li>
      </ul>
      <p className="text-sm mt-2 text-gray-400">選手詳細の投球系にバーで表示される。</p>
    </Entry>
    <Entry title="変化球（arsenal）">
      持ち球とそのレベル。詳しくは「球種と持ち球」のページを参照。
      <ul className="list-disc list-inside text-sm space-y-1 mt-1">
        <li>球種ごとに<b>空振り・ゴロ・凡打</b>の性格が違う</li>
        <li><b>何本持っているかより、何を持っているか</b>——似た球を並べても引き出しは増えない</li>
        <li>レベル20未満は「覚えたてでむしろ損」（四球が増えるだけ）</li>
      </ul>
    </Entry>
    <Entry title="投球フォーム（form）">
      球速に倍率が掛かり、成長の伸びやすさも変わる。
      <div className="bg-gray-700/50 rounded-lg p-2 mt-2">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">フォーム</th>
            <th className="text-right py-1 px-2">球速倍率</th>
            <th className="text-right py-1 px-2">球速の伸び</th>
            <th className="text-right py-1 px-2">制球の伸び</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2">オーバースロー</td><td className="text-right px-2">×1.00</td><td className="text-right px-2 text-green-400">×1.1</td><td className="text-right px-2">×0.9</td></tr>
            <tr><td className="py-0.5 px-2">スリークォーター</td><td className="text-right px-2">×0.98</td><td className="text-right px-2">×1.0</td><td className="text-right px-2">×1.0</td></tr>
            <tr><td className="py-0.5 px-2">サイドスロー</td><td className="text-right px-2">×0.95</td><td className="text-right px-2">×0.9</td><td className="text-right px-2 text-green-400">×1.1</td></tr>
            <tr><td className="py-0.5 px-2">アンダースロー</td><td className="text-right px-2 text-red-400">×0.92</td><td className="text-right px-2 text-red-400">×0.8</td><td className="text-right px-2 text-green-400">×1.2</td></tr>
          </tbody>
        </table>
      </div>
      <ul className="list-disc list-inside text-sm space-y-1 mt-2">
        <li>サイド・アンダーは生成時に<b>制球+8</b>、同じ利き腕の打者に空振りを取りやすい</li>
        <li><b>フォームには相性の良い球種がある</b>（サイド・アンダー＝シンカー / カーブ など）。
            適性球は試合での効きが×1.30、適性外は×0.88になる。キャンプの「★フォーム適性」も同じ一覧で、
            覚えやすく伸びやすい（スリークォーターは適性球なし＝試合ではすべて平均。そのかわりキャンプではどの球種も少し覚えやすい）</li>
        <li className="text-gray-400">ただし球速の倍率のほうが影響は大きく、腕を下げると総合的には不利
            （同じ素の球速145で オーバー2.42 対 アンダー2.87）</li>
      </ul>
    </Entry>
  </div>
);
