// Game settings shared by the server and the front end.

export const CATEGORIES = [
  'History',
  'Geography',
  'Science',
  'Literature',
  'Philosophy',
  'Art & Music',
  'Sports',
  'Automotive',
  'Technology',
  'Entertainment',
] as const;
export type Category = (typeof CATEGORIES)[number];

export const DIFFICULTIES = ['easy', 'medium', 'hard'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export interface Settings {
  /** Steps from the bottom to the top of the climb track. */
  trackLength: number;
  /** Steps climbed for a correct answer at each difficulty. */
  stepsFor: Record<Difficulty, number>;
  /** Seconds the player has to answer once the question is dealt. */
  answerSeconds: number;
  /** Seconds the reveal stays on screen before the next turn starts. */
  revealSeconds: number;
  minPlayers: number;
  maxPlayers: number;
}

/**
 * Starting values from "Numbers to tune" in the design doc.
 * Change them here after play-testing.
 */
export const DEFAULT_SETTINGS: Settings = {
  trackLength: 8,
  stepsFor: { easy: 1, medium: 2, hard: 3 },
  answerSeconds: 30,
  revealSeconds: 7,
  minPlayers: 2,
  maxPlayers: 6,
};

export function difficultyLabel(difficulty: Difficulty): string {
  return difficulty.charAt(0).toUpperCase() + difficulty.slice(1);
}

export function stepsLabel(steps: number): string {
  return steps === 1 ? '1 step' : `${steps} steps`;
}
