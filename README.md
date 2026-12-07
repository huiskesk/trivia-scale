# Trivia Scale

This is a multiplayer trivia game meant for in-room competitions.

The TV shows the game, and every player uses their own phone. The full plan is in [Trivia Scale Design Doc.md](Trivia%20Scale%20Design%20Doc.md).

**Status: Phase 1 (Core turn) is built, plus the category wheel from Phase 2.** Players join by scanning a QR code and typing their name. The player who is up flicks the wheel on their phone to get a category, picks Easy, Medium or Hard, and answers out loud. The player who went just before reads the question from their phone and rules on the answer. The climb on the TV shows everyone's progress, and the first player to reach step 16 wins. Phones that drop can rejoin.

`data/questions.json` holds 300 questions: 10 for each category and difficulty. They are marked `unreviewed` because no person has checked them yet.

## How a turn works

1. **Spin.** The player who is up swipes the wheel round on their phone and lets go. A harder flick spins longer. **Just spin it for me** spins it for them. The TV shows the same spin.
2. **Category.** The wheel never lands on the category the player had last turn. Two wedges are special:
   - **Player's Choice:** the player picks the category on their phone.
   - **Family's Choice:** everyone else votes on their phone. Most votes wins, and a tie is settled at random. The vote closes once everyone has voted, or after 15 seconds.
3. **Difficulty.** The player picks Easy, Medium or Hard: 1, 2 or 3 steps up for a right answer.
4. **Question.** The reader sees the question and the answer on their phone, reads it out, and taps **Correct** or **Not quite**. After 30 seconds the TV says "Time's up!". **Skip: bad question** deals a new one.
5. The turn passes to the next player, and the player who just went reads.

### The phone menu

The **⋯** button at the top of every phone opens a menu:

- **Leave the game** goes to an exit page. Your turns are skipped, but you keep your place on the climb. **Rejoin the game** brings you back. **Quit** closes the tab where the browser allows it.
- **End the game for everyone** asks first, then sends everyone back to the lobby. The TV's **End game** does the same.
- **Play again** appears once someone has won. Everyone goes back to the lobby for a new game.

If fewer than two players are left in a game, it goes back to the lobby.

## Run it on Replit

1. In Replit, choose **Create App → Import from GitHub** and pick this repository.
2. Press **Run**. Replit starts the game server with `npm run dev`, on port 5000.
3. Open the TV screen: in the Webview, add `/host` to the address, or open the address in a new browser tab and add `/host`. Mirror that tab to the TV with AirPlay (or use an HDMI cable).
4. Each player scans the QR code on the TV with their phone camera, types their name and taps **Join the game**. The phone remembers the name for next time.
5. When everyone is in, click **Start game** on the TV, or tap **Start the game** on any player's phone.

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

45 tests check the rules:

- Turn order, who reads, the steps for each difficulty, Skip, the answer clock and the end of the game.
- The wheel: a harder flick spins longer, and a player never gets the same category twice in a row.
- Player's Choice and Family's Choice. Votes stay secret until the vote closes.
- Leaving and rejoining mid-game.
- No question is asked twice, and the 300 questions are in the right format.
- Only the reader's phone is ever sent the question.

Some tests start the real server, connect a TV and phones, and play a whole game to the top step.

### Try it on one computer

Open `/host` in one browser window and `/play` in three other tabs or windows. Each tab can be a different player. Type a different name in each, then click **Start game**. Each tab shows that player's phone screen. To flick the wheel with a mouse, drag it round and let go while still moving.

### Play-test with a TV and three phones

