import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clockTicks, cuesFor } from '../client/src/host/soundCues';
import type { Game } from '../server/game';
import { hostView } from '../server/views';
import type { HostView } from '../shared/types';
import { giveTower, newGame, spinToCategory, startedGame } from './helpers';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

/** The TV's view of the game, copied the way it would arrive over the network. */
function tvView(game: Game): HostView {
  return JSON.parse(JSON.stringify(hostView(game, null))) as HostView;
}

/** Watches a game the way the TV does: each call gives the sounds for whatever changed since the call before. */
function listenTo(game: Game) {
  let before = tvView(game);
  return () => {
    const after = tvView(game);
    const cues = cuesFor(before, after);
    before = after;
    return cues;
  };
}

/** A three-player game: who is up, who would normally read for them, and the third player. */
function threePlayers() {
  const game = startedGame(['Kevin', 'Ann', 'Ben']);
  const up = game.seatById(game.turn!.playerId)!;
  const reader = game.seatById(game.turn!.readerId)!;
  const third = game.seats.find((seat) => seat !== up && seat !== reader)!;
  return { game, up, reader, third };
}

/** Runs the answer clock out. */
function runOutTheClock(game: Game): void {
  vi.advanceTimersByTime(game.settings.answerSeconds * 1000);
  expect(game.phase).toBe('ruling');
}

