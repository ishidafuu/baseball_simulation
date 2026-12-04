import React from 'react';
import { Entry } from './Entry.jsx';

// マニュアル（ManualScreen）のゲームフローの項目。項目 id との対応は ManualScreen.jsx の SECTIONS

export const GameflowSection = () => (
  <div className="space-y-4">
    <Entry title="どのモードでも「1つの日本球界」が動いている">
      どのモードで始めても、独立26・社会人300・大学234の全カテゴリが生成され、
      選手プール（高校生・大学・リリース）も共有される。
      <b className="text-yellow-300">モードの違いは「どのチームを操作し、どのカレンダーで進むか」だけ</b>。
      <p className="text-sm mt-2">オフシーズンの「監督移籍」で別カテゴリのチームへ移ることもできる。</p>
    </Entry>
    <Entry title="独立リーグモード">
      <ol className="list-decimal list-inside text-sm space-y-1 mt-1">
        <li>レギュレーション設定 → <b>トライアウト</b>（24人ドラフト）→ キャンプ</li>
        <li>4月: 高校3年生5,000人が生成される</li>
        <li>レギュラーシーズン（日付進行で消化）→ プレーオフ</li>
        <li>10月: <b>NPBドラフト</b>（チーム選手＋高校生から指名）</li>
        <li>11/9 契約更改 → 11/10 トライアウト</li>
        <li>オフシーズン（表彰・引退・高校生の進路振り分け）→ Year 2へ</li>
      </ol>
    </Entry>
    <Entry title="社会人モード">
      <ol className="list-decimal list-inside text-sm space-y-1 mt-1">
        <li>企業チーム選択 → キャンプ</li>
        <li>4月: 高校3年生生成（スカウト対象になる）</li>
        <li>レギュラーシーズン → <b>都市対抗予選</b>（6月）→ <b>都市対抗本戦</b>（8月）</li>
        <li>10月: NPBドラフト → 11月: 日本選手権</li>
        <li>11/9 <b>退団</b> → 11/10 <b>スカウト入団</b>（スカウトの眼で能力がぼける）</li>
        <li>オフシーズン → Year 2へ</li>
      </ol>
    </Entry>
    <Entry title="大学モード">
      <ol className="list-decimal list-inside text-sm space-y-1 mt-1">
        <li>大学チーム選択 → キャンプ</li>
        <li>春季リーグ（4-6月）→ <b>全日本大学選手権</b>（6月）</li>
        <li>秋季リーグ（9-11月）→ <b>明治神宮大会</b>（11月）</li>
        <li>10月: NPBドラフト → 11/10: <b>スポーツ推薦スカウト</b></li>
        <li>オフシーズン（卒業＋入部）→ Year 2へ</li>
      </ol>
      <p className="text-sm mt-2">
        推薦スカウトはシーズン通年で動かせる。<b>低ランク大学ほど、
        無名の逸材を早期に発掘して注目を続け、交渉率を上げてから確保する</b>のが要になる。
      </p>
    </Entry>
    <Entry title="チームランクは勝てば上がる">
      すべてのチームが強さの点数を持ち、年度末に全体の中の位置でランクが決まる。
      <div className="bg-gray-700/50 rounded-lg p-2 mt-2">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">ランク</th>
            <th className="text-right py-1 px-2">S</th><th className="text-right py-1 px-2">A</th>
            <th className="text-right py-1 px-2">B</th><th className="text-right py-1 px-2">C</th>
            <th className="text-right py-1 px-2">D</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2 text-green-300">全体での位置</td>
              <td className="text-right px-2">上位4%</td><td className="text-right px-2">5-12%</td>
              <td className="text-right px-2">13-28%</td><td className="text-right px-2">29-56%</td>
              <td className="text-right px-2">下位44%</td></tr>
          </tbody>
        </table>
      </div>
      <ul className="list-disc list-inside text-sm space-y-1 mt-2">
        <li>点数が動く場面: リーグ戦の勝率・最終順位（1位+30）・地域大会・都市対抗予選・
            全国大会・<b>プロ輩出（1名+15）</b></li>
        <li><b>下位リーグでも優勝すれば昇格できる</b>（順位の加点が大きい）</li>
        <li>目安: 地区大会を毎年勝つDランクのチームは<b>1〜6年（多くは3年）でCへ</b>、
            さらに3〜8年でBへ。ほかのチームは10年で16%ほどが昇格する</li>
        <li><b>注目度はランクとは別のもの</b>。
            スカウト・予算・入団交渉の成功率にだけ効く</li>
      </ul>
    </Entry>
    <Entry title="能力値ランク">
      <div className="bg-gray-700/50 rounded-lg p-2 mt-1">
        <table className="w-full text-sm">
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2 text-pink-400 font-bold">S</td><td className="px-2">90〜99</td><td className="px-2 text-gray-300">超一流</td></tr>
            <tr><td className="py-0.5 px-2 text-red-400 font-bold">A</td><td className="px-2">80〜89</td><td className="px-2 text-gray-300">一流</td></tr>
            <tr><td className="py-0.5 px-2 text-orange-400 font-bold">B</td><td className="px-2">70〜79</td><td className="px-2 text-gray-300">好選手</td></tr>
            <tr><td className="py-0.5 px-2 text-yellow-400 font-bold">C</td><td className="px-2">60〜69</td><td className="px-2 text-gray-300">平均以上</td></tr>
            <tr><td className="py-0.5 px-2 text-green-400 font-bold">D</td><td className="px-2">50〜59</td><td className="px-2 text-gray-300">平均的</td></tr>
            <tr><td className="py-0.5 px-2 text-blue-400 font-bold">E</td><td className="px-2">40〜49</td><td className="px-2 text-gray-300">やや劣る</td></tr>
            <tr><td className="py-0.5 px-2 text-gray-300 font-bold">F</td><td className="px-2">1〜39</td><td className="px-2 text-gray-300">苦手</td></tr>
          </tbody>
        </table>
      </div>
    </Entry>
    <Entry title="疲労システム">
      試合に出場すると疲労が蓄積。疲労が高いと能力が低下する。
      回復力が高い選手ほど疲労の回復が早い。連戦時はローテーション管理が重要。
      詳細は「体力・スタミナ・疲労」ページを参照。
    </Entry>
  </div>
);
