import { fileURLToPath } from 'node:url';
import { vi } from 'vitest';
import type { Category, Difficulty, Settings } from '../shared/config';
import { Game } from '../server/game';
import { QuestionHistory } from '../server/history';
import { loadQuestions } from '../server/questions';
import type { Block, Question } from '../shared/types';

export const QUESTIONS_FILE = fileURLToPath(new URL('../data/questions.json', import.meta.url));
export const questions = loadQuestions(QUESTIONS_FILE);

/** A seeded random number generator (mulberry32), so a test plays out the same way every run. */
export function seededRandom(seed = 1): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function newGame(
  seed = 1,
  family = ['Kevin', 'Ann', 'Ben'],
  settings: Partial<Settings> = {},
  reviewer: string | null = null,
  history?: QuestionHistory,
): Game {
  return new Game({ questions, family, reviewer, random: seededRandom(seed), settings, history });
}

/** A game that has started with these players, each with their phone connected. */
export function startedGame(
  names: string[],
  seed = 1,
  settings: Partial<Settings> = {},
  reviewer: string | null = null,
  history?: QuestionHistory,
): Game {
  const game = newGame(seed, undefined, settings, reviewer, history);
  for (const name of names) {
    const joined = game.join(name);
    if (!joined.ok) throw new Error(`Could not join ${name}: ${joined.reason}`);
    game.setConnected(joined.seat.id, true);
  }
  const started = game.start();
  if (!started.ok) throw new Error(started.error);
  return game;
}

/** The questions of one category and difficulty, from the reserved set or from the rest. */
export function questionsIn(category: Category, difficulty: Difficulty, reserved: boolean): Question[] {
  return questions.filter((q) => q.category === category && q.difficulty === difficulty && q.reserved === reserved);
}

/** Test setup: a history in which these players heard these questions in earlier games, in this order. */
export function heardEarlier(
  names: string[],
  heard: Question[],
  history: QuestionHistory = new QuestionHistory(),
): QuestionHistory {
  for (const question of heard) {
    history.record({ id: question.id, at: 0, game: 0, heardBy: names, askedTo: names[0], result: 'wrong' });
  }
  return history;
}

/** Test setup: gives a player a tower, from the bottom up, as if they had won these blocks. */
export function giveTower(game: Game, playerId: string, blocks: Array<[Category, Difficulty]>): Block[] {
  const seat = game.seatById(playerId)!;
  seat.blocks = blocks.map(([category, difficulty], index) => ({
    id: `${seat.name}-${index}`,
    category,
    difficulty,
    size: game.settings.stepsFor[difficulty],
    wonFrom: null,
  }));
  seat.step = seat.blocks.reduce((total, block) => total + block.size, 0);
  return seat.blocks;
}

// The helpers below drive a game whose clock is faked with vi.useFakeTimers().

/** The player who is up flicks the wheel, and it lands. */
export function spinWheel(game: Game, strength = 0.5): void {
  const turn = game.turn!;
  const spun = game.spin(turn.playerId, strength);
  if (!spun.ok) throw new Error(spun.error);
  vi.advanceTimersByTime(turn.spin!.duration + game.settings.landedSeconds * 1000);
}

/** Spins, and settles Player's Choice or Family's Choice with the first category offered. */
export function spinToCategory(game: Game): Category {
  spinWheel(game);
  const turn = game.turn!;
  if (game.phase === 'choose') game.pickCategory(turn.playerId, turn.options[0]);
  if (game.phase === 'vote') for (const voterId of turn.vote!.voterIds) game.vote(voterId, turn.options[0]);
  if (game.phase !== 'difficulty') throw new Error(`Expected to pick a difficulty, not ${game.phase}`);
  return turn.category!;
}

/** Plays the current turn: spin, pick a difficulty, the reader rules, the reveal runs out. */
export function playTurn(game: Game, difficulty: Difficulty, ruling: 'correct' | 'wrong'): void {
  const turn = game.turn!;
  spinToCategory(game);
  if (!game.chooseDifficulty(turn.playerId, difficulty).ok) throw new Error('Could not pick a difficulty');
  if (!game.rule(turn.readerId, ruling).ok) throw new Error('Could not rule');
  vi.advanceTimersByTime(game.settings.revealSeconds * 1000);
}

/** Plays turns until the wheel lands on `wedge`, then stops there. */
export function playUntilWedge(game: Game, wedge: string, maxTurns = 200): void {
  for (let i = 0; i < maxTurns; i++) {
    spinWheel(game);
    if (game.turn!.wedge === wedge) return;
    const turn = game.turn!;
    if (game.phase === 'choose') game.pickCategory(turn.playerId, turn.options[0]);
    if (game.phase === 'vote') for (const voterId of turn.vote!.voterIds) game.vote(voterId, turn.options[0]);
    game.chooseDifficulty(turn.playerId, 'easy');
    game.rule(turn.readerId, 'wrong');
    vi.advanceTimersByTime(game.settings.revealSeconds * 1000);
  }
  throw new Error(`The wheel never landed on ${wedge}`);
}

/** Waits until check() is true, polling every 10 ms. */
export async function waitFor(check: () => boolean, what: string, ms = 4000): Promise<void> {
  const until = Date.now() + ms;
  while (!check()) {
    if (Date.now() > until) throw new Error(`Timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}
