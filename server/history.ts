// Remembers every question that has been asked, and who was playing when it was.
// The game uses it so that nobody is asked a question they have heard before.

import type { Ruling } from '../shared/types';
import { nameKey } from './family';

/** One question asked in a game. */
export interface AskedQuestion {
  /** The question's id in data/questions.json. */
  id: string;
  /** When it was asked (ms since 1970). */
  at: number;
  /** When its game started (ms since 1970). Every question of one game has the same value. */
  game: number;
  /** Everyone who was playing when it was asked. They all heard it. */
  heardBy: string[];
  /** The player who had to answer. */
  askedTo: string;
  /** How the reader ruled. Null if the turn ended before a ruling. */
  result: Ruling | null;
}

export class QuestionHistory {
  private readonly log: AskedQuestion[] = [];
  /** For each question, by player: the place in the log where that player last heard it. */
  private readonly heard = new Map<string, Map<string, number>>();

  /** `earlier` is what was asked before the server started, oldest first. */
  constructor(earlier: readonly AskedQuestion[] = []) {
    for (const entry of earlier) this.record(entry);
  }

  /** Notes that a question was asked. The ruling is filled in later, on the entry this returns. */
  record(entry: AskedQuestion): AskedQuestion {
    const place = this.log.push(entry) - 1;
    let players = this.heard.get(entry.id);
    if (!players) {
      players = new Map();
      this.heard.set(entry.id, players);
    }
    for (const name of entry.heardBy) players.set(nameKey(name), place);
    return entry;
  }

  /**
   * How recently any of these players heard the question, or null if none of them ever has.
   * The number only means something next to another one: a bigger number is more recent.
   */
  lastHeard(id: string, players: readonly string[]): number | null {
    const heardBy = this.heard.get(id);
    if (!heardBy) return null;
    let latest: number | null = null;
    for (const name of players) {
      const place = heardBy.get(nameKey(name));
      if (place !== undefined && (latest === null || place > latest)) latest = place;
    }
    return latest;
  }

  /** Everything asked so far, oldest first. */
  get entries(): readonly AskedQuestion[] {
    return this.log;
  }
}