describe('the sounds the TV plays', () => {
  it('plays a harp note when someone joins in the lobby, and nothing when the game starts', () => {
    const game = newGame();
    const sounds = listenTo(game);
    expect(sounds()).toEqual([]);

    const kevin = game.join('Kevin');
    expect(sounds()).toEqual([{ sound: 'playerJoins' }]);
    // Their phone connecting, or their name being picked again, is not a new player.
    if (kevin.ok) game.setConnected(kevin.seat.id, true);
    game.join('kevin');
    expect(sounds()).toEqual([]);

    // Two who join in the same moment get one note between them.
    game.join('Ann');
    game.join('Ben');
    expect(sounds()).toEqual([{ sound: 'playerJoins' }]);

    expect(game.start().ok).toBe(true);
    expect(sounds()).toEqual([]);
  });

  it('plays nothing when the wheel is spun or lands, the gong when time runs out, and the right-answer sound', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    const sounds = listenTo(game);
    const turn = game.turn!;

    // The wheel's clicks follow the picture, so they are not in this list. Landing has no sound of its own.
    expect(game.spin(turn.playerId, 0.5).ok).toBe(true);
    expect(sounds()).toEqual([]);
    vi.advanceTimersByTime(turn.spin!.duration + game.settings.landedSeconds * 1000);
    expect(sounds()).toEqual([]);
    if (game.phase === 'choose') game.pickCategory(turn.playerId, turn.options[0]);
    if (game.phase === 'vote') for (const voterId of turn.vote!.voterIds) game.vote(voterId, turn.options[0]);
    expect(game.phase).toBe('difficulty');
    expect(sounds()).toEqual([]);
    game.chooseDifficulty(turn.playerId, 'easy');
    expect(game.phase).toBe('answer');
    expect(sounds()).toEqual([]);

    runOutTheClock(game);
    expect(sounds()).toEqual([{ sound: 'timeUp' }]);
    // More news in the same phase (a phone reconnecting, say) doesn't ring it again.
    expect(sounds()).toEqual([]);

    game.rule(turn.readerId, 'correct');
    expect(sounds()).toEqual([{ sound: 'rightAnswer' }]);

    vi.advanceTimersByTime(game.settings.revealSeconds * 1000);
    expect(game.phase).toBe('spin');
    expect(sounds()).toEqual([]);
  });

  it('plays the wrong-answer sound, and no gong when the reader rules before time runs out', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    const turn = game.turn!;
    spinToCategory(game);
    game.chooseDifficulty(turn.playerId, 'hard');
    const sounds = listenTo(game);
    game.rule(turn.readerId, 'wrong');
    expect(sounds()).toEqual([{ sound: 'wrongAnswer' }]);
  });

  it('plays nothing when the reader skips a question, and the gong again if the new clock runs out too', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    const turn = game.turn!;
    spinToCategory(game);
    game.chooseDifficulty(turn.playerId, 'medium');
    const sounds = listenTo(game);

    game.rule(turn.readerId, 'skip');
    expect(game.phase).toBe('answer');
    expect(sounds()).toEqual([]);

    runOutTheClock(game);
    expect(sounds()).toEqual([{ sound: 'timeUp' }]);
    game.rule(turn.readerId, 'skip');
    expect(game.phase).toBe('answer');
    expect(sounds()).toEqual([]);

    runOutTheClock(game);
    expect(sounds()).toEqual([{ sound: 'timeUp' }]);
  });

  it('opens a challenge with its fanfare once, and follows a won block with the sound of it flying across', () => {
    const { game, up, reader } = threePlayers();
    const [sports] = giveTower(game, reader.id, [
      ['Sports', 'hard'],
      ['History', 'easy'],
    ]);
    const sounds = listenTo(game);

    expect(game.challenge(up.id, reader.id, sports.id).ok).toBe(true);
    expect(sounds()).toEqual([{ sound: 'challenge' }]);
    const readerId = game.turn!.readerId;

    // A skipped question deals another one in the same challenge: no second fanfare, before or after time runs out.
    game.rule(readerId, 'skip');
    expect(sounds()).toEqual([]);
    runOutTheClock(game);
    expect(sounds()).toEqual([{ sound: 'timeUp' }]);
    game.rule(readerId, 'skip');
    expect(game.phase).toBe('answer');
    expect(sounds()).toEqual([]);

    game.rule(readerId, 'correct');
    expect(sounds()).toEqual([{ sound: 'rightAnswer' }, { sound: 'blockFlies', delay: 500 }]);
  });

  it('follows a lost challenge with the sound of the block being kept', () => {
    const { game, up, reader } = threePlayers();
    const [sports] = giveTower(game, reader.id, [['Sports', 'hard']]);
    game.challenge(up.id, reader.id, sports.id);
    const sounds = listenTo(game);
    game.rule(game.turn!.readerId, 'wrong');
    expect(sounds()).toEqual([{ sound: 'wrongAnswer' }, { sound: 'blockKept', delay: 450 }]);
  });

  it('applauds the winner when the game is over, and is quiet when everyone goes back to the lobby', () => {
    const { game, up } = threePlayers();
    // One step short of the top.
    giveTower(game, up.id, [
      ['History', 'hard'],
      ['Science', 'hard'],
      ['Sports', 'hard'],
      ['Geography', 'hard'],
      ['Literature', 'hard'],
    ]);
    spinToCategory(game);
    game.chooseDifficulty(up.id, 'easy');
    const sounds = listenTo(game);

    game.rule(game.turn!.readerId, 'correct');
    expect(sounds()).toEqual([{ sound: 'rightAnswer' }]);
    vi.advanceTimersByTime(game.settings.revealSeconds * 1000);
    expect(game.phase).toBe('finished');
    expect(sounds()).toEqual([{ sound: 'winner' }]);
    expect(sounds()).toEqual([]);

    game.backToLobby();
    expect(sounds()).toEqual([]);
  });

  it('is quiet when a game is ended early', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    const turn = game.turn!;
    spinToCategory(game);
    game.chooseDifficulty(turn.playerId, 'easy');
    const sounds = listenTo(game);
    game.backToLobby();
    expect(game.phase).toBe('lobby');
    expect(sounds()).toEqual([]);
  });

  it('plays no second sound when a call is changed at the TV, and applauds when a fix ends the game', () => {
    const { game, up, third } = threePlayers();
    spinToCategory(game);
    game.chooseDifficulty(up.id, 'easy');
    const sounds = listenTo(game);
    game.rule(game.turn!.readerId, 'correct');
    expect(sounds()).toEqual([{ sound: 'rightAnswer' }]);

    // The reader meant Not quite. The answer is still on screen: its sound has played, and no other follows.
    expect(game.changeLastCall(game.lastCall!.turn, 'wrong').ok).toBe(true);
    expect(game.phase).toBe('reveal');
    expect(sounds()).toEqual([]);
    vi.advanceTimersByTime(game.settings.revealSeconds * 1000);
    expect(game.phase).toBe('spin');
    expect(sounds()).toEqual([]);

    // Changed back after the game has moved on: the tower changes quietly.
    expect(game.changeLastCall(game.lastCall!.turn, 'correct').ok).toBe(true);
    expect(sounds()).toEqual([]);

    // A block added at the TV lifts a tower to the top: the game ends, with applause.
    giveTower(game, third.id, [
      ['History', 'hard'],
      ['Science', 'hard'],
      ['Sports', 'hard'],
      ['Geography', 'hard'],
      ['Literature', 'hard'],
    ]);
    expect(game.addBlock(third.id, 'Science', 'easy').ok).toBe(true);
    expect(game.phase).toBe('finished');
    expect(sounds()).toEqual([{ sound: 'winner' }]);

    // Taken off again, the game goes on without a sound.
    expect(game.removeBlock(third.id, third.blocks[third.blocks.length - 1].id).ok).toBe(true);
    expect(game.phase).toBe('spin');
    expect(sounds()).toEqual([]);
  });

  it('plays nothing for the first view after the TV page loads, whatever is happening', () => {
    const { game, up, reader } = threePlayers();
    const [sports] = giveTower(game, reader.id, [['Sports', 'hard']]);
    expect(cuesFor(null, tvView(game))).toEqual([]);
    game.challenge(up.id, reader.id, sports.id);
    expect(cuesFor(null, tvView(game))).toEqual([]);
    runOutTheClock(game);
    expect(cuesFor(null, tvView(game))).toEqual([]);
    game.rule(game.turn!.readerId, 'correct');
    expect(cuesFor(null, tvView(game))).toEqual([]);
  });
});

describe("the answer clock's ticks", () => {
  it('fall as each of the last five seconds begins, a second apart', () => {
    expect(clockTicks(100_000)).toEqual([95_000, 96_000, 97_000, 98_000, 99_000]);
  });

  it('fall when the number on the clock changes', () => {
    // The clock shows the seconds left, rounded up (see Clock in ui.tsx).
    const deadline = 100_000;
    const shown = (time: number) => Math.ceil((deadline - time) / 1000);
    clockTicks(deadline).forEach((tick, index) => {
      expect(shown(tick - 1)).toBe(6 - index);
      expect(shown(tick)).toBe(5 - index);
    });
  });
});
