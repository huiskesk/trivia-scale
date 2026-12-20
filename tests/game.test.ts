import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CATEGORIES, DIFFICULTIES, FAMILYS_CHOICE, GAME_LENGTHS, PLAYERS_CHOICE, WHEEL, type Category } from '../shared/config';
import type { Game, Seat } from '../server/game';
import { QuestionHistory } from '../server/history';
import {
  giveTower,
  heardEarlier,
  newGame,
  playTurn,
  playUntilWedge,
  questions,
  questionsIn,
  spinToCategory,
  spinWheel,
  startedGame,
} from './helpers';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('the lobby', () => {
  it('seats players, finds the same seat for the same name, and refuses blank names', () => {
    const game = newGame();
    const first = game.join('Kevin');
    expect(first.ok && !first.existing).toBe(true);
    const again = game.join('  kevin ');
    expect(again.ok && again.existing).toBe(true);
    expect(game.join('   ')).toEqual({ ok: false, reason: 'bad-name' });
    expect(game.seats).toHaveLength(1);
  });

  it('offers the family list and everyone seated as names to tap, using the family list spelling', () => {
    const game = newGame();
    const ann = game.join('ann');
    expect(ann.ok && ann.seat.name).toBe('Ann');
    game.join('Grandpa Joe');
    expect(game.nameChoices().map((choice) => choice.name)).toEqual(['Kevin', 'Ann', 'Ben', 'Grandpa Joe']);
    // A typed name that leaves the lobby is not offered again.
    const joe = game.seatByName('Grandpa Joe')!;
    game.leave(joe.id);
    expect(game.nameChoices().map((choice) => choice.name)).toEqual(['Kevin', 'Ann', 'Ben']);
  });

  it('needs two players to start and has room for six', () => {
    const game = newGame();
    game.join('Kevin');
    expect(game.start().ok).toBe(false);
    for (const name of ['B', 'C', 'D', 'E', 'F']) game.join(name);
    expect(game.join('G')).toEqual({ ok: false, reason: 'full' });
    expect(game.start().ok).toBe(true);
  });

  it('lets nobody new join a game in progress, but still finds existing seats by name', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    expect(game.join('Zed')).toEqual({ ok: false, reason: 'closed' });
    const back = game.join('Ann');
    expect(back.ok && back.existing).toBe(true);
    expect(game.nameChoices().map((choice) => choice.name).sort()).toEqual(['Ann', 'Ben', 'Kevin']);
  });

  it('gives up a seat in the lobby when the player leaves', () => {
    const game = newGame();
    const kevin = game.join('Kevin');
    game.join('Ann');
    game.join('Ben');
    if (!kevin.ok) throw new Error('join failed');
    expect(game.leave(kevin.seat.id).ok).toBe(true);
    expect(game.seats.map((seat) => seat.name)).toEqual(['Ann', 'Ben']);
  });

  it('gives up a lobby seat whose phone has been gone for two minutes', () => {
    const game = newGame();
    const kevin = game.join('Kevin');
    const ann = game.join('Ann');
    if (!kevin.ok || !ann.ok) throw new Error('join failed');
    game.setConnected(kevin.seat.id, true);
    game.setConnected(ann.seat.id, true);

    game.setConnected(kevin.seat.id, false);
    game.setConnected(ann.seat.id, false);
    vi.advanceTimersByTime(60_000);
    game.setConnected(ann.seat.id, true); // Ann's phone comes back in time
    vi.advanceTimersByTime(60_000);
    expect(game.seats.map((seat) => seat.name)).toEqual(['Ann']);
  });
});

describe('the wheel', () => {
  it('has 12 wedges: the 10 categories plus Player\'s Choice and Family\'s Choice', () => {
    expect(WHEEL).toHaveLength(12);
    expect(new Set(WHEEL).size).toBe(12);
    for (const category of CATEGORIES) expect(WHEEL).toContain(category);
    expect(WHEEL).toContain(PLAYERS_CHOICE);
    expect(WHEEL).toContain(FAMILYS_CHOICE);
  });

  it('starts each turn with a spin, and only the player who is up can spin', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    const { playerId, readerId } = game.turn!;
    expect(game.phase).toBe('spin');
    expect(game.turn!.category).toBeNull();
    expect(game.chooseDifficulty(playerId, 'easy').ok).toBe(false);
    expect(game.spin(readerId, 0.5).ok).toBe(false);
    expect(game.spin(playerId, 0.5).ok).toBe(true);
    expect(game.phase).toBe('spinning');
    expect(game.spin(playerId, 0.5).ok).toBe(false);
  });

  it('spins longer and further after a harder flick, and the other way after a backward one', () => {
    const spinFor = (strength: unknown) => {
      const game = startedGame(['Kevin', 'Ann']);
      game.spin(game.turn!.playerId, strength);
      return game.turn!.spin!;
    };
    expect(spinFor(0)).toMatchObject({ duration: 4000, turns: 3, direction: 1 });
    expect(spinFor(1)).toMatchObject({ duration: 6400, turns: 6, direction: 1 });
    expect(spinFor(-0.5)).toMatchObject({ duration: 5200, direction: -1 });
    expect(spinFor(9)).toMatchObject({ duration: 6400 }); // too hard is the hardest
    expect(spinFor('fast')).toMatchObject({ duration: 5200 }); // nonsense is a medium flick
    const spin = spinFor(0.5);
    expect(spin.offset).toBeGreaterThanOrEqual(0.2);
    expect(spin.offset).toBeLessThanOrEqual(0.8);
    expect(spin.startedAt).toBe(Date.now());
  });

  it('lands when the spin ends, after showing the wedge for a moment', () => {
    const game = startedGame(['Kevin', 'Ann']);
    game.spin(game.turn!.playerId, 0);
    const spin = game.turn!.spin!;
    vi.advanceTimersByTime(spin.duration + 1999);
    expect(game.phase).toBe('spinning');
    expect(game.turn!.wedge).toBeNull();
    vi.advanceTimersByTime(1);
    expect(game.turn!.wedge).toBe(WHEEL[spin.wedge]);
    expect(['difficulty', 'choose', 'vote']).toContain(game.phase);
  });

  it('never gives a player the same category twice in a row, and lands on every wedge', () => {
    const game = startedGame(['Kevin', 'Ann'], 7);
    const previous = new Map<string, Category>();
    const landed = new Set<string>();
    for (let i = 0; i < 120; i++) {
      const { playerId } = game.turn!;
      const category = spinToCategory(game);
      landed.add(game.turn!.wedge!);
      expect(category).not.toBe(previous.get(playerId));
      game.chooseDifficulty(playerId, 'easy');
      // The category of the question asked: another one if the wheel's category ran out of questions.
      previous.set(playerId, game.turn!.category!);
      game.rule(game.turn!.readerId, 'wrong');
      vi.advanceTimersByTime(7_000);
    }
    expect(landed.size).toBe(12);
  });

  it("Player's Choice: the player who is up picks any category but their previous one", () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben'], 2);
    playUntilWedge(game, PLAYERS_CHOICE);
    const { playerId, readerId, options } = game.turn!;
    const last = game.seatById(playerId)!.lastCategory;
    expect(game.phase).toBe('choose');
    expect(options).toHaveLength(last ? 9 : 10);
    if (last) {
      expect(options).not.toContain(last);
      expect(game.pickCategory(playerId, last).ok).toBe(false);
    }
    expect(game.pickCategory(readerId, options[0]).ok).toBe(false);
    expect(game.pickCategory(playerId, options[3]).ok).toBe(true);
    expect(game.phase).toBe('difficulty');
    expect(game.turn!.category).toBe(options[3]);
  });

  it("Family's Choice: everyone else votes, and the vote closes once they all have", () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben', 'Cy'], 3);
    playUntilWedge(game, FAMILYS_CHOICE);
    const { playerId, options, vote } = game.turn!;
    expect(game.phase).toBe('vote');
    expect(vote!.voterIds).toHaveLength(3);
    expect(vote!.voterIds).not.toContain(playerId);
    expect(vote!.deadline).toBe(Date.now() + 15_000);

    const [first, second, third] = vote!.voterIds;
    expect(game.vote(playerId, options[0]).ok).toBe(false);
    expect(game.vote(first, options[0]).ok).toBe(true);
    expect(game.vote(first, options[1]).ok).toBe(true); // changed their mind
    expect(game.vote(second, options[1]).ok).toBe(true);
    expect(game.phase).toBe('vote');
    expect(game.vote(third, options[2]).ok).toBe(true);
    expect(game.phase).toBe('difficulty');
    expect(game.turn!.category).toBe(options[1]);
    expect(game.turn!.vote).toMatchObject({ tally: { [options[1]]: 2, [options[2]]: 1 }, random: false, deadline: null });
  });

  it("Family's Choice: a tie is broken at random, and the vote closes after 15 seconds", () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben', 'Cy'], 3);
    playUntilWedge(game, FAMILYS_CHOICE);
    const { options, vote } = game.turn!;
    const [first, second] = vote!.voterIds;
    game.vote(first, options[0]);
    game.vote(second, options[1]);
    vi.advanceTimersByTime(14_999);
    expect(game.phase).toBe('vote');
    vi.advanceTimersByTime(1);
    expect(game.phase).toBe('difficulty');
    expect([options[0], options[1]]).toContain(game.turn!.category);
    expect(game.turn!.vote!.random).toBe(true);
  });

  it("Family's Choice: nobody voting means a random category, and a dropped phone isn't waited for", () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben'], 3);
    playUntilWedge(game, FAMILYS_CHOICE);
    const { options, vote } = game.turn!;
    const [first, second] = vote!.voterIds;
    game.vote(first, options[4]);
    game.setConnected(second, false);
    expect(game.phase).toBe('difficulty');
    expect(game.turn!.category).toBe(options[4]);

    game.chooseDifficulty(game.turn!.playerId, 'easy');
    game.rule(game.turn!.readerId, 'wrong');
    vi.advanceTimersByTime(7_000);
    game.setConnected(second, true);
    playUntilWedge(game, FAMILYS_CHOICE);
    vi.advanceTimersByTime(15_000);
    expect(game.phase).toBe('difficulty');
    expect(game.turn!.options).toContain(game.turn!.category);
    expect(game.turn!.vote!.random).toBe(true);
  });
});

