// The rules of a game: who is up, who reads, which question is dealt, who moves where.
// This file knows nothing about phones or sockets; server/app.ts connects it to the screens.

import { randomUUID } from 'node:crypto';
import { CATEGORIES, DEFAULT_SETTINGS, type Category, type Difficulty, type Settings } from '../shared/config';
import type { Phase, Question, Ruling } from '../shared/types';
import { QuestionDeck } from './questions';

/** Token colors, chosen to stand apart on a dark TV screen. */
const COLORS = ['#f43f5e', '#38bdf8', '#22c55e', '#facc15', '#a78bfa', '#fb923c', '#2dd4bf', '#f472b6'];

const MAX_NAME_LENGTH = 16;

export interface Seat {
  id: string;
  /** A secret the phone keeps so it can take this seat back after a drop. */
  token: string;
  name: string;
  color: string;
  step: number;
  connected: boolean;
  /** The category of this player's previous turn, so they don't get it twice in a row. */
  lastCategory: Category | null;
}

export interface Turn {
  number: number;
  playerId: string;
  readerId: string;
  category: Category;
  difficulty: Difficulty | null;
  question: Question | null;
  /** When the answer clock runs out (ms since 1970). */
  deadline: number | null;
  result: 'correct' | 'wrong' | null;
  fromStep: number | null;
  toStep: number | null;
}

export type Outcome = { ok: true } | { ok: false; error: string };

export type JoinOutcome =
  | { ok: true; seat: Seat; existing: boolean }
  | { ok: false; reason: 'closed' | 'full' | 'bad-name' };

export interface GameOptions {
  questions: Question[];
  family?: string[];
  settings?: Partial<Settings>;
  /** Random numbers in [0, 1). Tests pass a seeded one. */
  random?: () => number;
  /** Called when a timer changes the game: the answer clock running out, or a reveal ending. */
  onChange?: () => void;
  log?: (message: string) => void;
}

const OK: Outcome = { ok: true };
const fail = (error: string): Outcome => ({ ok: false, error });

export class Game {
  readonly settings: Settings;
  phase: Phase = 'lobby';
  /** Join order in the lobby; turn order once a game starts. */
  seats: Seat[] = [];
  turn: Turn | null = null;
  winnerId: string | null = null;

