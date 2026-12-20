// Builds what each screen is allowed to see.
// The question text goes only to the reader's phone, and the answer to everyone else
// only once the turn is revealed. How each person voted stays secret until the vote closes.

import type { HostView, PhoneView, PublicView } from '../shared/types';
import type { Game } from './game';

export function publicView(game: Game): PublicView {
  const { turn, settings } = game;
  const revealed = game.phase === 'reveal' || game.phase === 'finished';
  return {
    phase: game.phase,
    players: game.seats.map(({ id, name, color, step, blocks, challengesLeft, connected, away }) => ({
      id,
      name,
      color,
      step,
      blocks,
      challengesLeft,
      connected,
      away,
    })),
    turn: turn && {
      number: turn.number,
      playerId: turn.playerId,
      readerId: turn.readerId,
      challenge: turn.challenge,
      block: turn.block,
      spin: turn.spin,
      wedge: turn.wedge,
      options: turn.options,
      vote: turn.vote && {
        voterIds: turn.vote.voterIds,
        votedIds: [...turn.vote.ballots.keys()],
        deadline: game.phase === 'vote' ? turn.vote.deadline : null,
        tally: turn.vote.tally,
        random: turn.vote.random,
      },
      category: turn.category,
      difficulty: turn.difficulty,
      deadline: game.phase === 'answer' ? turn.deadline : null,
      result: turn.result,
      // A game that a change at the TV ended in the middle of a turn has no ruling: its answer stays hidden.
      answer: revealed && turn.result !== null && turn.question ? turn.question.answer : null,
      fromStep: turn.fromStep,
      toStep: turn.toStep,
    },
    winnerId: game.winnerId,
    rules: {
      trackLength: settings.trackLength,
      stepsFor: settings.stepsFor,
      challengesPerGame: settings.challengesPerGame,
      voteSeconds: settings.voteSeconds,
      answerSeconds: settings.answerSeconds,
      minPlayers: settings.minPlayers,
      maxPlayers: settings.maxPlayers,
    },
    canStart: game.canStart(),
    serverNow: Date.now(),
  };
}

export function hostView(game: Game, lanOrigin: string | null): HostView {
  const call = game.lastCall;
  return {
    ...publicView(game),
    role: 'host',
    lanOrigin,
    lastCall: call && {
      turn: call.turn,
      playerId: call.playerId,
      category: call.category,
      difficulty: call.difficulty,
      result: call.result,
      size: call.size,
      targetId: call.challenge?.targetId ?? null,
      changed: call.changed,
    },
  };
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
    me: seat && { id: seat.id, name: seat.name, removed: seat.away && seat.removed },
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
    myVote: (seat && game.phase === 'vote' && turn?.vote?.ballots.get(seat.id)) || null,
  };
}
