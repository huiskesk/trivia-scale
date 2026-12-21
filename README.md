# Trivia Scale

This is a multiplayer trivia game meant for in-room competitions.

The TV shows the game, and every player uses their own phone. The full plan is in [Trivia Scale Design Doc.md](Trivia%20Scale%20Design%20Doc.md).

**Status: Phase 1 (Core turn) is built, plus the category wheel, towers of blocks and challenges.** Players join by scanning a QR code and typing their name. The player who is up flicks the wheel on their phone to get a category, picks an Easy, Medium or Hard block, and answers out loud. The player who went just before reads the question from their phone and rules on the answer. Every right answer adds a block to the player's tower on the TV, and the first tower to reach the top wins. A phone that drops can [come back](#joining-dropping-out-and-coming-back). The person at the TV can [take a player out](#removing-a-player-at-the-tv) so the game goes on, [put a wrong call right](#putting-a-mistake-right-at-the-tv) in the middle of a game, and [pick a shorter or a longer game](#game-length) before it starts. The TV plays [sound effects](#sound) and can fill the whole screen. From one game to the next, [nobody is asked a question they have heard](#no-repeats) while there are new ones.

`data/questions.json` holds 600 questions: 20 for each category and difficulty. They are marked `unreviewed` until a person has checked them. See [Reviewing the questions](#reviewing-the-questions).

## How a turn works

1. **Spin.** The player who is up swipes the wheel round on their phone and lets go. A harder flick spins longer. **Just spin it for me** spins it for them. The TV shows the same spin. (Or they can [challenge](#challenges) instead of spinning.)
2. **Category.** The wheel never lands on the category the player had last turn, and it mostly passes over a category whose questions the players have [used up](#no-repeats). Two wedges are special:
   - **Player's Choice:** the player picks the category on their phone.
   - **Family's Choice:** everyone else votes on their phone. Most votes wins, and a tie is settled at random. The vote closes once everyone has voted, or after 15 seconds.
3. **Block.** The player picks an Easy, Medium or Hard block: 1, 2 or 3 steps tall.
4. **Question.** The reader sees the question and the answer on their phone, reads it out, and taps **Correct** or **Not quite**. After 30 seconds the TV says "Time's up!". **Skip: bad question** deals a new one.
5. **Tower.** A right answer drops the block onto the player's tower, in the color of its category. A wrong answer adds nothing.
6. The turn passes to the next player, and the player who just went reads.

The first tower to reach the gold line wins. The line is 16 steps up, unless a [shorter or longer game](#game-length) was picked at the TV. The last block may stick out past the line.

### Game length

A game is won at 16 steps. That is the height of a tower, not a number of questions: an Easy block is 1 step, a Medium block 2 and a Hard block 3. So the winner of a 16-step game needs at least six right answers, and usually more.

For a shorter or a longer game, the TV's lobby has a row called **Steps to win**, above **Start game**: **10**, **12**, **14**, **16**, **18** or **20**. Click one.

- **Only the TV can set it, and only before a game starts.** The row is gone once the game is under way, and the server refuses a change until that game is over.
- **Every screen shows it.** On the TV, the gold line stands at the picked height on the towers' scale, and the lobby's **Reach the top** card names it. A phone names it in the question it asks before it starts the game, and says "First to 12 wins" above its towers during the game.
- **The choice stays** for the games that follow, until someone clicks another number. Restarting the game server, or publishing a new version, brings back 16.

### Challenges

Each player has one challenge in a game. It takes the place of a spin:

1. On your turn, tap **Challenge** under the wheel on your phone.
2. Pick one block from any tower that is taller than yours, then tap **Challenge!**
3. You get a question in that block's category and difficulty.
   - **Right:** the block moves to the top of your tower. The other tower drops by the same amount.
   - **Wrong:** nothing moves, and your turn ends. The block can be challenged again later.

Either way, your challenge is used up, and the **Challenge** button goes away for the rest of the game. The player whose block is at stake never reads the question, unless there are only two players.

### The phone menu

The **⋯** button at the top of every phone opens a menu:

- **Leave the game** goes to an exit page. Your turns are skipped, but you keep your tower. Nobody can challenge it while you are away. **Rejoin the game** brings you back. **Quit** closes the tab where the browser allows it.
- **End the game for everyone** asks first, then sends everyone back to the lobby. The TV's **End game** does the same.
- **Play again** appears once someone has won. Everyone goes back to the lobby for a new game.

If fewer than two players are left in a game, it goes back to the lobby.

## Joining, dropping out and coming back

**A phone never joins a game by itself.** Scanning the QR code, opening the page or reloading it always starts on the name screen, however often that phone has played before. A phone gets a seat only when someone taps **Join the game**, or their name, on it.

- **A page that stays open keeps its seat.** When the screen locks or the Wi-Fi blinks, the phone is back in its seat as soon as it reconnects.
- **A page that was closed or reloaded asks who you are.** Getting back in takes one tap. Before a game, the name box is already filled in with the name the phone used last. During a game, the phone lists the players, with that name at the top.
- **During a game, only its players can come back.** Nobody new can join until the next game.
- **In the lobby, a phone that is gone for 2 minutes gives up its seat.** Time gone during a game counts. So when a game ends, a player whose phone left long ago is not carried into the next one.

A browser tab counts as a phone. A practice tab left open on a computer stays in the game as a player until someone closes it or removes that player at the TV.

### Removing a player at the TV

A game stands still while it waits for one person: the player who is up has to spin and pick, and the reader has to rule on the answer. When that person has left the room, or nobody knows whose phone it is, the person at the TV's computer can take them out.

- **Players**, in the bar at the top of the stage, lists everyone: who is up, who reads, whose phone is not connected and who is sitting out. During a game the link reads **Players & towers**. The **P** key opens and closes it. Each player has a **Remove** button. Click it, and the panel says what removing will do. A second click does it.
- **The TV speaks up by itself.** When the game has waited 5 seconds for someone whose phone is not connected, a note at the bottom of the stage names them and offers to remove them. When their phone is connected, the note comes after 45 seconds, and a reader is left alone while the answer clock runs.
- **Before a game,** removing a player gives up their seat. Their phone goes back to the name screen and can join again.
- **During a game,** removing works like [Leave the game](#the-phone-menu). The player's turns are skipped and they don't read, but their tower stays. If they were up, the next player is up. If they were reading, someone else reads and the answer clock starts again.
- **A removed player can come back:** with **Rejoin the game** on their phone, or by tapping their name on a phone that has just opened the page.
- **Only the TV page can remove a player.** Phones can't.

## Putting a mistake right at the TV

A reader can tap **Correct** when they meant **Not quite**, or the other way round. The person at the TV's computer can put that right in the middle of a game, and can fix any tower by hand.

Click **Players & towers** in the bar at the top of the stage, or press **P**. **Only the TV page can do any of this.** Phones can't.

### Change the last call

The top of the panel shows the reader's latest call: who answered, what kind of question it was, and what the reader called it. One button changes it: **Change it to Not quite** or **Change it to Correct**. Next to the button, the panel says what the change will do.

- **Correct becomes Not quite:** the block comes off the player's tower. **Not quite becomes Correct:** the block goes on.
- **In a challenge,** the block goes back to the tower it was taken from, to the place it had there. Or, the other way round, it moves to the challenger. The challenge stays used up either way.
- **While the answer is still on screen,** every screen shows the changed call, and the reveal starts over so nobody misses it. Later, the game has moved on and stays moved on: only the towers change.
- **It is always the latest call.** Once the reader has made the next one, the call before it can't be changed this way. [Edit the tower](#edit-a-tower) instead.
- **The same button changes it back,** in case the click was the mistake.
- The [list of questions asked](#no-repeats) gets the changed call too.

### Edit a tower

Each player in the panel has an **Edit tower** button. It shows that player's blocks, from the top down, and hides the other players until you click **All players**.

- **To take a block off,** click it, then click **Take it off**. The blocks above it drop down.
- **To add a block,** pick a category and a difficulty under **Add a block to the top**, then click **Add it**.
- Nothing changes until the second click, and **Cancel** takes the pick back.
- A block that a challenge question is being asked for can't be taken off until the reader has made the call.

### When a fix moves a tower across the gold line

The panel says so in red before the click that does it.

- **A fix that lifts a tower to the top ends the game,** and that player wins at once. If it is the tower of the player whose answer is on screen, the game ends when the reveal does.
- **A fix that takes the winner's tower below the top lets the game go on.** If another tower is at the top, that player becomes the winner instead.
- **A turn that a fix cut short starts again.** Say a fix ends the game while someone is in the middle of their turn, and a second fix lets the game go on. That player is up again and spins again. If they had started a challenge, they get it back. The question that was on the table is dropped, and the TV does not reveal its answer.
- **A game can't go on with fewer than two players.** If a fix would mean that, the panel says so and the button is off. Use **End game**.

If the server refuses a change, for example because the reader made a new call in the same moment, the TV says why in a dark box at the top of the screen for a few seconds.

## No repeats

The game keeps a list of every question it asks: which one, when, who was playing, who had to answer, and how the reader ruled. It uses the list so that nobody is asked a question they have heard before.

- **Who has heard a question:** everyone who was playing when it was asked. Players are told apart by name, so join under the same name every time. Capitals don't matter.
- **New questions first.** A turn gets a question that nobody now playing has heard. When the players have heard all of a category at one difficulty, a turn borrows one of the [held-back questions](#reviewing-the-questions) for that category and difficulty.
- **Then the oldest.** Once nothing new is left there, the question the players heard longest ago comes back. The question always matches the category and the difficulty that were picked.
- **The wheel helps.** It mostly passes over a category that has run out of new questions at some difficulty, as long as another category still has them at every difficulty. No category comes up more than three times as often as it would on a fair wheel, and Player's Choice and Family's Choice come up as often as ever.
- **A skipped question** is not asked again until the game server restarts.

**The list lives in the server's memory.** It lasts from game to game for as long as the server keeps running. Restarting the server, or publishing a new version, clears it: every question counts as new again. Keeping the list across restarts is the next step.

**600 questions last about eight games.** A game with four players asks about 50. In a simulated run of games with the same four players, fewer than one question in all came back over the first seven games. Then 1 or 2 came back in the eighth game, 4 in the ninth, 8 in the tenth and 16 in the eleventh. From the twelfth game on, about every other question had been heard before. When everyone mostly picks Hard, the 200 Hard questions start to run out in the sixth game and are used up in the seventh. With the first 300 questions alone, repeats began in the third game.

## Run it on Replit

1. In Replit, choose **Create App → Import from GitHub** and pick this repository.
2. Press **Run**. Replit starts the game server with `npm run dev`, on port 5000.
3. Open the TV screen: in the Webview, add `/host` to the address, or open the address in a new browser tab and add `/host`. Mirror that tab to the TV with AirPlay (or use an HDMI cable).
   - Click the brass **Turn sound on** button (the TV page is silent until someone clicks it).
   - Click the **Full screen** button next to it, or press **F**, so the game fills the screen. This works best in a browser tab of its own, not in the Webview.
4. Each player scans the QR code on the TV with their phone camera, types their name and taps **Join the game**. The phone remembers the name for next time, but it [never joins by itself](#joining-dropping-out-and-coming-back).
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

190 tests check the rules:

- Turn order, who reads, the block for each difficulty, Skip, the answer clock and the end of the game.
- The wheel: a harder flick spins longer, and a player never gets the same category twice in a row.
- Player's Choice and Family's Choice. Votes stay secret until the vote closes.
- Towers: each right answer adds a block in the category asked, bigger for harder questions.
- Challenges: one each, who can be challenged, what a right and a wrong answer do, and who reads.
- The reviewer is only asked the held-back questions. The others get one only when they have heard the rest of that category.
- Leaving and rejoining mid-game.
- A phone never joins by itself: only a page that is still open gets its seat back, and a page that has just loaded has nothing to send.
- Removing a player at the TV: only the TV can do it, the next player is up or someone else reads, the tower stays, the player can come back, and too few players ends the game.
- When a game ends, a seat whose phone has been gone for 2 minutes is given up at once.
- The game length: only the TV can set it, only before a game starts and only to 10, 12, 14, 16, 18 or 20, and the choice stays for the next game.
- Changing the last call at the TV: on a normal turn and in a challenge, while the answer is on screen and after the game has moved on, there and back again.
- Editing a tower at the TV: taking a block off, adding one, and leaving a block alone while a challenge question is being asked for it.
- A fix that lifts a tower to the top ends the game, one that takes the winner below it lets the game go on or hands the win to another tower, and a turn that was cut short starts again.
- What the TV's panel says a fix will do is what the game then does.
- When the TV says who the game is waiting for, and when it keeps quiet.
- No question is asked twice in a game, and the 600 questions are in the right format. Every question from the second 300 has a source link.
- No repeats from game to game: a question nobody playing has heard comes first, then the one heard longest ago. It goes by who is playing, and a player who has left the game hears nothing.
- The wheel passes over a category the players have used up, without letting the last fresh category take over.
- Only the reader's phone is ever sent the question.
- Which sound the TV plays for each thing that happens, and when it stays quiet.
- When the wheel clicks: the clicks only ever slow down, and each one falls as a wedge passes the pointer.
- When the clock ticks, and how each screen keeps its countdown in step with the server.

Some tests start the real server, connect a TV and phones, and play a whole game to the top, two games in a row without a repeated question, and a challenge from one tower to another. They also remove players from the TV, in the lobby and in the middle of a turn, play a short game to the length picked at the TV, and change a call and edit towers from the TV. A phone that tries any of these is ignored.

### Try it on one computer

Open `/host` in one browser window and `/play` in three other tabs or windows. Each tab can be a different player. Type a different name in each, then click **Start game**. Each tab shows that player's phone screen. To flick the wheel with a mouse, drag it round and let go while still moving. Close the practice tabs afterwards: a tab that stays open stays in the game as a player.

### Play-test with a TV and three phones

- [ ] On the TV page, click **Turn sound on**, then the **Full screen** button (or press **F**). The game fills the screen. **Esc** or **F** goes back.
- [ ] Three phones scan the QR code, type their names and join. Each one gets a lane on the TV, where their tower will grow, and a harp note.
- [ ] In the lobby, click **12** under **Steps to win** on the TV. The **Reach the top** card says "12 steps up". Click **16** to go back.
- [ ] **Start game** on the TV, or on a phone after "Yes, start", puts the lanes in a random turn order. The phone's question names the steps to win. Once the game is on, the TV no longer offers **Steps to win**.
- [ ] The player who is up sees the wheel on their phone. A slow drag says "Faster!". A real flick spins it, and the TV shows the same spin. **Just spin it for me** works too.
- [ ] Nobody gets the same category two turns in a row.
- [ ] **Player's Choice:** the player picks the category on their phone.
- [ ] **Family's Choice:** the other phones vote. The TV shows who has voted, but not what they voted, and a 15-second clock.
- [ ] Only the reader's phone shows the question and the answer.
- [ ] **Correct** drops a block of 1, 2 or 3 steps onto the player's tower, in the color of the category. **Not quite** adds nothing. **Skip: bad question** deals a new question.
- [ ] If nobody taps anything for 30 seconds, the TV says "Time's up!" and waits for the reader. The clock ticks through its last 5 seconds, then a gong sounds.
- [ ] The wheel clicks as it spins: a quick, even rattle that slows down smoothly with the wheel. A right answer and a wrong answer each have their own sound. Phones stay silent. The speaker button on the TV (or **M**) mutes it all.
- [ ] Lock a phone mid-game. The TV marks the player offline. Unlock it, and the player is back in their seat.
- [ ] Reload the page on a phone, or scan the QR code again. The phone asks who you are and does not join by itself. During a game, your own name is at the top: tap it, and you are back in your seat. The small **Rejoin** code on the TV opens the same page.
- [ ] Close a phone's tab while that player is up. After 5 seconds the TV says that their phone is not connected and offers to remove them. Remove them: the next player is up, and their tower stays.
- [ ] Click **Players** on the TV, or press **P**. It lists everyone. Remove a player in the lobby: their phone goes back to the name screen.
- [ ] During a game, have the reader tap **Correct** for a wrong answer. On the TV, click **Players & towers** (or press **P**), then **Change it to Not quite**. The block comes off the tower on the TV and on every phone. **Change it back to Correct** puts it on again.
- [ ] In the same panel, click **Edit tower** for a player. Click a block, then **Take it off**. Pick a category and a difficulty, then **Add it**. The tower on the TV follows each time.
- [ ] Give a tower enough blocks to reach the gold line. The panel warns in red first, then the game ends and that player wins. Take the block off again: the game goes on.
- [ ] A phone has no **Players & towers** and no **Steps to win**.
- [ ] **Challenge:** once another tower is taller than yours, the **Challenge** button under your wheel lights up. Tap it, pick a block and tap **Challenge!** The TV shows who challenges whom, and for which block.
- [ ] A right answer in a challenge makes the block fly to your tower, and the other tower drops. A wrong answer leaves the block where it was. Either way, your challenge mark (the gold diamond) goes hollow, and on your next turn the **Challenge** button is gone.
- [ ] On a phone, tap **⋯**, then **Leave the game**. The TV marks the player away and skips their turns. **Rejoin the game** brings them back with the same tower.
- [ ] **⋯** → **End the game for everyone** sends everyone back to the lobby.
- [ ] Play until a tower reaches the gold line (step 16, unless another height was picked). The TV shows the winner. **Play again** on a phone, or **New game** on the TV, goes back to the lobby with everyone still joined.

## Change things

| To change | Edit |
| --- | --- |
| Names a phone can tap instead of typing (optional) | `names` in `data/family.json` |
| Who reviews the questions | `reviewer` in `data/family.json` |
| The questions | `data/questions.json` (the Question format from the design doc, plus `reserved`) |
| How tall a tower must be to win | **Steps to win** in the TV's lobby. The height a restarted server begins with is `trackLength` in `shared/config.ts`, and the heights on offer are `GAME_LENGTHS` there |
| Block sizes, timers (spin, vote, answer), player limits | `shared/config.ts` |
| How many challenges each player gets (1 now) | `challengesPerGame` in `shared/config.ts` (0 turns challenges off) |
| The wheel's wedges and their order | `WHEEL` in `shared/config.ts` |
| How strongly the wheel favors categories with new questions | `MOST_OFTEN` in `server/game.ts` (1 is a fair wheel) |
| The colors and icons of the categories (wedges and blocks) | `client/src/ui.tsx` |
| How each icon is drawn | `client/src/icons.tsx` |
| The colors, fonts and background of every screen | `client/src/styles/theme.css` |
| A sound | Replace its file in `client/src/sounds/` (keep the file's name) |
| How loud each sound is | `SOUNDS` in `client/src/host/sound.ts` |
| When each sound plays (or to switch one off) | `cuesFor` in `client/src/host/soundCues.ts` |
| How fast the wheel's clicks come | `CLICK_EVERY` in `client/src/spin.ts` (a bigger number is a slower rattle) |

Restart the game server after editing (in Replit, press Stop, then Run).

## Reviewing the questions

One player can review the questions and still play. `data/family.json` names that player as the `reviewer` (Kevin, for now).

- **450 questions are for review.** The reviewer reads them on the review page: a private page in Claude called **Trivia Scale · Question review**. For each question they choose Keep, Fix or Cut, say whether it felt too easy or too hard, and can add tags and a note. The page saves this feedback, and it steers the next round of questions.
- **150 questions are held back.** They have `"reserved": true` in `data/questions.json`: 5 for each category and difficulty. They are not on the review page. In a game, the reviewer's own turns get only these questions. So the reviewer is never asked a question they have reviewed. The other players get a held-back question only when they have heard every other question in that category and difficulty.

For this to work:

- The reviewer joins the game under the same name as in `data/family.json`.
- The reviewer does not read the reserved questions in `data/questions.json`.

The held-back set is small, so it runs out of [new questions](#no-repeats) first. Once the reviewer has heard a category's 5 held-back questions at one difficulty, the one heard longest ago comes back. If all of them come up in a single game, the reviewer gets a held-back question from another category instead. After six or seven game nights the reviewer will have heard most of the 150.

### Where the questions come from

- **The first 300** have ids that end in `0001` to `0010`. 128 of them have a `source` link.
- **The second 300** have ids that end in `0011` to `0020`. They were made the way the design doc describes, with the first 300 as the model:
  1. **Written.** 12 candidates for each category and difficulty: 360 in all.
  2. **Fact-checked.** A second pass answered each candidate without seeing its answer, then confirmed the answer on a Wikipedia page. It rejected one candidate and corrected 17 of the questions that made it in.
  3. **Chosen.** The best 10 of each 12, all at the level that both the writer and the checker gave them.
  4. **Edited.** Two more passes read the chosen questions next to the first 300. They looked for repeated facts, questions that give each other away, wrong levels and unclear wording. One question was swapped for a checked spare, and three got small changes.
- Every question in the second 300 stores the page that confirmed it in `source`. A script checked that the page holds the answer, and that the years and numbers in each question appear on the pages its checker read.
- No person has reviewed the second 300 yet. They are `unreviewed`, like the first.

## The TV screen

- **The towers, on the left.** Each player has a lane, in turn order. Their blocks stack up from the floor toward the gold line (at step 16, or at the [height picked in the lobby](#game-length)), and a token with their initials stands on top with the tower's height. Each block is marble in the color of its category, carries the category's icon, and is 1, 2 or 3 steps tall. The scale beside the towers is in Roman numerals. Under each lane are the player's name, a tag (**Up**, **Reads**, **Defends**, **Offline** or **Away**) and the challenges they have left.
- **While a question is live,** a dashed outline on the tower shows the block the player is going for. A right answer drops the block into it. In a challenge, the block at stake has a gold ring round it on the other tower, and flies across if the challenger is right.
- **The stage, on the right.** It shows what is happening now: the QR code to join and the **Steps to win**, the wheel, the Player's Choice and Family's Choice boards, the blocks to pick from, the answer clock, the challenge, the answer, and the winner, whose token is crowned with laurel.
- **The bar at the top of the stage** shows the turn number (in Roman numerals), the **Sound** and **Full screen** buttons, **Players & towers** (**Players** in the lobby), **End game** and the small **Rejoin** code. The panel lists everyone in the game. It can [remove a player](#removing-a-player-at-the-tv) and, during a game, [change the last call or edit a tower](#putting-a-mistake-right-at-the-tv).
- **A note at the bottom of the stage** says who the game is waiting for, when it has waited a while.

### Full screen

The **Full screen** button (four corners) makes the game fill the whole screen, with no tabs and no address bar. The **F** key does the same. **Esc**, **F** or the button goes back.

- A browser only goes full screen from a click or a key press, so the game can't do it by itself.
- **End game** asks "are you sure?" in a box of the browser's own. Some browsers leave full screen to show it. Press **F** to go back.
- An iPhone can't do this, so it shows no button. Inside Replit's Webview the button may be missing or do nothing: open the TV page in a browser tab of its own.
- The browser's own full screen (the green button on a Mac) is a different thing: it usually keeps the tabs and the address bar. The game's button hides them.

## Sound

Only the TV makes sound. The phones stay silent.

| When | Sound | File |
| --- | --- | --- |
| Someone joins in the lobby | One harp note | `player-joins.mp3` |
| The wheel spins | A wooden click as the wedges pass the pointer | `wheel-tick.wav` |
| The last 5 seconds of the answer clock | A clock tick each second | `clock-tick.wav` |
| Time runs out | A small bronze gong | `time-up.mp3` |
| A right answer | A harp with a soft horn note | `right-answer.mp3` |
| A wrong answer | Two plucked cello notes, falling | `wrong-answer.mp3` |
| A challenge begins | A timpani roll into a horn chord | `challenge.mp3` |
| A challenge is won | A soft whoosh as the block flies across | `block-flies.mp3` |
| A challenge is lost | A sword glancing off a shield, as the block is kept | `block-kept.mp3` |
| Someone wins | Polite applause | `winner.mp3` |

The start of a game and the wheel coming to rest are silent on purpose.

- **One click first.** Browsers keep a page silent until someone has clicked it or pressed a key on it. Until then the TV page shows a brass **Turn sound on** button (during a game, a brass speaker). A click anywhere on the TV page turns the sound on, and so does **Start game**. If the game is started from a phone, someone still has to click the TV page once.
- **Mute.** The speaker button at the top of the stage, or the **M** key, turns the sound off and on. The TV page remembers this on that computer. A muted speaker is red.
- **Volume** is the computer's or the TV's own volume.
- The files are in `client/src/sounds/`. They were made with ElevenLabs' sound effects generator. The game needs no key and no internet connection to play them.

### Keeping time

- **The clicks and the ticks are set up ahead of time.** A spin is known in full the moment it starts, and so is the clock's last five seconds. The TV page works out the moment of every click and tick, and hands each one to the browser's own sound clock about a second early. That clock keeps perfect time, so the clicks and ticks fall evenly even when the picture stutters.
- **The wheel's clicks follow the wheel.** A hard spin starts as a quick, even rattle, and the pace only ever slows down. Once the wheel is slow enough, each click falls exactly as a wedge passes the pointer.
- **The sound line stays open.** After a stretch of silence, a browser, a wireless speaker or a TV can stop listening. The next sound then starts late, or loses its first instant. So while a game is on, the TV page plays a hush between the sounds that is far too quiet to hear, to keep the line from going to sleep. The hush stops when the sound is muted, and ten minutes after the game last changed, so an idle TV page lets the computer rest.
- **Every screen follows the server's clock.** Each message from the server carries its time. A screen keeps the best of its recent measurements, so a countdown doesn't jump when one message arrives late.

### Sound over AirPlay

The TV page can't remove a delay that happens after the sound has left the computer. If the sound stutters, drops out or trails the picture on a TV that is fed over AirPlay:

- **A cable is the sure fix.** An HDMI cable from the computer to the TV has no delay and no drop-outs.
- **Otherwise, help the Wi-Fi.** AirPlay usually sends the picture and the sound by way of the Wi-Fi router. A weak or busy link stutters, and that depends more on how far each device is from the router than on how far the computer is from the TV.
  - Put the computer and the TV (or Apple TV) on the same network, on its 5 GHz band if it has one.
  - If the TV or Apple TV has a network socket, wire it to the router.
  - Move the computer closer to the router, and pause other heavy use of the Wi-Fi during the game.

## The look

Every screen looks like a page of an old book about Roman building:

- **Parchment and ink.** Phones are a page of parchment. The TV is two pages lying on a dark desk. Text is dark ink, headings and instructions are red, and gold leaf marks what matters.
- **Two fonts.** Cinzel (Roman capitals, after letters cut in stone) for titles, labels and buttons, and EB Garamond (a book face from the 1500s) for sentences and for the digits. Both are in `client/src/fonts/` with their licenses (SIL Open Font License), so the game needs no internet connection for them.
- **Roman numerals where they decorate, plain digits where they count.** The marks on the towers' scale and the turn number are Roman numerals. Scores, clocks and block sizes stay plain digits, so they read at a glance.
- **Marble blocks and a brass wheel.** Blocks are colored marble, and the wheel is drawn as a brass instrument with a compass rose at its hub. The paper grain and the marble veins are two small pictures in `client/src/textures/`.
- **Engraved icons.** The game draws its own icons (`client/src/icons.tsx`) instead of using emoji, so they look the same on every phone and TV.

## How it's built

A Node.js server (Express + Socket.IO) holds the game. A React front end has two screens: `/host` for the TV and `/play` for phones. Screens only show what the server sends and report taps back to it, so the server is the single source of truth. The server also decides where the wheel lands. Every screen then plays the same spin.

```
client/              React front end (built with Vite)
  src/Wheel.tsx      the category wheel, on the TV and on the phone of the player who is up
  src/spin.ts        the wheel's arithmetic: where a spin ends, and when the wheel clicks
  src/serverClock.ts keeps every screen's countdown in step with the server's clock
  src/ui.tsx         parts every screen uses: blocks, tokens, category colors, the backdrop, confetti
  src/icons.tsx      the game's own icons
  src/seatToken.ts   the seat a phone's page holds, for as long as the page stays open
  src/host/          the TV screen: the towers (Towers.tsx) and the stage (HostApp.tsx),
                     its sound (sound.ts plays, soundCues.ts decides what and when), fullscreen.ts,
                     and the Players & towers panel (Players.tsx; fixes.ts works out what a fix
                     will do, and waiting.ts who the game is waiting for)
  src/play/          the phone screen: name entry, the wheel, the challenge picker, the votes,
                     the reader's view, the towers and the menu
  src/styles/        theme.css (every screen), tv.css and phone.css
  src/fonts/         the two fonts and their licenses
  src/textures/      the paper grain and the marble veins
  src/sounds/        the sound effects
server/
  game.ts            the rules: turn order, the wheel, votes, reader, blocks, challenges, ruling, leaving,
                     removing a player, fixes made at the TV, the game length, winner
  questions.ts       checks the question file and deals the questions: new ones first, then the one heard longest ago
  history.ts         the list of every question asked, and who was playing to hear it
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
- **Phase 3:** the Summit Question, the full game-over screen, pausing the clock when a key player drops, saved snapshots. For now, the first tower to reach the top wins. Most of the design doc's host control panel exists: the TV says who the game is waiting for, can [remove a player](#removing-a-player-at-the-tv) who has stepped away, and can [undo the last ruling](#change-the-last-call). It can't hand the reading to another player yet, except by removing the reader.
- **Phase 4:** AI-generated, fact-checked questions, and a list of heard questions that survives a restart. The second 300 questions were [made and fact-checked this way](#where-the-questions-come-from). The review page, the held-back set and the [list of heard questions](#no-repeats) exist now, in a simple form.
- **Phase 5:** music, team mode and the question-text-on-TV setting. The sound effects exist now.

Three things differ from the design doc. All changed after play-testing:

- **Towers of blocks and challenges** are not in the design doc. In the design doc a player only ever risks their own progress; a challenge changes that, since it can take a block from another player.
- **Editing towers at the TV.** The design doc's control panel only undoes the last ruling. Here the TV can also take any block off a tower or add one, for mistakes that are noticed late.
- **Seat tokens.** In the design doc each phone keeps a seat token in the browser and gets its seat back by itself. That put a phone back in as an old practice player, and the game then waited for a player nobody could find. Now a page keeps its token only while it stays open, and a phone that opens the page [taps a name to get in](#joining-dropping-out-and-coming-back).
