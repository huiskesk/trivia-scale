// The shapes of data passed between the game server and the screens.
// The server is the only source of truth: screens show the view they are sent
// and report taps back as events.

import type { Category, Difficulty, Wedge } from './config';

/** One trivia question, in the Question format from the design doc. */
export interface Question {
  id: string;
  category: Category;
  difficulty: Difficulty;
  era: string;
  question: string;
  answer: string;
  accepted: string[];
  pronunciation: string;
  source: string;
  reviewed_by: string;
  status: string;
  /**
   * Held back from the reviewer so they can still play: their own turns draw only from these,
   * and everyone else's turns never do.
   */
  reserved: boolean;
}

/**
 * The steps of a game.
 * lobby → spin → spinning → (choose or vote) → difficulty → answer → (ruling) → reveal → next player's spin … → finished
 * - spin: waiting for the player who is up to flick the wheel on their phone, or to challenge instead.
 *   A challenge skips the wheel and the difficulty pick and goes straight to the answer.
 * - spinning: the wheel is turning, then shows where it landed.
 * - choose: the wheel landed on Player's Choice, so the player picks the category.
 * - vote: the wheel landed on Family's Choice, so everyone else votes on it.
 * - ruling: the answer clock ran out and the game is waiting for the reader.
 */
export type Phase =
  | 'lobby'
  | 'spin'
  | 'spinning'
  | 'choose'
  | 'vote'
  | 'difficulty'
  | 'answer'
  | 'ruling'
  | 'reveal'
  | 'finished';

/** What the reader can tap: Correct, Not quite, or Skip (a bad question). */
export type Ruling = 'correct' | 'wrong' | 'skip';

/** One block in a player's tower: a right answer. Harder questions make bigger blocks. */
export interface Block {
  id: string;
  category: Category;
  difficulty: Difficulty;
  /** How many steps it adds to the tower: 1, 2 or 3. */
  size: number;
  /** The id of the player it was won from in a challenge, or null if it was earned on a normal turn. */
  wonFrom: string | null;
}

export interface PlayerInfo {
  id: string;
  name: string;
  color: string;
  /** How tall the tower is: the sizes of its blocks added up. */
  step: number;
  /** The tower, from the bottom block up. */
  blocks: Block[];
  /** Challenges this player can still make in this game. */
  challengesLeft: number;
  connected: boolean;
  /** True while the player sits out a game, because they left or were taken out at the TV: their turns are skipped until they rejoin. */
  away: boolean;
}

/** One spin of the wheel. The server picks where it lands; every screen animates the same spin. */
export interface SpinInfo {
  /** The wedge it lands on, as an index into WHEEL. */
  wedge: number;
  /** Where in that wedge the pointer stops, from 0 to 1, so it doesn't always stop dead center. */
  offset: number;
  /** Whole turns before it lands: a harder flick spins more. */
  turns: number;
  /** 1 spins clockwise, -1 counterclockwise, the way the phone was flicked. */
  direction: 1 | -1;
  /** How long it spins (ms). */
  duration: number;
  /** When it started, in server time (ms). */
  startedAt: number;
}

/** The vote when the wheel lands on Family's Choice. */
export interface VoteInfo {
  /** Who can vote: everyone still playing except the player who is up. */
  voterIds: string[];
  /** Who has voted so far. What they voted for stays secret until the vote closes. */
  votedIds: string[];
  /** When the vote closes, in server time (ms), or null once it has. */
  deadline: number | null;
  /** Once the vote has closed: the votes for each category. */
  tally: Partial<Record<Category, number>> | null;
  /** True if the category was drawn at random: a tie, or nobody voted. */
  random: boolean;
}

/** A challenge: instead of spinning, the player who is up tries to win a block from a taller tower. */
export interface ChallengeInfo {
  /** The player whose block is at stake. */
  targetId: string;
  /** The block at stake. The question matches its category and difficulty. */
  block: Block;
  /** The target's tower height before and after, once the challenge is settled. */
  targetFromStep: number | null;
  targetToStep: number | null;
}

export interface TurnInfo {
  number: number;
  playerId: string;
  readerId: string;
  /** Set when the player challenged instead of spinning. */
  challenge: ChallengeInfo | null;
  /** The block the player won this turn, once it is revealed: a new block, or the one taken in a challenge. */
  block: Block | null;
  spin: SpinInfo | null;
  /** Where the wheel landed, once it has. */
  wedge: Wedge | null;
  /** The categories to choose from on Player's Choice or Family's Choice: all but the player's previous one. */
  options: Category[];
  vote: VoteInfo | null;
  /** Null until the wheel, the player or the family has settled it. */
  category: Category | null;
  difficulty: Difficulty | null;
  /** When the answer clock runs out, in server time (ms). */
  deadline: number | null;
  result: 'correct' | 'wrong' | null;
  /** The answer, sent to every screen only once the turn is revealed. */
  answer: string | null;
  fromStep: number | null;
  toStep: number | null;
}

export interface Rules {
  trackLength: number;
  stepsFor: Record<Difficulty, number>;
  challengesPerGame: number;
  voteSeconds: number;
  answerSeconds: number;
  minPlayers: number;
  maxPlayers: number;
}

