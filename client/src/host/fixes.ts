// What a fix made at the TV would do, worked out before the click so the panel can say it.
//
// The server decides what really happens (see "Putting things right at the TV" in server/game.ts).
// This file mirrors its rules for the wording only: a tower that a change leaves at the top wins
// at once, and a finished game whose winner is no longer at the top goes on.

import { difficultyLabel, FEWEST_TO_PLAY, stepsLabel, type Category, type Difficulty } from '../../../shared/config';
import type { HostView, LastCall, PlayerInfo } from '../../../shared/types';

/** What a change to the towers does to the game as a whole. */
export type Effect =
  /** The game carries on as it was. */
  | { kind: 'none' }
  /** A tower reaches the top: the game ends at once and this player wins. */
  | { kind: 'wins'; playerId: string }
  /** The winner's tower drops below the top, and another tower at the top takes the win. */
  | { kind: 'newWinner'; playerId: string }
  /** A finished game is left with no tower at the top, so it goes on. */
  | { kind: 'goesOn' }
  /** The game would go on, but too few players are left to play. The server refuses the change. */
  | { kind: 'stuck' };

/** The players' new tower heights after a change, by player id. Players it leaves alone are left out. */
export type Heights = Record<string, number>;

function tallest(players: PlayerInfo[], heightOf: (player: PlayerInfo) => number): PlayerInfo | null {
  return players.reduce<PlayerInfo | null>((best, player) => (best === null || heightOf(player) > heightOf(best) ? player : best), null);
}

export function effectOf(view: Pick<HostView, 'phase' | 'players' | 'winnerId' | 'rules'>, heights: Heights): Effect {
  const top = view.rules.trackLength;
  const after = (player: PlayerInfo) => heights[player.id] ?? player.step;

  if (view.phase === 'lobby') return { kind: 'none' };
  if (view.phase === 'finished') {
    const winner = view.players.find((player) => player.id === view.winnerId);
    if (winner && after(winner) >= top) return { kind: 'none' };
    const next = tallest(
      view.players.filter((player) => after(player) >= top),
      after,
    );
    if (next) return { kind: 'newWinner', playerId: next.id };
    if (view.players.filter((player) => !player.away).length < FEWEST_TO_PLAY) return { kind: 'stuck' };
    return { kind: 'goesOn' };
  }

  // Under way, the only tower that can already stand at the top belongs to the player whose winning
  // answer is on screen: that game ends when the reveal does, so a change that leaves the tower at
  // the top is nothing new. A tower that the change lifts to the top wins: at once, or for that
  // same player when the reveal ends. The words are the same.
  const changed = view.players.filter((player) => player.id in heights);
  const reached = tallest(
    changed.filter((player) => player.step < top && after(player) >= top),
    after,
  );
  if (!reached) return { kind: 'none' };
  return { kind: 'wins', playerId: reached.id };
}

/** The effect in words, or null when the game simply carries on. */
export function effectText(view: Pick<HostView, 'players'>, effect: Effect): string | null {
  const name = (id: string) => view.players.find((player) => player.id === id)?.name ?? 'That player';
  switch (effect.kind) {
    case 'wins':
      return `${name(effect.playerId)}'s tower reaches the top: the game ends and ${name(effect.playerId)} wins.`;
    case 'newWinner':
      return `${name(effect.playerId)}'s tower is at the top too, so ${name(effect.playerId)} becomes the winner.`;
    case 'goesOn':
      return 'No tower is at the top then, so the game goes on.';
    case 'stuck':
      return 'The game would go on, but too few players are left. End the game instead.';
    case 'none':
      return null;
  }
}

/** "a Hard Science block (3 steps)". */
export function blockWords(block: { category: Category; difficulty: Difficulty; size: number }): string {
  return `${difficultyLabel(block.difficulty)} ${block.category} block (${stepsLabel(block.size)})`;
}

/** What changing the last call would do: the new call, the towers after it, and the words for the panel. */
export interface CallChange {
  to: 'correct' | 'wrong';
  /** What happens to the block the call was about. */
  what: string;
  heights: Heights;
}

/** Null if a player the call was about is no longer in the game. */
export function callChange(view: Pick<HostView, 'players'>, call: LastCall): CallChange | null {
  const player = view.players.find((each) => each.id === call.playerId);
  if (!player) return null;
  const block = blockWords(call);
  const to = call.result === 'correct' ? 'wrong' : 'correct';

  if (call.targetId === null) {
    return to === 'wrong'
      ? { to, what: `Takes the ${block} off ${player.name}'s tower.`, heights: { [player.id]: player.step - call.size } }
      : { to, what: `Adds a ${block} to ${player.name}'s tower.`, heights: { [player.id]: player.step + call.size } };
  }
  const target = view.players.find((each) => each.id === call.targetId);
  if (!target) return null;
  return to === 'wrong'
    ? {
        to,
        what: `Gives the ${block} back to ${target.name}.`,
        heights: { [player.id]: player.step - call.size, [target.id]: target.step + call.size },
      }
    : {
        to,
        what: `Moves the ${block} from ${target.name}'s tower to ${player.name}'s.`,
        heights: { [player.id]: player.step + call.size, [target.id]: target.step - call.size },
      };
}
