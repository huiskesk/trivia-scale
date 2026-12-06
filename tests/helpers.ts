import { fileURLToPath } from 'node:url';
import { Game } from '../server/game';
import { loadQuestions } from '../server/questions';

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

export function newGame(seed = 1, family = ['Kevin', 'Ann', 'Ben']): Game {
  return new Game({ questions, family, random: seededRandom(seed) });
}

/** A game that has started with these players. */
export function startedGame(names: string[], seed = 1): Game {
  const game = newGame(seed);
  for (const name of names) {
    const joined = game.join(name);
    if (!joined.ok) throw new Error(`Could not join ${name}: ${joined.reason}`);
  }
  const started = game.start();
  if (!started.ok) throw new Error(started.error);
  return game;
}

/** Waits until check() is true, polling every 10 ms. */
export async function waitFor(check: () => boolean, what: string, ms = 4000): Promise<void> {
  const until = Date.now() + ms;
  while (!check()) {
    if (Date.now() > until) throw new Error(`Timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}