describe('a turn', () => {
  it('starts everyone at the bottom, and the reader is the player who goes just before', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    expect(game.seats.every((seat) => seat.step === 0)).toBe(true);
    const [first, , last] = game.seats;
    expect(game.turn!.playerId).toBe(first.id);
    expect(game.turn!.readerId).toBe(last.id);
  });

  it('sets a random turn order', () => {
    const orders = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) {
      orders.add(startedGame(['Kevin', 'Ann', 'Ben'], seed).seats.map((seat) => seat.name).join(','));
    }
    expect(orders.size).toBeGreaterThan(1);
  });

  it('lets only the player who is up pick the difficulty, then deals a matching question', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    const category = spinToCategory(game);
    const { playerId, readerId } = game.turn!;
    expect(game.chooseDifficulty(readerId, 'hard').ok).toBe(false);
    expect(game.chooseDifficulty(playerId, 'hard').ok).toBe(true);
    expect(game.phase).toBe('answer');
    expect(game.turn!.question).toMatchObject({ category, difficulty: 'hard' });
    expect(game.turn!.deadline).toBe(Date.now() + 30_000);
  });

  it('moves the player up 1, 2 or 3 steps for a correct easy, medium or hard answer', () => {
    for (const [difficulty, steps] of [['easy', 1], ['medium', 2], ['hard', 3]] as const) {
      const game = startedGame(['Kevin', 'Ann']);
      const player = game.seatById(game.turn!.playerId)!;
      spinToCategory(game);
      game.chooseDifficulty(player.id, difficulty);
      expect(game.rule(game.turn!.readerId, 'correct').ok).toBe(true);
      expect(game.phase).toBe('reveal');
      expect(player.step).toBe(steps);
      expect(game.turn).toMatchObject({ result: 'correct', fromStep: 0, toStep: steps });
    }
  });

  it('leaves the player where they are for a wrong answer', () => {
    const game = startedGame(['Kevin', 'Ann']);
    const player = game.seatById(game.turn!.playerId)!;
    playTurn(game, 'hard', 'correct');
    playTurn(game, 'easy', 'wrong');
    expect(game.turn!.playerId).toBe(player.id);
    spinToCategory(game);
    game.chooseDifficulty(player.id, 'hard');
    game.rule(game.turn!.readerId, 'wrong');
    expect(player.step).toBe(3);
    expect(game.turn).toMatchObject({ result: 'wrong', fromStep: 3, toStep: 3 });
  });

  it('lets only the reader rule', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    const { playerId, readerId } = game.turn!;
    spinToCategory(game);
    game.chooseDifficulty(playerId, 'easy');
    const bystander = game.seats.find((seat) => seat.id !== playerId && seat.id !== readerId)!;
    expect(game.rule(playerId, 'correct').ok).toBe(false);
    expect(game.rule(bystander.id, 'correct').ok).toBe(false);
    expect(game.rule(readerId, 'correct').ok).toBe(true);
  });

  it('deals another question of the same difficulty when the reader skips, and restarts the clock', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    const { playerId, readerId } = game.turn!;
    spinToCategory(game);
    game.chooseDifficulty(playerId, 'medium');
    const first = game.turn!.question!;
    vi.advanceTimersByTime(10_000);
    expect(game.rule(readerId, 'skip').ok).toBe(true);
    const second = game.turn!.question!;
    expect(second.id).not.toBe(first.id);
    expect(second.difficulty).toBe('medium');
    expect(game.phase).toBe('answer');
    expect(game.turn!.deadline).toBe(Date.now() + 30_000);
  });

  it('waits for the ruling when the answer clock runs out', () => {
    const game = startedGame(['Kevin', 'Ann']);
    const { playerId, readerId } = game.turn!;
    spinToCategory(game);
    game.chooseDifficulty(playerId, 'easy');
    vi.advanceTimersByTime(29_000);
    expect(game.phase).toBe('answer');
    vi.advanceTimersByTime(1_000);
    expect(game.phase).toBe('ruling');
    expect(game.rule(readerId, 'wrong').ok).toBe(true);
    expect(game.phase).toBe('reveal');
  });

  it('passes the turn after the reveal, right or wrong, and the previous player reads', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    const [a, b, c] = game.seats;
    playTurn(game, 'easy', 'wrong');
    expect(game.phase).toBe('spin');
    expect(game.turn).toMatchObject({ number: 2, playerId: b.id, readerId: a.id });
    playTurn(game, 'easy', 'correct');
    expect(game.turn).toMatchObject({ number: 3, playerId: c.id, readerId: b.id });
    playTurn(game, 'easy', 'correct');
    expect(game.turn).toMatchObject({ number: 4, playerId: a.id, readerId: c.id });
  });

  it('asks every question once before repeating any', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben'], 3);
    const asked = new Set<string>();
    for (let i = 0; i < questions.length; i++) {
      const turn = game.turn!;
      spinToCategory(game);
      game.chooseDifficulty(turn.playerId, DIFFICULTIES[i % 3]);
      asked.add(game.turn!.question!.id);
      game.rule(turn.readerId, 'wrong');
      vi.advanceTimersByTime(7_000);
    }
    expect(asked.size).toBe(questions.length);
  });
});

describe('leaving a game', () => {
  it('skips the turns of a player who left and keeps them from reading, until they rejoin with their step', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben', 'Cy']);
    const [a, b, c, d] = game.seats;
    playTurn(game, 'hard', 'correct'); // a: 3
    expect(game.turn!.playerId).toBe(b.id);
    playTurn(game, 'hard', 'correct'); // b: 3

    expect(game.leave(b.id).ok).toBe(true); // c is up, and b would have read
    expect(b.away).toBe(true);
    expect(game.turn).toMatchObject({ playerId: c.id, readerId: a.id });
    playTurn(game, 'easy', 'wrong');
    playTurn(game, 'easy', 'wrong'); // d
    expect(game.turn).toMatchObject({ playerId: a.id, readerId: d.id });
    playTurn(game, 'easy', 'wrong');
    expect(game.turn).toMatchObject({ playerId: c.id, readerId: a.id }); // b is skipped

    expect(game.rejoin(b.id).ok).toBe(true);
    expect(b.away).toBe(false);
    expect(b.step).toBe(3);
    playTurn(game, 'easy', 'wrong'); // c
    playTurn(game, 'easy', 'wrong'); // d
    playTurn(game, 'easy', 'wrong'); // a
    expect(game.turn).toMatchObject({ playerId: b.id, readerId: a.id });
  });

  it('moves on to the next player when the player who is up leaves', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    const [a, b, c] = game.seats;
    spinWheel(game);
    game.leave(a.id);
    expect(game.phase).toBe('spin');
    expect(game.turn).toMatchObject({ number: 2, playerId: b.id, readerId: c.id });
    vi.advanceTimersByTime(60_000); // no timer is left over from the turn that ended
    expect(game.turn!.number).toBe(2);
  });

  it('hands the question to a new reader, with a fresh clock, when the reader leaves', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    const [a, b, c] = game.seats;
    spinToCategory(game);
    game.chooseDifficulty(a.id, 'medium');
    vi.advanceTimersByTime(31_000);
    expect(game.phase).toBe('ruling');
    game.leave(c.id);
    expect(game.turn!.readerId).toBe(b.id);
    expect(game.phase).toBe('answer');
    expect(game.turn!.deadline).toBe(Date.now() + 30_000);
    expect(game.rule(b.id, 'correct').ok).toBe(true);
  });

  it('goes back to the lobby when fewer than two players are left, and those who left give up their seats', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    const [a, b, c] = game.seats;
    game.leave(b.id);
    expect(game.phase).toBe('spin');
    game.leave(c.id);
    expect(game.phase).toBe('lobby');
    expect(game.seats).toEqual([a]);
  });

  it('puts a player back in when they pick their name again', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    const ann = game.seatByName('Ann')!;
    game.leave(ann.id);
    expect(ann.away).toBe(true);
    const back = game.join('ann');
    expect(back.ok && back.existing).toBe(true);
    expect(ann.away).toBe(false);
  });
});

