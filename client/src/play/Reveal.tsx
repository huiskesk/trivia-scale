// The end of a turn and the end of a game. The reveal says whether the answer was right, shows
// the answer, and tells what happened to the towers. The finished screen names the winner.

import type { ReactNode } from 'react';
import type { PhoneView } from '../../../shared/types';
import { Icon } from '../icons';
import { socket } from '../socket';
import { BlockView, Confetti, cx, findPlayer, initials, Laurels, Name } from '../ui';
import { blockPhrase } from './parts';
import { Standings } from './Standings';

export function Reveal({ view }: { view: PhoneView }) {
  const me = view.me!;
  const turn = view.turn!;
  const { trackLength } = view.rules;
  const player = findPlayer(view, turn.playerId);
  const challenge = turn.challenge;
  const target = findPlayer(view, challenge?.targetId);
  const isUp = turn.playerId === me.id;
  const isTarget = challenge?.targetId === me.id;
  const correct = turn.result === 'correct';
  /** The block the player won: a new one, or the one taken in a challenge. Null after a wrong answer. */
  const won = turn.block;
  const from = turn.fromStep ?? 0;
  const to = turn.toStep ?? from;
  const reachedTop = won !== null && to >= trackLength;
  const change = (before: number | null, after: number | null) => (
    <b>
      {before ?? 0} <Icon name="arrow" />
      {/* Screen readers skip the arrow, so they are told "to" instead. */}
      <span className="spoken"> to </span> {after ?? 0}
    </b>
  );
  const topLine = (
    <p className="reveal-top">{isUp ? 'Your tower reached the top!' : <><Name player={player} />'s tower reached the top!</>}</p>
  );

  // What the answer did to the towers, in the words of whoever is holding this phone.
  let news: ReactNode;
  if (challenge) {
    const category = challenge.block.category;
    if (!won) {
      news = isTarget ? <p>You keep your block!</p> : <p>The block stays with <Name player={target} />.</p>;
    } else if (isUp) {
      news = (
        <>
          <p>
            You took <Name player={target} />
            's {category} block!
          </p>
          {reachedTop ? topLine : <p>Your tower: {change(from, to)}.</p>}
        </>
      );
    } else if (isTarget) {
      news = (
        <>
          <p>
            <Name player={player} /> took your {category} block.
          </p>
          <p>Your tower: {change(challenge.targetFromStep, challenge.targetToStep)}.</p>
          {reachedTop && topLine}
        </>
      );
    } else {
      news = (
        <>
          <p>
            <Name player={player} /> takes <Name player={target} />
            's {category} block.
          </p>
          {reachedTop && topLine}
        </>
      );
    }
  } else if (!won) {
    news = isUp ? (
      <p>No block this time. Your tower stays at {from}.</p>
    ) : (
      <p>
        No block this time. <Name player={player} />
        's tower stays at {from}.
      </p>
    );
  } else if (isUp) {
    news = (
      <>
        <p>You win {blockPhrase(won)} block!</p>
        {reachedTop ? (
          topLine
        ) : (
          <p>
            Your tower: {change(from, to)} of {trackLength}.
          </p>
        )}
      </>
    );
  } else {
    news = (
      <>
        <p>
          <Name player={player} /> wins {blockPhrase(won)} block: {change(from, to)}.
        </p>
        {reachedTop && topLine}
      </>
    );
  }

  // The block in the news: the one just won, or the one a lost challenge was for.
  const shown = won ?? challenge?.block ?? null;
  // Good news for this phone's player gets confetti: a block won, or a block kept.
  const celebrate = (isUp && won !== null) || (isTarget && won === null);

  return (
    <div className={cx('watching', 'reveal', correct ? 'is-correct' : 'is-wrong')}>
      {celebrate && (
        <div className="confetti-layer">
          <Confetti mode="burst" count={60} />
        </div>
      )}
      <div className="center-stack watching-main">
        <p className={challenge ? 'challenge-title' : 'kicker'}>
          {challenge ? (
            <>
              <Icon name="swords" /> Challenge
            </>
          ) : isUp ? (
            'Your answer'
          ) : (
            <>
              <Name player={player} />
              's answer
            </>
          )}
        </p>
        <h1 className="verdict">{correct ? 'Correct!' : 'Not quite'}</h1>
        <p className="reveal-answer plate">
          <span className="label">The answer:</span> <strong>{turn.answer}</strong>
        </p>
        {/* A block just won drops in. One that a challenge failed to take is faded, except on its owner's phone. */}
        {shown && (
          <div className={cx('stake', won ? 'is-gained' : !isTarget && 'is-missed')}>
            <BlockView block={shown} label />
          </div>
        )}
        <div className="reveal-news">{news}</div>
      </div>
      <Standings view={view} />
    </div>
  );
}

/** The game is over: who won, the final towers, and a button that takes everyone back to the lobby. */
export function Finished({ view }: { view: PhoneView }) {
  const winner = findPlayer(view, view.winnerId);
  const iWon = view.winnerId === view.me?.id;
  /** The letters on the winner's token. */
  const winnerMark = initials(view.players.map((player) => player.name))[view.players.findIndex((player) => player.id === view.winnerId)];
  return (
    <div className="watching finished">
      {iWon && (
        <div className="confetti-layer">
          <Confetti mode="rain" />
        </div>
      )}
      <div className="center-stack watching-main">
        {/* The winner's token inside a laurel wreath. */}
        {winner ? (
          <Laurels player={winner} mark={winnerMark ?? '?'} className="trophy" />
        ) : (
          <div className="trophy" aria-hidden="true">
            <Icon name="laurel" />
          </div>
        )}
        <h1>
          {iWon ? (
            'You win!'
          ) : (
            <>
              <Name player={winner} /> wins!
            </>
          )}
        </h1>
        <p>
          {iWon ? (
            'Your tower reached the top!'
          ) : (
            <>
              <Name player={winner} />
              's tower reached the top.
            </>
          )}
        </p>
        <button className="btn btn-primary btn-big" onClick={() => socket.emit('backToLobby')}>
          Play again
        </button>
        <p className="muted">Everyone goes back to the lobby for a new game.</p>
      </div>
      <Standings view={view} ranked />
    </div>
  );
}
