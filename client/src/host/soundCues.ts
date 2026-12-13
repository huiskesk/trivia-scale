// Which sound the TV plays for each thing that happens in the game.
// This file only decides: it compares the game as it was a moment ago with the game as it is
// now, and lists the sounds for that change. sound.ts plays them. Nothing here touches the
// browser, so the tests can check these rules without a screen or a speaker.
//
// Two sounds are not in this list because they follow the picture, not the game: the click of
// the wheel as each wedge goes by, and the tick of the clock in its last seconds. The TV plays
// those itself, from the wheel and the clock (see HostApp.tsx).

import type { HostView } from '../../../shared/types';

export type SoundName =
  | 'wheelTick'
  | 'clockTick'
  | 'rightAnswer'
  | 'wrongAnswer'
  | 'timeUp'
  | 'challenge'
  | 'blockFlies'
  | 'blockKept'
  | 'playerJoins'
  | 'winner';

export interface Cue {
  sound: SoundName;
  /** Milliseconds to wait before it starts. Left out when it starts at once. */
  delay?: number;
}

/** The clock ticks once a second from this many seconds left, down to 1. Then the gong sounds. */
export const TICK_FROM_SECONDS = 5;

/** A block won in a challenge leaves its old tower this long after the answer is shown (see FLIGHT in Towers.tsx). */
const BLOCK_FLIES_AFTER = 500;
/** A block kept in a challenge flashes its shield this long after the answer is shown (see .block-shield in tv.css). */
const BLOCK_KEPT_AFTER = 450;

/**
 * The sounds for the change from one view of the game to the next.
 * `before` is null when the page has only just loaded: then nothing plays, so reloading the TV
 * in the middle of a game doesn't replay the last sound.
 */
export function cuesFor(before: HostView | null, after: HostView): Cue[] {
  if (!before) return [];
  const cues: Cue[] = [];
  const turn = after.turn;
  const sameTurn = before.turn !== null && turn !== null && before.turn.number === turn.number;

  // Someone new joined in the lobby. (People can only join there.)
  if (after.phase === 'lobby') {
    const known = new Set(before.players.map((player) => player.id));
    if (after.players.some((player) => !known.has(player.id))) cues.push({ sound: 'playerJoins' });
  }

  // A challenge begins. A reader's "skip" deals another question in the same challenge: no second fanfare.
  const wasAnswering = sameTurn && (before.phase === 'answer' || before.phase === 'ruling');
  if (after.phase === 'answer' && turn?.challenge && !wasAnswering) cues.push({ sound: 'challenge' });

  // The clock ran out.
  if (after.phase === 'ruling' && before.phase === 'answer') cues.push({ sound: 'timeUp' });

  // The reader made the call. In a challenge, a second sound follows the block: it flies to its new tower, or it is kept.
  if (after.phase === 'reveal' && turn && !(sameTurn && before.phase === 'reveal')) {
    if (turn.result === 'correct') {
      cues.push({ sound: 'rightAnswer' });
      if (turn.challenge) cues.push({ sound: 'blockFlies', delay: BLOCK_FLIES_AFTER });
    } else {
      cues.push({ sound: 'wrongAnswer' });
      if (turn.challenge) cues.push({ sound: 'blockKept', delay: BLOCK_KEPT_AFTER });
    }
  }

  // A tower reached the top.
  if (after.phase === 'finished' && before.phase !== 'finished') cues.push({ sound: 'winner' });

  return cues;
}
