import React from 'react';
import { Entry } from './Entry.jsx';

// マニュアル（ManualScreen）のキャンプ（メイン練習・サブ練習・成長システム・派遣）の項目。項目 id との対応は ManualScreen.jsx の SECTIONS

export const CampMainSection = () => (
  <div className="space-y-4">
    <Entry title="キャンプの概要">
      キャンプは4クール。毎クール、メイン練習1つ＋サブ練習1つを選択して実行する。
      成長量は選手の年齢・経験値・ポジション補正により変動し、能力値80以上では成長が減衰する。
    </Entry>
    <h3 className="text-blue-300 font-bold text-sm border-b border-blue-800 pb-1">メイン練習一覧</h3>
    <Entry title="打撃練習 🏏" range="野手向け">
      ミートとパワーを強化する。1クールあたり各+0〜2程度。
    </Entry>
    <Entry title="走塁練習 🏃" range="野手向け">
      走力と盗塁を強化する。1クールあたり各+0〜2程度。
    </Entry>
    <Entry title="守備練習 🧤" range="共通">
      守備力と肩力を強化する。投手・野手共通で選択可能。1クールあたり各+0〜2程度。
    </Entry>
    <Entry title="選球眼練習 👁️" range="野手向け">
      選球眼を集中的に強化する。1クールあたり+0〜2程度。
    </Entry>
    <Entry title="スタミナ練習 💪" range="投手向け">
      投手のスタミナを強化する。1クールあたり+0〜2程度。
    </Entry>
    <Entry title="制球練習 🎯" range="投手向け">
      制球力を強化する。1クールあたり+0〜2程度。
    </Entry>
    <Entry title="球速練習 ⚡" range="投手のみ">
      球速を強化する。1クールあたり+0〜2km程度。肩力で決まる上限の10km手前から、1kmごとに成長が20%減衰する。1クールの伸びは4kmまで。
    </Entry>
    <Entry title="新球種習得 ✨" range="投手のみ">
      新しい変化球の習得に挑戦する。習得する球種を選択可能。
      <div className="bg-gray-700/50 rounded-lg p-2 mt-2">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">結果</th>
            <th className="text-right py-1 px-2">確率</th>
            <th className="text-right py-1 px-2">初期レベル</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2 text-purple-300">覚醒</td><td className="text-right px-2">10%</td><td className="text-right px-2 text-purple-400">Lv61〜80</td></tr>
            <tr><td className="py-0.5 px-2 text-yellow-300">大成功</td><td className="text-right px-2">15%</td><td className="text-right px-2 text-green-400">Lv41〜60</td></tr>
            <tr><td className="py-0.5 px-2 text-blue-300">成功</td><td className="text-right px-2">20%</td><td className="text-right px-2">Lv21〜40</td></tr>
            <tr><td className="py-0.5 px-2 text-gray-300">習得</td><td className="text-right px-2">33%</td><td className="text-right px-2">Lv1〜20</td></tr>
            <tr><td className="py-0.5 px-2 text-red-400">失敗</td><td className="text-right px-2">22%</td><td className="text-right px-2 text-gray-400">習得不可</td></tr>
          </tbody>
        </table>
      </div>
    </Entry>
    <Entry title="習得可能な球種">
      スライダー、カーブ、フォーク、チェンジアップ、シンカー、シュート、カッター、スプリット、ツーシーム、パーム、ナックル（最大8球種まで）
    </Entry>
  </div>
);

