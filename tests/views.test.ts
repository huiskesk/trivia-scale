import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FAMILYS_CHOICE } from '../shared/config';
import { hostView, phoneView } from '../server/views';
import { giveTower, newGame, playUntilWedge, spinToCategory, startedGame } from './helpers';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('what each screen can see', () => {
  it('sends the question card to the reader only, and the answer to everyone only at the reveal', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    const { playerId, readerId } = game.turn!;
    const bystander = game.seats.find((seat) => seat.id !== playerId && seat.id !== readerId)!;
    spinToCategory(game);
    game.chooseDifficulty(playerId, 'medium');
    const question = game.turn!.question!;

    expect(phoneView(game, readerId).card).toEqual({
      question: question.question,
      answer: question.answer,
      accepted: question.accepted,
      pronunciation: question.pronunciation,
    });
    for (const view of [phoneView(game, playerId), phoneView(game, bystander.id), hostView(game, null)]) {
      expect(JSON.stringify(view)).not.toContain(question.question);
      expect(view.turn!.answer).toBeNull();
    }
    expect(phoneView(game, playerId).card).toBeNull();

    game.rule(readerId, 'correct');
    for (const view of [phoneView(game, playerId), phoneView(game, readerId), hostView(game, null)]) {
      expect(view.turn!.answer).toBe(question.answer);
    }
    expect(phoneView(game, readerId).card).toBeNull();
  });

  it('keeps votes secret until the vote closes, but shows each phone its own vote', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben', 'Cy'], 3);
    playUntilWedge(game, FAMILYS_CHOICE);
    const { options, vote } = game.turn!;
    const [first, second, third] = vote!.voterIds;
    game.vote(first, options[2]);

    expect(phoneView(game, first).myVote).toBe(options[2]);
    expect(phoneView(game, second).myVote).toBeNull();
    const tv = hostView(game, null);
    expect(tv.turn!.vote).toMatchObject({ voterIds: [first, second, third], votedIds: [first], tally: null });
    expect(JSON.stringify(phoneView(game, second))).not.toContain(`"${options[2]}":`);

    game.vote(second, options[2]);
    game.vote(third, options[5]);
    expect(hostView(game, null).turn!.vote!.tally).toEqual({ [options[2]]: 2, [options[5]]: 1 });
    expect(phoneView(game, first).myVote).toBeNull();
  });

  it("shows every screen the towers and the challenge, but the challenge question only to its reader", () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    const { playerId } = game.turn!;
    const defender = game.seats.find((seat) => seat.id === game.turn!.readerId)!;
    const [block] = giveTower(game, defender.id, [['Sports', 'hard']]);

    const before = hostView(game, null);
    expect(before.players.find((player) => player.id === defender.id)).toMatchObject({ step: 3, blocks: [block], challengesLeft: 1 });
    expect(before.rules.challengesPerGame).toBe(1);
    expect(before.turn).toMatchObject({ challenge: null, block: null });

    game.challenge(playerId, defender.id, block.id);
    const readerId = game.turn!.readerId;
    const question = game.turn!.question!;
    for (const seat of game.seats) {
      const view = phoneView(game, seat.id);
      expect(view.turn!.challenge).toMatchObject({ targetId: defender.id, block });
      expect(view.card?.question ?? null, seat.name).toBe(seat.id === readerId ? question.question : null);
      expect(JSON.stringify(view).includes(question.answer), seat.name).toBe(seat.id === readerId);
    }
    expect(JSON.stringify(hostView(game, null))).not.toContain(question.answer);

    game.rule(readerId, 'correct');
    const after = hostView(game, null);
    expect(after.turn).toMatchObject({ block: { ...block, wonFrom: defender.id }, answer: question.answer });
    expect(after.turn!.challenge).toMatchObject({ targetFromStep: 3, targetToStep: 0 });
    expect(after.players.find((player) => player.id === playerId)).toMatchObject({ step: 3, challengesLeft: 0 });
  });

  it('shows the name picker to a phone without a seat', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    game.setConnected(game.seats[1].id, false);
    const view = phoneView(game, null);
    expect(view.me).toBeNull();
    expect(view.canJoin).toBe(false);
    expect(view.names).toHaveLength(3);
    expect(view.names.find((choice) => choice.name === game.seats[0].name)?.status).toBe('online');
    expect(view.names.find((choice) => choice.name === game.seats[1].name)?.status).toBe('offline');
  });

  it('tells a phone whether its player left the game or was taken out at the TV', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben', 'Cy']);
    const [playing, left, removed] = game.seats.filter((seat) => seat.id !== game.turn!.playerId);
    game.leave(left.id);
    game.remove(removed.id);
    expect(phoneView(game, playing.id).me).toEqual({ id: playing.id, name: playing.name, removed: false });
    expect(phoneView(game, left.id).me).toEqual({ id: left.id, name: left.name, removed: false });
    expect(phoneView(game, removed.id).me).toEqual({ id: removed.id, name: removed.name, removed: true });
    // Every screen sees both of them sitting out. Only the phone itself is told why.
    const tv = hostView(game, null);
    expect(tv.players.filter((player) => player.away).map((player) => player.id).sort()).toEqual([left.id, removed.id].sort());
    expect(JSON.stringify(tv)).not.toContain('removed');

    game.rejoin(removed.id);
    expect(phoneView(game, removed.id).me).toEqual({ id: removed.id, name: removed.name, removed: false });
  });

  it('tells the TV, and only the TV, about the last call', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    expect(hostView(game, null).lastCall).toBeNull();
    const { playerId, readerId } = game.turn!;
    const category = spinToCategory(game);
    game.chooseDifficulty(playerId, 'hard');
    game.rule(readerId, 'wrong');

    expect(hostView(game, null).lastCall).toEqual({
      turn: 1,
      playerId,
      category,
      difficulty: 'hard',
      result: 'wrong',
      size: 3,
      targetId: null,
      changed: false,
    });
    for (const seat of game.seats) expect('lastCall' in phoneView(game, seat.id), seat.name).toBe(false);

    game.changeLastCall(1, 'correct');
    expect(hostView(game, null).lastCall).toMatchObject({ turn: 1, result: 'correct', changed: true });
    expect(hostView(game, null).players.find((player) => player.id === playerId)).toMatchObject({ step: 3 });
    expect(phoneView(game, readerId).players.find((player) => player.id === playerId)).toMatchObject({ step: 3 });
  });

  it('names the player whose block was at stake when the last call was a challenge', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    const { playerId, readerId } = game.turn!;
    const [block] = giveTower(game, readerId, [['Sports', 'medium']]);
    game.challenge(playerId, readerId, block.id);
    game.rule(game.turn!.readerId, 'correct');
    expect(hostView(game, null).lastCall).toEqual({
      turn: 1,
      playerId,
      category: 'Sports',
      difficulty: 'medium',
      result: 'correct',
      size: 2,
      targetId: readerId,
      changed: false,
    });
  });

  it('keeps the answer hidden when a change at the TV ends the game in the middle of a question', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    const { playerId, readerId } = game.turn!;
    const bystander = game.seats.find((seat) => seat.id !== playerId && seat.id !== readerId)!;
    giveTower(game, bystander.id, [
      ['History', 'hard'],
      ['Science', 'hard'],
      ['Sports', 'hard'],
      ['Geography', 'hard'],
      ['Literature', 'hard'],
    ]);
    spinToCategory(game);
    game.chooseDifficulty(playerId, 'medium');
    const question = game.turn!.question!;
    expect(phoneView(game, readerId).card).not.toBeNull();

    game.addBlock(bystander.id, 'Technology', 'easy');
    expect(game.phase).toBe('finished');
    for (const view of [...game.seats.map((seat) => phoneView(game, seat.id)), hostView(game, null)]) {
      expect(view.winnerId).toBe(bystander.id);
      expect(view.turn!.answer).toBeNull();
      expect(JSON.stringify(view)).not.toContain(question.question);
    }
    expect(phoneView(game, readerId).card).toBeNull();
  });

  it('sends every screen the length of the game', () => {
    const game = newGame();
    expect(hostView(game, null).rules.trackLength).toBe(16);
    game.setGameLength(12);
    expect(hostView(game, null).rules.trackLength).toBe(12);
    expect(phoneView(game, null).rules.trackLength).toBe(12);
  });
});