  private readonly deck: QuestionDeck;
  private readonly family: string[];
  private readonly addedNames: string[] = [];
  private readonly random: () => number;
  private readonly onChange: () => void;
  private readonly log: (message: string) => void;
  private turnIndex = 0;
  private turnCount = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: GameOptions) {
    this.settings = { ...DEFAULT_SETTINGS, ...options.settings };
    this.random = options.random ?? Math.random;
    this.deck = new QuestionDeck(options.questions, this.random);
    this.family = uniqueNames(options.family ?? []);
    this.onChange = options.onChange ?? (() => {});
    this.log = options.log ?? (() => {});
  }

  // ----- Seats -----

  seatById(id: string | null | undefined): Seat | null {
    return this.seats.find((seat) => seat.id === id) ?? null;
  }

  seatByToken(token: string | null | undefined): Seat | null {
    if (!token) return null;
    return this.seats.find((seat) => seat.token === token) ?? null;
  }

  seatByName(name: string): Seat | null {
    const key = nameKey(name);
    return this.seats.find((seat) => nameKey(seat.name) === key) ?? null;
  }

  /**
   * The names a phone can pick. In the lobby: the family list, names added on phones,
   * and anyone seated. During a game: only the seated players, so a dropped phone can rejoin.
   */
  nameChoices(): Array<{ name: string; seat: Seat | null }> {
    const names =
      this.phase === 'lobby'
        ? uniqueNames([...this.family, ...this.addedNames, ...this.seats.map((seat) => seat.name)])
        : this.seats.map((seat) => seat.name);
    return names.map((name) => ({ name, seat: this.seatByName(name) }));
  }

  /** Take a new seat under a name, or find the seat that already has that name. */
  join(rawName: unknown): JoinOutcome {
    const typed = cleanName(rawName);
    if (!typed) return { ok: false, reason: 'bad-name' };

    const existing = this.seatByName(typed);
    if (existing) return { ok: true, seat: existing, existing: true };
    if (this.phase !== 'lobby') return { ok: false, reason: 'closed' };
    if (this.seats.length >= this.settings.maxPlayers) return { ok: false, reason: 'full' };

    // Use the family list's spelling if the name is on it.
    const known = [...this.family, ...this.addedNames].find((name) => nameKey(name) === nameKey(typed));
    const name = known ?? typed;
    if (!known) this.addedNames.push(name);

    const seat: Seat = {
      id: randomUUID(),
      token: randomUUID(),
      name,
      color: this.freeColor(),
      step: 0,
      connected: false,
      lastCategory: null,
    };
    this.seats.push(seat);
    this.log(`${name} joined`);
    return { ok: true, seat, existing: false };
  }

  /** Give a seat a new token, so the phone that held it before can no longer use it. */
  renewToken(seat: Seat): void {
    seat.token = randomUUID();
  }

  leave(seatId: string): Outcome {
    if (this.phase !== 'lobby') return fail('Players can only leave in the lobby.');
    const index = this.seats.findIndex((seat) => seat.id === seatId);
    if (index === -1) return fail('That player is not in the game.');
    const [seat] = this.seats.splice(index, 1);
    this.log(`${seat.name} left`);
    return OK;
  }

  setConnected(seatId: string, connected: boolean): void {
    const seat = this.seatById(seatId);
    if (seat) seat.connected = connected;
  }

  // ----- Running a game -----

  canStart(): boolean {
    return this.phase === 'lobby' && this.seats.length >= this.settings.minPlayers;
  }

  start(): Outcome {
    if (this.phase !== 'lobby') return fail('A game is already under way.');
    if (this.seats.length < this.settings.minPlayers) {
      return fail(`At least ${this.settings.minPlayers} players are needed to start.`);
    }
    shuffle(this.seats, this.random); // a random turn order
    for (const seat of this.seats) {
      seat.step = 0;
      seat.lastCategory = null;
    }
    this.deck.reset();
    this.winnerId = null;
    this.turnIndex = 0;
    this.turnCount = 0;
    this.log(`Game started. Turn order: ${this.seats.map((seat) => seat.name).join(', ')}`);
    this.beginTurn();
    return OK;
  }

  chooseDifficulty(seatId: string, difficulty: Difficulty): Outcome {
    const turn = this.turn;
    if (this.phase !== 'difficulty' || !turn) return fail('It is not time to pick a difficulty.');
    if (seatId !== turn.playerId) return fail('It is not your turn.');
    turn.difficulty = difficulty;
    this.log(`${this.nameOf(turn.playerId)} picked ${difficulty}`);
    this.dealQuestion();
    return OK;
  }

  rule(seatId: string, ruling: Ruling): Outcome {
    const turn = this.turn;
    if ((this.phase !== 'answer' && this.phase !== 'ruling') || !turn?.question || !turn.difficulty) {
      return fail('There is no question to rule on.');
    }
    if (seatId !== turn.readerId) return fail('Only the reader can rule.');

    if (ruling === 'skip') {
      // Throw out the bad question and deal another. (Phase 4 sends these to the review queue.)
      this.deck.skip(turn.question.id);
      this.log(`Reader skipped question ${turn.question.id}: flagged as a bad question`);
      this.dealQuestion();
      return OK;
    }

    const player = this.seatById(turn.playerId);
    if (!player) return fail('The player who is up is no longer in the game.');
    const from = player.step;
    const to =
      ruling === 'correct'
        ? Math.min(this.settings.trackLength, from + this.settings.stepsFor[turn.difficulty])
        : from; // a wrong answer stays put
    player.step = to;
    player.lastCategory = turn.category;
    turn.result = ruling;
    turn.fromStep = from;
    turn.toStep = to;
    turn.deadline = null;
    this.phase = 'reveal';
    this.log(
      ruling === 'correct'
        ? `${player.name} was right: step ${from} → ${to}`
        : `${player.name} was not quite right: stays on step ${from}`,
    );
    this.schedule(() => this.afterReveal(), this.settings.revealSeconds * 1000);
    return OK;
  }

  /** End the game (or a finished game) and go back to the lobby with the same players. */
  backToLobby(): void {
    this.clearTimer();
    this.phase = 'lobby';
    this.turn = null;
    this.winnerId = null;
    for (const seat of this.seats) {
      seat.step = 0;
      seat.lastCategory = null;
    }
    this.deck.reset();
    this.log('Back to the lobby');
  }

  /** Stop any running timer (used when the server shuts down). */
  dispose(): void {
    this.clearTimer();
  }

  // ----- Inside a turn -----

  private beginTurn(): void {
    const count = this.seats.length;
    const player = this.seats[this.turnIndex % count];
    // The reader is always the player who went just before.
    const reader = this.seats[(this.turnIndex + count - 1) % count];
    this.turnCount += 1;
    this.turn = {
      number: this.turnCount,
      playerId: player.id,
      readerId: reader.id,
      category: this.pickCategory(player), // Phase 2 replaces this with the wheel
      difficulty: null,
      question: null,
      deadline: null,
      result: null,
      fromStep: null,
      toStep: null,
    };
    this.phase = 'difficulty';
    this.log(`Turn ${this.turnCount}: ${player.name} is up, ${reader.name} reads, category ${this.turn.category}`);
  }

  /** A random category, never the same as the player's previous turn, preferring ones with fresh questions left. */
  private pickCategory(player: Seat): Category {
    const choices = CATEGORIES.filter((category) => category !== player.lastCategory);
    const stocked = choices.filter((category) => this.deck.hasAllDifficulties(category));
    const pool = stocked.length > 0 ? stocked : choices;
    return pool[Math.floor(this.random() * pool.length)];
  }

  private dealQuestion(): void {
    const turn = this.turn!;
    const question = this.deck.deal(turn.category, turn.difficulty!);
    turn.question = question;
    turn.category = question.category; // only changes if the category has run out of questions
    turn.deadline = Date.now() + this.settings.answerSeconds * 1000;
    this.phase = 'answer';
    this.schedule(() => this.timeUp(), this.settings.answerSeconds * 1000);
  }

  private timeUp(): void {
    if (this.phase !== 'answer') return;
    this.phase = 'ruling';
    this.onChange();
  }

  private afterReveal(): void {
    const turn = this.turn;
    if (this.phase !== 'reveal' || !turn) return;
    const player = this.seatById(turn.playerId);
    if (player && player.step >= this.settings.trackLength) {
      this.phase = 'finished';
      this.winnerId = player.id;
      this.log(`${player.name} reached the top!`);
    } else {
      // Right or wrong, the turn passes to the next player.
      this.turnIndex = (this.turnIndex + 1) % this.seats.length;
      this.beginTurn();
    }
    this.onChange();
  }

  private schedule(action: () => void, ms: number): void {
    this.clearTimer();
    this.timer = setTimeout(() => {
      this.timer = null;
      action();
    }, ms);
  }

  private clearTimer(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private freeColor(): string {
    return COLORS.find((color) => !this.seats.some((seat) => seat.color === color)) ?? COLORS[this.seats.length % COLORS.length];
  }

  private nameOf(seatId: string): string {
    return this.seatById(seatId)?.name ?? 'Someone';
  }
}

/** Tidies a typed name: single spaces, trimmed, at most 16 characters. */
export function cleanName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH).trim();
}

function nameKey(name: string): string {
  return name.trim().toLowerCase();
}

function uniqueNames(names: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of names) {
    const name = cleanName(raw);
    if (!name || seen.has(nameKey(name))) continue;
    seen.add(nameKey(name));
    result.push(name);
  }
  return result;
}

/** Fisher–Yates shuffle, in place. */
function shuffle<T>(items: T[], random: () => number): void {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
}
