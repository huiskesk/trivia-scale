import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hostView, phoneView } from '../server/views';
import { startedGame } from './helpers';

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

  it('shows the name picker to a phone without a seat', () => {
    const game = startedGame(['Kevin', 'Ann', 'Ben']);
    game.setConnected(game.seats[0].id, true);
    const view = phoneView(game, null);
    expect(view.me).toBeNull();
    expect(view.canJoin).toBe(false);
    expect(view.names).toHaveLength(3);
    expect(view.names.find((choice) => choice.name === game.seats[0].name)?.status).toBe('online');
    expect(view.names.find((choice) => choice.name === game.seats[1].name)?.status).toBe('offline');
  });
});