describe('taking a player out at the TV', () => {
  it('gives up the seat in the lobby', () => {
    const game = newGame();
    for (const name of ['Kevin', 'Ann', 'Ben']) game.join(name);
    const ann = game.seatByName('Ann')!;
    expect(game.remove(ann.id).ok).toBe(true);
    expect(game.seats.map((seat) => seat.name)).toEqual(['Kevin', 'Ben']);
    expect(game.remove(ann.id).ok).toBe(false); // there is nobody left to remove under that id
  });

  it('moves on to the next player when the player who is up is taken out, and they keep their tower', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    const [a, b, c] = game.seats;
    playTurn(game, 'hard', 'correct'); // a: 3
    playTurn(game, 'easy', 'wrong'); // b
    playTurn(game, 'easy', 'wrong'); // c
    expect(game.turn).toMatchObject({ number: 4, playerId: a.id });

    expect(game.remove(a.id).ok).toBe(true);
    expect(a).toMatchObject({ away: true, removed: true, step: 3 });
    expect(game.phase).toBe('spin');
    expect(game.turn).toMatchObject({ number: 5, playerId: b.id, readerId: c.id });
    playTurn(game, 'easy', 'wrong'); // b
    playTurn(game, 'easy', 'wrong'); // c
    expect(game.turn).toMatchObject({ playerId: b.id, readerId: c.id }); // a is skipped, and doesn't read
    expect(game.remove(a.id).ok).toBe(true); // taking them out again changes nothing
    expect(game.turn!.playerId).toBe(b.id);
  });

  it('hands the question to a new reader when the reader is taken out', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    const [a, b, c] = game.seats;
    spinToCategory(game);
    game.chooseDifficulty(a.id, 'medium');
    expect(game.turn!.readerId).toBe(c.id);
    game.remove(c.id);
    expect(game.turn!.readerId).toBe(b.id);
    expect(game.phase).toBe('answer');
    expect(game.turn!.deadline).toBe(Date.now() + 30_000);
    expect(game.rule(b.id, 'correct').ok).toBe(true);
  });

  it('lets the player come back, and then no longer says they were taken out', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    const ann = game.seatByName('Ann')!;
    game.remove(ann.id);
    expect(ann).toMatchObject({ away: true, removed: true });
    expect(game.rejoin(ann.id).ok).toBe(true);
    expect(ann).toMatchObject({ away: false, removed: false });

    // Leaving by yourself is not the same as being taken out.
    game.leave(ann.id);
    expect(ann).toMatchObject({ away: true, removed: false });
    // Picking their name on a phone also brings them back.
    game.remove(game.seatByName('Ben')!.id);
    const back = game.join('ben');
    expect(back.ok && back.seat).toMatchObject({ away: false, removed: false });
  });

  it('ends the game when too few players are left, and the player taken out gives up their seat', () => {
    const game = startedGame(['Kevin', 'Ann']);
    const [a, b] = game.seats;
    game.remove(b.id);
    expect(game.phase).toBe('lobby');
    expect(game.seats).toEqual([a]);
  });

  it('counts a player taken out as not having heard the questions asked without them', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    const [a, b] = game.seats;
    game.remove(b.id);
    playTurn(game, 'easy', 'wrong');
    const asked = game.history.entries.at(-1)!;
    expect(asked.heardBy).toContain(a.name);
    expect(asked.heardBy).not.toContain(b.name);
  });
});

describe('the end of a game', () => {
  it('ends when a tower reaches the top, and lets the last block stick out above it', () => {
    const game = startedGame(['Kevin', 'Ann']);
    const leader = game.seatById(game.turn!.playerId)!;
    for (let i = 0; i < 5; i++) {
      playTurn(game, 'hard', 'correct'); // the leader's tower grows 3 steps a turn
      playTurn(game, 'easy', 'wrong');
    }
    expect(leader.step).toBe(15);
    const turn = game.turn!;
    spinToCategory(game);
    game.chooseDifficulty(turn.playerId, 'hard');
    game.rule(turn.readerId, 'correct'); // 15 + 3: the tower reaches 18, past the top at 16
    expect(leader.step).toBe(18);
    expect(leader.blocks).toHaveLength(6);
    expect(game.turn!.toStep).toBe(18);
    expect(game.phase).toBe('reveal');
    vi.advanceTimersByTime(7_000);
    expect(game.phase).toBe('finished');
    expect(game.winnerId).toBe(leader.id);
    expect(game.spin(leader.id, 0.5).ok).toBe(false);
  });

  it('goes back to the lobby with the same players, ready for a new game', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    playTurn(game, 'hard', 'correct');
    game.backToLobby();
    expect(game.phase).toBe('lobby');
    expect(game.turn).toBeNull();
    expect(game.seats).toHaveLength(3);
    expect(game.seats.every((seat) => seat.step === 0 && seat.blocks.length === 0)).toBe(true);
    expect(game.seats.every((seat) => seat.challengesLeft === 1)).toBe(true);
    vi.advanceTimersByTime(60_000); // no timer left running from the old game
    expect(game.phase).toBe('lobby');
    expect(game.start().ok).toBe(true);
  });

  it('gives up, at once, the seat of a phone that was gone for two minutes when the game ended', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben', 'Cy']);
    const [kevin, ann, ben, cy] = ['Kevin', 'Ann', 'Ben', 'Cy'].map((name) => game.seatByName(name)!);
    game.setConnected(ann.id, false); // Ann's phone has been gone a long time: a game left over from another day
    vi.advanceTimersByTime(90_000);
    game.setConnected(ben.id, false); // Ben's phone dropped half a minute before the game ended
    game.setConnected(cy.id, false); // and so did Cy's
    vi.advanceTimersByTime(30_000);

    game.backToLobby();
    expect(game.seats.map((seat) => seat.name).sort()).toEqual(['Ben', 'Cy', 'Kevin']);

    // Ben and Cy get what is left of their two minutes, not two new ones.
    vi.advanceTimersByTime(60_000);
    game.setConnected(cy.id, true); // Cy's phone comes back in time
    vi.advanceTimersByTime(30_000);
    expect(game.seats.map((seat) => seat.name).sort()).toEqual(['Cy', 'Kevin']);
    expect(kevin.connected && cy.connected).toBe(true);
  });

  it('keeps the seat of a phone that drops and comes back during a game', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    const ann = game.seatByName('Ann')!;
    game.setConnected(ann.id, false);
    vi.advanceTimersByTime(300_000); // gone for five minutes, in the middle of a game
    expect(game.seats).toHaveLength(3);
    game.setConnected(ann.id, true);
    vi.advanceTimersByTime(300_000);
    game.backToLobby();
    expect(game.seats).toHaveLength(3); // the time it was gone earlier no longer counts
  });
});

describe('towers', () => {
  it('adds a block for each right answer, in the category asked, bigger for harder questions', () => {
    const game = startedGame(['Kevin', 'Ann']);
    const player = game.seatById(game.turn!.playerId)!;
    const other = game.seats.find((seat) => seat !== player)!;
    const turn = game.turn!;
    spinToCategory(game);
    game.chooseDifficulty(player.id, 'medium');
    const asked = game.turn!.question!.category;
    game.rule(turn.readerId, 'correct');
    expect(player.blocks).toEqual([{ id: expect.any(String), category: asked, difficulty: 'medium', size: 2, wonFrom: null }]);
    expect(game.turn!.block).toEqual(player.blocks[0]);
    expect(player.step).toBe(2);
    vi.advanceTimersByTime(7_000);

    playTurn(game, 'easy', 'wrong'); // a wrong answer adds nothing
    expect(other.blocks).toHaveLength(0);
    playTurn(game, 'hard', 'correct');
    expect(player.blocks.map((block) => block.size)).toEqual([2, 3]);
    expect(player.step).toBe(5);
  });
});

