import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/theme.css';

// One app, three addresses: /host is the TV, /play is a phone, / is a start page.
// Each address loads only the code and styles for its own screen.
const path = window.location.pathname.replace(/\/+$/, '') || '/';

// Tell the styles which screen this is: the TV is a dark desk with pages lying on it, and the
// others are a page of parchment. The browser's own bars are tinted to match.
const screen = path === '/host' ? 'tv' : path === '/play' ? 'phone' : 'start';
document.documentElement.dataset.screen = screen;
if (screen === 'tv') document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#130d08');

const App = lazy(() =>
  path === '/host'
    ? import('./host/HostApp').then((module) => ({ default: module.HostApp }))
    : path === '/play'
      ? import('./play/PlayApp').then((module) => ({ default: module.PlayApp }))
      : import('./Landing').then((module) => ({ default: module.Landing })),
);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={null}>
      <App />
    </Suspense>
  </StrictMode>,
);
