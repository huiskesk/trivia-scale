// Loads the family list: the names phones pick from when they join.

import { readFileSync } from 'node:fs';

export function loadFamily(file: string): string[] {
  try {
    const data: unknown = JSON.parse(readFileSync(file, 'utf8'));
    const list = Array.isArray(data) ? data : (data as { names?: unknown })?.names;
    if (!Array.isArray(list)) return [];
    return list.filter((name): name is string => typeof name === 'string' && name.trim() !== '').map((n) => n.trim());
  } catch (error) {
    console.warn(`Could not read the family list from ${file}: ${(error as Error).message}`);
    return [];
  }
}
