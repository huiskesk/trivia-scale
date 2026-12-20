// The TV's panel says what a fix would do before the click (client/src/host/fixes.ts).
// These tests make each change for real and check that the game then does what the panel said.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { blockWords, callChange, effectOf, effectText, type Effect } from '../client/src/host/fixes';
import type { Game, Outcome, Seat } from '../server/game';
import { hostView } from '../server/views';
import type { Category, Difficulty } from '../shared/config';
import { giveTower, spinToCategory, startedGame } from './helpers';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const view = (game: Game) => hostView(game, null);
const hard = (count: number): Array<[Category, Difficulty]> => Array.from({ length: count }, () => ['History', 'hard']);

/** The player who is up spins and picks a difficulty, and the reader makes a call. The reveal stays on screen. */
function answer(game: Game, difficulty: Difficulty, ruling: 'correct' | 'wrong'): void {
  const turn = game.turn!;
  spinToCategory(game);
  expect(game.chooseDifficulty(turn.playerId, difficulty).ok).toBe(true);
  expect(game.rule(turn.readerId, ruling).ok).toBe(true);
  expect(game.phase).toBe('reveal');
}

function endReveal(game: Game): void {
  vi.advanceTimersByTime(game.settings.revealSeconds * 1000);
}

/** A game that `winner` has just won in the usual way, with a tower of 1 + 2 + 3 + 3 + 3 + 3 and one more hard block: 18 steps. */
function wonGame(): { game: Game; winner: Seat; others: Seat[] } {
  const game = startedGame(['Kevin', 'Ann', 'Ben']);
  const [winner, ...others] = game.seats;
  giveTower(game, winner.id, [['Geography', 'easy'], ['Geography', 'medium'], ...hard(4)]);
  answer(game, 'hard', 'correct');
  endReveal(game);
  expect([game.phase, game.winnerId, winner.step]).toEqual(['finished', winner.id, 18]);
  return { game, winner, others };
}

/** Makes the change for real, and checks that the game then does what the panel said it would. */
function expectAsSaid(game: Game, effect: Effect, change: () => Outcome): void {
  const before = [game.phase, game.winnerId];
  const outcome = change();
  if (effect.kind === 'stuck') {
    expect(outcome.ok).toBe(false);
    expect([game.phase, game.winnerId]).toEqual(before);
    return;
  }
  expect(outcome).toEqual({ ok: true });
  switch (effect.kind) {
    case 'none':
      expect([game.phase, game.winnerId]).toEqual(before);
      break;
    case 'wins':
      // A player whose own answer is on screen wins when the reveal ends, like on any other turn.
      if (game.phase === 'reveal') {
        expect(game.turn!.playerId).toBe(effect.playerId);
        endReveal(game);
      }
      expect([game.phase, game.winnerId]).toEqual(['finished', effect.playerId]);
      break;
    case 'newWinner':
      expect(before[1]).not.toBe(effect.playerId);
      expect([game.phase, game.winnerId]).toEqual(['finished', effect.playerId]);
      break;
    case 'goesOn':
      expect([game.phase, game.winnerId]).toEqual(['spin', null]);
      break;
  }
}