export const CampSubSection = () => (
  <div className="space-y-4">
    <Entry title="サブ練習の基本">
      メイン練習より効果は小さい。基本的に40%の確率で+1、そのうち30%で+2（=全体で12%が+2、28%が+1、60%が成長なし）。
    </Entry>
    <h3 className="text-blue-300 font-bold text-sm border-b border-blue-800 pb-1">サブ練習一覧</h3>
    <Entry title="ランニング 🏃" range="安定枠">
      走力+0〜2、体力+1〜4（確定）、投手のみスタミナ+1（20%）。体力が確実に伸びる安定したメニュー。
    </Entry>
    <Entry title="筋トレ 💪">
      パワー+0〜2、肩力+1（25%）。パワー系の強化に。
    </Entry>
    <Entry title="ストレッチ 🧘" range="広く薄く">
      野手はミート・パワー・選球眼・走力・肩力・守備、投手は制球・球速・スタミナ・肩力・守備・ミートのどれか1つが+1、回復力+1（30%）。広く薄い効果。
    </Entry>
    <Entry title="選球眼練習 👁️">
      選球眼+0〜2。選球眼を手軽に鍛えたいときに。
    </Entry>
    <Entry title="変化球練習 🌀" range="投手のみ">
      保有する全変化球のレベルが+1/クール程度。年齢補正あり。
    </Entry>
    <Entry title="サブポジ練習 🔀" range="ポジション選択可">
      指定したポジションの守備適性が+9〜15。あわせて今の守備位置の適性+4〜8（100まで）と守備+0〜2も上がる（以前の「守備補強」はここにまとめた）。コンバートやユーティリティ育成、本職の守備の底上げに。
    </Entry>
    <Entry title="Cリード学習 🧠" range="捕手向け">
      キャッチャーリード+1〜3（確定）。捕手の配球力を高める。
    </Entry>
    <h3 className="text-red-300 font-bold text-sm border-b border-red-800 pb-1 mt-6">ハイリスクメニュー</h3>
    <Entry title="新球種習得 ✨" range="投手のみ">
      成功率32%（フォーム適性で上がり、器用さで上下。上限50%）で新しい球種を習得。覚えたときの出来は 覚醒（Lv61〜80）5%・大成功（Lv41〜60）15%・成功（Lv21〜40）35%・習得（Lv1〜20）45%。狙う球種を選べる（選んでも成功率は変わらない）。
    </Entry>
    <Entry title="フォーム改造 🔄" range="投手のみ">
      投球フォームの変更に挑戦する。失敗リスクあり。
      <ul className="list-disc list-inside text-sm space-y-1 mt-1">
        <li><b>成功（20%）</b>: フォーム変更＋制球+3〜5</li>
        <li><b>失敗（80%）</b>: 制球-1〜3のペナルティ</li>
      </ul>
    </Entry>
    <Entry title="打席変更 ↔️" range="ハイリスク">
      打席の左右やスイッチヒッターへの変更に挑戦する。
      <div className="bg-gray-700/50 rounded-lg p-2 mt-2">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">変更パターン</th>
            <th className="text-right py-1 px-2">成功率</th>
            <th className="text-right py-1 px-2">失敗時ペナルティ</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2">片打→両打（スイッチ化）</td><td className="text-right px-2">15%</td><td className="text-right px-2 text-red-400">ミート-1〜2</td></tr>
            <tr><td className="py-0.5 px-2">片打→反対の打席</td><td className="text-right px-2">20%</td><td className="text-right px-2 text-red-400">ミート-1〜2</td></tr>
            <tr><td className="py-0.5 px-2">両打→片打</td><td className="text-right px-2">30%</td><td className="text-right px-2 text-red-400">ミート-1〜2</td></tr>
          </tbody>
        </table>
      </div>
    </Entry>
  </div>
);

