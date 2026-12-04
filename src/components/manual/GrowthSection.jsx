import React from 'react';
import { Entry } from './Entry.jsx';

// マニュアル（ManualScreen）の年次成長の項目。項目 id との対応は ManualScreen.jsx の SECTIONS

export const GrowthSection = () => (
  <div className="space-y-4">
    {/* ⚠ 数字は src/season/growthSystem.js の定数から計算したもの（2026-11-20 の年齢曲線）。
        曲線（NATURAL_*）・ずらし（GP_AGE_SHIFT・discAgeShift）・peakAge・decline を変えたら直す */}
    <Entry title="年度替わりの自然成長は年齢の曲線で決まる">
      シーズンをまたぐときに、練習しなくても自然に動く分。主な能力1つあたりの点で、
      素質1.0・プロ意識50・独立リーグ（ランクC）・レギュラー出場の選手なら次のとおり。
      <div className="bg-gray-700/50 rounded-lg p-2 mt-2 overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">年齢</th>
            <th className="text-right py-1 px-2">19</th><th className="text-right py-1 px-2">21</th>
            <th className="text-right py-1 px-2">23〜25</th><th className="text-right py-1 px-2">27</th>
            <th className="text-right py-1 px-2">29</th><th className="text-right py-1 px-2">31</th>
            <th className="text-right py-1 px-2">32</th><th className="text-right py-1 px-2">34</th>
            <th className="text-right py-1 px-2">36</th><th className="text-right py-1 px-2">38</th>
            <th className="text-right py-1 px-2">40</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2 text-green-300">1年の動き</td>
              <td className="text-right px-2 text-green-400">+1.00</td><td className="text-right px-2 text-green-400">+1.10</td>
              <td className="text-right px-2 text-green-400">+1.20</td><td className="text-right px-2 text-green-400">+1.05</td>
              <td className="text-right px-2">+0.70</td><td className="text-right px-2">+0.15</td>
              <td className="text-right px-2 text-red-400">-0.20</td><td className="text-right px-2 text-red-400">-1.05</td>
              <td className="text-right px-2 text-red-400">-2.10</td><td className="text-right px-2 text-red-400">-3.35</td>
              <td className="text-right px-2 text-red-400">-4.80</td></tr>
          </tbody>
        </table>
      </div>
      <p className="text-sm mt-2">
        23歳まで少しずつ上がり、25歳まで山、26歳から下がり始めて<b>32歳で0を割る</b>。
        30代後半は1年に2〜5点落ちるので、ベテランは若手に席を明け渡していく。
        年齢は<b>年度替わりで1つ足した後の年齢</b>で見る（シーズン中に31歳の選手は「32歳」の値で動く）。
        選手情報の「自然成長」は、この次の年度替わりの見込み。キャンプの伸びはこれとは別に乗る。
      </p>
    </Entry>
    <Entry title="素質・プロ意識・出場による変動は、曲線を前後にずらす">
      曲線の<b>高さ</b>ではなく<b>位置</b>が動く。うしろにずれた選手は長く伸び、遅く衰える。
      <ul className="list-disc list-inside text-sm space-y-1 mt-1">
        <li><b>素質</b>: 0.1ごとに0.8歳（1.4なら3.2歳うしろ、0.6なら3.2歳前）</li>
        <li><b>プロ意識</b>: 50が基準。<b>上下で幅が違う</b>——上は10ごとに0.5歳（100で2.5歳うしろ）、
          下は10ごとに1.15歳（20で3.5歳前、0で5.8歳前）。練習しない側の罰が重い</li>
        <li><b>出場による変動</b>（試合に出ると増え、疲れたまま出ると減る）: 素質に足して効く。
          年度替わりで半分にしてから効く</li>
      </ul>
      <div className="bg-gray-700/50 rounded-lg p-2 mt-2">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">衰え始める年齢</th>
            <th className="text-right py-1 px-2">意識20</th><th className="text-right py-1 px-2">35</th>
            <th className="text-right py-1 px-2">50</th><th className="text-right py-1 px-2">65</th>
            <th className="text-right py-1 px-2">80</th><th className="text-right py-1 px-2">100</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2 text-green-300">素質0.6</td>
              <td className="text-right px-2 text-red-400">25歳</td><td className="text-right px-2">27</td>
              <td className="text-right px-2">29</td><td className="text-right px-2">29</td>
              <td className="text-right px-2">30</td><td className="text-right px-2">31</td></tr>
            <tr><td className="py-0.5 px-2 text-green-300">素質1.0</td>
              <td className="text-right px-2">28歳</td><td className="text-right px-2">30</td>
              <td className="text-right px-2">32</td><td className="text-right px-2">33</td>
              <td className="text-right px-2">33</td><td className="text-right px-2">34</td></tr>
            <tr><td className="py-0.5 px-2 text-green-300">素質1.4</td>
              <td className="text-right px-2">32歳</td><td className="text-right px-2">33</td>
              <td className="text-right px-2">35</td><td className="text-right px-2">36</td>
              <td className="text-right px-2">37</td><td className="text-right px-2 text-green-400">38</td></tr>
          </tbody>
        </table>
      </div>
      <p className="text-sm mt-2">
        平均的な能力（ミート・守備）の年度替わりの動きがマイナスになる最初の年齢。走力・肩はこれより早く、
        選球眼・制球は遅い（次の表）。選手情報の自然成長（野手は6能力の平均）は、走力・肩の落ち方が大きいぶん
        これより早くマイナスになる（能力50の野手で、素質1.0なら1年・素質0.6なら3年早い）。
        <b>所属（社会人・独立・クラブ）や出場量では変わらない</b>（それらは伸びる年の大きさにだけ効く）。
        素質は伸びる年の大きさにも効く（0.6で0.82倍・1.0で等倍・1.4で1.18倍）が、衰える年には効かない。
      </p>
    </Entry>
    <Entry title="能力ごとに山の位置が違う">
      能力ごとに曲線がずれる（素質1.0・プロ意識50のとき）。
      <div className="bg-gray-700/50 rounded-lg p-2 mt-1">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">能力</th><th className="text-right py-1 px-2">いちばん伸びる</th>
            <th className="text-right py-1 px-2">衰え始め</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2">走力</td><td className="text-right px-2">20〜21歳</td><td className="text-right px-2 text-red-400">28歳</td></tr>
            <tr><td className="py-0.5 px-2">肩・球速</td><td className="text-right px-2">22〜23歳</td><td className="text-right px-2">30歳</td></tr>
            <tr><td className="py-0.5 px-2">スタミナ</td><td className="text-right px-2">23〜24歳</td><td className="text-right px-2">31歳</td></tr>
            <tr><td className="py-0.5 px-2">ミート</td><td className="text-right px-2">23〜25歳</td><td className="text-right px-2">32歳</td></tr>
            <tr><td className="py-0.5 px-2">守備</td><td className="text-right px-2">24〜25歳</td><td className="text-right px-2">32歳</td></tr>
            <tr><td className="py-0.5 px-2">パワー</td><td className="text-right px-2">25〜26歳</td><td className="text-right px-2">33歳</td></tr>
            <tr><td className="py-0.5 px-2 text-yellow-300">選球眼・制球・変化球</td><td className="text-right px-2">27〜28歳</td><td className="text-right px-2 text-yellow-300">35歳</td></tr>
            <tr><td className="py-0.5 px-2 text-green-300">捕手のリード</td><td className="text-right px-2">31〜32歳</td><td className="text-right px-2 text-green-400">落ちない</td></tr>
          </tbody>
        </table>
      </div>
      <p className="text-sm mt-2">
        <b>走力は20代前半・筋力は20代半ば・選球眼と制球は20代後半</b>が山。
        打者の型が加齢で変わる（若い＝走力型 / 年配＝選球眼型）のもこの副産物。
      </p>
    </Entry>
    <Entry title="衰え方は「体から落ち、技術は残る」">
      衰える年は、能力ごとの落ちやすさと<b>いまの水準</b>だけで決まる（能力50を基準に比例。
      高い能力ほど同じ割合で多く落ちる）。所属の環境・出場量・長所短所は効かない。
      1年で失うのはいまの値の12%（最低1点）まで。
      <div className="bg-gray-700/50 rounded-lg p-2 mt-1">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">落ちやすさ（平均を1）</th><th className="text-right py-1 px-2"></th>
            <th className="text-left py-1 px-2 pl-6"></th><th className="text-right py-1 px-2"></th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2 text-red-300">肩</td><td className="text-right px-2 text-red-400">3.1</td>
                <td className="py-0.5 px-2 pl-6">守備</td><td className="text-right px-2">1.1</td></tr>
            <tr><td className="py-0.5 px-2 text-red-300">球速</td><td className="text-right px-2 text-red-400">3.0</td>
                <td className="py-0.5 px-2 pl-6">ミート</td><td className="text-right px-2">1.1</td></tr>
            <tr><td className="py-0.5 px-2 text-red-300">走力</td><td className="text-right px-2 text-red-400">2.9</td>
                <td className="py-0.5 px-2 pl-6">制球</td><td className="text-right px-2">1.0</td></tr>
            <tr><td className="py-0.5 px-2">投手の肩</td><td className="text-right px-2">2.0</td>
                <td className="py-0.5 px-2 pl-6 text-green-300">選球眼</td><td className="text-right px-2 text-green-400">0.9</td></tr>
            <tr><td className="py-0.5 px-2">パワー</td><td className="text-right px-2">1.5</td>
                <td className="py-0.5 px-2 pl-6 text-green-300">変化球</td><td className="text-right px-2 text-green-400">0.9</td></tr>
            <tr><td className="py-0.5 px-2">スタミナ</td><td className="text-right px-2">1.4</td>
                <td className="py-0.5 px-2 pl-6 text-green-300">捕手のリード</td><td className="text-right px-2 text-green-400">0</td></tr>
          </tbody>
        </table>
      </div>
    </Entry>
    <Entry title="伸びる年の大きさは所属と出場で変わる">
      伸びる年は、曲線の値に<b>所属の環境・球団の格・出場量</b>が掛かる。
      <ul className="list-disc list-inside text-sm space-y-1 mt-1">
        <li>環境は独立を1として<b>社会人0.49・クラブ0.04</b>。社会人は技術（制球・ミート・選球眼・守備・変化球）に
          1.8〜1.9倍の重みが付く。球団の格はS 1.15〜D 0.80倍（独立はC相当の0.90）</li>
        <li>出場量は0打席で0.37倍、300打席（投手は先発15試合）以上で1倍</li>
      </ul>
      20歳・社会人B・プロ意識55・能力45の野手の、年度替わりの6能力の合計の伸び:
      <div className="bg-gray-700/50 rounded-lg p-2 mt-2">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">年間打席</th>
            <th className="text-right py-1 px-2">0</th><th className="text-right py-1 px-2">90</th>
            <th className="text-right py-1 px-2">220</th><th className="text-right py-1 px-2">300</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2 text-green-300">1年の伸び</td>
              <td className="text-right px-2 text-red-400">+1.6</td><td className="text-right px-2">+2.5</td>
              <td className="text-right px-2">+3.7</td><td className="text-right px-2 text-green-400">+4.3</td></tr>
          </tbody>
        </table>
      </div>
      <p className="text-sm mt-2">
        <b className="text-yellow-300">レギュラー起用は控え起用の約2.7倍伸びる。</b>
        ただし衰える年齢に入ると、試合に出しても衰えは止まらない。
      </p>
    </Entry>
    <Entry title="プラトーとブレイクスルー">
      成長には年ごとの「充実度」があり、前年を引きずる。
      <ul className="list-disc list-inside text-sm space-y-1 mt-1">
        <li><b>2年伸び悩んで3年目に化ける</b>／<b>フォームを崩して1年落ちる</b>が起きる</li>
        <li>停滞年 5.4% / 飛躍年 9.4%</li>
        <li>平均は保たれるので、リーグ全体の水準や指名の構成比は動かない</li>
      </ul>
    </Entry>
    <Entry title="カテゴリごとに鍛えられるものが違う">
      <div className="bg-gray-700/50 rounded-lg p-2 mt-1">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">所属</th><th className="text-left py-1 px-2">鍛えられるもの</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-1 px-2 text-pink-300 font-bold">大学</td><td className="px-2"><b>総合力</b>。大学ランク（S=1.36〜D=0.85倍）と得意分野で伸びが変わる</td></tr>
            <tr><td className="py-1 px-2 text-blue-300 font-bold">社会人</td><td className="px-2"><b>技術</b>（制球・ミート・選球眼・守備）。設備・指導者・実戦が揃う</td></tr>
            <tr><td className="py-1 px-2 text-green-300 font-bold">独立</td><td className="px-2"><b>一芸</b>。長所1つに極端に寄せ、短所は放置</td></tr>
            <tr><td className="py-1 px-2 text-gray-300 font-bold">クラブ</td><td className="px-2"><b>基礎体力</b>（走・肩・スタミナ）。技術指導者がいないので伸びるかは本人次第</td></tr>
          </tbody>
        </table>
      </div>
      <p className="text-sm mt-2">
        <b className="text-yellow-300">一芸型は独立、総合型は社会人</b>が有利という逆転が実際に出る。
        クラブは環境がほとんど無いので、年度替わりの伸びは独立の1割にも届かない
        （伸びるのは走・肩・球速・スタミナが中心）。
      </p>
    </Entry>
    <Entry title="加齢によるポジション転向">
      守れる場所は年齢とともに変わる。難しい位置の適性が落ち、移った先の適性が上がる。
      <div className="bg-gray-700/50 rounded-lg p-2 mt-2">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">元の位置</th><th className="text-right py-1 px-2">転向年齢（中央）</th>
            <th className="text-right py-1 px-2">実データ</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2">捕手</td><td className="text-right px-2">32歳</td><td className="text-right px-2 text-gray-400">32-35</td></tr>
            <tr><td className="py-0.5 px-2">遊撃 / 中堅 / 二塁</td><td className="text-right px-2">30歳</td><td className="text-right px-2 text-gray-400">30-33</td></tr>
            <tr><td className="py-0.5 px-2">三塁 / 両翼</td><td className="text-right px-2">31歳</td><td className="text-right px-2 text-gray-400">31-34</td></tr>
          </tbody>
        </table>
      </div>
      <p className="text-sm mt-2 text-gray-400">
        中堅→右翼 / 遊撃→三塁 / 三塁→一塁 の順に多い。捕手は3人以上いるときだけ転向する。
      </p>
    </Entry>
  </div>
);
