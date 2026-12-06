import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HostApp } from './host/HostApp';
import { Landing } from './Landing';
import { PlayApp } from './play/PlayApp';
import './styles.css';

// One app, three addresses: /host is the TV, /play is a phone, / is a start page.
const path = window.location.pathname.replace(/\/+$/, '') || '/';
const App = path === '/host' ? HostApp : path === '/play' ? PlayApp : Landing;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