- [ ] Three phones scan the QR code, type their names and join. Each one gets a lane on the TV's climb.
- [ ] **Start game** on the TV, or on a phone after "Yes, start", puts the lanes in a random turn order.
- [ ] The player who is up sees the wheel on their phone. A slow drag says "Faster!". A real flick spins it, and the TV shows the same spin. **Just spin it for me** works too.
- [ ] Nobody gets the same category two turns in a row.
- [ ] **Player's Choice:** the player picks the category on their phone.
- [ ] **Family's Choice:** the other phones vote. The TV shows who has voted, but not what they voted, and a 15-second clock.
- [ ] Only the reader's phone shows the question and the answer.
- [ ] **Correct** moves the player up 1, 2 or 3 steps. **Not quite** leaves them where they are. **Skip: bad question** deals a new question.
- [ ] If nobody taps anything for 30 seconds, the TV says "Time's up!" and waits for the reader.
- [ ] Lock a phone or close its tab mid-game. The TV marks the player offline. Unlock the phone, or rescan the small **Rejoin** code on the TV and tap your name, and the player is back in their seat.
- [ ] On a phone, tap **⋯**, then **Leave the game**. The TV marks the player away and skips their turns. **Rejoin the game** brings them back on the same step.
- [ ] **⋯** → **End the game for everyone** sends everyone back to the lobby.
- [ ] Play until someone reaches step 16. The TV shows the winner. **Play again** on a phone, or **New game** on the TV, goes back to the lobby with everyone still joined.

## Change things

| To change | Edit |
| --- | --- |
| Names a phone can tap instead of typing (optional) | `data/family.json` |
| The questions | `data/questions.json` (the Question format from the design doc) |
| Track length, steps per difficulty, timers (spin, vote, answer), player limits | `shared/config.ts` |
| The wheel's wedges and their order | `WHEEL` in `shared/config.ts` |
| The wedges' colors and icons | `client/src/ui.tsx` |

Restart the game server after editing (in Replit, press Stop, then Run).

## The TV screen

- **The climb, on the left.** Each player has a lane, in turn order, from Start at the bottom to the Top at step 16. A token with their initials climbs it, so the leader is easy to see from across the room. Under each lane are the player's name and a tag: **Up**, **Reads**, **Offline** or **Away**. While a question is live, a dashed ring shows where a right answer takes the player.
- **The stage, on the right.** It shows what is happening now: the QR code to join, the wheel, the Player's Choice and Family's Choice boards, the category, the answer clock, the answer, and the winner.
- **The bar at the top of the stage** shows the turn number, the small **Rejoin** code and **End game**.

## How it's built

A Node.js server (Express + Socket.IO) holds the game. A React front end has two screens: `/host` for the TV and `/play` for phones. Screens only show what the server sends and report taps back to it, so the server is the single source of truth. The server also decides where the wheel lands. Every screen then plays the same spin.

```
client/              React front end (built with Vite)
  src/Wheel.tsx      the category wheel, on the TV and on the phone of the player who is up
  src/host/          the TV screen: the climb (Climb.tsx) and the stage (HostApp.tsx)
  src/play/          the phone screen: name entry, the wheel, the votes, the reader's view and the menu
server/
  game.ts            the rules: turn order, the wheel, votes, reader, difficulty, ruling, steps, leaving, winner
  views.ts           what each screen may see (the question goes only to the reader)
  app.ts             the web server and the live connection to every screen
  index.ts           starts the server
shared/              settings and message types used by both server and front end
data/                questions.json and family.json
tests/               automated tests
```

| Command | What it does |
| --- | --- |
| `npm start` | Install packages, build the pages, start the server |
| `npm run dev` | Start the server with pages that reload as you edit them (the Replit Run button) |
| `npm run build`, then `npm run serve` | Build the pages, then start the server (what Replit's Publish runs) |
| `npm test` | Run the automated tests |
| `npm run typecheck` | Check the TypeScript types |

## Not built yet

These come in later phases of the design doc:

- **Phase 2:** Back/Doubt bets, chips and cash-in, Double Down, the streak bonus.
- **Phase 3:** the Summit Question, the full game-over screen, pausing when a key player drops, the host control panel, saved snapshots. For now, the first player to reach the top wins.
- **Phase 4:** AI-generated, fact-checked questions, the review page and the reserved set.
- **Phase 5:** sound, animations, team mode and the question-text-on-TV setting.
