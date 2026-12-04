import React from 'react';
import { Entry } from './Entry.jsx';

// マニュアル（ManualScreen）の球種と持ち球の項目。項目 id との対応は ManualScreen.jsx の SECTIONS

export const BallTypesSection = () => (
  <div className="space-y-4">
    <Entry title="球種には3つの性格がある">
      <ul className="list-disc list-inside text-sm space-y-1 mt-1">
        <li><b className="text-blue-300">空振り</b>（whiff）: タイミングを外す</li>
        <li><b className="text-green-300">ゴロ</b>（groundball）: 打球の角度を下げる</li>
        <li><b className="text-orange-300">凡打</b>（weak）: 打球の初速を落とす</li>
      </ul>
      <p className="text-sm mt-2">
        <b className="text-yellow-300">「何を持っているか」で防御率が0.40〜0.84動く。</b>
      </p>
    </Entry>
    <Entry title="球種ごとの目安（ストレート＋1球種Lv50）">
      <div className="bg-gray-700/50 rounded-lg p-2 mt-1">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">持ち球</th><th className="text-right py-1 px-2">防御率差</th>
            <th className="text-right py-1 px-2">三振率</th><th className="text-right py-1 px-2">ゴロ率</th>
            <th className="text-right py-1 px-2">9回四球</th><th className="text-left py-1 px-2">性格</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2">ストレートのみ</td><td className="text-right px-2">—</td><td className="text-right px-2">16.0%</td><td className="text-right px-2">43.5%</td><td className="text-right px-2">3.56</td><td className="px-2">—</td></tr>
            <tr><td className="py-0.5 px-2 text-green-400">カーブ</td><td className="text-right px-2 text-green-400">-0.84</td><td className="text-right px-2">20.4%</td><td className="text-right px-2">46.7%</td><td className="text-right px-2">3.78</td><td className="px-2">緩急</td></tr>
            <tr><td className="py-0.5 px-2">ナックル</td><td className="text-right px-2">-0.72</td><td className="text-right px-2">20.4%</td><td className="text-right px-2">46.0%</td><td className="text-right px-2 text-red-400">4.29</td><td className="px-2">空振りだが決まらない</td></tr>
            <tr><td className="py-0.5 px-2">チェンジアップ</td><td className="text-right px-2">-0.71</td><td className="text-right px-2">20.2%</td><td className="text-right px-2">47.5%</td><td className="text-right px-2">3.75</td><td className="px-2">緩急＋ゴロ</td></tr>
            <tr><td className="py-0.5 px-2">シンカー</td><td className="text-right px-2">-0.70</td><td className="text-right px-2">19.0%</td><td className="text-right px-2 text-green-400">47.4%</td><td className="text-right px-2">3.67</td><td className="px-2">ゴロ＋凡打の両方</td></tr>
            <tr><td className="py-0.5 px-2">フォーク</td><td className="text-right px-2">-0.70</td><td className="text-right px-2">20.2%</td><td className="text-right px-2">46.3%</td><td className="text-right px-2">4.03</td><td className="px-2">空振り</td></tr>
            <tr><td className="py-0.5 px-2">スライダー</td><td className="text-right px-2">-0.67</td><td className="text-right px-2">19.9%</td><td className="text-right px-2">46.1%</td><td className="text-right px-2">3.74</td><td className="px-2">空振り</td></tr>
            <tr><td className="py-0.5 px-2">シュート / カッター</td><td className="text-right px-2">-0.49</td><td className="text-right px-2">18.7%</td><td className="text-right px-2 text-green-400">47.9%</td><td className="text-right px-2">3.86</td><td className="px-2">詰まらせる</td></tr>
            <tr><td className="py-0.5 px-2">ツーシーム</td><td className="text-right px-2">-0.40</td><td className="text-right px-2">18.4%</td><td className="text-right px-2">47.4%</td><td className="text-right px-2">3.87</td><td className="px-2">詰まらせる</td></tr>
          </tbody>
        </table>
      </div>
      <p className="text-sm mt-2">上位（カーブ〜スライダー）は<b>三振</b>で、下位（シュート〜ツーシーム）は<b>ゴロ</b>で抑える。</p>
    </Entry>

    <h3 className="text-yellow-300 font-bold text-sm border-b border-yellow-800 pb-1 mt-6">習熟度（レベル）</h3>
    <Entry title="未熟な変化球は決まらない">
      <b className="text-yellow-300">「とりあえず覚える」は通用しない。</b>
      <div className="bg-gray-700/50 rounded-lg p-2 mt-1">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">スライダーの習熟度</th>
            <th className="text-right py-1 px-2">防御率差</th><th className="text-right py-1 px-2">三振率</th>
            <th className="text-right py-1 px-2">9回四球</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2">（持たない）</td><td className="text-right px-2">—</td><td className="text-right px-2">16.8%</td><td className="text-right px-2">3.58</td></tr>
            <tr><td className="py-0.5 px-2 text-red-400">Lv10</td><td className="text-right px-2 text-red-400">-0.11（誤差）</td><td className="text-right px-2">18.5%</td><td className="text-right px-2 text-red-400">4.48</td></tr>
            <tr><td className="py-0.5 px-2">Lv30</td><td className="text-right px-2">-0.47</td><td className="text-right px-2">19.7%</td><td className="text-right px-2">4.03</td></tr>
            <tr><td className="py-0.5 px-2">Lv50</td><td className="text-right px-2">-0.69</td><td className="text-right px-2">20.8%</td><td className="text-right px-2">3.77</td></tr>
            <tr><td className="py-0.5 px-2">Lv70</td><td className="text-right px-2">-0.81</td><td className="text-right px-2">22.2%</td><td className="text-right px-2">3.49</td></tr>
            <tr><td className="py-0.5 px-2 text-green-400">Lv90</td><td className="text-right px-2 text-green-400">-0.99</td><td className="text-right px-2">23.4%</td><td className="text-right px-2 text-green-400">3.14</td></tr>
          </tbody>
        </table>
      </div>
      <p className="text-sm mt-2">
        <b>Lv10は「防御率はほぼ変わらず四球だけ +0.9 増える」＝覚えたてはむしろ損。</b>
        Lv20〜30から明確に得になる。
        <b className="text-yellow-300">Lv100はどの球種でもLv55を上回る</b>ので、
        球種の性格が効くのは同じレベルで比べたときの話。
      </p>
    </Entry>

    <h3 className="text-blue-300 font-bold text-sm border-b border-blue-800 pb-1 mt-6">持ち球の「幅」</h3>
    <Entry title="何本持っているかより、何を持っているか">
      似た球を並べても引き出しは増えない。球種を「奥行き・横・縦」の3軸に置いて、
      近い球どうしは互いを打ち消す。
      <div className="bg-gray-700/50 rounded-lg p-2 mt-2">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">ストレート＋2球種（Lv60）</th>
            <th className="text-right py-1 px-2">実効の持ち球数</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2 text-green-300">スライダー＋シュート（左右が反対）</td><td className="text-right px-2 text-green-400">2.64</td></tr>
            <tr><td className="py-0.5 px-2 text-green-300">カーブ＋シュート（遅球と横）</td><td className="text-right px-2 text-green-400">2.64</td></tr>
            <tr><td className="py-0.5 px-2">スライダー＋フォーク（横と縦）</td><td className="text-right px-2">2.41</td></tr>
            <tr><td className="py-0.5 px-2">フォーク＋カーブ</td><td className="text-right px-2">2.04</td></tr>
            <tr><td className="py-0.5 px-2 text-red-300">スライダー＋カッター（似ている）</td><td className="text-right px-2 text-red-400">1.83</td></tr>
          </tbody>
        </table>
      </div>
      <p className="text-sm mt-2">
        スライダー＋カッターはスライダー＋シュートより<b>防御率が0.14ほど悪い</b>。
        反対の性格を組み合わせるほど読まれにくい。
      </p>
    </Entry>
    <Entry title="変化球の封印">
      覚えている球でも<b>試合では使わない</b>という選択ができる。
      スタメン設定 → 投手起用の選手詳細で、変化球バッジをクリックして封印／解禁する。
      <ul className="list-disc list-inside text-sm space-y-1 mt-1">
        <li>封印しても<b>練習・成長・表示からは消えない</b>。試合で投げないだけ</li>
        <li>打者の読み合いからも外れるので、<b>読まれやすくなる代償</b>がある</li>
        <li>目安: 未熟な球（Lv10）を封印すると<b>防御率は0.16悪くなる代わりに、四球が0.84減る</b>。
            「四球を出せない場面の投手は封印しておく」が意味を持つ</li>
        <li>全部は封印できない（投げる球が無くなる）</li>
      </ul>
    </Entry>
    <Entry title="ナックルは読み合いが成立しない">
      回転を殺して不規則に揺れる球で、投手・捕手・打者の誰にもどこへ来るか分からない。
      <b className="text-yellow-300">球種を張り当てても効果が出ない</b>。
      そのぶん四球が増える代償があり、1球種のナックルボーラーが専門職として成立する。
    </Entry>
    <Entry title="曲がりの効きは130km/h付近が頂点">
      物理的には遅いほど曲がるが、遅すぎると打者に見極める時間ができる。
      打者にとっての実効的な効きは中間で頂点になる。
      <div className="bg-gray-700/50 rounded-lg p-2 mt-2">
        <table className="w-full text-sm">
          <thead><tr className="text-gray-300 border-b border-gray-600">
            <th className="text-left py-1 px-2">到達球速</th>
            <th className="text-right py-1 px-2">80</th><th className="text-right py-1 px-2">110</th>
            <th className="text-right py-1 px-2">130</th><th className="text-right py-1 px-2">150</th>
            <th className="text-right py-1 px-2">170</th>
          </tr></thead>
          <tbody className="text-gray-300">
            <tr><td className="py-0.5 px-2 text-green-300">効き</td>
              <td className="text-right px-2 text-red-400">0.60</td><td className="text-right px-2">1.09</td>
              <td className="text-right px-2 text-green-400">1.18</td><td className="text-right px-2">1.09</td>
              <td className="text-right px-2">0.81</td></tr>
          </tbody>
        </table>
      </div>
    </Entry>
  </div>
);