describe('what a change to a tower would do to the game', () => {
  it('has nothing to say while every tower stays below the top', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    const [, second] = game.seats;
    giveTower(game, second.id, hard(4)); // 12 of 16 steps
    const effect = effectOf(view(game), { [second.id]: 15 });
    expect(effect).toEqual({ kind: 'none' });
    expect(effectText(view(game), effect)).toBeNull();
    expectAsSaid(game, effect, () => game.addBlock(second.id, 'Science', 'hard'));
    expect(second.step).toBe(15);
  });

  it('has nothing to say in the lobby', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    const [first] = game.seats;
    game.backToLobby();
    expect(effectOf(view(game), { [first.id]: 99 })).toEqual({ kind: 'none' });
  });

  it('says that a tower lifted to the top wins, and the game then ends at once', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    const [first, second] = game.seats;
    giveTower(game, second.id, hard(5)); // one step short
    expect(game.turn!.playerId).toBe(first.id); // in the middle of someone else's turn
    const effect = effectOf(view(game), { [second.id]: 16 });
    expect(effect).toEqual({ kind: 'wins', playerId: second.id });
    expect(effectText(view(game), effect)).toBe(`${second.name}'s tower reaches the top: the game ends and ${second.name} wins.`);
    expectAsSaid(game, effect, () => game.addBlock(second.id, 'Science', 'easy'));
  });

  it('says the same for the player whose answer is on screen, who then wins when the reveal ends', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    const [first] = game.seats;
    giveTower(game, first.id, hard(5));
    answer(game, 'easy', 'wrong');
    const effect = effectOf(view(game), { [first.id]: 16 });
    expect(effect).toEqual({ kind: 'wins', playerId: first.id });
    expectAsSaid(game, effect, () => game.addBlock(first.id, 'Science', 'easy'));
  });

  it('says that another tower lifted to the top during a reveal wins at once', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    const [, second] = game.seats;
    giveTower(game, second.id, hard(5));
    answer(game, 'easy', 'wrong');
    const effect = effectOf(view(game), { [second.id]: 18 });
    expect(effect).toEqual({ kind: 'wins', playerId: second.id });
    expectAsSaid(game, effect, () => game.addBlock(second.id, 'Science', 'hard'));
  });

  it('has nothing new to say about a tower that is at the top already, while its winning answer is on screen', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    const [first] = game.seats;
    const [easy] = giveTower(game, first.id, [['Geography', 'easy'], ['Geography', 'medium'], ...hard(4)]);
    answer(game, 'hard', 'correct');
    expect(first.step).toBe(18);

    // Taking off the easy block leaves the tower at the top: the game still ends with the reveal.
    const effect = effectOf(view(game), { [first.id]: 17 });
    expect(effect).toEqual({ kind: 'none' });
    expectAsSaid(game, effect, () => game.removeBlock(first.id, easy.id));
    endReveal(game);
    expect([game.phase, game.winnerId]).toEqual(['finished', first.id]);
  });

  it('has nothing to say in a finished game while the winner stays at the top', () => {
    const { game, winner, others } = wonGame();
    const easy = winner.blocks[0];
    const offTheWinner = effectOf(view(game), { [winner.id]: 17 });
    expect(offTheWinner).toEqual({ kind: 'none' });
    expectAsSaid(game, offTheWinner, () => game.removeBlock(winner.id, easy.id));

    // Not even when another tower grows past it: the win is not taken away.
    giveTower(game, others[0].id, hard(5));
    const pastTheWinner = effectOf(view(game), { [others[0].id]: 18 });
    expect(pastTheWinner).toEqual({ kind: 'none' });
    expectAsSaid(game, pastTheWinner, () => game.addBlock(others[0].id, 'Science', 'hard'));
    expect(others[0].step).toBeGreaterThan(winner.step);
  });

  it('says the game goes on when a finished game is left with no tower at the top', () => {
    const { game, winner } = wonGame();
    const top = winner.blocks[winner.blocks.length - 2]; // a hard block that is not the one just won
    const effect = effectOf(view(game), { [winner.id]: 15 });
    expect(effect).toEqual({ kind: 'goesOn' });
    expect(effectText(view(game), effect)).toBe('No tower is at the top then, so the game goes on.');
    expectAsSaid(game, effect, () => game.removeBlock(winner.id, top.id));
    expect(winner.step).toBe(15);
  });

  it('names the tallest other tower at the top as the new winner', () => {
    const { game, winner, others } = wonGame();
    const [second, third] = others;
    giveTower(game, second.id, [...hard(5), ['Geography', 'easy']]); // 16
    giveTower(game, third.id, [...hard(5), ['Geography', 'medium']]); // 17
    const effect = effectOf(view(game), { [winner.id]: 15 });
    expect(effect).toEqual({ kind: 'newWinner', playerId: third.id });
    expect(effectText(view(game), effect)).toBe(`${third.name}'s tower is at the top too, so ${third.name} becomes the winner.`);
    expectAsSaid(game, effect, () => game.removeBlock(winner.id, winner.blocks[winner.blocks.length - 2].id));
  });

  it('says so when the game would go on with too few players left, and the game then refuses', () => {
    const { game, winner, others } = wonGame();
    for (const seat of others) expect(game.leave(seat.id).ok).toBe(true);
    const effect = effectOf(view(game), { [winner.id]: 15 });
    expect(effect).toEqual({ kind: 'stuck' });
    expect(effectText(view(game), effect)).toBe('The game would go on, but too few players are left. End the game instead.');
    expectAsSaid(game, effect, () => game.removeBlock(winner.id, winner.blocks[winner.blocks.length - 2].id));
    expect(winner.step).toBe(18); // nothing was taken off

    // A change that keeps the winner at the top is still fine.
    const small = effectOf(view(game), { [winner.id]: 17 });
    expect(small).toEqual({ kind: 'none' });
    expectAsSaid(game, small, () => game.removeBlock(winner.id, winner.blocks[0].id));
  });
});

