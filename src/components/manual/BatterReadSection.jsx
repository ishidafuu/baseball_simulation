import React from 'react';
import { Entry } from './Entry.jsx';

// マニュアル（ManualScreen）の打者の読みと振り方の項目。項目 id との対応は ManualScreen.jsx の SECTIONS

export const BatterReadSection = () => (
  <div className="space-y-4">
    <Entry title="打者にはコースの得手不得手がある">
      選手ごとに<b>内角の苦手さ・低めの苦手さ・ど真ん中の苦手さ</b>の3つを持ち、
      そこから25マスぶんの補正が決まる。選手詳細の能力タブに
      <b className="text-yellow-300">5×5のヒートマップ</b>（赤=得意 / 青=苦手）で表示される。
      <ul className="list-disc list-inside text-sm space-y-1 mt-2">
        <li>得意コースでは実効ミート+13・パワー+10、苦手コースではその逆</li>
        <li><b>打者は得意コースをより振る</b>（スイング率 得意52.8% 対 苦手41.6%）</li>
        <li>「ど真ん中の苦手さ」は<b>失投を仕留める能力</b>そのもの。
            同じ能力値でも本塁打率が4倍違う</li>
        <li>四隅が苦手な打者が多数派。「隅は誰でも苦手」が既定になっている</li>
      </ul>
    </Entry>
    <Entry title="詰まる打者・泳ぐ打者">
      コース適性の一部は<b>ミートとパワーのバランス</b>から決まる。
      <div className="bg-gray-700/50 rounded-lg p-2 mt-2">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">打者</th><th className="text-left py-1 px-2">弱点</th>
            <th className="text-left py-1 px-2">攻め方</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2">パワーの無い技巧派</td><td className="px-2 text-red-300">内角で<b>詰まる</b></td><td className="px-2">内角を突く</td></tr>
            <tr><td className="py-0.5 px-2">ミートの無い長距離砲</td><td className="px-2 text-red-300">外角で<b>泳ぐ</b></td><td className="px-2">外角へ逃がす</td></tr>
          </tbody>
        </table>
      </div>
      <p className="text-sm mt-2">
        長距離砲を外角に逃がす効果は絶大（塁打/打球 0.728→0.417、本塁打率 9.2%→2.0%）。
      </p>
    </Entry>

    <h3 className="text-blue-300 font-bold text-sm border-b border-blue-800 pb-1 mt-6">打者の4分類（野村克也の分類）</h3>
    <Entry title="型は選ぶものではなく能力から決まる">
      <div className="bg-gray-700/50 rounded-lg p-2 mt-1">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">型</th><th className="text-left py-1 px-2">張るもの</th>
            <th className="text-left py-1 px-2">条件</th><th className="text-right py-1 px-2">割合</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2 text-pink-300 font-bold">A型 直球対応</td><td className="px-2">直球（変化球にも対応）</td><td className="px-2">ミート66以上</td><td className="text-right px-2">16%</td></tr>
            <tr><td className="py-0.5 px-2 text-blue-300 font-bold">B型 コース狙い</td><td className="px-2">得意な側の縦列</td><td className="px-2">選球眼が強み</td><td className="text-right px-2">32%</td></tr>
            <tr><td className="py-0.5 px-2 text-orange-300 font-bold">C型 方向決め</td><td className="px-2">引っ張り／流し</td><td className="px-2">パワーが強み</td><td className="text-right px-2">24%</td></tr>
            <tr><td className="py-0.5 px-2 text-gray-300 font-bold">D型 ヤマ張り</td><td className="px-2">球種</td><td className="px-2">どれも平凡</td><td className="text-right px-2">27%</td></tr>
          </tbody>
        </table>
      </div>
      <ul className="list-disc list-inside text-sm space-y-1 mt-2">
        <li><b>A型だけ「外し」がない</b>のが理想型の定義。三振が2.1pt減る</li>
        <li><b>B型は逆のコースを見送る</b>ので四球で稼ぐ（出塁率+.011）</li>
        <li><b>C型は打球方向が寄る</b>（±9度）ので本塁打が増える</li>
        <li>B型・C型は<b>打席の頭でどちら側を待つか決める</b>。選球眼が高いほど読み当てる</li>
        <li>型は選手詳細のコース適性の上にバッジで表示される</li>
      </ul>
    </Entry>
    <Entry title="打者もヤマを張る">
      張って当たればタイミングが大きく広がるが、<b className="text-yellow-300">外せば代償がある</b>。
      これがあるから「良い捕手は読み違えさせられる」。
      <ul className="list-disc list-inside text-sm space-y-1 mt-1">
        <li>張る確率はカウント次第（打者有利40% / 平行25% / 投手有利15% / 2ストライク8%）</li>
        <li>リード0の捕手が相手だと打者の的中は36.5%、リード100なら11.6%まで落ちる</li>
      </ul>
    </Entry>

    <h3 className="text-green-300 font-bold text-sm border-b border-green-800 pb-1 mt-6">振り方（フルスイング / 当てにいく）</h3>
    <Entry title="1球ごとに振り方が変わる">
      効果は<b>ミート -8 / パワー +10</b>（フルスイング側）。当てにいくとその逆。
      <div className="bg-gray-700/50 rounded-lg p-2 mt-2">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">場面</th>
            <th className="text-right py-1 px-2">フルスイング</th><th className="text-right py-1 px-2">通常</th>
            <th className="text-right py-1 px-2">当てにいく</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2">得意コース</td><td className="text-right px-2 text-orange-300">58.9%</td><td className="text-right px-2">35.4%</td><td className="text-right px-2">5.7%</td></tr>
            <tr><td className="py-0.5 px-2">苦手コース</td><td className="text-right px-2">5.9%</td><td className="text-right px-2">41.3%</td><td className="text-right px-2 text-blue-300">52.8%</td></tr>
            <tr><td className="py-0.5 px-2">2ストライク</td><td className="text-right px-2">4.0%</td><td className="text-right px-2">34.6%</td><td className="text-right px-2 text-blue-300">61.4%</td></tr>
            <tr><td className="py-0.5 px-2">前球で崩された</td><td className="text-right px-2">7.3%</td><td className="text-right px-2">32.9%</td><td className="text-right px-2 text-blue-300">59.8%</td></tr>
          </tbody>
        </table>
      </div>
      <p className="text-sm mt-2">
        <b className="text-yellow-300">一辺倒はどちらも損。</b>常にフルスイングだと打率-0.008、
        常に当てにいくと-0.007。場面で決める現行が最善になる。
      </p>
    </Entry>
    <Entry title="崩された打者はゾーンが広がる">
      泳がされた次の球では、枠のすぐ外のボール球に手を出しやすくなる
      （スイング率 34.7% → 40.7%）。<b>崩した直後に誘い球がよく効く</b>という畳み掛けが成立する。
    </Entry>
    <Entry title="パワー80の打者が常にパワー80ではない">
      コース適性・振り方・投球位置の質を合算した「1球ごとの実効パワー」は大きく振れる。
      <div className="bg-gray-700/50 rounded-lg p-2 mt-2">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">素のパワー</th>
            <th className="text-right py-1 px-2">下位5%</th><th className="text-right py-1 px-2">中央</th>
            <th className="text-right py-1 px-2">上位5%</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2">50</td><td className="text-right px-2">28</td><td className="text-right px-2">48</td><td className="text-right px-2">60</td></tr>
            <tr><td className="py-0.5 px-2">80</td><td className="text-right px-2 text-blue-300">54</td><td className="text-right px-2">78</td><td className="text-right px-2 text-orange-300">92</td></tr>
          </tbody>
        </table>
      </div>
    </Entry>
    <Entry title="采配モードでの操作">
      攻撃中は<b>狙い球（直球/変化球）</b>と<b>コース（内角/外角/高め/低め）</b>を張れる。
      <ul className="list-disc list-inside text-sm space-y-1 mt-1">
        <li>当たれば有利／外すと不利。<b>当てずっぽうに張ると損をする</b></li>
        <li>真ん中に来た球は中立（当たりでも外れでもない）</li>
        <li>材料は揃っている——試合画面のコース図（この打席どこに来ているか）と
            選手詳細のヒートマップ（自分の弱点＝捕手が狙ってくる場所）</li>
      </ul>
    </Entry>
  </div>
);