export const CampGrowthSection = () => (
  <div className="space-y-4">
    <h3 className="text-blue-300 font-bold text-sm border-b border-blue-800 pb-1">年齢による成長カーブ</h3>
    <Entry title="フィジカル系（走力・肩力・スタミナ・体力・回復）">
      若いほど大きく成長し、20歳以下がピーク。<b>26歳から衰えに入り、30代の落ち方は技術系より急</b>。
      <div className="bg-gray-700/50 rounded-lg p-2 mt-2">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">年齢</th>
            <th className="text-right py-1 px-2">〜20</th><th className="text-right py-1 px-2">〜22</th>
            <th className="text-right py-1 px-2">〜24</th><th className="text-right py-1 px-2">25</th>
            <th className="text-right py-1 px-2">〜28</th><th className="text-right py-1 px-2">〜31</th>
            <th className="text-right py-1 px-2">〜34</th><th className="text-right py-1 px-2">35+</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr>
              <td className="py-0.5 px-2 text-green-300">成長補正</td>
              <td className="text-right px-2 text-green-400">+0.8</td>
              <td className="text-right px-2 text-green-400">+0.6</td>
              <td className="text-right px-2 text-green-400">+0.3</td>
              <td className="text-right px-2 text-yellow-300">0.0</td>
              <td className="text-right px-2 text-red-400">-0.5</td>
              <td className="text-right px-2 text-red-400">-1.2</td>
              <td className="text-right px-2 text-red-400">-2.5</td>
              <td className="text-right px-2 text-red-400">-4.0</td>
            </tr>
          </tbody>
        </table>
      </div>
    </Entry>
    <Entry title="技術系（ミート・パワー・選球眼・制球・守備・盗塁）">
      22〜24歳がピーク。フィジカル系より落ち方が緩やかで、<b>30代でも技術は残る</b>。
      <div className="bg-gray-700/50 rounded-lg p-2 mt-2">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">年齢</th>
            <th className="text-right py-1 px-2">〜21</th><th className="text-right py-1 px-2">〜24</th>
            <th className="text-right py-1 px-2">25</th><th className="text-right py-1 px-2">〜28</th>
            <th className="text-right py-1 px-2">〜31</th><th className="text-right py-1 px-2">〜34</th>
            <th className="text-right py-1 px-2">35+</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr>
              <td className="py-0.5 px-2 text-green-300">成長補正</td>
              <td className="text-right px-2 text-green-400">+0.3</td>
              <td className="text-right px-2 text-green-400">+0.9</td>
              <td className="text-right px-2 text-yellow-300">0.0</td>
              <td className="text-right px-2 text-red-400">-0.4</td>
              <td className="text-right px-2 text-red-400">-0.8</td>
              <td className="text-right px-2 text-red-400">-1.8</td>
              <td className="text-right px-2 text-red-400">-3.0</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="text-sm mt-2 text-gray-400">
        ※ この表はキャンプ練習の下敷きになる補正。シーズンをまたぐ年度替わりの自然成長は
        別の年齢曲線で、能力ごとに衰え始めが違う（素質1.0・プロ意識50で 走力28歳 / 肩30歳 /
        ミート32歳 / パワー33歳 / 選球眼35歳…）。「年次成長」のページを参照。
      </p>
    </Entry>
    <h3 className="text-green-300 font-bold text-sm border-b border-green-800 pb-1 mt-6">成長減衰</h3>
    <Entry title="伸びるほど伸びにくくなる">
      高い能力ほど1ポイントの上積みが難しくなる。<b className="text-yellow-300">技術系とフィジカル系で閾値が違う</b>。
      <div className="bg-gray-700/50 rounded-lg p-2 mt-2">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">系統</th>
            <th className="text-right py-1 px-2">減衰開始</th>
            <th className="text-right py-1 px-2">1ポイントあたり</th>
            <th className="text-right py-1 px-2">下限</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2 text-yellow-300">技術系（ミート・パワー・選球眼・制球・盗塁・バント）</td>
              <td className="text-right px-2 text-yellow-300">50</td><td className="text-right px-2">-3%</td><td className="text-right px-2">15%</td></tr>
            <tr><td className="py-0.5 px-2 text-yellow-300">守備（努力で上がる能力）</td>
              <td className="text-right px-2 text-yellow-300">70</td><td className="text-right px-2">-5%</td><td className="text-right px-2">15%</td></tr>
            <tr><td className="py-0.5 px-2 text-green-300">フィジカル系（走力・肩・スタミナ・体力・回復）</td>
              <td className="text-right px-2">80</td><td className="text-right px-2">-3%</td><td className="text-right px-2">10%</td></tr>
            <tr><td className="py-0.5 px-2 text-blue-300">球速</td>
              <td className="text-right px-2">上限の10km手前</td><td className="text-right px-2 text-red-400">-20%</td><td className="text-right px-2">10%</td></tr>
          </tbody>
        </table>
      </div>
      <ul className="list-disc list-inside text-sm space-y-1 mt-2">
        <li>技術系は60で70%、70で40%、79で15%（下限）まで落ちる。守備は80で50%、87で15%（下限）</li>
        <li>球速は<b>肩力による上限</b>の10km手前から1kmごとに20%ずつ伸びにくくなり、上限を超えることはできない（1クールの伸びは4kmまで）。球速集中は上限の3.5km手前まで減らずに伸びる</li>
        <li>ウエイトの体幹は60から伸びにくくなり、85で止まる</li>
        <li>集中練習は別の形の天井：しばらく減らずに伸び、そのあと0まで落ちる（技術系は70から減って86で0、守備・走力などは79から減って95で0）</li>
      </ul>
    </Entry>
    <h3 className="text-yellow-300 font-bold text-sm border-b border-yellow-800 pb-1 mt-6">覚醒システム</h3>
    <Entry title="覚醒とは">
      メイン練習中に一定確率で発生する大幅な追加成長（+3〜6）。覚醒分は上の成長減衰とは別の抑えで、能力70以上では1ポイントごとに5%小さくなる（下限30%）。
    </Entry>
    <Entry title="覚醒は「経験値 × プロ意識」で決まる">
      <b className="text-yellow-300">経験値だけでは覚醒しない。</b>努力する姿勢がなければ飛躍は起きない。
      <code className="bg-surface-2 px-2 py-1 rounded text-sm text-green-300 block mt-1">
        覚醒率 = (経験値 ÷ 15) × プロ意識係数　　※ 経験値30未満は0
      </code>
      <div className="bg-gray-700/50 rounded-lg p-2 mt-2">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">プロ意識</th>
            <th className="text-right py-1 px-2">〜29</th><th className="text-right py-1 px-2">40</th>
            <th className="text-right py-1 px-2">50</th><th className="text-right py-1 px-2">70</th>
            <th className="text-right py-1 px-2">80以上</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2 text-green-300">プロ意識係数</td>
              <td className="text-right px-2 text-red-400">0（覚醒しない）</td><td className="text-right px-2">0.5</td>
              <td className="text-right px-2">1.0</td><td className="text-right px-2">2.0</td>
              <td className="text-right px-2 text-green-400">2.5（上限）</td></tr>
            <tr><td className="py-0.5 px-2">経験値150の選手の覚醒率</td>
              <td className="text-right px-2 text-red-400">0%</td><td className="text-right px-2">5%</td>
              <td className="text-right px-2">10%</td><td className="text-right px-2">20%</td>
              <td className="text-right px-2 text-green-400">25%</td></tr>
          </tbody>
        </table>
      </div>
      <p className="text-sm mt-2">
        プロ意識は選手詳細で<b>「精神」グレード（S〜F）</b>としてぼかして表示される。生の数値は見えない。
      </p>
    </Entry>
    <Entry title="経験値の稼ぎ方">
      シーズン中の出場実績に応じて経験値が蓄積される。
      <ul className="list-disc list-inside text-sm space-y-1 mt-1">
        <li><b>投手</b>: 登板数 + 投球回数</li>
        <li><b>野手</b>: 出場試合数 + 打席数÷3</li>
      </ul>
      フル出場なら1シーズンで約250ポイント。キャンプ練習後に経験値は30%に減少する。
    </Entry>
    <Entry title="ポジション・打順による成長ボーナス">
      シーズン中の守備位置や打順に応じて、関連するステータスの成長にボーナスがかかる。
      <ul className="list-disc list-inside text-sm space-y-1 mt-1">
        <li>例: 遊撃手 → 走力・守備の成長1.4倍</li>
        <li>例: 4番打者 → パワーの成長1.5倍</li>
        <li>例: 1番打者 → 走力・盗塁の成長1.4倍</li>
      </ul>
    </Entry>
  </div>
);

