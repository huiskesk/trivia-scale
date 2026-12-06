# Trivia Scale: Design Doc

Dec 6, 2026 · @Kevin Huiskes

## Summary

Trivia Scale is a trivia party game for one room: the shared screen is on the TV, and every player uses their own phone. It is built for a family group, older teens through grandparents, playing a friendly game in 20 to 30 minutes. It is for personal use only.

Five things set it apart from Trivial Pursuit:

- **A wheel picks the category and the player picks the difficulty.** Choosing easy, medium or hard is a wager on your own confidence.
- **A rotating reader asks the question aloud** from their phone and judges the spoken answer, like reading a card.
- **Everyone else bets a chip** on whether the player will get it right, so nobody sits idle between turns.
- **Nobody wins on steps alone.** The leader must answer a final question in a category the family picks.
- **Questions are AI-generated and checked in advance**, with a reserved set so the person who reviews them can still play.

## Decisions so far

These choices are settled. The exact numbers behind them are first guesses, listed under Risks and things to tune.

| Area | Decision | Reason |
| --- | --- | --- |
| Name | Trivia Scale | Mostly about scaling the climb track to the top |
| Players | Family group, older teens through grandparents; friendly, not cutthroat | Bets and gambles only ever risk your own progress |
| Teams | Groups larger than 6 play as teams of two, and each team shares one phone | One seat and one screen per team keeps turns simple |
| Devices | TV shows the shared screen by AirPlay; every player uses their own phone, joined by QR code | Private bets and a different screen per role; no app to install |
| Asking questions | A rotating reader reads each question aloud and judges the spoken answer | Open-ended questions, no typing, and a human check on every question |
| Turn length | One question per turn, then pass, right or wrong | Keeps everyone's turn coming around |
| Category | A spinner wheel picks it at random | Fair, quick, and a centerpiece for the TV |
| Wheel | 12 wedges: the 10 categories plus Player's Choice and Family's Choice | A special wedge comes up about one spin in six |
| Difficulty | The player picks easy, medium or hard, worth 1, 2 or 3 steps | The confidence wager; lets each generation play to its strengths |
| Double Down | After hearing the question, the player may double the stakes | A second wager on the specific answer |
| Side bets | Everyone else bets one chip to Back or Doubt the player | Every player is involved in every turn |
| Streak | Three right answers in a row earns a bonus step | Rewards consistency without extra turns |
| Board | A climb track on the TV | Simple to read from across the room |
| Finale | At the summit, the family picks the category for the final question | A shared challenge to the leader |
| Question text on TV | Optional setting, off by default | Helps anyone who has trouble hearing the reader |
| Questions | AI-generated, AI fact-checked, then reviewed by Kevin, with a reserved set he never sees | Quality control without shutting the reviewer out of the game |
| Reserved set | Checked by the AI fact-check alone, with no second reviewer | The reader's Skip button catches anything that slips through |
| Use | Personal and family only | Keeps licensing and polish requirements light |

## How a game plays

A game is a race up a climb track of 8 steps, one question per turn, ending with a final question at the summit.

### Setup

1. The host opens the game page on a Mac, iPad or iPhone and mirrors it to the TV.
2. Each player scans the QR code on the TV and picks their name from the family list.
3. The game sets a random turn order. Everyone starts at the bottom of the track with 3 chips.

The game suits 3 to 6 players. Larger groups play as teams of two that mix generations, and each team shares one phone.

### A turn

1. **Spin.** The player who is up flicks their phone, and the wheel on the TV lands on a wedge.
2. **Pick a difficulty.** Easy, medium or hard.
3. **Bets.** Everyone else, the reader included, has 10 seconds to bet one chip to Back or Doubt the player. Betting is optional, and bets stay hidden until the reveal.
4. **Read.** The question appears on the reader's phone only, and the reader reads it aloud.
5. **Double Down.** Having heard the question, the player may tap Double Down before answering.
6. **Answer.** The player answers out loud within 30 seconds.
7. **Ruling.** The reader taps Correct, Not quite or Skip. Skip throws out a bad question and deals another.
8. **Reveal.** The TV shows the answer, moves the player and settles the bets.

The turn then passes to the next player, whether the answer was right or wrong. The reader is always the player who went just before.

