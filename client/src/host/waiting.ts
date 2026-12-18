// Who the game is waiting for, and when the TV should say so.
//
// Most steps of a turn need one person to tap their phone: the player who is up spins and picks,
// and the reader rules on the answer. If that person's phone is gone, or they have left the room,
// the game stands still. The TV then names them and offers to take them out, so the game can go on.

import type { PublicView } from '../../../shared/types';

export interface Waiting {
  /** The player the game can't go on without. */
  playerId: string;
  /** What they have to do. It finishes the sentence "Waiting for Ann to ...". */
  task: string;
  /**
   * True while a clock is running that ends this step by itself (the answer clock). Taking a
   * while is then no reason for a note. A phone that is gone still is: nobody can read the
   * question out.
   */
  onClock: boolean;
}

/** Seconds a needed phone may be gone before the TV says so. Short drops mend themselves. */
export const OFFLINE_NOTE_SECONDS = 5;

/** Seconds one step may take, with the phone connected, before the TV offers a way on. */
export const SLOW_NOTE_SECONDS = 45;

/**
 * The one person this step of the turn depends on, or null when a clock moves the game on by
 * itself (the wheel spinning, a family vote, the reveal) or no game is being played.
 */
export function waitingFor(view: Pick<PublicView, 'phase' | 'turn'>): Waiting | null {
  const turn = view.turn;
  if (!turn) return null;
  switch (view.phase) {
    case 'spin':
      return { playerId: turn.playerId, task: 'spin the wheel', onClock: false };
    case 'choose':
      return { playerId: turn.playerId, task: 'pick a category', onClock: false };
    case 'difficulty':
      return { playerId: turn.playerId, task: 'pick a block', onClock: false };
    case 'answer':
      return { playerId: turn.readerId, task: 'read the question', onClock: true };
    case 'ruling':
      return { playerId: turn.readerId, task: 'rule on the answer', onClock: false };
    default:
      return null;
  }
}

/**
 * How long (seconds) the TV holds its note back, or null for no note at all. A phone that is
 * gone gets a note much sooner than a slow one.
 */
export function noteDelay(waiting: Waiting, connected: boolean): number | null {
  if (!connected) return OFFLINE_NOTE_SECONDS;
  return waiting.onClock ? null : SLOW_NOTE_SECONDS;
}

/**
 * One wait: the same person, at the same step of the same turn, with their phone in the same
 * state. When any of these changes, the TV's note goes away and its delay starts again.
 */
export function waitKey(view: Pick<PublicView, 'phase' | 'turn' | 'players'>): string | null {
  const waiting = waitingFor(view);
  const player = view.players.find((each) => each.id === waiting?.playerId);
  if (!waiting || !player || player.away) return null;
  return `${view.turn?.number}:${view.phase}:${player.id}:${player.connected ? 'on' : 'off'}`;
}
