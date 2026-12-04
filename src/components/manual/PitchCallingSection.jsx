import React from 'react';
import { Entry } from './Entry.jsx';

// マニュアル（ManualScreen）の配球とコースの項目。項目 id との対応は ManualScreen.jsx の SECTIONS

export const PitchCallingSection = () => (
  <div className="space-y-4">
    <Entry title="ストライクゾーンは5×5の25マス">
      ストライクゾーンを3×3に区切り、その外側にボールゾーンを1マス回して 5×5＝25マスとして扱う。
      1球ごとに「捕手がどのマスを要求したか」「投手がそこへ投げられたか」が決まる。
      <div className="bg-gray-700/50 rounded-lg p-3 mt-2 font-mono text-xs text-gray-300 leading-5">
        <div>　　　　外角　　　　　　　　内角</div>
        <div>高め　▫　　▫　　▫　　▫　　▫　　← 高めのボール</div>
        <div>　　　▫　┌─┬─┬─┐　▫</div>
        <div>　　　▫　│　│●│　│　▫　　● = ど真ん中</div>
        <div>　　　▫　└─┴─┴─┘　▫</div>
        <div>低め　▫　　▫　　▫　　▫　　▫　　← 低めのボール</div>
      </div>
      <p className="text-sm mt-2 text-gray-400">
        ※ グリッドは<b>打者から見た向き</b>。右打者でも左打者でも「内角」は同じ側の列を指す。
        試合画面の投球コース図は投手から見た向きに直して描かれる。
      </p>
    </Entry>

    <h3 className="text-amber-300 font-bold text-sm border-b border-amber-800 pb-1 mt-6">捕手が決めること</h3>
    <Entry title="1. 狙い（勝負 / 際どく / 誘い）">
      まずカウントに応じて狙いの種類を決める。
      <ul className="list-disc list-inside text-sm space-y-1 mt-1">
        <li><b>勝負（zone）</b>: ゾーン内。中央の上下左右を狙う
            （<b className="text-yellow-300">ど真ん中は狙わない</b>——狙うと制球の良い投手ほど失投が増える）</li>
        <li><b>際どく（edge）</b>: ゾーンの四隅</li>
        <li><b>誘い（chase）</b>: ゾーンのすぐ外</li>
      </ul>
      <p className="text-sm mt-1">3ボールでは勝負が66%、2ストライクでは誘いが38%になる。</p>
    </Entry>
    <Entry title="2. その狙いの中でどのマスか（リードが効く）">
      <b className="text-yellow-300">同じ狙いの中での選び直しなので、ボールになる確率は変わらない</b>——
      つまり四球のコストなしに打者の弱点を突ける。捕手のリードが高いほど、
      打者の苦手なマスを選ぶ確率が上がる。リード0なら完全にランダム。
    </Entry>
    <Entry title="3. 場面ごとの目的">
      走者と アウトカウントで欲しい結果が変わる。
      <div className="bg-gray-700/50 rounded-lg p-2 mt-2">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">場面</th><th className="text-left py-1 px-2">目的</th>
            <th className="text-left py-1 px-2">要求</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2">一塁に走者・2アウト未満</td><td className="px-2 text-green-300">併殺狙い</td><td className="px-2">低め＋ゴロ系の球種＋ゾーンで勝負</td></tr>
            <tr><td className="py-0.5 px-2">三塁に走者・2アウト未満</td><td className="px-2 text-blue-300">三振狙い</td><td className="px-2">速球=高め / 変化球=低め＋誘い球増</td></tr>
            <tr><td className="py-0.5 px-2">満塁・0アウト</td><td className="px-2 text-blue-300">三振狙い</td><td className="px-2">同上だが<b>誘い球を減らしてゾーンへ</b></td></tr>
            <tr><td className="py-0.5 px-2">2アウト</td><td className="px-2">通常</td><td className="px-2">併殺も犠飛も関係ない</td></tr>
          </tbody>
        </table>
      </div>
      <p className="text-sm mt-2">
        三塁に走者でも、一塁が埋まっていて1アウトなら併殺狙いに戻る（併殺でチェンジ）。
        3ボールでは場面補正を掛けない（押し出し回避が最優先）。
      </p>
    </Entry>
    <Entry title="4. 前の球との関係（配球の3次元）">
      実際の配球は「内角高め→外角低め」のように動かす。<b>左右・高低・奥行き（球速差）</b>の
      3次元で前球からどれだけ動いたかが効く。
      <ul className="list-disc list-inside text-sm space-y-1 mt-1">
        <li>対角へ動かすほど打ちにくい（内角高め→外角低めが最大）</li>
        <li><b className="text-yellow-300">ただし毎回対角に振り切るのも損</b>——
            直近4球で同じ引き出しを使うと打者に読まれる。
            対角をまったく使わないのも、毎回使うのも、ほどほどに使うより打たれる</li>
        <li>制球が低い投手は狙いが洗い流されるので、配球の妙は<b>投げ切れる投手にだけ効く</b></li>
      </ul>
    </Entry>

    <h3 className="text-green-300 font-bold text-sm border-b border-green-800 pb-1 mt-6">捕手の3つの仕事</h3>
    <Entry title="リード・守備・肩がそれぞれ別の稼ぎ方をする">
      捕手1人でこれだけ違う。実在する能力の幅で測った値。
      <div className="bg-gray-700/50 rounded-lg p-2 mt-2">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">能力</th><th className="text-right py-1 px-2">防御率</th>
            <th className="text-right py-1 px-2">9回四球</th><th className="text-right py-1 px-2">9回三振</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2 text-yellow-300">リード 18→81</td><td className="text-right px-2 text-green-400">-0.28</td><td className="text-right px-2">±0</td><td className="text-right px-2 text-green-400">+0.57</td></tr>
            <tr><td className="py-0.5 px-2 text-yellow-300">守備 30→75</td><td className="text-right px-2 text-green-400">-0.19</td><td className="text-right px-2 text-green-400">-0.27</td><td className="text-right px-2">+0.09</td></tr>
            <tr><td className="py-0.5 px-2 text-yellow-300">肩 20→80</td><td className="text-right px-2">-0.02</td><td className="text-right px-2">±0</td><td className="text-right px-2">+0.08</td></tr>
            <tr className="border-t border-gray-600"><td className="py-0.5 px-2 font-bold">三拍子そろった捕手</td><td className="text-right px-2 text-green-400 font-bold">-0.50</td><td className="text-right px-2 text-green-400 font-bold">-0.40</td><td className="text-right px-2 text-green-400 font-bold">+0.50</td></tr>
          </tbody>
        </table>
      </div>
      <ul className="list-disc list-inside text-sm space-y-1 mt-2">
        <li><b>リードは三振と被安打で稼ぐ</b>。四球のコストはゼロ</li>
        <li><b>守備（フレーミング）は四球で稼ぐ</b>。際どい球をストライクにする。
            <b className="text-yellow-300">ノーコン投手ほど良い捕手を付ける価値が大きい</b>
            （制球40なら防御率-0.53、制球80なら-0.17）</li>
        <li><b>肩は盗塁を刺す</b>（肩20→80で 0.74→0.45個/試合）が、
            盗塁1つの得点価値が小さいので防御率にはほとんど出ない</li>
        <li>実在する捕手のリードは18〜81（中央46）。90は事実上存在しない</li>
      </ul>
    </Entry>
    <Entry title="采配モードでの操作">
      守備中は<b>「配球」（球種）</b>と<b>「狙い」（勝負/際どく/誘い）</b>を自分で指示できる。
      どちらも「おまかせ」なら捕手が決める。
    </Entry>
  </div>
);