Bets lock before the question is read. That makes betting a test of how well you know the family, not of whether you know the answer.

### The wheel

- **10 category wedges**, one per category.
- **Player's Choice:** the player who is up picks any category.
- **Family's Choice:** everyone else votes on the category, and a tie is broken at random.

The game avoids landing a player on the same category as their previous turn.

### Scoring

| What happens | Result |
| --- | --- |
| Correct answer | Up 1, 2 or 3 steps for easy, medium or hard |
| Correct with Double Down | Up 2, 4 or 6 steps |
| Wrong answer | Stay put |
| Wrong with Double Down | Back 1, 2 or 3 steps, never below the start |
| Third correct answer in a row | 1 bonus step, then the streak restarts |
| Winning bet | Chip returned plus 1 more |
| Losing bet | Chip lost |

Double Down pays off whenever the player is more likely right than wrong.

### Chips

Chips reward reading the room, and they connect the side bets to the race.

- **Cash in:** at the start of your own turn, you may trade 3 chips for 1 step.
- **Never locked out:** a player with no chips gets 1 free chip at the start of their next turn.
- **Second award:** the player holding the most chips at the end is named the best bettor.

### Finale

A player who reaches the top step faces the Summit Question on their next turn, in place of a spin.

1. Everyone else votes on the category.
2. The question is medium difficulty with no Double Down. The others bet as usual.
3. A correct answer wins the game. A wrong answer sends the player back 2 steps, and play continues.

Several players can be on the top step at once. Each takes the Summit Question on their own turn.

## Screens

There are four views: the TV, and a phone view for each of the three roles a player can hold in a turn.

| Step | TV | Player who is up | Reader | Everyone else |
| --- | --- | --- | --- | --- |
| Lobby | QR code and the names of players who have joined | Name picker, then "You're in" | Same | Same |
| Spin | The wheel spinning, then the wedge it lands on | "Flick to spin" | Waiting | Waiting |
| Difficulty | Category, the three difficulty options, the track | Easy, Medium and Hard buttons | Waiting | Waiting |
| Bets | Player, category and difficulty; countdown; who has bet | Waiting | Back and Doubt buttons | Back and Doubt buttons |
| Read and answer | Answer countdown; the question text if that setting is on | Double Down button | Question, answer, accepted answers, pronunciation hints | Their own bet |
| Ruling | "Waiting for the ruling" | Waiting | Correct, Not quite and Skip buttons | Waiting |
| Reveal | The answer, each bet revealed, the player moving on the track | Result and new position | Result | Bet result and chip count |
| Summit vote | The summit player and the category vote | Waiting | Category vote | Category vote |
| Game over | Winner, final track, best bettor | Final result | Final result | Final result |

Three rules apply to every phone view:

- **Large text and large buttons.** The reader's question text is at least 24 px, and no step needs more than one tap.
- **Nothing to type** after picking a name.
- **Phones stay awake** during a game, so a locked screen does not stall a turn.

The host device also has a small control panel for fixing mistakes: undo the last ruling, skip a player who has stepped away, or reassign the reader.

## Questions and content

The first full pool is 600 questions: 10 categories × 3 difficulties × 20 each. At about 30 questions a game, that covers roughly 15 to 20 games before repeats.

### Categories

| Category | Covers |
| --- | --- |
| History | People, events and eras, ancient to recent |
| Geography | Countries, capitals, maps, landmarks and natural features |
| Science | The natural world: biology, chemistry, physics, space and medicine |
| Literature | Novels, poetry, plays, authors and characters |
| Philosophy | Thinkers, schools of thought, famous ideas and quotations |
| Art & Music | Painting, sculpture, architecture, classical music, jazz and music history |
| Sports | Teams, athletes, records, rules and the Olympics |
| Automotive | Cars, makers, motor racing and the history of the road |
| Technology | Inventions, computing, the internet and gadgets |
| Entertainment | Film, television, pop music and celebrities |

Four boundary rules keep the generator from writing near-duplicates:

- Pop music belongs to Entertainment; classical, jazz and music history belong to Art & Music.
- Anything with wheels belongs to Automotive, including motor racing and car engineering.
- Medicine belongs to Science; devices and inventions belong to Technology.
- A person is filed under what made them famous: an author under Literature, an inventor under Technology.

