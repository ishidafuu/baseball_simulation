import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

// 配布HTMLは2枚: 一人用 `index.html` と、オンライン `online.html`（`/online` で開く。vercel.json の rewrites）。
// 1枚にまとめていた頃は、オンラインだけ遊ぶ人も一人用の画面・試合の計算・選手名の表を受け取っていた（3.4MB、監査22 B2）。
// ⚠ vite-plugin-singlefile は入口が1つのときしか使えない（動的 import をまとめて埋め込むため）ので、
//    `npm run build` は `vite build`（一人用）と `vite build --mode online`（オンライン）を順に回す。
//    2回目は dist を消さない（1回目の index.html と public/ の写しを残す）。
const ONLINE = 'online';

const toOnline = (req, _res, next) => {
  const [path, query] = req.url.split('?');
  if (path.replace(/\/$/, '') === '/online') req.url = `/online.html${query ? `?${query}` : ''}`;
  next();
};
/** 開発サーバーと `vite preview` で `/online` を `online.html` へ（本番の vercel.json の rewrites と同じ振り分け） */
const onlinePath = {
  name: 'online-path',
  configureServer: (server) => void server.middlewares.use(toOnline),
  configurePreviewServer: (server) => void server.middlewares.use(toOnline),
};

export default defineConfig(({ mode }) => ({
  plugins: [react(), viteSingleFile(), onlinePath],
  server: {
    port: 3000,
    // ⚠ **`strictPort` を外さないこと。セーブが消えたように見える原因そのもの。**
    //    既定（false）だと 3000 が埋まっているとき Vite は黙って 3001 へずらす。
    //    ブラウザの保存領域は**オリジン（scheme+ホスト+ポート）ごとに完全に分離**
    //    されているので、`localhost:3000` と `localhost:3001` は別のサイト扱いになり、
    //    3000 で作ったセーブは 3001 から1件も見えない（実測: IndexedDB のキー 1 → 0）。
    //    起動スクリプトを二重に叩いた・前のウィンドウが残っていた、で普通に起きる。
    //    **黙って別のオリジンへ移るより、起動に失敗して気づかせる方が良い。**
    strictPort: true,
    proxy: { '/api/online': 'http://127.0.0.1:3002' },
    open: !process.env.CI
  },
  build: {
    outDir: 'dist',
    emptyOutDir: mode !== ONLINE,
    copyPublicDir: mode !== ONLINE,
    rollupOptions: { input: mode === ONLINE ? 'online.html' : 'index.html' },
    sourcemap: false,
    assetsInlineLimit: 100000000,
    chunkSizeWarningLimit: 100000000,
  }
}))