describe('challenges', () => {
  /** A three-player game: who is up, who would normally read for them, and the third player. */
  function threePlayers() {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    const up = game.seatById(game.turn!.playerId)!;
    const reader = game.seatById(game.turn!.readerId)!;
    const third = game.seats.find((seat) => seat !== up && seat !== reader)!;
    return { game, up, reader, third };
  }

  it('gives every player one challenge a game', () => {
    const { game } = threePlayers();
    expect(game.seats.every((seat) => seat.challengesLeft === 1)).toBe(true);
  });

  it("wins the block with a right answer: it moves to the top of the challenger's tower and the blocks above it drop", () => {
    const { game, up, reader, third } = threePlayers();
    // The usual reader has the taller tower, with a Hard Sports block at the bottom.
    const [sports, history] = giveTower(game, reader.id, [
      ['Sports', 'hard'],
      ['History', 'easy'],
    ]);
    giveTower(game, up.id, [['Science', 'easy']]);

    expect(game.challenge(up.id, reader.id, sports.id)).toEqual({ ok: true });
    const turn = game.turn!;
    expect(game.phase).toBe('answer');
    expect(turn.challenge).toMatchObject({ targetId: reader.id, block: sports });
    expect(turn.question).toMatchObject({ category: 'Sports', difficulty: 'hard' });
    // The player whose block is at stake doesn't read: the next player back does.
    expect(turn.readerId).toBe(third.id);
    expect(up.challengesLeft).toBe(0);

    expect(game.rule(third.id, 'correct').ok).toBe(true);
    expect(up.blocks[1]).toEqual({ ...sports, wonFrom: reader.id });
    expect(up.step).toBe(4);
    expect(reader.blocks).toEqual([history]);
    expect(reader.step).toBe(1);
    expect(turn.block).toEqual(up.blocks[1]);
    expect(turn).toMatchObject({ fromStep: 1, toStep: 4, result: 'correct' });
    expect(turn.challenge).toMatchObject({ targetFromStep: 4, targetToStep: 1 });
    expect(up.lastCategory).toBe('Sports');
  });

  it('ends the turn after a wrong answer, leaving the block where it was, and uses up the challenge', () => {
    const { game, up, reader, third } = threePlayers();
    const [sports] = giveTower(game, reader.id, [['Sports', 'hard']]);
    game.challenge(up.id, reader.id, sports.id);
    game.rule(third.id, 'wrong');
    expect(up.blocks).toHaveLength(0);
    expect(reader.blocks).toEqual([sports]);
    expect(up.challengesLeft).toBe(0);
    vi.advanceTimersByTime(7_000);
    expect(game.phase).toBe('spin');
    expect(game.turn!.playerId).not.toBe(up.id);
  });

  it('only lets a player challenge a taller tower, at the start of their own turn, while they have challenges left', () => {
    const { game, up, reader, third } = threePlayers();
    const [sports] = giveTower(game, reader.id, [['Sports', 'hard']]);
    const [geography] = giveTower(game, third.id, [['Geography', 'easy']]);
    const [science] = giveTower(game, up.id, [['Science', 'easy']]);

    expect(game.challenge(reader.id, third.id, geography.id).ok).toBe(false); // not their turn
    expect(game.challenge(up.id, third.id, geography.id).ok).toBe(false); // not taller: 1 against 1
    expect(game.challenge(up.id, up.id, science.id).ok).toBe(false); // their own tower
    expect(game.challenge(up.id, reader.id, geography.id).ok).toBe(false); // that block is in another tower
    expect(game.challenge(up.id, 'nobody', sports.id).ok).toBe(false);
    up.challengesLeft = 0;
    expect(game.challenge(up.id, reader.id, sports.id).ok).toBe(false); // none left
    up.challengesLeft = 1;
    spinWheel(game);
    expect(game.challenge(up.id, reader.id, sports.id).ok).toBe(false); // too late: the wheel has spun
    expect(up.challengesLeft).toBe(1);
  });

  it('lets a player challenge only once a game, while the others keep theirs', () => {
    const { game, up, reader, third } = threePlayers();
    const [sports, history] = giveTower(game, reader.id, [
      ['Sports', 'hard'],
      ['History', 'hard'],
    ]);
    expect(game.challenge(up.id, reader.id, sports.id).ok).toBe(true);
    game.rule(third.id, 'wrong');
    vi.advanceTimersByTime(7_000);
    // Play on until the same player is up again.
    while (game.turn!.playerId !== up.id) playTurn(game, 'easy', 'wrong');
    expect(game.phase).toBe('spin');
    expect(game.challenge(up.id, reader.id, history.id).ok).toBe(false);
    expect(game.phase).toBe('spin');
    expect(reader.challengesLeft).toBe(1);
    expect(third.challengesLeft).toBe(1);
  });

  it('gives more challenges when the settings say so', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben'], 1, { challengesPerGame: 3 });
    const up = game.seatById(game.turn!.playerId)!;
    const reader = game.seatById(game.turn!.readerId)!;
    expect(game.seats.every((seat) => seat.challengesLeft === 3)).toBe(true);
    const [sports] = giveTower(game, reader.id, [['Sports', 'hard']]);
    expect(game.challenge(up.id, reader.id, sports.id).ok).toBe(true);
    expect(up.challengesLeft).toBe(2);
  });

  it('does not let anyone challenge a player who has left the game', () => {
    const { game, up, third } = threePlayers();
    const [sports] = giveTower(game, third.id, [['Sports', 'hard']]);
    game.leave(third.id);
    expect(game.challenge(up.id, third.id, sports.id).ok).toBe(false);
  });

  it('can be switched off by giving every player 0 challenges', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben'], 1, { challengesPerGame: 0 });
    const up = game.seatById(game.turn!.playerId)!;
    const reader = game.seatById(game.turn!.readerId)!;
    const [sports] = giveTower(game, reader.id, [['Sports', 'hard']]);
    expect(game.challenge(up.id, reader.id, sports.id).ok).toBe(false);
    expect(game.phase).toBe('spin');
  });

  it('lets the player whose block is at stake read in a two-player game, since nobody else can', () => {
    const game = startedGame(['Kevin', 'Ann']);
    const up = game.seatById(game.turn!.playerId)!;
    const other = game.seats.find((seat) => seat !== up)!;
    const [block] = giveTower(game, other.id, [['Literature', 'medium']]);
    expect(game.challenge(up.id, other.id, block.id).ok).toBe(true);
    expect(game.turn!.readerId).toBe(other.id);
  });

  it('finds another reader, never the defender, if the reader leaves in the middle of a challenge', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben', 'Cy']);
    const index = game.seats.findIndex((seat) => seat.id === game.turn!.playerId);
    const back = (distance: number) => game.seats[(index - distance + 4) % 4];
    const [up, defender, firstReader, lastChoice] = [back(0), back(1), back(2), back(3)];
    const [block] = giveTower(game, defender.id, [['Technology', 'easy']]);
    game.challenge(up.id, defender.id, block.id);
    expect(game.turn!.readerId).toBe(firstReader.id);
    game.leave(firstReader.id);
    expect(game.turn!.readerId).toBe(lastChoice.id);
    expect(game.phase).toBe('answer');
  });

  it('wins the game when the block won takes the tower to the top', () => {
    const { game, up, reader, third } = threePlayers();
    giveTower(game, up.id, [
      ['History', 'hard'],
      ['History', 'hard'],
      ['Science', 'hard'],
      ['Sports', 'hard'],
      ['Art & Music', 'medium'],
    ]); // 14
    const [, , , , top] = giveTower(game, reader.id, [
      ['Geography', 'hard'],
      ['Geography', 'hard'],
      ['Literature', 'hard'],
      ['Technology', 'hard'],
      ['Automotive', 'hard'],
    ]); // 15
    game.challenge(up.id, reader.id, top.id);
    game.rule(third.id, 'correct');
    expect(up.step).toBe(17);
    expect(reader.step).toBe(12);
    vi.advanceTimersByTime(7_000);
    expect(game.phase).toBe('finished');
    expect(game.winnerId).toBe(up.id);
  });
});

describe('the reviewer', () => {
  it('gets only the reserved questions, which nobody else is ever dealt', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben'], 5, {}, 'Kevin');
    const kevin = game.seatByName('Kevin')!;
    for (let i = 0; i < 30; i++) {
      const turn = game.turn!;
      spinToCategory(game);
      game.chooseDifficulty(turn.playerId, DIFFICULTIES[i % 3]);
      expect(game.turn!.question!.reserved, `turn ${i + 1}`).toBe(turn.playerId === kevin.id);
      game.rule(turn.readerId, 'wrong');
      vi.advanceTimersByTime(7_000);
    }
  });

  it('gets a reserved question when challenging, too', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben'], 5, {}, 'Kevin');
    while (game.seatById(game.turn!.playerId)!.name !== 'Kevin') playTurn(game, 'easy', 'wrong');
    const kevin = game.seatByName('Kevin')!;
    const target = game.seats.find((seat) => seat !== kevin)!;
    const [block] = giveTower(game, target.id, [['Philosophy', 'medium']]);
    expect(game.challenge(kevin.id, target.id, block.id).ok).toBe(true);
    expect(game.turn!.question).toMatchObject({ category: 'Philosophy', difficulty: 'medium', reserved: true });
  });
});

/** Plays `count` turns that all end with a wrong answer, so the game never finishes. Returns the question ids asked. */
function playWrongTurns(game: Game, count: number): string[] {
  const asked: string[] = [];
  for (let i = 0; i < count; i++) {
    const turn = game.turn!;
    spinToCategory(game);
    game.chooseDifficulty(turn.playerId, DIFFICULTIES[i % 3]);
    asked.push(game.turn!.question!.id);
    game.rule(turn.readerId, 'wrong');
    vi.advanceTimersByTime(7_000);
  }
  return asked;
}

/**
 * The player who is up challenges for a Philosophy block of medium difficulty, which fixes the
 * category and difficulty of the question. Returns that question.
 */
function challengeForPhilosophy(game: Game) {
  const challenger = game.seatById(game.turn!.playerId)!;
  const target = game.seats.find((seat) => seat !== challenger && seat.blocks.length > 0) ??
    game.seats.filter((seat) => seat !== challenger).at(-1)!;
  if (target.blocks.length === 0) giveTower(game, target.id, [['Philosophy', 'medium']]);
  const result = game.challenge(challenger.id, target.id, target.blocks[0].id);
  if (!result.ok) throw new Error(result.error);
  return game.turn!.question!;
}