Philosophy and Automotive are the narrowest categories. If their pools run thin, they can widen to "Philosophy & Big Ideas" (adding mythology and famous quotes) and "Cars & Transportation" (adding planes, trains and ships).

### Difficulty and era

| Level | Target share of the table who would know it |
| --- | --- |
| Easy | About 8 in 10 |
| Medium | About 5 in 10 |
| Hard | About 3 in 10 |

These targets guide the generator. The game logs every right and wrong answer, so a mislabeled question can be corrected from real play.

Each question is also tagged with the decade it is about. The game mixes decades within Technology, Entertainment, Sports and Automotive, so every generation gets questions from its own time.

### Question format

Every question is open-ended with one short spoken answer. There is no multiple choice, and nothing that needs a picture.

```json
{
  "id": "hist-m-0042",
  "category": "History",
  "difficulty": "medium",
  "era": "1960s",
  "question": "Which U.S. president signed the Civil Rights Act of 1964?",
  "answer": "Lyndon B. Johnson",
  "accepted": ["Johnson", "LBJ", "Lyndon Johnson"],
  "pronunciation": "",
  "source": "URL of the page that confirms the answer",
  "reviewed_by": "Kevin",
  "status": "approved"
}
```

### From generation to game night

1. **Generate.** An AI writes questions in batches, one category and difficulty at a time, following the boundary rules and the decade mix.
2. **Fact-check.** A second AI pass confirms each answer against a web source and stores the link. Anything it cannot confirm is rejected.
3. **Review.** Kevin approves, edits or rejects questions on a review page. 15 of every 20 questions go through this step.
4. **Reserve.** The other 5 of every 20 skip his review and are fact-checked only.
5. **Play.** The reader's Skip button flags a bad question, and flagged questions return to the review queue.

### Who gets which question

- **Kevin's turns** draw only from the reserved set, which he has never seen.
- **Everyone else's turns** draw from the reviewed set.
- **No repeats:** a question asked in a game is retired for every player who was in that game.

Kevin can still read and bet on reviewed questions. Readers need the answer anyway, and bets lock before the question is heard.

## Technical design

The game is a web app in three pieces: a host page for the TV, a player page for phones, and a small server that owns the game.

&#91;embedded content: architecture · 8 parts\]

Phones and the host page never talk to each other; everything passes through the server. The question pipeline runs before game night and fills the store by two routes.

### The pieces

| Piece | What it does | Where it runs |
| --- | --- | --- |
| Host page | Draws the wheel, track, bets and reveals; plays the sound | A browser on a Mac, iPad or iPhone, mirrored to the TV |
| Player page | Shows the right view for the player's role in the current step | Each phone's browser |
| Game server | Holds the game state, picks wheel results, deals questions, runs timers and tells every screen what to show | Replit |
| Question store | Approved questions, their sources and who has seen each one | A small database beside the server |
| Review page | Where questions are approved, edited or rejected | A browser, behind a passcode |

Development follows the workflow already used for Pacific Depths: Claude Code writes the code, GitHub holds it and Replit hosts it.

Suggested building blocks are a Node.js server, Socket.IO for the live connection, and React for both pages. Socket.IO is suggested because it reconnects dropped phones by itself.

### The server is in charge

- **One source of truth.** The server decides the wheel result, the question dealt, the timers and the scores. Screens only display what it sends and report taps.
- **Any screen can reload.** A phone or the host page that reconnects is sent the current view and carries on.
- **Fixed phases.** A turn moves through Spin, Difficulty, Bets, Read, Ruling and Reveal, then the next player. The Summit vote replaces Spin and Difficulty for a player on the top step.
- **One always-on instance.** Game state lives in the server's memory, so the server must not sleep or restart mid-game. It saves a snapshot after every turn so a restart can resume.

### AirPlay

- **No code needed.** The TV shows whatever the host device shows and carries its sound.
- **The picture runs a beat behind.** The server keeps every clock, and no rule depends on who reacts first.
- **A Mac is the best host.** The TV becomes a second display and the browser runs full screen. An iPhone or iPad works in landscape, with black bars.
- **Other screens work too.** The host page is a normal web page, so an HDMI cable or another casting method also works.

