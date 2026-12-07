// The rules of a game: who is up, who reads, where the wheel lands, which question is dealt, who moves where.
// This file knows nothing about phones or sockets; server/app.ts connects it to the screens.

import { randomUUID } from 'node:crypto';
import {
  CATEGORIES,
  DEFAULT_SETTINGS,
  FAMILYS_CHOICE,
  isCategory,
  WHEEL,
  type Category,
  type Difficulty,
  type Settings,
  type Wedge,
} from '../shared/config';
import type { Phase, Question, Ruling, SpinInfo } from '../shared/types';
import { QuestionDeck } from './questions';

/** Token colors, chosen to stand apart on a dark TV screen. */
const COLORS = ['#f43f5e', '#38bdf8', '#22c55e', '#facc15', '#a78bfa', '#fb923c', '#2dd4bf', '#f472b6'];

const MAX_NAME_LENGTH = 16;

/** A game needs two players: one to answer and one to read. */
const FEWEST_TO_PLAY = 2;

export interface Seat {
  id: string;
  /** A secret the phone keeps so it can take this seat back after a drop. */
  token: string;
  name: string;
  color: string;
  step: number;
  connected: boolean;
  /** True while the player sits out a game they left. Their turns are skipped and they don't read. */
  away: boolean;
  /** The category of this player's previous turn, so they don't get it twice in a row. */
  lastCategory: Category | null;
}

export interface Vote {
  voterIds: string[];
  /** Each voter's choice, by seat id. */
  ballots: Map<string, Category>;
  deadline: number | null;
  tally: Partial<Record<Category, number>> | null;
  random: boolean;
}

export interface Turn {
  number: number;
  playerId: string;
  readerId: string;
  spin: SpinInfo | null;
  wedge: Wedge | null;
  /** The categories on offer for Player's Choice or Family's Choice. */
  options: Category[];
  vote: Vote | null;
  category: Category | null;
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
  /** Called when a timer changes the game: the wheel landing, a vote or answer clock running out, a reveal ending. */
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
  private readonly random: () => number;
  private readonly onChange: () => void;
  private readonly log: (message: string) => void;
  /** The seat of the player who is up. */
  private turnIndex = 0;
  private turnCount = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** Timers that give up a lobby seat whose phone has been gone too long, by seat id. */
  private readonly dropTimers = new Map<string, ReturnType<typeof setTimeout>>();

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
   * The names a phone can tap instead of typing. In the lobby: the family list and anyone seated.
   * During a game: only the seated players, so a dropped phone can rejoin.
   */
  nameChoices(): Array<{ name: string; seat: Seat | null }> {
    const names =
      this.phase === 'lobby'
        ? uniqueNames([...this.family, ...this.seats.map((seat) => seat.name)])
        : this.seats.map((seat) => seat.name);
    return names.map((name) => ({ name, seat: this.seatByName(name) }));
  }

