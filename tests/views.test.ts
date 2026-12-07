import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FAMILYS_CHOICE } from '../shared/config';
import { hostView, phoneView } from '../server/views';
import { playUntilWedge, spinToCategory, startedGame } from './helpers';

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
});
