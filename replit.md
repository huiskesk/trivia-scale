# Trivia Scale

An imported TypeScript trivia game using React, Vite, Express, and Socket.IO.
Keep the existing `client/`, `server/`, `shared/`, `data/`, and `tests/` structure.

## Run on Replit

- Use Node.js 26 (configured in the Replit environment).
- Install the locked dependencies with `npm ci --no-audit --no-fund`.
- The **Start application** workflow runs `PORT=5000 npm run dev`.
- The server listens on `0.0.0.0:5000` and serves both the frontend and Socket.IO.
- `/` is the landing page, `/host` is the TV screen, and `/play` is the phone screen.
- Players should use the workspace's HTTPS preview address, not a localhost or private LAN address.
- No API keys, external services, or database are required for the current game.

## Check and build

- `npm test` runs the game rules and real-server multiplayer tests.
- `npm run typecheck` checks TypeScript.
- `npm run build` builds the frontend into `dist/`.
- `PORT=5000 npm run serve` serves the built frontend.
- The current test tooling requires Node.js 22.12+, 24, or 26+.

## State and content

The running game is held in server memory. Restarting the server clears it.
So is the list of questions asked and who heard them (`server/history.ts`). The deck in `server/questions.ts` uses it to deal questions nobody playing has heard, then the one heard longest ago, so a restart or a new published version makes every question count as new again. Nothing is written to disk or to a database yet.
Questions are in `data/questions.json`; the name list and the reviewer's name are in `data/family.json`.
The question bank has 600 questions (20 per category and difficulty), marked `unreviewed` until a person checks them.
150 of them have `"reserved": true` (5 per category and difficulty): they are held back from the reviewer, who is only asked those in a game. Keep that split when editing questions.
Questions with ids ending `0011` and up each store the page that confirmed the answer in `source`. Do the same for new questions.
Publishing is separate from running the workspace; preserve the existing deployment settings unless asked to change them.

## Seats and players

A phone never joins a game by itself. The seat token (`client/src/seatToken.ts`) is kept only in the page's memory, never in `localStorage` or `sessionStorage`. A page that stays open gets its seat back after a dropped connection; a page that was just opened starts on the name screen, and the player taps Join or their name. Do not bring back a stored token or any other automatic joining.

Only the TV page (`/host`) can remove a player (`removePlayer` in `server/app.ts`, `remove` in `server/game.ts`). In the lobby the seat is given up. During a game the player sits out, as if they had left, and can come back. The TV's player list and its "waiting for" note are in `client/src/host/Players.tsx`; `client/src/host/waiting.ts` works out who the game is waiting for.

## Fixes at the TV and game length

Only the TV page can put a mistake right during a game: change the reader's last call (`changeLastCall`), or take a block off a tower or add one (`removeBlock`, `addBlock`). The rules are under "Putting things right at the TV" in `server/game.ts`. A fix that lifts a tower to the top ends the game, and one that leaves a finished game with no tower at the top lets it go on. `client/src/host/fixes.ts` repeats those rules so the panel can say what a fix will do before the click: change the two together (`tests/fixes.test.ts` checks that they agree).

Only the TV page can set the game length, and only in the lobby (`setGameLength`): 10, 12, 14, 16, 18 or 20 steps (`GAME_LENGTHS` in `shared/config.ts`). The choice is held in server memory, so a restart brings back `trackLength` from `shared/config.ts` (16).

## Look and fonts

The look is an old book about Roman building: parchment, ink, gold leaf, marble blocks and a brass wheel. Keep new screens in that style (see "The look" in README.md).

The fonts (Cinzel, EB Garamond) are files in `client/src/fonts/`, and the paper and marble textures are files in `client/src/textures/`. They are not npm packages or web links. Do not add font packages or change `package.json` or `package-lock.json` for them. Icons are drawn in `client/src/icons.tsx`; do not use emoji.

## Sound and full screen

Only the TV page (`/host`) makes sound. The sound effects are files in `client/src/sounds/`, played with the browser's own Web Audio (`client/src/host/sound.ts`); `client/src/host/soundCues.ts` decides which sound goes with what. No sound package, API key or external service is needed at run time, so do not add one.

The wheel's clicks and the clock's ticks are known ahead of time, so they are scheduled on the Web Audio clock (`playAt` in `sound.ts`), not played from timers or animation frames: that is what keeps them even. `client/src/spin.ts` works out when the wheel clicks. While a game is on, `sound.ts` also plays an inaudible hush, to keep the sound output from going to sleep between sounds.

Browsers block sound until the page has been clicked, and only go full screen from a click or a key press. That is why the TV page has a **Turn sound on** button and a **Full screen** button (keys **M** and **F**). Inside the workspace's Webview pane full screen may be refused; it works in a browser tab of its own.