  /** Take a new seat under a name, or find the seat that already has that name. */
  join(rawName: unknown): JoinOutcome {
    const typed = cleanName(rawName);
    if (!typed) return { ok: false, reason: 'bad-name' };

    const existing = this.seatByName(typed);
    if (existing) {
      // Picking your own name again after leaving a game puts you back in it.
      if (existing.away) this.rejoin(existing.id);
      return { ok: true, seat: existing, existing: true };
    }
    if (this.phase !== 'lobby') return { ok: false, reason: 'closed' };
    if (this.seats.length >= this.settings.maxPlayers) return { ok: false, reason: 'full' };

    // Use the family list's spelling if the name is on it.
    const name = this.family.find((known) => nameKey(known) === nameKey(typed)) ?? typed;
    const seat: Seat = {
      id: randomUUID(),
      token: randomUUID(),
      name,
      color: this.freeColor(),
      step: 0,
      connected: false,
      away: false,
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

  /**
   * Leave the game. In the lobby the seat is given up. During a game the player sits out:
   * their turns are skipped and someone else reads, until they rejoin. They keep their step.
   */
  leave(seatId: string): Outcome {
    const index = this.seats.findIndex((seat) => seat.id === seatId);
    if (index === -1) return fail('That player is not in the game.');
    const seat = this.seats[index];

    if (this.phase === 'lobby') {
      this.seats.splice(index, 1);
      this.cancelDrop(seat.id);
      this.log(`${seat.name} left`);
      return OK;
    }
    if (seat.away) return OK;
    seat.away = true;
    this.log(`${seat.name} left the game`);
    if (this.phase !== 'finished') this.carryOnWithout(seat);
    return OK;
  }

  /** Come back into a game after leaving it. */
  rejoin(seatId: string): Outcome {
    const seat = this.seatById(seatId);
    if (!seat) return fail('That player is not in the game.');
    if (seat.away) {
      seat.away = false;
      this.log(`${seat.name} is back in the game`);
    }
    return OK;
  }

  setConnected(seatId: string, connected: boolean): void {
    const seat = this.seatById(seatId);
    if (!seat) return;
    seat.connected = connected;
    if (this.phase === 'lobby') {
      if (connected) this.cancelDrop(seatId);
      else this.scheduleDrop(seat);
    }
    // A voter whose phone dropped is no longer waited for.
    if (!connected && this.phase === 'vote') this.closeVoteIfAllIn();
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
    for (const seatId of [...this.dropTimers.keys()]) this.cancelDrop(seatId);
    shuffle(this.seats, this.random); // a random turn order
    for (const seat of this.seats) {
      seat.step = 0;
      seat.away = false;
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

  /**
   * The player who is up flicks the wheel. `rawStrength` runs from -1 to 1: a harder flick spins
   * longer, and a negative one spins the other way. Where it lands is up to the server, not the flick.
   */
  spin(seatId: string, rawStrength: unknown): Outcome {
    const turn = this.turn;
    if (this.phase !== 'spin' || !turn) return fail('It is not time to spin.');
    if (seatId !== turn.playerId) return fail('It is not your turn.');

    const signed = typeof rawStrength === 'number' && Number.isFinite(rawStrength) ? clamp(rawStrength, -1, 1) : 0.5;
    const strength = Math.abs(signed);
    const player = this.seatById(turn.playerId)!;
    const duration = Math.round(this.settings.spinSeconds * 1000 * (1 + 0.6 * strength));
    turn.spin = {
      wedge: this.pickWedge(player),
      offset: 0.2 + this.random() * 0.6,
      turns: 3 + Math.round(strength * 3),
      direction: signed < 0 ? -1 : 1,
      duration,
      startedAt: Date.now(),
    };
    this.phase = 'spinning';
    this.log(`${player.name} spun the wheel: ${WHEEL[turn.spin.wedge]}`);
    this.schedule(() => {
      this.land();
      this.onChange();
    }, duration + this.settings.landedSeconds * 1000);
    return OK;
  }

  /** Player's Choice: the player who is up picks the category. */
  pickCategory(seatId: string, category: Category): Outcome {
    const turn = this.turn;
    if (this.phase !== 'choose' || !turn) return fail('It is not time to pick a category.');
    if (seatId !== turn.playerId) return fail('It is not your turn.');
    if (!turn.options.includes(category)) return fail('Pick one of the categories shown.');
    this.log(`${this.nameOf(seatId)} picked ${category}`);
    this.setCategory(category);
    return OK;
  }

  /** Family's Choice: everyone but the player who is up votes. A voter can change their mind until the vote closes. */
  vote(seatId: string, category: Category): Outcome {
    const turn = this.turn;
    const vote = turn?.vote;
    if (this.phase !== 'vote' || !turn || !vote) return fail('There is no vote right now.');
    if (seatId === turn.playerId) return fail('Everyone else picks your category this time.');
    if (!vote.voterIds.includes(seatId) || this.seatById(seatId)?.away) return fail('You are not voting this time.');
    if (!turn.options.includes(category)) return fail('Pick one of the categories shown.');
    vote.ballots.set(seatId, category);
    this.closeVoteIfAllIn();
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
    this.schedule(() => {
      this.afterReveal();
      this.onChange();
    }, this.settings.revealSeconds * 1000);
    return OK;
  }

  /**
   * End the game (or a finished game) and go back to the lobby. Players who left
   * the game give up their seats; everyone else stays joined for the next game.
   */
  backToLobby(): void {
    this.clearTimer();
    this.phase = 'lobby';
    this.turn = null;
    this.winnerId = null;
    this.seats = this.seats.filter((seat) => !seat.away);
    for (const seat of this.seats) {
      seat.step = 0;
      seat.lastCategory = null;
      if (!seat.connected) this.scheduleDrop(seat);
    }
    this.deck.reset();
    this.log('Back to the lobby');
  }

  /** Stop every running timer (used when the server shuts down). */
  dispose(): void {
    this.clearTimer();
    for (const seatId of [...this.dropTimers.keys()]) this.cancelDrop(seatId);
  }

  // ----- Inside a turn -----

  private beginTurn(): void {
    const player = this.seats[this.turnIndex];
    // The reader is always the player who went just before.
    const reader = this.seats[this.nextPlaying(this.turnIndex, -1)];
    this.turnCount += 1;
    this.turn = {
      number: this.turnCount,
      playerId: player.id,
      readerId: reader.id,
      spin: null,
      wedge: null,
      options: [],
      vote: null,
      category: null,
      difficulty: null,
      question: null,
      deadline: null,
      result: null,
      fromStep: null,
      toStep: null,
    };
    this.phase = 'spin';
    this.log(`Turn ${this.turnCount}: ${player.name} is up, ${reader.name} reads`);
  }

  /**
   * A random wedge, never the category the player had on their previous turn. Categories that
   * have run out of fresh questions are left out, unless every category has.
   */
  private pickWedge(player: Seat): number {
    const allowed = WHEEL.map((_, index) => index).filter((index) => WHEEL[index] !== player.lastCategory);
    const stocked = allowed.filter((index) => {
      const wedge = WHEEL[index];
      return isCategory(wedge) && this.deck.hasAllDifficulties(wedge);
    });
    const pool =
      stocked.length > 0 ? allowed.filter((index) => !isCategory(WHEEL[index]) || stocked.includes(index)) : allowed;
    return pool[Math.floor(this.random() * pool.length)];
  }

  /** The wheel has stopped: use its category, or hand the choice to the player or the family. */
  private land(): void {
    const turn = this.turn;
    if (this.phase !== 'spinning' || !turn?.spin) return;
    const wedge = WHEEL[turn.spin.wedge];
    turn.wedge = wedge;
    if (isCategory(wedge)) {
      this.setCategory(wedge);
      return;
    }
    const player = this.seatById(turn.playerId);
    turn.options = CATEGORIES.filter((category) => category !== player?.lastCategory);
    if (wedge === FAMILYS_CHOICE) this.openVote();
    else this.phase = 'choose';
  }

  private openVote(): void {
    const turn = this.turn!;
    const voterIds = this.seats.filter((seat) => !seat.away && seat.id !== turn.playerId).map((seat) => seat.id);
    turn.vote = {
      voterIds,
      ballots: new Map(),
      deadline: Date.now() + this.settings.voteSeconds * 1000,
      tally: null,
      random: false,
    };
    this.phase = 'vote';
    this.schedule(() => {
      this.closeVote();
      this.onChange();
    }, this.settings.voteSeconds * 1000);
    this.closeVoteIfAllIn();
  }

  /** Closes the vote early once every voter whose phone is connected has voted. */
  private closeVoteIfAllIn(): void {
    const vote = this.turn?.vote;
    if (this.phase !== 'vote' || !vote) return;
    const stillVoting = vote.voterIds.some((id) => {
      const seat = this.seatById(id);
      return seat !== null && seat.connected && !seat.away && !vote.ballots.has(id);
    });
    if (!stillVoting) this.closeVote();
  }

  /** The category with the most votes wins. A tie, or no votes at all, is settled at random. */
  private closeVote(): void {
    const turn = this.turn;
    const vote = turn?.vote;
    if (this.phase !== 'vote' || !turn || !vote) return;
    const tally: Partial<Record<Category, number>> = {};
    for (const category of vote.ballots.values()) tally[category] = (tally[category] ?? 0) + 1;
    const most = Math.max(0, ...Object.values(tally));
    const leaders = most > 0 ? turn.options.filter((category) => tally[category] === most) : turn.options;
    vote.tally = tally;
    vote.random = leaders.length > 1;
    vote.deadline = null;
    const winner = leaders[Math.floor(this.random() * leaders.length)];
    this.log(`The family picked ${winner}${vote.random ? ' (drawn at random)' : ''}`);
    this.setCategory(winner);
  }

  private setCategory(category: Category): void {
    this.clearTimer();
    this.turn!.category = category;
    this.phase = 'difficulty';
  }

  private dealQuestion(): void {
    const turn = this.turn!;
    const question = this.deck.deal(turn.category!, turn.difficulty!);
    turn.question = question;
    turn.category = question.category; // only changes if the category has run out of questions
    this.startAnswerClock();
  }

  private startAnswerClock(): void {
    this.turn!.deadline = Date.now() + this.settings.answerSeconds * 1000;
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
      this.nextTurn();
    }
  }

  private nextTurn(): void {
    this.turnIndex = this.nextPlaying(this.turnIndex, 1);
    this.beginTurn();
  }

  /** Someone left mid-game: skip their turn, find a new reader, or stop if too few are left. */
  private carryOnWithout(seat: Seat): void {
    if (this.seats.filter((other) => !other.away).length < FEWEST_TO_PLAY) {
      this.log('Too few players left to carry on');
      this.backToLobby();
      return;
    }
    const turn = this.turn;
    if (!turn) return;
    if (seat.id === turn.playerId) {
      // Their turn ends now. After a reveal, the next turn starts as usual.
      if (this.phase !== 'reveal') {
        this.clearTimer();
        this.nextTurn();
      }
      return;
    }
    if (seat.id === turn.readerId) {
      turn.readerId = this.seats[this.nextPlaying(this.turnIndex, -1)].id;
      this.log(`${this.nameOf(turn.readerId)} reads instead`);
      // The new reader starts the question from the top, with a fresh clock.
      if (this.phase === 'answer' || this.phase === 'ruling') this.startAnswerClock();
    }
    if (this.phase === 'vote') this.closeVoteIfAllIn();
  }

  /** The nearest seat after (or, with step -1, before) `index`, going round, whose player is still playing. */
  private nextPlaying(index: number, step: 1 | -1): number {
    const count = this.seats.length;
    for (let distance = 1; distance < count; distance++) {
      const candidate = (((index + step * distance) % count) + count) % count;
      if (!this.seats[candidate].away) return candidate;
    }
    return index;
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

  /** In the lobby, a seat whose phone stays gone is given up, so old seats don't end up in the next game. */
  private scheduleDrop(seat: Seat): void {
    this.cancelDrop(seat.id);
    this.dropTimers.set(
      seat.id,
      setTimeout(() => {
        this.dropTimers.delete(seat.id);
        const index = this.seats.indexOf(seat);
        if (this.phase !== 'lobby' || seat.connected || index === -1) return;
        this.seats.splice(index, 1);
        this.log(`${seat.name} was gone too long and gave up their seat`);
        this.onChange();
      }, this.settings.lobbyDropSeconds * 1000),
    );
  }

  private cancelDrop(seatId: string): void {
    const timer = this.dropTimers.get(seatId);
    if (timer) clearTimeout(timer);
    this.dropTimers.delete(seatId);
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

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

/** Fisher–Yates shuffle, in place. */
function shuffle<T>(items: T[], random: () => number): void {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
}
