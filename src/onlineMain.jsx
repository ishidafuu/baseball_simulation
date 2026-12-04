// オンラインペナントの入口（`online.html`）。一人用の入口（`main.jsx`）とは別の配布HTMLにして、
// オンラインだけ遊ぶ人に一人用の画面・試合の計算・選手名の表を配らない（監査22 B2）。
import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import OnlineApp from './online/OnlineApp.jsx';
import { forgetView } from './online/savedView.js';
import { installErrorReporting, reportRenderError } from './online/errorReport.js';

// ⚠ 画面のエラーをサーバーへ送る係は、画面より先に入れる（読み込みの途中で落ちたものも拾う。
//    監査 2026-12-04 B5。届いた分はリーグ管理の「画面のエラー」に出る）
installErrorReporting();

class OnlineBoundary extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  // ⚠ **残したビュー（`savedView.js`）を忘れてから再読込させる**。開いた直後は残したビューを
  //    そのまま描くので、そのビューで落ちたのなら、再読込してもまた同じビューで落ちる
  //    （閉じて開き直しても同じ）。忘れればサーバーから読み直したビューで描く。
  componentDidCatch(error, info) {
    try {
      forgetView();
    } catch {
      // 忘れられなくても再読込の案内は出す
    }
    // 描画の失敗はブラウザの `error` に出ないので、ここから送る（リーグ管理の「画面のエラー」）
    try {
      reportRenderError(error, info?.componentStack);
    } catch {
      // 送れなくても画面の案内は出す
    }
  }
  render() {
    return this.state.failed ? (
      <div role="alert" style={{ padding: 24 }}>
        画面を表示できませんでした。
        <button onClick={() => window.location.reload()}>再読込</button>
      </div>
    ) : (
      this.props.children
    );
  }
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <OnlineBoundary>
      <OnlineApp />
    </OnlineBoundary>
  </React.StrictMode>,
);
