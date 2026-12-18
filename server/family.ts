// Loads data/family.json: the names phones can tap instead of typing, and the reviewer.

import { readFileSync } from 'node:fs';

export interface Family {
  names: string[];
  /**
   * The player who reviews the questions. Their own turns draw only from the reserved
   * questions, which are hidden from them, so they can still play. Null if nobody reviews.
   */
  reviewer: string | null;
}

/** How names are compared: capitals and outer spaces don't count, so "kevin " is Kevin. */
export function nameKey(name: string): string {
  return name.trim().toLowerCase();
}

export function loadFamily(file: string): Family {
  try {
    const data: unknown = JSON.parse(readFileSync(file, 'utf8'));
    const list = Array.isArray(data) ? data : (data as { names?: unknown })?.names;
    const names = Array.isArray(list)
      ? list.filter((name): name is string => typeof name === 'string' && name.trim() !== '').map((n) => n.trim())
      : [];
    const reviewer = (data as { reviewer?: unknown })?.reviewer;
    return { names, reviewer: typeof reviewer === 'string' && reviewer.trim() !== '' ? reviewer.trim() : null };
  } catch (error) {
    console.warn(`Could not read the family list from ${file}: ${(error as Error).message}`);
    return { names: [], reviewer: null };
  }
}