describe('questions the players have heard before', () => {
  const open = questionsIn('Philosophy', 'medium', false);
  const heldBack = questionsIn('Philosophy', 'medium', true);

  it('asks nothing in the next game that was asked in the last one', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben'], 2);
    const first = playWrongTurns(game, 40);
    game.backToLobby();
    expect(game.start().ok).toBe(true);
    const second = playWrongTurns(game, 40);
    expect(new Set([...first, ...second]).size).toBe(80);
    // A third game, started straight from the finished screen of the second, remembers both.
    game.backToLobby();
    game.start();
    const third = playWrongTurns(game, 40);
    expect(new Set([...first, ...second, ...third]).size).toBe(120);
  });

  it('asks the one question in a category that nobody playing has heard', () => {
    const [unheard, ...rest] = open;
    const game = startedGame(['Ann', 'Ben', 'Cara'], 4, {}, null, heardEarlier(['Ann'], rest));
    expect(challengeForPhilosophy(game).id).toBe(unheard.id);
  });

  it('goes by who is playing: a question is new again for players who have not heard it', () => {
    const [onlyZedHeard, ...rest] = open;
    const history = () => heardEarlier(['Zed'], [onlyZedHeard], heardEarlier(['Ann'], rest));
    // Zed is not playing, so the question he heard is new to this table.
    const without = startedGame(['Ann', 'Ben', 'Cara'], 4, {}, null, history());
    expect(challengeForPhilosophy(without).id).toBe(onlyZedHeard.id);
    // With Zed playing, every open question has been heard by someone, so a held-back one is borrowed.
    const withZed = startedGame(['Ann', 'Ben', 'Zed'], 4, {}, null, history());
    expect(challengeForPhilosophy(withZed).reserved).toBe(true);
  });

  it('borrows a held-back question when the players have heard the rest of the category', () => {
    const game = startedGame(['Ann', 'Ben', 'Cara'], 4, {}, null, heardEarlier(['Ben'], open));
    const question = challengeForPhilosophy(game);
    expect(question).toMatchObject({ category: 'Philosophy', difficulty: 'medium', reserved: true });
  });

  it('brings back the question heard longest ago when the category has nothing new, staying in the category', () => {
    // Everyone heard the held-back ones first, then the open ones in this order.
    const order = [open[3], open[0], open[2], open[1], ...open.slice(4)];
    const history = heardEarlier(['Ann', 'Ben', 'Cara'], [...heldBack, ...order]);
    const game = startedGame(['Ann', 'Ben', 'Cara'], 4, {}, null, history);
    expect(challengeForPhilosophy(game).id).toBe(order[0].id);
    game.rule(game.turn!.readerId, 'wrong');
    vi.advanceTimersByTime(7_000);
    // The next player challenges for the same block: the next oldest comes back.
    expect(challengeForPhilosophy(game).id).toBe(order[1].id);
  });

  it('gives the reviewer a held-back question they have heard rather than one they have reviewed', () => {
    const history = heardEarlier(['Kevin', 'Ann'], [heldBack[1], heldBack[0], ...heldBack.slice(2)]);
    const game = startedGame(['Kevin', 'Ann', 'Ben'], 5, {}, 'Kevin', history);
    while (game.seatById(game.turn!.playerId)!.name !== 'Kevin') playTurn(game, 'easy', 'wrong');
    expect(challengeForPhilosophy(game).id).toBe(heldBack[1].id);
  });

  it('notes each question with who was playing, who answered and how the reader ruled', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    const started = Date.now();
    vi.advanceTimersByTime(60_000);
    const turn = game.turn!;
    const playerName = game.seatById(turn.playerId)!.name;
    spinToCategory(game);
    game.chooseDifficulty(turn.playerId, 'medium');
    const skipped = game.turn!.question!;
    expect(game.history.entries).toHaveLength(1);
    expect(game.history.entries[0]).toMatchObject({ id: skipped.id, game: started, askedTo: playerName, result: null });
    expect(game.history.entries[0].at).toBeGreaterThan(started);
    expect([...game.history.entries[0].heardBy].sort()).toEqual(['Ann', 'Ben', 'Kevin']);

    game.rule(turn.readerId, 'skip');
    const second = game.turn!.question!;
    expect(game.history.entries.map((entry) => [entry.id, entry.result])).toEqual([
      [skipped.id, 'skip'],
      [second.id, null],
    ]);
    game.rule(turn.readerId, 'correct');
    expect(game.history.entries[1].result).toBe('correct');
    vi.advanceTimersByTime(7_000);

    playTurn(game, 'easy', 'wrong');
    expect(game.history.entries).toHaveLength(3);
    expect(game.history.entries[2].result).toBe('wrong');

    // A question that was on the table when the game was ended still counts as heard, with no ruling.
    const next = game.turn!;
    spinToCategory(game);
    game.chooseDifficulty(next.playerId, 'hard');
    game.backToLobby();
    expect(game.history.entries).toHaveLength(4);
    expect(game.history.entries[3].result).toBeNull();
  });

  it('does not count a player who has left the game as having heard the questions asked meanwhile', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben', 'Cara']);
    const turn = game.turn!;
    const leaver = game.seats.find((seat) => seat.id !== turn.playerId && seat.id !== turn.readerId)!;
    game.leave(leaver.id);
    playTurn(game, 'easy', 'wrong');
    const stayed = game.seats.filter((seat) => seat !== leaver).map((seat) => seat.name);
    expect([...game.history.entries[0].heardBy].sort()).toEqual([...stayed].sort());
    expect(game.history.lastHeard(game.history.entries[0].id, [leaver.name])).toBeNull();

    game.rejoin(leaver.id);
    playTurn(game, 'easy', 'wrong');
    expect(game.history.entries[1].heardBy).toHaveLength(4);
  });

  it('keeps a skipped question out of the games that follow', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben'], 6);
    const turn = game.turn!;
    spinToCategory(game);
    game.chooseDifficulty(turn.playerId, 'easy');
    const skipped = game.turn!.question!.id;
    game.rule(turn.readerId, 'skip');
    game.rule(turn.readerId, 'wrong');
    vi.advanceTimersByTime(7_000);
    for (let round = 0; round < 3; round++) {
      game.backToLobby();
      game.start();
      expect(playWrongTurns(game, 60)).not.toContain(skipped);
    }
  });
});

describe('the wheel and questions heard before', () => {
  /** Where the wheel lands on the first spin of `count` new games. */
  function firstSpins(game: Game, count: number): Map<string, number> {
    const landed = new Map<string, number>();
    for (let i = 0; i < count; i++) {
      if (game.phase !== 'lobby') game.backToLobby();
      game.start();
      spinWheel(game);
      const wedge = game.turn!.wedge!;
      landed.set(wedge, (landed.get(wedge) ?? 0) + 1);
    }
    return landed;
  }
  const everyHard = (category: Category) => questionsIn(category, 'hard', false);

  it('lands on every wedge about equally when nothing has been heard', () => {
    const landed = firstSpins(newGameWith(['Ann', 'Ben'], new QuestionHistory()), 1200);
    expect([...landed.keys()].sort()).toEqual([...WHEEL].sort());
    for (const count of landed.values()) {
      expect(count).toBeGreaterThan(60);
      expect(count).toBeLessThan(140);
    }
  });

  it('passes over a category the players have used up at some difficulty, and keeps the Choice wedges as likely as ever', () => {
    const game = newGameWith(['Ann', 'Ben'], heardEarlier(['Ann'], everyHard('History')));
    const landed = firstSpins(game, 1200);
    expect(landed.has('History')).toBe(false);
    expect([...landed.keys()].sort()).toEqual(WHEEL.filter((wedge) => wedge !== 'History').sort());
    // Two wedges of twelve: 200 of 1200 spins on a fair wheel.
    const choice = (landed.get(PLAYERS_CHOICE) ?? 0) + (landed.get(FAMILYS_CHOICE) ?? 0);
    expect(choice).toBeGreaterThan(160);
    expect(choice).toBeLessThan(240);
  });

  it('still lands on that category for players who have not heard its questions', () => {
    const game = newGameWith(['Ben', 'Cara'], heardEarlier(['Ann'], everyHard('History')));
    expect(firstSpins(game, 600).get('History')).toBeGreaterThan(20);
  });

  it('does not let the last category with new questions take over: it comes up three times as often, no more', () => {
    const allButScience = CATEGORIES.filter((category) => category !== 'Science').flatMap(everyHard);
    const game = newGameWith(['Ann', 'Ben'], heardEarlier(['Ann', 'Ben'], allButScience));
    const landed = firstSpins(game, 1200);
    // One wedge of twelve is 100 of 1200 spins; three times that is 300.
    expect(landed.get('Science')).toBeGreaterThan(250);
    expect(landed.get('Science')).toBeLessThan(350);
    expect([...landed.keys()].sort()).toEqual([...WHEEL].sort());
  });

  it('is a fair wheel again once every category is used up at some difficulty', () => {
    const game = newGameWith(['Ann', 'Ben'], heardEarlier(['Ann'], CATEGORIES.flatMap(everyHard)));
    const landed = firstSpins(game, 1200);
    expect([...landed.keys()].sort()).toEqual([...WHEEL].sort());
    for (const count of landed.values()) {
      expect(count).toBeGreaterThan(60);
      expect(count).toBeLessThan(140);
    }
  });

  it('goes by the held-back questions when the reviewer spins', () => {
    // Kevin has heard every held-back Hard History question; the questions for Ann's turns are untouched.
    const history = heardEarlier(['Kevin'], questionsIn('History', 'hard', true));
    const game = newGame(11, [], {}, 'Kevin', history);
    for (const name of ['Kevin', 'Ann']) game.setConnected((game.join(name) as { seat: { id: string } }).seat.id, true);
    const landedOnHistory = { Kevin: 0, Ann: 0 };
    const spins = { Kevin: 0, Ann: 0 };
    for (let i = 0; i < 600; i++) {
      if (game.phase !== 'lobby') game.backToLobby();
      game.start();
      const name = game.seatById(game.turn!.playerId)!.name as 'Kevin' | 'Ann';
      spinWheel(game);
      spins[name] += 1;
      if (game.turn!.wedge === 'History') landedOnHistory[name] += 1;
    }
    expect(spins.Kevin).toBeGreaterThan(200);
    expect(spins.Ann).toBeGreaterThan(200);
    expect(landedOnHistory.Kevin).toBe(0);
    expect(landedOnHistory.Ann).toBeGreaterThan(10);
  });
});