describe('what changing the last call would do', () => {
  it('names a block by its difficulty, category and size', () => {
    expect(blockWords({ category: 'Science', difficulty: 'hard', size: 3 })).toBe('Hard Science block (3 steps)');
    expect(blockWords({ category: 'Geography', difficulty: 'easy', size: 1 })).toBe('Easy Geography block (1 step)');
  });

  it('takes the block off after a wrong Correct, and adds it after a wrong Not quite', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    const [first] = game.seats;
    answer(game, 'hard', 'correct');
    const block = `Hard ${game.turn!.category} block (3 steps)`;

    const takeOff = callChange(view(game), view(game).lastCall!)!;
    expect(takeOff).toEqual({ to: 'wrong', what: `Takes the ${block} off ${first.name}'s tower.`, heights: { [first.id]: 0 } });
    expect(game.changeLastCall(game.lastCall!.turn, takeOff.to).ok).toBe(true);
    expect(first.step).toBe(takeOff.heights[first.id]);

    const addIt = callChange(view(game), view(game).lastCall!)!;
    expect(addIt).toEqual({ to: 'correct', what: `Adds a ${block} to ${first.name}'s tower.`, heights: { [first.id]: 3 } });
    expect(game.changeLastCall(game.lastCall!.turn, addIt.to).ok).toBe(true);
    expect(first.step).toBe(addIt.heights[first.id]);
  });

  it('moves the block between the two towers of a challenge', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    const [first, second] = game.seats;
    giveTower(game, first.id, [['Geography', 'easy']]);
    const [, stake] = giveTower(game, second.id, [['Geography', 'medium'], ['Sports', 'hard'], ['Geography', 'easy']]);
    expect(game.challenge(first.id, second.id, stake.id).ok).toBe(true);
    expect(game.rule(game.turn!.readerId, 'correct').ok).toBe(true);
    expect([first.step, second.step]).toEqual([4, 3]);

    const giveBack = callChange(view(game), view(game).lastCall!)!;
    expect(giveBack).toEqual({
      to: 'wrong',
      what: `Gives the Hard Sports block (3 steps) back to ${second.name}.`,
      heights: { [first.id]: 1, [second.id]: 6 },
    });
    expect(game.changeLastCall(game.lastCall!.turn, giveBack.to).ok).toBe(true);
    expect({ [first.id]: first.step, [second.id]: second.step }).toEqual(giveBack.heights);

    const move = callChange(view(game), view(game).lastCall!)!;
    expect(move).toEqual({
      to: 'correct',
      what: `Moves the Hard Sports block (3 steps) from ${second.name}'s tower to ${first.name}'s.`,
      heights: { [first.id]: 4, [second.id]: 3 },
    });
    expect(game.changeLastCall(game.lastCall!.turn, move.to).ok).toBe(true);
    expect({ [first.id]: first.step, [second.id]: second.step }).toEqual(move.heights);
  });

  it('warns that a missed Correct would have won the game, and the game then ends', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    const [first, second] = game.seats;
    giveTower(game, first.id, [...hard(4), ['Geography', 'easy']]); // 13: a hard block would win
    answer(game, 'hard', 'wrong');
    endReveal(game);
    expect([game.phase, game.turn!.playerId]).toEqual(['spin', second.id]); // the game has moved on

    const change = callChange(view(game), view(game).lastCall!)!;
    expect(change.heights).toEqual({ [first.id]: 16 });
    const effect = effectOf(view(game), change.heights);
    expect(effect).toEqual({ kind: 'wins', playerId: first.id });
    expectAsSaid(game, effect, () => game.changeLastCall(game.lastCall!.turn, change.to));
  });

  it('says a wrong winning Correct lets the game go on', () => {
    const { game, winner } = wonGame();
    const change = callChange(view(game), view(game).lastCall!)!;
    expect(change.to).toBe('wrong');
    expect(change.heights).toEqual({ [winner.id]: 15 });
    const effect = effectOf(view(game), change.heights);
    expect(effect).toEqual({ kind: 'goesOn' });
    expectAsSaid(game, effect, () => game.changeLastCall(game.lastCall!.turn, change.to));
  });

  it('has nothing to offer when a player of the call is not on the list', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    const [first, second] = game.seats;
    answer(game, 'easy', 'correct');
    const { lastCall, players } = view(game);
    expect(callChange({ players: players.filter((player) => player.id !== first.id) }, lastCall!)).toBeNull();
    expect(callChange({ players }, { ...lastCall!, targetId: 'nobody' })).toBeNull();
    expect(callChange({ players }, { ...lastCall!, targetId: second.id })).not.toBeNull();
  });
});
