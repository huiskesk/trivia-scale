# Trivia Scale

This is a multiplayer trivia game meant for in-room competitions.

The TV shows the game, and every player uses their own phone. The full plan is in [Trivia Scale Design Doc.md](Trivia%20Scale%20Design%20Doc.md).

**Status: Phase 1 (Core turn) is built.** A TV page and phones can play a whole game to the top step: QR-code join, a random turn order, the player picks Easy, Medium or Hard, a rotating reader reads the question and rules on it, and the climb on the TV shows everyone's progress. Phones that drop can rejoin. The category is picked at random (the wheel comes in Phase 2), and the 60 questions are placeholders in `data/questions.json`.

## Run it on Replit

1. In Replit, choose **Create App → Import from GitHub** and pick this repository.
2. Press **Run**. That runs one command, `npm start`, which installs packages, builds the web pages and starts the game server. The first run takes about a minute.
3. Open the TV screen: in the Webview, add `/host` to the address, or open the address in a new browser tab and add `/host`. Mirror that tab to the TV with AirPlay (or use an HDMI cable).
4. Each player scans the QR code on the TV with their phone camera and taps their name.
5. When everyone is in, click **Start game** on the TV.

The Run button's address works while the Replit workspace is open. For game night, click **Publish** and choose **Reserved VM**, so the game has a fixed address and stays on. Phones can then join without a Replit login. Don't choose Autoscale: the game lives in the server's memory, so it needs one copy that never sleeps.

### Get a new version onto Replit

When new code is merged into `main` on GitHub:

1. In the Replit workspace, open the **Git** tab and click **Pull**.
2. Press **Stop**, then **Run**, to try it in the workspace.
3. Open the **Publishing** tab and click **Republish**, so the published game gets the new version too.

## Run it on your own computer

You need [Node.js](https://nodejs.org) 22.12+, 24, or 26+ (26 is used in this Replit workspace).

```bash
npm start
```

Then open http://localhost:3000/host on the computer that is connected to the TV. Phones on the same Wi-Fi can scan the QR code. When the page is opened as `localhost`, the code uses the computer's Wi-Fi address.

## Test it

### Automated tests

```bash
npm test
```

27 tests check the rules: turn order, who reads, steps for each difficulty, Skip, the answer clock, no repeated questions, and the end of the game. They also check that only the reader's phone is ever sent the question. One test starts the real server, connects a TV and three phones, and plays a whole game to the top step. Two more test rejoining after a dropped phone.

### Try it on one computer

Open `/host` in one browser window and `/play` in three other tabs or windows. Each tab can be a different player. Pick a different name in each, then click **Start game**. The game tells each tab what its role is: picking a difficulty, reading, or listening.

### Play-test with a TV and three phones

This is the "done" check for Phase 1:

- [ ] Three phones scan the QR code and pick their names. Each one gets a lane on the TV's climb.
- [ ] **Start game** puts the lanes in a random turn order. The player who is up sees Easy, Medium and Hard, and the TV shows the category.
- [ ] Only the reader's phone shows the question, the answer and the accepted answers. Everyone else sees whose turn it is.
- [ ] **Correct** moves the player up 1, 2 or 3 steps. **Not quite** leaves them where they are. **Skip** deals a new question.
- [ ] If nobody taps anything for 30 seconds, the TV says "Time's up!" and waits for the reader.
- [ ] After each turn, the next player is up and the player who just went reads.
- [ ] Lock a phone or close its browser tab mid-game. The TV marks the player offline. Unlock the phone, or rescan the small **Rejoin** code on the TV and tap your name, and the player is back in their seat.
- [ ] Play until someone reaches the top. The TV shows the winner, and **New game** goes back to the lobby with everyone still joined.

## Change things

| To change | Edit |
| --- | --- |
| The names on the phone name list | `data/family.json` |
| The questions | `data/questions.json` (the Question format from the design doc) |
| Track length, steps per difficulty, timers, player limits | `shared/config.ts` |

Restart the game server after editing (in Replit, press Stop, then Run).

## The TV screen

- **The climb, on the left.** Each player has a lane, in turn order, from Start at the bottom to the Top. A token with their initials climbs it, so the leader is easy to see from across the room. Under each lane are the player's name and a tag: **Up**, **Reads** or **Offline**. While a question is live, a dashed ring shows where a right answer takes the player.
- **The stage, on the right.** It shows what is happening now: the QR code to join, whose turn it is and the category, the answer clock, the answer, and the winner. The Phase 2 wheel will spin here too.
- **The bar at the top of the stage** shows the turn number, the small **Rejoin** code and **End game**.

## How it's built

A Node.js server (Express + Socket.IO) holds the game. A React front end has two screens: `/host` for the TV and `/play` for phones. Screens only show what the server sends and report taps back to it, so the server is the single source of truth.

```
client/              React front end (built with Vite)
  src/host/          the TV screen: the climb (Climb.tsx) and the stage (HostApp.tsx)
  src/play/          the phone screen: name picker, player, reader and listener views
server/
  game.ts            the rules: turn order, reader, difficulty, ruling, steps, winner
  views.ts           what each screen may see (the question goes only to the reader)
  app.ts             the web server and the live connection to every screen
  index.ts           starts the server
shared/              settings and message types used by both server and front end
data/                questions.json and family.json
tests/               automated tests
```

| Command | What it does |
| --- | --- |
| `npm start` | Install packages, build the pages, start the server (the Replit Run button) |
| `npm run dev` | Start the server with pages that reload as you edit them |
| `npm test` | Run the automated tests |
| `npm run typecheck` | Check the TypeScript types |

## Not built yet

These come in later phases of the design doc. They are not in Phase 1:

- **Phase 2:** the spinner wheel, Back/Doubt bets, chips and cash-in, Double Down, the streak bonus.
- **Phase 3:** the Summit Question, the full game-over screen, pausing when a key player drops, the host control panel, saved snapshots. For now, the first player to reach the top wins.
- **Phase 4:** AI-generated, fact-checked questions, the review page and the reserved set.
- **Phase 5:** sound, animations, team mode and the question-text-on-TV setting.
