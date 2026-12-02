import React, { useId, useState } from 'react';
import { findShortClash, shortClashMessage, shortNameOf } from './shared.js';
import { KNOWN_CITIES, REGION_OPTIONS, prefsOfTeam, regionOfCity, regionName } from './hometown.js';

// ============================================================
// 球団名の欄（地方・地域名・チーム名）。名前を変える小窓（`DesktopView.jsx` の `RenameDialog`）と、
// はじめのセット選びの名前の欄（`PackSelect.jsx` の `TeamIdentity`）で同じものを使う。
// ⚠ 先方要望 #13（2026-11-29）「チームを作る際の名前が地域とチーム名に分かれていない。設立したあとに
//    変更できるので統一しましょう」。以前は最初だけ「球団名」の1つの欄で、あとから開く小窓とは形が違った。
// ⚠ 送るときは `cityName`・`nickname`・`region` の3つ（サーバーの `membership.js` の `applyProfile`）。
// ============================================================

/**
 * 球団名の下書き（地方・地域名・チーム名と、出来上がり・略称のぶつかり）。
 * @returns {{ city, setCity, nickname, setNickname, region, setRegion, teamName, shortClash, nextShort, changed, reset }}
 */
export function useTeamNameDraft(view) {
  // ⚠ **地域名とチーム名は分けて決める**（いしだ 2026-11-20「じゃないと略称名が
  //    ダサくなってしまう」）。略称は地域名をそのまま使い、地元（紙面の「縁」の記事）も
  //    地域名で引く。既定は既にある名前を都市で切ったもの（サーバーの `teamCityOf`）
  const labels = view.teamLabels?.[view.teamName] || {};
  // ⚠ 分けた名前が載っていない古いビューでは、いまの球団名をまるごとチーム名の欄に入れる（空欄で開かない）
  const shownNow =
    labels.label || view.members?.find((m) => m.teamName === view.teamName)?.displayName || view.teamName || '';
  const baseCity = labels.city || '';
  const baseNick = labels.nickname || (labels.city ? '' : shownNow);
  const [city, setCity] = useState(() => baseCity);
  const [nickname, setNickname] = useState(() => baseNick);
  // ⚠ **地方を先に選ぶ**（いしだ 2026-11-20「北海道や東北、関東、信越など、最初に選んで
  //    から地域名を打つのはどうですか？」）。選べば地域名は自由に書けて、地元も付く
  const [region, setRegion] = useState(() => labels.region || '');
  const teamName = `${city}${nickname}`.trim();
  // ⚠ ほかの球団と略称（＝地域名）がぶつかるなら、保存する前に知らせる
  //    （判断1。サーバーも断る。略称の作り方と判定は `shared.js` の `shortNameOf`・
  //    `findShortClash` 1か所。リーグを問わず全球団と、ほかの枠の既定の略称と比べる）
  // ⚠ **正式名が変わらないなら断らない**（サーバーの `applyProfile` と同じ）。分けずに付け替えた
  //    古い球団（「旭川ホワイトベアーズ」・略称「旭川ホ」）は地域名が「旭川」で埋まって開くので、
  //    ほかの球団が「旭川」だと何も打たないうちから保存できず、ひとことも直せなかった。
  //    そのときサーバーは名前を今の形のまま残すので、狭い欄の名前もいまの略称で見せる
  const sameName = teamName === (shownNow || view.teamName);
  const splitClash = findShortClash(
    Object.entries(view.teamLabels || {}).map(([name, l]) => ({ name, short: l.short, base: l.base, label: l.label })),
    view.teamName,
    shortNameOf({ city: city.trim(), shown: teamName, name: view.teamName, base: labels.base }),
  );
  const shortClash = sameName ? null : splitClash;
  const nextShort =
    sameName && splitClash
      ? labels.short
      : shortNameOf({ city: city.trim(), shown: teamName, name: view.teamName, base: labels.base });
  const changed = city.trim() !== baseCity || nickname.trim() !== baseNick || region !== (labels.region || '');
  // 保存済みの値に戻す（入力中にビューが差し替わっても、触っていなければ取り込み直すため）
  const reset = () => {
    setCity(baseCity);
    setNickname(baseNick);
    setRegion(labels.region || '');
  };
  return {
    city,
    setCity,
    nickname,
    setNickname,
    region,
    setRegion,
    teamName,
    shortClash,
    nextShort,
    changed,
    reset,
    labels,
  };
}