describe('the length of a game', () => {
  it('is 16 steps, unless the TV picks another even number from 10 to 20 before the game starts', () => {
    const game = newGame();
    expect(game.settings.trackLength).toBe(16);
    expect(GAME_LENGTHS).toEqual([10, 12, 14, 16, 18, 20]);
    for (const steps of GAME_LENGTHS) {
      expect(game.setGameLength(steps)).toEqual({ ok: true });
      expect(game.settings.trackLength).toBe(steps);
    }
    game.setGameLength(14);
    for (const bad of [8, 9, 11, 13, 15, 22, 0, -12, 12.5, Number.NaN, '12', null, undefined, [12]]) {
      expect(game.setGameLength(bad).ok, String(bad)).toBe(false);
      expect(game.settings.trackLength).toBe(14);
    }
  });

  it('cannot be changed once a game is under way, and stays for the next game', () => {
    const game = newGameWith(['Kevin', 'Ann'], new QuestionHistory());
    game.setGameLength(10);
    game.start();
    expect(game.setGameLength(20)).toEqual({ ok: false, error: 'The length of a game can only be changed before it starts.' });
    expect(game.settings.trackLength).toBe(10);

    // Not while a winner is on the screen either.
    for (let i = 0; i < 4; i++) {
      playTurn(game, 'hard', 'correct');
      if (game.phase !== 'finished') playTurn(game, 'easy', 'wrong');
    }
    expect(game.phase).toBe('finished');
    expect(game.setGameLength(20).ok).toBe(false);

    game.backToLobby();
    expect(game.settings.trackLength).toBe(10);
    expect(game.setGameLength(20)).toEqual({ ok: true });
    expect(game.settings.trackLength).toBe(20);
  });

  it('ends a short game at 10 steps and a long one only at 20', () => {
    for (const [steps, winningTurn] of [
      [10, 4], // Hard answers: 3, 6, 9, then 12 is over the top at 10
      [20, 7], // 3, 6, 9, 12, 15, 18, then 21 is over the top at 20
    ]) {
      const game = newGameWith(['Kevin', 'Ann'], new QuestionHistory());
      game.setGameLength(steps);
      game.start();
      const leader = game.seatById(game.turn!.playerId)!;
      for (let turn = 1; turn < winningTurn; turn++) {
        playTurn(game, 'hard', 'correct');
        expect(game.phase, `${steps} steps, the leader at ${leader.step}`).toBe('spin');
        playTurn(game, 'easy', 'wrong');
      }
      expect(leader.step).toBe(3 * (winningTurn - 1));
      expect(leader.step).toBeLessThan(steps);
      playTurn(game, 'hard', 'correct');
      expect(game.phase).toBe('finished');
      expect(game.winnerId).toBe(leader.id);
      expect(leader.step).toBe(3 * winningTurn);
    }
  });
});