### Dropped phones

Phones lock and browsers drop connections, so rejoining is built in from the first coded phase.

- Each phone keeps a seat token in the browser. On reconnect, the server recognizes it and sends the current view.
- If the reader or the player who is up drops, the timer pauses and the TV says who the game is waiting for.
- A player can always rescan the QR code and pick their name to take their seat back.

### What gets stored

- **Questions,** with their status, source link and who reviewed them.
- **The family list** of player names. There are no accounts or passwords.
- **A log of every question asked:** when, to whom, and whether it was answered correctly. This drives no-repeats and difficulty correction.

## Build plan

The build runs in six phases, and each one ends with something the family can play. Phases 1 to 3 build the game, phase 4 builds the question supply and phase 5 adds the feel.

| Phase | What gets built | Done when |
| --- | --- | --- |
| 0. Paper test | Index cards, poker chips, a paper track and 60 printed questions (2 per category and difficulty). No code. | One family game has been played, and any rule nobody enjoyed is changed or cut |
| 1. Core turn | Lobby with QR join, turn order, the reader view, difficulty pick, ruling, the track on the TV and rejoin after a dropped phone. The category is picked at random with no wheel yet. The 60 questions sit in a file. | Three phones and a TV can play a game to the top step |
| 2. Wheel and wagers | The animated 12-wedge wheel, Back and Doubt bets, chips and cash-in, Double Down and the streak bonus | A full turn plays exactly as this doc describes |
| 3. Finale and safety nets | The Summit Question with its family vote, the game-over screen, pausing when a key player drops, the host control panel and the saved snapshot | A game survives a locked phone, a reloaded host page and a mis-tapped ruling |
| 4. Question supply | Generation prompts, the fact-check pass, the review page, the reserved set, seen-tracking and the results log. The first pool of 600 questions. | Kevin plays a full game and is never asked a question he reviewed |
| 5. Feel | Sound effects and music (the same ElevenLabs setup as Pacific Depths), reveal animations, a large-text pass, team mode and the question-text-on-TV setting | A game night runs with no rules explained after the first round |

Three ideas are parked for later: a native iPhone host app that puts a separate screen on the TV, all-play rounds where everyone answers at once, and a custom family category.

## Risks and things to tune

The biggest risk is rule overload, and the paper test in phase 0 is the check on it.

### Risks

| Risk | Why it matters | Response |
| --- | --- | --- |
| Too many rules | Wheel, difficulty, bets, Double Down, streaks and cash-in all arrive in the first round | Paper test first; cut whatever nobody uses; introduce Double Down and cash-in in round two |
| Waiting between turns | Each player answers only once per round | Bets on every turn; teams above 6 players; a shorter track |
| Wrong or unclear AI questions | One bad "fact" undermines trust in the rest | Fact-check with a source link; the reader's Skip button; flagged questions return to review |
| Thin categories | Philosophy and Automotive have fewer widely known facts | Widen them if their easy questions prove hard to write |
| Disputed rulings | Spoken answers are sometimes close | An accepted-answers list; the reader's ruling stands; undo on the host panel |
| Dropped phones | A locked phone can stall a turn | Rejoin, pause and keep-awake, built in phases 1 and 3 |
| Reserved set runs out | Kevin's turns use it up faster in a small game | Raise the reserved share |

### Numbers to tune

These starting values are proposals, and playtesting should settle them. The chip cash-in, the Summit Question rules, the track length and the reader rotation were not discussed and need a first look.

| Setting | Starting value |
| --- | --- |
| Track length | 8 steps, estimated at 25 to 30 minutes with 4 or 5 players |
| Steps for a correct answer | 1, 2 or 3 |
| Double Down | Double if right; back 1, 2 or 3 if wrong |
| Streak bonus | 1 step for 3 right in a row |
| Starting chips | 3 |
| Bet size and payout | 1 chip; a win returns it plus 1 more |
| Cash-in | 3 chips for 1 step, at the start of your own turn |
| Bet timer | 10 seconds |
| Answer timer | 30 seconds |
| Summit Question | Medium difficulty; a miss costs 2 steps |
| Reader | The player who went just before |
| Reserved share | 5 of every 20 questions |
