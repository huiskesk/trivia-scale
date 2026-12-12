import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CATEGORIES, DIFFICULTIES, FAMILYS_CHOICE, PLAYERS_CHOICE, WHEEL, type Category } from '../shared/config';
import {
  giveTower,
  newGame,
  playTurn,
  playUntilWedge,
  questions,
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
