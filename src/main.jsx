import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App.jsx';
import AppErrorBoundary from './components/AppErrorBoundary.jsx';

// 一人用の入口。オンラインは別の配布HTML（`online.html` → `src/onlineMain.jsx`）で、
// こちらにはオンラインの画面を入れない（監査22 B2: 1枚にまとめていた頃は 3.4MB）。
// ⚠ 本番は vercel.json の rewrites で `/online` を `online.html` へ振り分けるので、ここへは来ない。
//    来たとき（古い振り分け・ほかの置き場）は、オンラインの入口へ送り直す。
if (window.location.pathname.replace(/\/$/, '') === '/online') {
  window.location.replace(`/online.html${window.location.search}${window.location.hash}`);
} else {
  ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
      <AppErrorBoundary>
        <App />
      </AppErrorBoundary>
    </React.StrictMode>,
  );
}
