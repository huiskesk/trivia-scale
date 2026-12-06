// Builds what each screen is allowed to see.
// The question text goes only to the reader's phone, and the answer to everyone else
// only once the turn is revealed.

import type { HostView, PhoneView, PublicView } from '../shared/types';
import type { Game } from './game';

export function publicView(game: Game): PublicView {
  const { turn, settings } = game;
  const revealed = game.phase === 'reveal' || game.phase === 'finished';
  return {
    phase: game.phase,
    players: game.seats.map(({ id, name, color, step, connected }) => ({ id, name, color, step, connected })),
    turn: turn && {
      number: turn.number,
      playerId: turn.playerId,
      readerId: turn.readerId,
      category: turn.category,
      difficulty: turn.difficulty,
      deadline: game.phase === 'answer' ? turn.deadline : null,
      result: turn.result,
      answer: revealed && turn.question ? turn.question.answer : null,
      fromStep: turn.fromStep,
      toStep: turn.toStep,
    },
    winnerId: game.winnerId,
    rules: {
      trackLength: settings.trackLength,
      stepsFor: settings.stepsFor,
      answerSeconds: settings.answerSeconds,
      minPlayers: settings.minPlayers,
      maxPlayers: settings.maxPlayers,
    },
    serverNow: Date.now(),
  };
}

export function hostView(game: Game, lanOrigin: string | null): HostView {
  return { ...publicView(game), role: 'host', lanOrigin, canStart: game.canStart() };
}

export function phoneView(game: Game, seatId: string | null): PhoneView {
  const seat = game.seatById(seatId);
  const turn = game.turn;
  const questionIsLive = game.phase === 'answer' || game.phase === 'ruling';
  const isReader = seat !== null && turn !== null && turn.readerId === seat.id;
  const question = isReader && questionIsLive ? turn.question : null;

  return {
    ...publicView(game),
    role: 'phone',
    me: seat && { id: seat.id, name: seat.name },
    names: seat
      ? []
      : game.nameChoices().map(({ name, seat: holder }) => ({
          name,
          status: !holder ? 'free' : holder.connected ? 'online' : 'offline',
        })),
    canJoin: game.phase === 'lobby' && game.seats.length < game.settings.maxPlayers,
    card: question && {
      question: question.question,
      answer: question.answer,
      accepted: question.accepted,
      pronunciation: question.pronunciation,
    },
  };
}
