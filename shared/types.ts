// The shapes of data passed between the game server and the screens.
// The server is the only source of truth: screens show the view they are sent
// and report taps back as events.

import type { Category, Difficulty } from './config';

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
}

/**
 * The steps of a game.
 * lobby → difficulty → answer → (ruling) → reveal → next player's difficulty … → finished
 * "ruling" means the answer clock ran out and the game is waiting for the reader.
 */
export type Phase = 'lobby' | 'difficulty' | 'answer' | 'ruling' | 'reveal' | 'finished';

/** What the reader can tap: Correct, Not quite, or Skip (a bad question). */
export type Ruling = 'correct' | 'wrong' | 'skip';

export interface PlayerInfo {
  id: string;
  name: string;
  color: string;
  step: number;
  connected: boolean;
}

export interface TurnInfo {
  number: number;
  playerId: string;
  readerId: string;
  category: Category;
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
  /** The server's clock when this view was sent, so countdowns agree. */
  serverNow: number;
}

/** What the TV (host page) is sent. */
export interface HostView extends PublicView {
  role: 'host';
  /** e.g. http://192.168.1.20:3000, so the QR code works when the host page was opened as localhost. */
  lanOrigin: string | null;
  canStart: boolean;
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
  /** The seat this phone holds, or null while it is on the name picker. */
  me: { id: string; name: string } | null;
  names: NameChoice[];
  /** False once a game has started or the game is full: only existing seats can be taken back. */
  canJoin: boolean;
  card: ReaderCard | null;
}

export type JoinResult =
  | { ok: true }
  | { ok: false; reason: 'confirm' | 'closed' | 'full' | 'bad-name' };

export type HelloMessage =
  | { role: 'host' }
  | { role: 'phone'; token: string | null; weakToken: string | null };

/** Events a screen sends to the server. */
export interface ClientToServerEvents {
  hello: (message: HelloMessage) => void;
  join: (message: { name: string; force?: boolean }, reply: (result: JoinResult) => void) => void;
  leave: () => void;
  start: () => void;
  chooseDifficulty: (difficulty: Difficulty) => void;
  rule: (ruling: Ruling) => void;
  backToLobby: () => void;
}

/** Events the server sends to a screen. */
export interface ServerToClientEvents {
  view: (view: HostView | PhoneView) => void;
  /** The seat token this phone should keep so it can rejoin after a drop. */
  seat: (message: { token: string }) => void;
  /** Another phone took this seat. */
  kicked: (message: { message: string }) => void;
  /** Something the user tried did not work. */
  notice: (message: { message: string }) => void;
}
