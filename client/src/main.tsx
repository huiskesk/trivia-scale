import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/theme.css';

// One app, three addresses: /host is the TV, /play is a phone, / is a start page.
// Each address loads only the code and styles for its own screen.
const path = window.location.pathname.replace(/\/+$/, '') || '/';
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
