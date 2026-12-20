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

export function isCategory(value: unknown): value is Category {
  return (CATEGORIES as readonly unknown[]).includes(value);
}

/** The two wedges that let people choose the category instead of the wheel. */
export const PLAYERS_CHOICE = "Player's Choice";
export const FAMILYS_CHOICE = "Family's Choice";
export type Wedge = Category | typeof PLAYERS_CHOICE | typeof FAMILYS_CHOICE;

/**
 * The wheel's 12 wedges, clockwise from the top: the 10 categories, with Player's Choice
 * and Family's Choice opposite each other, so a special wedge comes up about one spin in six.
 */
export const WHEEL: readonly Wedge[] = [
  'History',
  'Geography',
  'Science',
  'Literature',
  'Philosophy',
  PLAYERS_CHOICE,
  'Art & Music',
  'Sports',
  'Automotive',
  'Technology',
  'Entertainment',
  FAMILYS_CHOICE,
];

export const DIFFICULTIES = ['easy', 'medium', 'hard'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export interface Settings {
  /** How tall a tower must grow to win, in steps. The TV can change it before a game starts (see GAME_LENGTHS). */
  trackLength: number;
  /** The size of the block a correct answer adds to the tower, in steps, at each difficulty. */
  stepsFor: Record<Difficulty, number>;
  /**
   * Challenges each player has in a game (0 switches them off). Instead of spinning, a player can
   * try to win a block from a taller tower by answering a question in that block's category and
   * difficulty.
   */
  challengesPerGame: number;
  /** Seconds the wheel spins after a gentle flick. The hardest flick spins 60% longer. */
  spinSeconds: number;
  /** Seconds the TV shows where the wheel landed before the game moves on. */
  landedSeconds: number;
  /** Seconds everyone else has to vote when the wheel lands on Family's Choice. */
  voteSeconds: number;
  /** Seconds the player has to answer once the question is dealt. */
  answerSeconds: number;
  /** Seconds the reveal stays on screen before the next turn starts. */
  revealSeconds: number;
  /** Seconds a phone can be gone from the lobby before its seat is given up. */
  lobbyDropSeconds: number;
  minPlayers: number;
  maxPlayers: number;
}

/**
 * Starting values from "Numbers to tune" in the design doc. The track was doubled
 * from 8 to 16 steps after the first play test, when Hard answers ended a game in 3 turns.
 * Each player gets one challenge a game: a won Hard block is a swing of 6 steps, and three of
 * those per player was too much. Change them here after play-testing.
 */
export const DEFAULT_SETTINGS: Settings = {
  trackLength: 16,
  stepsFor: { easy: 1, medium: 2, hard: 3 },
  challengesPerGame: 1,
  spinSeconds: 4,
  landedSeconds: 2,
  voteSeconds: 15,
  answerSeconds: 30,
  revealSeconds: 7,
  lobbyDropSeconds: 120,
  minPlayers: 2,
  maxPlayers: 6,
};

/**
 * The game lengths the TV can choose from before a game starts: how tall a tower must grow to win,
 * in steps. A lower top makes a shorter game, a higher one a longer game.
 */
export const GAME_LENGTHS = [10, 12, 14, 16, 18, 20] as const;

export function isGameLength(value: unknown): value is number {
  return (GAME_LENGTHS as readonly unknown[]).includes(value);
}

/** A game needs two players: one to answer and one to read. With fewer left, it goes back to the lobby. */
export const FEWEST_TO_PLAY = 2;

export function isDifficulty(value: unknown): value is Difficulty {
  return (DIFFICULTIES as readonly unknown[]).includes(value);
}

export function difficultyLabel(difficulty: Difficulty): string {
  return difficulty.charAt(0).toUpperCase() + difficulty.slice(1);
}

export function stepsLabel(steps: number): string {
  return steps === 1 ? '1 step' : `${steps} steps`;
}

/** The parts of a player that decide who they can challenge. */
interface Contender {
  id: string;
  step: number;
  away: boolean;
}

/**
 * Whether `challenger` may challenge for a block in `target`'s tower: only a player still in the
 * game whose tower is taller, so a challenge is always a catch-up move.
 */
export function canChallenge(challenger: Contender, target: Contender): boolean {
  return target.id !== challenger.id && !target.away && target.step > challenger.step;
}
