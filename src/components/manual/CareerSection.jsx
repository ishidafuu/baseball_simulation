import React from 'react';
import { Entry } from './Entry.jsx';

// マニュアル（ManualScreen）の進路とドラフトの項目。項目 id との対応は ManualScreen.jsx の SECTIONS

export const CareerSection = () => (
  <div className="space-y-4">
    <Entry title="毎年5,000人の高校3年生が生まれる">
      4月に高校3年生が5,000人生成され、<b>996校・47都道府県</b>に振り分けられる。
      この学年が1年かけてドラフト・進路振り分けを経て球界へ散っていく。
      <ul className="list-disc list-inside text-sm space-y-1 mt-2">
        <li>校ランクはS〜Fの7段階。才能と校ランクは<b>上下3ランクまで混ざる</b>ので、
            校名を見ても才能の下限は分からない（S才能の1%はF校から出る）</li>
        <li>能力は独立に引かれず、<b>共通の運動能力因子</b>で相関する。
            「走攻守そろった逸材」も「全部だめな選手」も出る</li>
        <li>肩力が高い子ほど投手になりやすい（全体の約半分が投手）</li>
        <li><b>沖縄の高校の選手は沖縄の姓を引く</b>（比嘉・金城・大城…）</li>
      </ul>
    </Entry>
    <Entry title="夏の甲子園">
      8月に都道府県予選 → 本戦を消化する。勝ち上がると所属選手の<b>知名度</b>が上がり、
      ドラフト評価とスカウトの発見率に直結する。
      <ul className="list-disc list-inside text-sm space-y-1 mt-1">
        <li>優勝+12 / 出場+3。エース・主砲はさらに上乗せ</li>
        <li>校の戦力＝校ランクの地力＋エースの出来＋打線の厚み。
            <b>校ランクだけでは決まらない</b></li>
        <li>結果画面の☆から<b>注目選手リスト</b>に登録できる。
            登録時からの伸び（「球速 128→145」）が追える</li>
      </ul>
    </Entry>
    <Entry title="10月：NPBドラフト">
      高校・大学3〜4年生・社会人・独立の<b>全候補を統一評価</b>し、上位から指名する。
      <ul className="list-disc list-inside text-sm space-y-1 mt-1">
        <li>指名枠は候補の質で動く（<b>年84〜120名</b>）。豊作の年は枠が広がる</li>
        <li>評価 = 能力 × 将来性 + 年齢ボーナス（18歳+33 → 22歳+5 → 28歳-50）+ 知名度×0.3</li>
        <li>年齢帯で見るところが違う。<b>高校生＝素材型</b>（球速・パワー・足・肩）、
            <b>社会人＝技術型</b>（制球・ミート・守備）</li>
        <li>能力があっても<b>無名だと指名漏れ</b>する。大学・社会人でブレイクして翌年以降に指名、という経路がある</li>
      </ul>
    </Entry>
    <Entry title="下位・育成は「道具を決めてから探す」">
      上位は総合力だが、<b className="text-yellow-300">下位・育成では1つの道具で勝負する選手が並ぶ</b>。
      指名ごとに確率で「探す道具」を1つ引き、その道具の突出度で並べ替える。
      <div className="bg-gray-700/50 rounded-lg p-2 mt-2">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">巡目</th>
            <th className="text-right py-1 px-2">1〜2位</th><th className="text-right py-1 px-2">3位</th>
            <th className="text-right py-1 px-2">4位</th><th className="text-right py-1 px-2">5位</th>
            <th className="text-right py-1 px-2">6位〜</th><th className="text-right py-1 px-2">育成</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2 text-green-300">一芸指名の確率</td>
              <td className="text-right px-2">0%</td><td className="text-right px-2">30%</td>
              <td className="text-right px-2">45%</td><td className="text-right px-2">60%</td>
              <td className="text-right px-2">75%</td><td className="text-right px-2 text-green-400">80%</td></tr>
          </tbody>
        </table>
      </div>
      <ul className="list-disc list-inside text-sm space-y-1 mt-2">
        <li>実際に獲れる水準は 守備90 / 肩97 / 走力96 / リード93 と<b>スバ抜けている</b>
            （守備60が及第点なので、守備90は figure として立つ）</li>
        <li>守備・肩・リードは<b>守る場所で割り引く</b>ので、守備系の一芸指名は
            100%がセンターライン（捕遊中二）になる</li>
        <li><b>年上の一芸型には土台も要求する</b>。高卒の素材買いと違い、
            26歳以上は総合力の重みが上がる</li>
      </ul>
    </Entry>
    <Entry title="指名ラインは年齢とともに上がる">
      <b className="text-yellow-300">若いほど才能、年上ほど実績。</b>
      <div className="bg-gray-700/50 rounded-lg p-2 mt-1">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">年齢</th>
            <th className="text-right py-1 px-2">上位指名の下限</th>
            <th className="text-right py-1 px-2">下位・育成の下限</th>
            <th className="text-right py-1 px-2">評価点（中央）</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2">18歳</td><td className="text-right px-2">70.3</td><td className="text-right px-2">54.4</td><td className="text-right px-2">282</td></tr>
            <tr><td className="py-0.5 px-2">22歳</td><td className="text-right px-2">82.2</td><td className="text-right px-2">68.1</td><td className="text-right px-2">279</td></tr>
            <tr><td className="py-0.5 px-2">27歳</td><td className="text-right px-2">75.6</td><td className="text-right px-2">71.1</td><td className="text-right px-2 text-red-400">202</td></tr>
            <tr><td className="py-0.5 px-2">29歳</td><td className="text-right px-2 text-red-400">104.4</td><td className="text-right px-2">74.8</td><td className="text-right px-2 text-red-400">185</td></tr>
          </tbody>
        </table>
      </div>
      <p className="text-sm mt-2">
        評価点は逆に下がる（282→185）。同じ点を取るのに27歳は年齢ボーナスを失うので、
        <b>必要な能力は上がる</b>。プロ意識の低い選手は18歳では上位指名圏にいるのに、
        22歳でラインに置いていかれる。
      </p>
    </Entry>
    <Entry title="オフシーズン：ドラフト漏れの進路振り分け">
      5,000人のおおよその内訳。
      <div className="bg-gray-700/50 rounded-lg p-2 mt-1">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">進路</th><th className="text-right py-1 px-2">人数</th>
            <th className="text-right py-1 px-2">割合</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2 text-pink-300">NPB指名</td><td className="text-right px-2">約20名</td><td className="text-right px-2">0.4%</td></tr>
            <tr><td className="py-0.5 px-2 text-blue-300">大学</td><td className="text-right px-2">約2,230名</td><td className="text-right px-2">44.6%</td></tr>
            <tr><td className="py-0.5 px-2 text-green-300">社会人</td><td className="text-right px-2">約127名</td><td className="text-right px-2">2.5%</td></tr>
            <tr><td className="py-0.5 px-2 text-orange-300">独立</td><td className="text-right px-2">約123名</td><td className="text-right px-2">2.5%</td></tr>
            <tr><td className="py-0.5 px-2 text-gray-300">引退</td><td className="text-right px-2">約2,500名</td><td className="text-right px-2">50%</td></tr>
          </tbody>
        </table>
      </div>
      <ul className="list-disc list-inside text-sm space-y-1 mt-2">
        <li>同じ水準の中では<b>形</b>で分かれる。総合力に優れる選手は大学・社会人へ、
            <b>一芸型は独立</b>へ流れる（尖り 大学1.29 / 社会人1.32 / <b>独立2.22</b>）</li>
        <li>4年待てない即戦力志向の選手は、大学ではなく独立を選ぶことがある</li>
      </ul>
    </Entry>
    <Entry title="地元の高校生は地元のチームへ行きやすい">
      出身県を<b>12地区</b>に畳んで突き合わせる。無作為なら8.5%のところ——
      <div className="bg-gray-700/50 rounded-lg p-2 mt-2">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">進路</th><th className="text-right py-1 px-2">出身と同じ地区</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2 text-blue-300">大学</td><td className="text-right px-2 text-green-400">47.5%</td></tr>
            <tr><td className="py-0.5 px-2 text-green-300">社会人</td><td className="text-right px-2 text-green-400">40.0%</td></tr>
            <tr><td className="py-0.5 px-2 text-orange-300">独立</td><td className="text-right px-2 text-green-400">38.6%</td></tr>
          </tbody>
        </table>
      </div>
      <ul className="list-disc list-inside text-sm space-y-1 mt-2">
        <li>地元率は地区で違う。<b>東京69% / 近畿64%</b>（受け入れ先が多い）に対し、
            <b>北信越24% / 四国31%</b>（大学6校しかない）</li>
        <li>地元を除くと<b>どの地区からも東京への流出が最大</b>（13〜22%）</li>
        <li>チーム戦力は歪まない（地区間の差はむしろ縮む）</li>
      </ul>
    </Entry>
    <Entry title="教え子のプロキャリア（OB名鑑）">
      ドラフトで送り出した選手は毎年1シーズンずつプロで進む。
      資料室の「OB名鑑」で現況と通算成績が追える。
      <ul className="list-disc list-inside text-sm space-y-1 mt-1">
        <li>一軍・レギュラーは<b>絶対的な能力の線ではなく現役の中の順位</b>で決まる（椅子取り）</li>
        <li>目安: 一軍に上がるのは44〜48%、レギュラーになるのは15〜16%（プロ野球は40〜50% / 15〜20%）</li>
        <li><b>1年目からレギュラーになる選手もいる</b>（学年あたり3.9〜5.3人）。
            即戦力（社会人・独立）が最も早く、高卒が最も遅い。
            高卒の1年目レギュラーは学年あたり0.27人で、全員ドラフト1位</li>
        <li>二軍が続くと戦力外。<b>プロに進んだ後は操作できない</b>（見守るだけ）</li>
      </ul>
    </Entry>
  </div>
);
