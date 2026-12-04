import React from 'react';
import { Entry } from './Entry.jsx';

// マニュアル（ManualScreen）の選手特性の項目。項目 id との対応は ManualScreen.jsx の SECTIONS

export const TraitsSection = () => (
  <div className="space-y-4">
    <h3 className="text-blue-300 font-bold text-sm border-b border-blue-800 pb-1">野手特性</h3>
    <Entry title="俊足（speedster）">
      走力85〜99、盗塁80〜95と圧倒的な脚力を持つ。ミート・パワーは控えめ。
    </Entry>
    <Entry title="強打（slugger）">
      パワー67〜76と高い長打力。走力・盗塁は低め。典型的なパワーヒッター。
    </Entry>
    <Entry title="守備職人（defender）">
      守備85〜99、肩力75〜90。守備の名手。打撃は平均的。
    </Entry>
    <Entry title="巧打（contactHitter）">
      ミート70〜79、選球眼75〜90。安打製造機。パワーは控えめ。
    </Entry>
    <Entry title="選球眼（eyeMaster）">
      選球眼80〜95と高い出塁能力。四球を多く選べる。
    </Entry>
    <Entry title="走塁巧者（baserunner）">
      走力75〜90、盗塁80〜99。俊足に加え走塁技術が高い。
    </Entry>
    <Entry title="強肩（armStrong）">
      肩力80〜99、守備65〜85。強肩の外野手・捕手向き。パワーも高め。
    </Entry>

    <h3 className="text-green-300 font-bold text-sm border-b border-green-800 pb-1 mt-6">投手特性</h3>
    <Entry title="速球派（fireballer）">
      球速141〜154km/h。球の速さで押す投手。制球はやや荒い。
    </Entry>
    <Entry title="制球派（controlPitcher）">
      制球75〜95と高いコントロール。球速は控えめだがスタミナも高い。
    </Entry>
    <Entry title="鉄腕（ironman）">
      スタミナ120〜147と驚異的なスタミナ。長いイニングを投げ切れる。
    </Entry>
    <Entry title="変化球（breakingBall）">
      制球55〜85と安定した変化球投手。球速は平均的だがスタミナは高め。
    </Entry>
    <Entry title="特性の付与ルール">
      選手生成時にランダムで0〜2個の特性が付与される。特性なし50%、1つ35%、2つ15%の確率。
      複数特性が重なった場合は、各能力値のうち高い方が採用される。
    </Entry>
  </div>
);