export const CampDispatchSection = () => (
  <div className="space-y-4">
    <Entry title="派遣とは">
      Year2以降のキャンプで利用可能。選手をキャンプ全期間、外部機関に派遣して育成する。
      派遣した選手は通常のキャンプ練習には参加できない。結果はキャンプ終了時に判明する。
    </Entry>
    <Entry title="派遣の制限">
      <ul className="list-disc list-inside text-sm space-y-1 mt-1">
        <li>各チーム、各派遣先に1人ずつ派遣可能</li>
        <li>大学野球留学はチーム全体で4人まで／プロ研修はリーグ全体で合計8人まで</li>
        <li><b>モードによって行ける先が違う</b>——独立リーグは両方、社会人は大学のみ
            （プロとアマの交わりを避ける）、クラブ・大学は派遣なし</li>
      </ul>
    </Entry>
    <h3 className="text-blue-300 font-bold text-sm border-b border-blue-800 pb-1 mt-4">派遣先</h3>
    <Entry title="🎓 大学野球留学" range="26歳以下 / 総合力60以下">
      OBのいる大学へ派遣。<b className="text-yellow-300">フィジカル系</b>が大幅に伸びる。
      <div className="bg-gray-700/50 rounded-lg p-2 mt-2">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">対象</th>
            <th className="text-left py-1 px-2">主な成長能力（標準的な結果の場合）</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2 text-blue-300">投手</td><td className="px-2">スタミナ+10〜24、球速+2〜4、制球+2〜5</td></tr>
            <tr><td className="py-0.5 px-2 text-green-300">野手</td><td className="px-2">パワー+8〜17、走力+6〜13、肩力+4〜9、ミート+2〜5</td></tr>
          </tbody>
        </table>
      </div>
    </Entry>
    <Entry title="🏟️ プロ研修" range="24歳以下 / 総合力55以下">
      キャンプ期間にプロ球団で特訓。<b className="text-yellow-300">技術系</b>が大幅に伸びる。
      <div className="bg-gray-700/50 rounded-lg p-2 mt-2">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">対象</th>
            <th className="text-left py-1 px-2">主な成長能力（標準的な結果の場合）</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2 text-blue-300">投手</td><td className="px-2">制球+8〜17、変化球+5〜12、スタミナ+5〜14、球速+1〜3</td></tr>
            <tr><td className="py-0.5 px-2 text-green-300">野手</td><td className="px-2">ミート+8〜17、選球眼+6〜13、守備+5〜10、パワー+2〜5</td></tr>
          </tbody>
        </table>
      </div>
    </Entry>
    <h3 className="text-green-300 font-bold text-sm border-b border-green-800 pb-1 mt-6">結果は3段階。失敗はない</h3>
    <Entry title="どの段階になるかはプロ意識で決まる">
      <b className="text-yellow-300">経験値ではなくプロ意識（精神グレード）</b>。
      学ぶ姿勢がなければ、良い環境へ送っても伸びない。
      <div className="bg-gray-700/50 rounded-lg p-2 mt-2">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">プロ意識</th>
            <th className="text-right py-1 px-2">微成長 ×0.5</th>
            <th className="text-right py-1 px-2">成長 ×1.0</th>
            <th className="text-right py-1 px-2">飛躍 ×1.5</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2">20（精神E〜F）</td><td className="text-right px-2 text-red-400">23%</td><td className="text-right px-2">60%</td><td className="text-right px-2">17%</td></tr>
            <tr><td className="py-0.5 px-2">50（精神C〜D）</td><td className="text-right px-2">16%</td><td className="text-right px-2">56%</td><td className="text-right px-2">28%</td></tr>
            <tr><td className="py-0.5 px-2">80（精神A〜B）</td><td className="text-right px-2">8%</td><td className="text-right px-2">54%</td><td className="text-right px-2 text-green-400">38%</td></tr>
            <tr><td className="py-0.5 px-2">100（精神S）</td><td className="text-right px-2 text-green-400">3%</td><td className="text-right px-2">52%</td><td className="text-right px-2 text-green-400">45%</td></tr>
          </tbody>
        </table>
      </div>
    </Entry>
    <h3 className="text-yellow-300 font-bold text-sm border-b border-yellow-800 pb-1 mt-6">覚醒チャンス</h3>
    <Entry title="派遣中の覚醒">
      派遣でも覚醒が発生する。覚醒時はランダムな能力に追加ボーナス（+3〜6に結果倍率を適用）。
      <div className="bg-gray-700/50 rounded-lg p-2 mt-2">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">派遣結果</th>
            <th className="text-right py-1 px-2">覚醒発生率</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2 text-gray-300">微成長時</td><td className="text-right px-2">10%</td></tr>
            <tr><td className="py-0.5 px-2 text-green-300">成長時</td><td className="text-right px-2">20%</td></tr>
            <tr><td className="py-0.5 px-2 text-yellow-300">飛躍時</td><td className="text-right px-2">30%</td></tr>
          </tbody>
        </table>
      </div>
    </Entry>
    <Entry title="覚醒の対象能力">
      <ul className="list-disc list-inside text-sm space-y-1 mt-1">
        <li><b>投手</b>: 球速または制球のいずれかがランダムで大幅UP。
            球速が選ばれた場合は<b>肩力による上限</b>を超えない</li>
        <li><b>野手</b>: ミート・パワー・走力のいずれかがランダムで大幅UP</li>
      </ul>
    </Entry>
    <Entry title="球速の成長上限">
      リアリズム維持のため、<b className="text-yellow-300">1回の派遣で球速が伸びるのは最大13km/h</b>まで。
      覚醒を含めた合計がこれを超える場合は切り詰められる。
    </Entry>
    <Entry title="総合力の計算">
      派遣条件の「総合力」は以下の式で算出される。
      <ul className="list-disc list-inside text-sm space-y-1 mt-1">
        <li><b>投手</b>: ((球速-115)×1.5 + 制球 + スタミナ÷3) ÷ 3</li>
        <li><b>野手</b>: (ミート + パワー + 走力 + 守備) ÷ 4</li>
      </ul>
    </Entry>
  </div>
);
