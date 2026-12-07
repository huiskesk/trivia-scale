import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The React front end lives in client/. `npm run build` writes it to dist/,
// and the game server (server/index.ts) serves dist/ on the same port as the game.
export default defineConfig({
  root: 'client',
  plugins: [react()],
  server: {
    allowedHosts: true,
  },
  build: {
    outDir: '../dist',
    emptyOutDir: true,
  },
});