/** 地方・地域名・チーム名の欄と、出来上がりの1行。`names` は `useTeamNameDraft` の戻り値 */
export function TeamNameFields({ names, busy, onEdit = null }) {
  const { city, nickname, region, teamName, shortClash, nextShort } = names;
  // ⚠ 候補の id は欄ごとに作る。固定の id だと、セット選び（`TeamIdentity`）と「名前を変える」の小窓が
  //    同時に出たとき同じ id が2つになり、小窓の地域名が先の方の候補（絞っていない方）を使った（監査 2026-11-29）
  const cityOptions = useId();
  const setCity = (v) => {
    onEdit?.();
    names.setCity(v);
  };
  const setNickname = (v) => {
    onEdit?.();
    names.setNickname(v);
  };
  const setRegion = (v) => {
    onEdit?.();
    names.setRegion(v);
  };
  return (
    <>
      <label>
        地方
        {/* ⚠ 地元はここで決まる。選ばなければ地域名から引く（既定の119か所だけ引ける） */}
        <select value={region} disabled={busy} onChange={(e) => setRegion(e.target.value)}>
          {/* ⚠ この文に「地域名」と書かない。`<option>` の字は `<label>` の中なので、
            下の「地域名」の欄と名前がぶつかる（検査が欄を引けなくなった） */}
          <option value="">選ばない（地名から判定）</option>
          {REGION_OPTIONS.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        地域名
        {/* ⚠ 候補は**選んだ地方の地名**に絞る（地方を選んでいなければ全部）。
          自由に書いてもよく、そのときも地方を選んでいれば地元は付く */}
        <input
          list={cityOptions}
          value={city}
          maxLength={8}
          disabled={busy}
          onChange={(e) => {
            setCity(e.target.value);
            // 知っている地名を入れたら、地方が未選択ならそこから埋める
            if (!region) {
              const found = regionOfCity(e.target.value);
              if (found) setRegion(found);
            }
          }}
        />
        <datalist id={cityOptions}>
          {(region ? KNOWN_CITIES.filter((name) => regionOfCity(name) === region) : KNOWN_CITIES).map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
      </label>
      {shortClash && (
        <p role="alert" className="online-error-text">
          {shortClashMessage(nextShort, shortClash)}。
        </p>
      )}
      <label>
        チーム名
        <input value={nickname} maxLength={16} disabled={busy} onChange={(e) => setNickname(e.target.value)} />
      </label>
      {/* ⚠ 2つに分けたぶん、**出来上がりをその場で見せる**（略称が地域名になることも） */}
      <p className="online-muted online-rename-preview">
        球団名は「{teamName || '（未入力）'}」、狭い欄では「{teamName ? nextShort : '（未入力）'}」と出ます。
        {/* ⚠ 地元を判定できるかを**その場で**出す。できない地名のときに黙っていると、
          「チーム名を変えても地元が変わらない」と見える */}
        {prefsOfTeam({ region, city }).length
          ? `地元は${regionName(region) || prefsOfTeam({ region, city }).join('・')}（${prefsOfTeam({
              region,
              city,
            }).join('・')}）として扱います。`
          : city
            ? 'このままでは地元を判定できません（地元出身の記事は出ません）。地方を選ぶと付きます。'
            : '地方を選ぶと、地元出身の選手が地元紙に出ます。'}
      </p>
    </>
  );
}
