import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { noteDelay, OFFLINE_NOTE_SECONDS, SLOW_NOTE_SECONDS, waitingFor, waitKey } from '../client/src/host/waiting';
import { FAMILYS_CHOICE, PLAYERS_CHOICE } from '../shared/config';
import { hostView } from '../server/views';
import { giveTower, newGame, playUntilWedge, spinToCategory, startedGame } from './helpers';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('who the game is waiting for', () => {
  it('waits for the player who is up to spin and to pick a block, and for the reader once the question is dealt', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    const { playerId, readerId } = game.turn!;
    expect(waitingFor(hostView(game, null))).toEqual({ playerId, task: 'spin the wheel', onClock: false });

    expect(game.spin(playerId, 0.5).ok).toBe(true);
    expect(game.phase).toBe('spinning');
    expect(waitingFor(hostView(game, null))).toBeNull(); // the wheel lands by itself

    // The wheel lands. If it is a Choice wedge, the category is settled first.
    vi.advanceTimersByTime(game.turn!.spin!.duration + game.settings.landedSeconds * 1000);
    if (game.phase === 'choose') game.pickCategory(playerId, game.turn!.options[0]);
    if (game.phase === 'vote') for (const voterId of game.turn!.vote!.voterIds) game.vote(voterId, game.turn!.options[0]);
    expect(game.phase).toBe('difficulty');
    expect(waitingFor(hostView(game, null))).toEqual({ playerId, task: 'pick a block', onClock: false });

    game.chooseDifficulty(playerId, 'easy');
    expect(waitingFor(hostView(game, null))).toEqual({ playerId: readerId, task: 'read the question', onClock: true });
    vi.advanceTimersByTime(31_000);
    expect(game.phase).toBe('ruling');
    expect(waitingFor(hostView(game, null))).toEqual({ playerId: readerId, task: 'rule on the answer', onClock: false });

    game.rule(readerId, 'wrong');
    expect(waitingFor(hostView(game, null))).toBeNull(); // the reveal ends by itself
  });

  it('waits for the player on Player\'s Choice, and for nobody during a family vote', () => {
    const choosing = startedGame(['Kevin', 'Ann', 'Ben']);
    playUntilWedge(choosing, PLAYERS_CHOICE);
    expect(waitingFor(hostView(choosing, null))).toEqual({ playerId: choosing.turn!.playerId, task: 'pick a category', onClock: false });

    const voting = startedGame(['Kevin', 'Ann', 'Ben']);
    playUntilWedge(voting, FAMILYS_CHOICE);
    expect(voting.phase).toBe('vote');
    expect(waitingFor(hostView(voting, null))).toBeNull(); // the vote closes by the clock
  });

  it('waits for the reader in a challenge', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    const [first, second] = game.seats;
    const [block] = giveTower(game, second.id, [['Sports', 'hard']]);
    expect(game.challenge(first.id, second.id, block.id).ok).toBe(true);
    expect(waitingFor(hostView(game, null))).toEqual({ playerId: game.turn!.readerId, task: 'read the question', onClock: true });
  });

  it('waits for nobody in the lobby or once the game is over', () => {
    const game = newGame();
    expect(waitingFor(hostView(game, null))).toBeNull();
    const started = startedGame(['Kevin', 'Ann']);
    started.backToLobby();
    expect(waitingFor(hostView(started, null))).toBeNull();
  });
});

describe('when the TV says who it is waiting for', () => {
  it('says so sooner when their phone is gone', () => {
    const spinning = { playerId: 'a', task: 'spin the wheel', onClock: false };
    expect(noteDelay(spinning, false)).toBe(OFFLINE_NOTE_SECONDS);
    expect(noteDelay(spinning, true)).toBe(SLOW_NOTE_SECONDS);
    expect(OFFLINE_NOTE_SECONDS).toBeLessThan(SLOW_NOTE_SECONDS);
  });

  it('leaves a reader alone while the answer clock runs, unless their phone is gone', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    spinToCategory(game);
    game.chooseDifficulty(game.turn!.playerId, 'easy');
    expect(game.phase).toBe('answer');
    const reading = waitingFor(hostView(game, null))!;
    expect(noteDelay(reading, true)).toBeNull(); // the clock ends this step by itself
    expect(noteDelay(reading, false)).toBe(OFFLINE_NOTE_SECONDS); // nobody can read the question

    // Time is up: now the game stands still until the reader rules.
    vi.advanceTimersByTime(game.settings.answerSeconds * 1000 + 100);
    expect(game.phase).toBe('ruling');
    expect(noteDelay(waitingFor(hostView(game, null))!, true)).toBe(SLOW_NOTE_SECONDS);
  });

  it('starts counting again when the step, the person or their phone changes', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    const { playerId } = game.turn!;
    const atSpin = waitKey(hostView(game, null));
    expect(atSpin).not.toBeNull();
    expect(waitKey(hostView(game, null))).toBe(atSpin); // nothing changed: the same wait

    game.setConnected(playerId, false);
    const phoneGone = waitKey(hostView(game, null));
    expect(phoneGone).not.toBe(atSpin);
    game.setConnected(playerId, true);
    expect(waitKey(hostView(game, null))).toBe(atSpin);

    spinToCategory(game);
    const atBlock = waitKey(hostView(game, null));
    expect(atBlock).not.toBe(atSpin);

    // Taken out: the next player is up, and that is a new wait.
    game.remove(playerId);
    const next = waitKey(hostView(game, null));
    expect(next).not.toBeNull();
    expect([atSpin, phoneGone, atBlock]).not.toContain(next);
  });

  it('has nothing to say while a clock is moving the game on', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    game.spin(game.turn!.playerId, 0.5);
    expect(game.phase).toBe('spinning');
    expect(waitKey(hostView(game, null))).toBeNull();
  });
});
