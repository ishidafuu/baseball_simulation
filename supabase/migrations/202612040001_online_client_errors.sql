-- 参加者の画面で起きたエラー（リーグ管理の「画面のエラー」。監査 2026-12-04 B5）。
-- ⚠ 参加者の画面でエラーが出ても、こちらには何も届かなかった。ブラウザとアプリが
--    `?action=clientError` で送り、サーバーがこの列に最近の30種類まで残す（`server/clientErrors.mjs`）。
-- 既存の 202610280001〜202611300001 を適用済みの環境に続けて適用する（再実行しても同じ結果）。
-- ⚠ 適用前のサーバーでも動く（書けなければ捨てるだけ）。適用しないと、管理画面が
--    「画面のエラーの準備がまだです」のままになる。
alter table public.online_control
  add column if not exists client_errors jsonb;

-- 新しい列を API（PostgREST）にすぐ見せる
notify pgrst, 'reload schema';