describe('putting a wrong call right at the TV', () => {
  /** A three-player game: who is up, who reads for them, and the third player, who is up next. */
  function threePlayers() {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    const up = game.seatById(game.turn!.playerId)!;
    const reader = game.seatById(game.turn!.readerId)!;
    const third = game.seats.find((seat) => seat !== up && seat !== reader)!;
    return { game, up, reader, third };
  }

  /** The player who is up spins and picks a difficulty, and the reader makes the call. The reveal is left running. */
  function answer(game: Game, difficulty: 'easy' | 'medium' | 'hard', ruling: 'correct' | 'wrong'): void {
    const turn = game.turn!;
    spinToCategory(game);
    game.chooseDifficulty(turn.playerId, difficulty);
    expect(game.rule(turn.readerId, ruling)).toEqual({ ok: true });
  }

  /** A two-player game in which the first player's tower stands at 15, one Hard answer from the top, and they are up. */
  function nearTheTop(): { game: Game; leader: Seat; other: Seat } {
    const game = startedGame(['Kevin', 'Ann']);
    const leader = game.seatById(game.turn!.playerId)!;
    const other = game.seats.find((seat) => seat !== leader)!;
    for (let i = 0; i < 5; i++) {
      playTurn(game, 'hard', 'correct');
      playTurn(game, 'easy', 'wrong');
    }
    expect(leader.step).toBe(15);
    expect(game.turn).toMatchObject({ number: 11, playerId: leader.id });
    return { game, leader, other };
  }

  const lastEntry = (game: Game) => game.history.entries[game.history.entries.length - 1];

  it('remembers the latest call of the game, and none before the first one or in the lobby', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    expect(game.lastCall).toBeNull();
    const first = game.turn!;
    answer(game, 'hard', 'correct');
    expect(game.lastCall).toMatchObject({
      turn: 1,
      playerId: first.playerId,
      category: first.category,
      difficulty: 'hard',
      result: 'correct',
      size: 3,
      challenge: null,
      changed: false,
    });
    vi.advanceTimersByTime(7_000);
    const second = game.turn!;
    answer(game, 'easy', 'wrong');
    expect(game.lastCall).toMatchObject({ turn: 2, playerId: second.playerId, difficulty: 'easy', result: 'wrong', size: 1 });

    game.backToLobby();
    expect(game.lastCall).toBeNull();
    expect(game.changeLastCall(2, 'correct').ok).toBe(false);
    game.start();
    expect(game.lastCall).toBeNull();
    expect(game.changeLastCall(2, 'correct')).toEqual({ ok: false, error: 'There is no call to change yet.' });
  });

  it('changes Correct to Not quite during the reveal: the block comes off and every screen is shown the new call', () => {
    const { game, up } = threePlayers();
    const turn = game.turn!;
    answer(game, 'hard', 'correct');
    expect(up.step).toBe(3);
    expect(lastEntry(game).result).toBe('correct');
    vi.advanceTimersByTime(5_000); // most of the reveal has gone by

    expect(game.changeLastCall(1, 'wrong')).toEqual({ ok: true });
    expect(up.blocks).toEqual([]);
    expect(up.step).toBe(0);
    expect(game.phase).toBe('reveal');
    expect(turn).toMatchObject({ result: 'wrong', block: null, fromStep: 0, toStep: 0 });
    expect(game.lastCall).toMatchObject({ turn: 1, result: 'wrong', changed: true, block: null });
    expect(lastEntry(game).result).toBe('wrong');

    // The changed reveal stays up for its full time, then the next player is up as usual.
    vi.advanceTimersByTime(5_000);
    expect(game.phase).toBe('reveal');
    vi.advanceTimersByTime(2_000);
    expect(game.phase).toBe('spin');
    expect(game.turn!.number).toBe(2);
  });

  it('changes Not quite to Correct after the game has moved on: the block is added and the turn under way carries on', () => {
    const { game, up, third } = threePlayers();
    const category = spinToCategory(game);
    game.chooseDifficulty(up.id, 'medium');
    game.rule(game.turn!.readerId, 'wrong');
    vi.advanceTimersByTime(7_000);
    spinWheel(game); // the next player is in the middle of their turn
    const phase = game.phase;
    expect(game.turn).toMatchObject({ number: 2, playerId: third.id });

    expect(game.changeLastCall(1, 'correct')).toEqual({ ok: true });
    expect(up.blocks).toHaveLength(1);
    expect(up.blocks[0]).toMatchObject({ category, difficulty: 'medium', size: 2, wonFrom: null });
    expect(up.step).toBe(2);
    expect(game.lastCall).toMatchObject({ turn: 1, result: 'correct', changed: true, block: up.blocks[0] });
    expect(game.history.entries[0].result).toBe('correct');
    expect(game.phase).toBe(phase);
    expect(game.turn).toMatchObject({ number: 2, playerId: third.id, result: null });

    // And it can be changed back: it is the reader's own call again.
    expect(game.changeLastCall(1, 'wrong')).toEqual({ ok: true });
    expect(up.blocks).toEqual([]);
    expect(up.step).toBe(0);
    expect(game.lastCall).toMatchObject({ turn: 1, result: 'wrong', changed: false, block: null });
    expect(game.history.entries[0].result).toBe('wrong');
  });

  it('does nothing on a second click, and refuses a call that is no longer the last one', () => {
    const { game, up, third } = threePlayers();
    playTurn(game, 'easy', 'correct');
    expect(game.changeLastCall(1, 'wrong')).toEqual({ ok: true });
    expect(game.changeLastCall(1, 'wrong')).toEqual({ ok: true });
    expect(up.step).toBe(0);
    expect(game.changeLastCall(1, 'correct')).toEqual({ ok: true });
    expect(game.changeLastCall(1, 'correct')).toEqual({ ok: true });
    expect(up.blocks).toHaveLength(1);
    expect(game.changeLastCall(1, 'skip').ok).toBe(false);
    expect(game.changeLastCall('1', 'wrong').ok).toBe(false);
    expect(up.blocks).toHaveLength(1);

    playTurn(game, 'easy', 'correct'); // the next player's call is the last one now
    expect(game.changeLastCall(1, 'wrong')).toEqual({ ok: false, error: 'The game has moved on: that is no longer the last call.' });
    expect(up.step).toBe(1);
    expect(game.changeLastCall(2, 'wrong')).toEqual({ ok: true });
    expect(third.step).toBe(0);
  });

  it('takes back a win that was called by mistake: the game goes on with the next player', () => {
    const { game, leader, other } = nearTheTop();
    playTurn(game, 'hard', 'correct');
    expect(game.phase).toBe('finished');
    expect(game.winnerId).toBe(leader.id);

    expect(game.changeLastCall(11, 'wrong')).toEqual({ ok: true });
    expect(leader.step).toBe(15);
    expect(game.winnerId).toBeNull();
    expect(game.phase).toBe('spin');
    expect(game.turn).toMatchObject({ number: 12, playerId: other.id, readerId: leader.id });
    // The game can still be won the usual way.
    playTurn(game, 'easy', 'wrong');
    playTurn(game, 'easy', 'correct');
    expect(game.phase).toBe('finished');
    expect(game.winnerId).toBe(leader.id);
    expect(leader.step).toBe(16);
  });

  it('gives a win that was missed: the game ends at once, and if that is undone the turn it cut short starts again', () => {
    const { game, leader, other } = nearTheTop();
    playTurn(game, 'hard', 'wrong'); // the reader tapped Not quite by mistake
    spinToCategory(game);
    game.chooseDifficulty(other.id, 'easy'); // the next player has a question on the table
    expect(game.phase).toBe('answer');
    const cutShort = game.turn!;

    expect(game.changeLastCall(11, 'correct')).toEqual({ ok: true });
    expect(leader.step).toBe(18);
    expect(game.phase).toBe('finished');
    expect(game.winnerId).toBe(leader.id);
    // Nobody can rule on the question that was on the table, and its clock is stopped.
    expect(game.rule(cutShort.readerId, 'correct').ok).toBe(false);
    vi.advanceTimersByTime(120_000);
    expect(game.phase).toBe('finished');

    expect(game.changeLastCall(11, 'wrong')).toEqual({ ok: true });
    expect(leader.step).toBe(15);
    expect(game.winnerId).toBeNull();
    expect(game.phase).toBe('spin');
    expect(game.turn).toMatchObject({ number: 13, playerId: other.id, readerId: leader.id, question: null });
  });

  it("leaves a player's own reveal to end the game, when their call is changed to Correct during it", () => {
    const { game, leader, other } = nearTheTop();
    answer(game, 'hard', 'wrong');
    vi.advanceTimersByTime(3_000);
    expect(game.changeLastCall(11, 'correct')).toEqual({ ok: true });
    expect(leader.step).toBe(18);
    expect(game.phase).toBe('reveal');
    expect(game.turn).toMatchObject({ result: 'correct', block: leader.blocks[5], fromStep: 15, toStep: 18 });
    vi.advanceTimersByTime(6_000);
    expect(game.phase).toBe('reveal');
    vi.advanceTimersByTime(1_000);
    expect(game.phase).toBe('finished');
    expect(game.winnerId).toBe(leader.id);

    // Changed back after all: their turn was over, so the next player is up.
    expect(game.changeLastCall(11, 'wrong')).toEqual({ ok: true });
    expect(game.phase).toBe('spin');
    expect(game.turn).toMatchObject({ number: 12, playerId: other.id });
  });

  it('gives the block back when a challenge was called Correct by mistake', () => {
    const { game, up, reader, third } = threePlayers();
    const [sports, history, art] = giveTower(game, reader.id, [
      ['Sports', 'hard'],
      ['History', 'easy'],
      ['Art & Music', 'medium'],
    ]);
    const [science] = giveTower(game, up.id, [['Science', 'easy']]);
    game.challenge(up.id, reader.id, history.id);
    game.rule(third.id, 'correct');
    expect(up.blocks).toEqual([science, { ...history, wonFrom: reader.id }]);
    expect(reader.blocks).toEqual([sports, art]);
    expect(game.lastCall).toMatchObject({ turn: 1, result: 'correct', size: 1, challenge: { targetId: reader.id, index: 1 } });

    expect(game.changeLastCall(1, 'wrong')).toEqual({ ok: true });
    expect(up.blocks).toEqual([science]);
    expect(up.step).toBe(1);
    expect(reader.blocks).toEqual([sports, history, art]); // back where it sat, and no longer marked as won
    expect(reader.step).toBe(6);
    expect(up.challengesLeft).toBe(0); // the challenge is used up either way
    expect(game.turn).toMatchObject({ result: 'wrong', block: null, fromStep: 1, toStep: 1 });
    expect(game.turn!.challenge).toMatchObject({ targetFromStep: 6, targetToStep: 6 });
    expect(lastEntry(game).result).toBe('wrong');
  });

  it('moves the block when a challenge was called Not quite by mistake', () => {
    const { game, up, reader, third } = threePlayers();
    const [sports, history] = giveTower(game, reader.id, [
      ['Sports', 'hard'],
      ['History', 'easy'],
    ]);
    const [science] = giveTower(game, up.id, [['Science', 'easy']]);
    game.challenge(up.id, reader.id, sports.id);
    game.rule(third.id, 'wrong');
    vi.advanceTimersByTime(7_000);
    expect(game.turn!.number).toBe(2);

    expect(game.changeLastCall(1, 'correct')).toEqual({ ok: true });
    expect(up.blocks).toEqual([science, { ...sports, wonFrom: reader.id }]);
    expect(up.step).toBe(4);
    expect(reader.blocks).toEqual([history]);
    expect(reader.step).toBe(1);
    expect(lastEntry(game).result).toBe('correct');
    // And back: the block returns to the bottom of its owner's tower.
    expect(game.changeLastCall(1, 'wrong')).toEqual({ ok: true });
    expect(reader.blocks).toEqual([sports, history]);
    expect(up.blocks).toEqual([science]);
  });

  it('leaves a block alone while it is at stake in a challenge', () => {
    const { game, up, third } = threePlayers();
    answer(game, 'hard', 'correct');
    vi.advanceTimersByTime(7_000);
    const [prize] = up.blocks;
    // The next player challenges for the block that was just won.
    expect(game.challenge(third.id, up.id, prize.id)).toEqual({ ok: true });
    expect(game.phase).toBe('answer');

    const refused = game.changeLastCall(1, 'wrong');
    expect(refused.ok).toBe(false);
    expect(refused).toMatchObject({ error: expect.stringContaining('at stake') });
    expect(game.removeBlock(up.id, prize.id)).toEqual(refused);
    expect(up.blocks).toEqual([prize]);

    // Once the reader has ruled, it can be taken off in the tower editor.
    game.rule(game.turn!.readerId, 'wrong');
    expect(game.lastCall).toMatchObject({ turn: 2, result: 'wrong', block: prize });
    expect(game.removeBlock(up.id, prize.id)).toEqual({ ok: true });
    expect(up.blocks).toEqual([]);
    // The last call was the challenge for that block: with the block gone, there is nothing left to change.
    expect(game.lastCall).toBeNull();
    expect(game.changeLastCall(2, 'correct').ok).toBe(false);
    expect(third.blocks).toEqual([]);
  });

  it('takes a block off a tower, and adds one, at any point in a turn', () => {
    const { game, up, third } = threePlayers();
    const [history, science, sports] = giveTower(game, third.id, [
      ['History', 'easy'],
      ['Science', 'hard'],
      ['Sports', 'medium'],
    ]);
    spinWheel(game);
    const phase = game.phase;

    expect(game.removeBlock(third.id, science.id)).toEqual({ ok: true });
    expect(third.blocks).toEqual([history, sports]);
    expect(third.step).toBe(3);

    expect(game.addBlock(third.id, 'Automotive', 'medium')).toEqual({ ok: true });
    expect(third.blocks).toHaveLength(3);
    expect(third.blocks[2]).toMatchObject({ category: 'Automotive', difficulty: 'medium', size: 2, wonFrom: null });
    expect(third.blocks[2].id).toEqual(expect.any(String));
    expect(third.step).toBe(5);

    expect(game.phase).toBe(phase);
    expect(game.turn).toMatchObject({ number: 1, playerId: up.id });
    expect(game.lastCall).toBeNull();
  });

  it('refuses in the lobby, and for a player, a block, a category or a difficulty that does not exist', () => {
    const lobby = newGameWith(['Kevin', 'Ann'], new QuestionHistory());
    const seated = lobby.seats[0];
    expect(lobby.addBlock(seated.id, 'History', 'easy')).toEqual({ ok: false, error: 'There are no towers to change until a game starts.' });
    expect(lobby.removeBlock(seated.id, 'any').ok).toBe(false);
    expect(seated.blocks).toEqual([]);

    const { game, third } = threePlayers();
    const tower = giveTower(game, third.id, [['History', 'easy']]);
    expect(game.removeBlock('nobody', tower[0].id).ok).toBe(false);
    expect(game.removeBlock(third.id, 'no-such-block').ok).toBe(false);
    expect(game.removeBlock(null, null).ok).toBe(false);
    expect(game.addBlock('nobody', 'History', 'easy').ok).toBe(false);
    expect(game.addBlock(third.id, 'Cooking', 'easy').ok).toBe(false);
    expect(game.addBlock(third.id, "Player's Choice", 'easy').ok).toBe(false);
    expect(game.addBlock(third.id, 'History', 'extreme').ok).toBe(false);
    expect(game.addBlock(third.id, undefined, undefined).ok).toBe(false);
    expect(third.blocks).toEqual(tower);
    expect(third.step).toBe(1);
  });

  it('treats taking off the block of the last call as changing that call', () => {
    const { game, up } = threePlayers();
    answer(game, 'medium', 'correct');
    const [block] = up.blocks;
    expect(game.removeBlock(up.id, block.id)).toEqual({ ok: true });
    expect(up.blocks).toEqual([]);
    expect(game.lastCall).toMatchObject({ turn: 1, result: 'wrong', changed: true });
    expect(game.turn).toMatchObject({ result: 'wrong', block: null, toStep: 0 });
    expect(lastEntry(game).result).toBe('wrong');
  });

  it('treats adding the block that the last call left out as changing that call', () => {
    const { game, up } = threePlayers();
    const category = spinToCategory(game);
    game.chooseDifficulty(up.id, 'hard');
    game.rule(game.turn!.readerId, 'wrong');
    vi.advanceTimersByTime(7_000);

    // Another block for the same player leaves the call as it was.
    expect(game.addBlock(up.id, category, 'easy')).toEqual({ ok: true });
    expect(game.lastCall).toMatchObject({ result: 'wrong', changed: false });
    expect(up.step).toBe(1);

    expect(game.addBlock(up.id, category, 'hard')).toEqual({ ok: true });
    expect(up.blocks.map((block) => block.size)).toEqual([1, 3]);
    expect(game.lastCall).toMatchObject({ turn: 1, result: 'correct', changed: true, block: up.blocks[1] });
    expect(game.history.entries[0].result).toBe('correct');
    // So changing the call back takes that very block off again.
    expect(game.changeLastCall(1, 'wrong')).toEqual({ ok: true });
    expect(up.blocks.map((block) => block.size)).toEqual([1]);
  });

  it('follows the towers in the steps a reveal shows', () => {
    const { game, up } = threePlayers();
    const [old] = giveTower(game, up.id, [['History', 'medium']]);
    answer(game, 'hard', 'correct');
    expect(game.turn).toMatchObject({ fromStep: 2, toStep: 5 });
    game.removeBlock(up.id, old.id);
    expect(game.turn).toMatchObject({ result: 'correct', fromStep: 2, toStep: 3 });
    expect(game.lastCall).toMatchObject({ result: 'correct', changed: false });
  });

  it('ends the game at once when an added block takes a tower to the top, and lets it go on when the block comes off', () => {
    const { game, up, third } = threePlayers();
    giveTower(game, third.id, [
      ['History', 'hard'],
      ['Science', 'hard'],
      ['Sports', 'hard'],
      ['Geography', 'hard'],
      ['Literature', 'hard'],
    ]);
    spinToCategory(game); // the first player is in the middle of a turn
    expect(game.addBlock(third.id, 'Technology', 'easy')).toEqual({ ok: true });
    expect(third.step).toBe(16);
    expect(game.phase).toBe('finished');
    expect(game.winnerId).toBe(third.id);
    vi.advanceTimersByTime(120_000);
    expect(game.phase).toBe('finished');

    // A taller tower still wins: taking off a block that leaves it at the top changes nothing.
    game.addBlock(third.id, 'Technology', 'medium');
    expect(game.removeBlock(third.id, third.blocks[5].id)).toEqual({ ok: true });
    expect(third.step).toBe(17);
    expect(game.phase).toBe('finished');

    expect(game.removeBlock(third.id, third.blocks[5].id)).toEqual({ ok: true });
    expect(third.step).toBe(15);
    expect(game.winnerId).toBeNull();
    expect(game.phase).toBe('spin');
    expect(game.turn).toMatchObject({ number: 2, playerId: up.id, category: null });
  });

  it('gives a challenge back when the turn it was made in starts again', () => {
    const { game, up, reader, third } = threePlayers();
    const [prize] = giveTower(game, reader.id, [['Sports', 'medium']]);
    giveTower(game, third.id, [
      ['History', 'hard'],
      ['Science', 'hard'],
      ['Sports', 'hard'],
      ['Geography', 'hard'],
      ['Literature', 'hard'],
    ]);
    game.challenge(up.id, reader.id, prize.id);
    expect(up.challengesLeft).toBe(0);
    game.addBlock(third.id, 'Technology', 'hard');
    expect(game.phase).toBe('finished');

    game.removeBlock(third.id, third.blocks[5].id);
    expect(game.phase).toBe('spin');
    expect(game.turn).toMatchObject({ number: 2, playerId: up.id, challenge: null });
    expect(up.challengesLeft).toBe(1);
    expect(reader.blocks).toEqual([prize]);
  });

  it("moves the win to another tower at the top when the winner's tower is taken down", () => {
    const { game, leader, other } = nearTheTop();
    giveTower(game, other.id, [
      ['History', 'hard'],
      ['Science', 'hard'],
      ['Sports', 'hard'],
      ['Geography', 'hard'],
      ['Literature', 'hard'],
    ]);
    playTurn(game, 'hard', 'correct');
    expect(game.winnerId).toBe(leader.id);

    // The other tower reaches the top too: the first winner stays the winner.
    game.addBlock(other.id, 'Technology', 'easy');
    expect(other.step).toBe(16);
    expect(game.winnerId).toBe(leader.id);
    // Until the first winner's tower comes down.
    expect(game.removeBlock(leader.id, leader.blocks[0].id)).toEqual({ ok: true });
    expect(leader.step).toBe(15);
    expect(game.phase).toBe('finished');
    expect(game.winnerId).toBe(other.id);
  });

  it('refuses a change that would restart a finished game with one player left', () => {
    const { game, leader, other } = nearTheTop();
    playTurn(game, 'hard', 'correct');
    expect(game.phase).toBe('finished');
    game.leave(other.id);

    const refused = game.changeLastCall(11, 'wrong');
    expect(refused.ok).toBe(false);
    expect(game.removeBlock(leader.id, leader.blocks[5].id)).toEqual(refused);
    expect(leader.step).toBe(18);
    expect(leader.blocks).toHaveLength(6);
    expect(game.lastCall).toMatchObject({ result: 'correct', changed: false });
    expect(game.phase).toBe('finished');
    expect(game.winnerId).toBe(leader.id);
    // A change that keeps the tower at the top is fine.
    expect(game.addBlock(leader.id, 'History', 'easy')).toEqual({ ok: true });
    expect(game.removeBlock(leader.id, leader.blocks[6].id)).toEqual({ ok: true });
  });

  it('uses the game length that was picked', () => {
    const game = newGameWith(['Kevin', 'Ann'], new QuestionHistory());
    game.setGameLength(10);
    game.start();
    const [first, second] = game.seats;
    for (let i = 0; i < 3; i++) game.addBlock(second.id, 'History', 'hard');
    expect(second.step).toBe(9);
    expect(game.phase).toBe('spin');
    game.addBlock(second.id, 'History', 'easy');
    expect(game.phase).toBe('finished');
    expect(game.winnerId).toBe(second.id);
    expect(first.step).toBe(0);
  });
});

/** A game in the lobby with these players seated, and this history. */
function newGameWith(names: string[], history: QuestionHistory, seed = 11): Game {
  const game = newGame(seed, [], {}, null, history);
  for (const name of names) {
    const joined = game.join(name);
    if (!joined.ok) throw new Error(`Could not join ${name}`);
    game.setConnected(joined.seat.id, true);
  }
  return game;
}