/** The part of the game every screen may see. Nothing secret goes in here. */
export interface PublicView {
  phase: Phase;
  /** In turn order once a game has started; in join order in the lobby. */
  players: PlayerInfo[];
  turn: TurnInfo | null;
  winnerId: string | null;
  rules: Rules;
  /** True in the lobby once enough players have joined. The TV or any player's phone can then start. */
  canStart: boolean;
  /** The server's clock when this view was sent, so countdowns agree. */
  serverNow: number;
}

/**
 * The reader's latest Correct or Not quite. The TV is sent it so that the person there can change
 * it when the reader tapped the wrong button.
 */
export interface LastCall {
  /** The number of the turn the call was made in. */
  turn: number;
  playerId: string;
  category: Category;
  difficulty: Difficulty;
  /** What the call is now. After a change at the TV, this is the changed call. */
  result: 'correct' | 'wrong';
  /** How many steps the block in question is worth. */
  size: number;
  /** In a challenge: the player whose block was at stake. Null on a normal turn. */
  targetId: string | null;
  /** True while the call is not what the reader tapped, because it was changed at the TV. */
  changed: boolean;
}

/** What the TV (host page) is sent. */
export interface HostView extends PublicView {
  role: 'host';
  /** e.g. http://192.168.1.20:3000, so the QR code works when the host page was opened as localhost. */
  lanOrigin: string | null;
  /** Null in the lobby, before the first call of a game, and once the block it was about is gone. */
  lastCall: LastCall | null;
}

/** The question card, sent only to the reader's phone while the question is live. */
export interface ReaderCard {
  question: string;
  answer: string;
  accepted: string[];
  pronunciation: string;
}

export interface NameChoice {
  name: string;
  /** free: nobody has it. online: a phone is using it. offline: its phone dropped, so it can be taken back. */
  status: 'free' | 'online' | 'offline';
}

/** What a phone is sent. */
export interface PhoneView extends PublicView {
  role: 'phone';
  /**
   * The seat this phone holds, or null while it is on the name picker.
   * `removed` is true while the player sits out because the person at the TV took them out.
   */
  me: { id: string; name: string; removed: boolean } | null;
  names: NameChoice[];
  /** False once a game has started or the game is full: only existing seats can be taken back. */
  canJoin: boolean;
  card: ReaderCard | null;
  /** This phone's vote on Family's Choice, while the vote is open. */
  myVote: Category | null;
}

export type JoinResult =
  | { ok: true }
  | { ok: false; reason: 'confirm' | 'closed' | 'full' | 'bad-name' };

/**
 * What a screen says when it connects. `token` is the seat this page was given while it has been
 * open, so a dropped connection picks up where it was. A page never keeps it after it is closed
 * or reloaded: a phone only gets a seat when someone taps Join or their name on it.
 */
export type HelloMessage = { role: 'host' } | { role: 'phone'; token: string | null };

/** Events a screen sends to the server. */
export interface ClientToServerEvents {
  hello: (message: HelloMessage) => void;
  join: (message: { name: string; force?: boolean }, reply: (result: JoinResult) => void) => void;
  /** In the lobby: give up the seat. During a game: sit out until rejoining. */
  leave: () => void;
  /** Come back into the game after leaving it. */
  rejoin: () => void;
  start: () => void;
  /** Flick strength from -1 to 1. The sign is the direction: negative spins counterclockwise. */
  spin: (strength: number) => void;
  /** Instead of spinning: try to win this block from that player's tower. */
  challenge: (message: { targetId: string; blockId: string }) => void;
  pickCategory: (category: Category) => void;
  vote: (category: Category) => void;
  chooseDifficulty: (difficulty: Difficulty) => void;
  rule: (ruling: Ruling) => void;
  /** End the game (or a finished game) and go back to the lobby. */
  backToLobby: () => void;
  /**
   * Only the TV: take a player out so the game can go on without them. In the lobby their seat is
   * given up. During a game they sit out, as if they had left, and can come back.
   */
  removePlayer: (seatId: string) => void;
  /** Only the TV, and only before a game starts: how tall a tower must grow to win, in steps. */
  setGameLength: (steps: number) => void;
  /**
   * Only the TV: the reader tapped the wrong button. Changes the call made in turn number `turn`
   * to `to`, if that is still the latest call, and moves the block the call was about.
   */
  changeLastCall: (message: { turn: number; to: 'correct' | 'wrong' }) => void;
  /** Only the TV, during a game: take a block off a player's tower. */
  removeBlock: (message: { playerId: string; blockId: string }) => void;
  /** Only the TV, during a game: add a block to the top of a player's tower. */
  addBlock: (message: { playerId: string; category: Category; difficulty: Difficulty }) => void;
}

/** Events the server sends to a screen. */
export interface ServerToClientEvents {
  view: (view: HostView | PhoneView) => void;
  /** The seat token this page should keep while it is open, so it can pick up after a dropped connection. */
  seat: (message: { token: string }) => void;
  /** This phone no longer holds its seat: another phone took it, or the TV removed the player. */
  kicked: (message: { message: string }) => void;
  /** Something the user tried did not work. */
  notice: (message: { message: string }) => void;
}
