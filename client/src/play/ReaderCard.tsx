// The reader's view: the question to read aloud, the answer, and the ruling buttons.
// Only the reader's phone is ever sent the question.

import { useEffect, useState } from 'react';
import { difficultyLabel } from '../../../shared/config';
import type { PhoneView, Ruling } from '../../../shared/types';
import { Icon } from '../icons';
import { socket } from '../socket';
import { CategoryName, Clock, cx, findPlayer, Name } from '../ui';
import { keepScreenAwake } from '../wakeLock';

export function ReaderCard({ view, clockOffset }: { view: PhoneView; clockOffset: number }) {
  const card = view.card!;
  const turn = view.turn!;
  const player = findPlayer(view, turn.playerId);
  const challenge = turn.challenge;
  const target = findPlayer(view, challenge?.targetId);
  const timeUp = view.phase === 'ruling';
  const [ruled, setRuled] = useState(false);

  // If nothing happened after a tap (a lost message), let the reader tap again.
  useEffect(() => {
    if (!ruled) return;
    const timer = window.setTimeout(() => setRuled(false), 4000);
    return () => window.clearTimeout(timer);
  }, [ruled]);

  const rule = (ruling: Ruling) => {
    keepScreenAwake();
    setRuled(true);
    socket.emit('rule', ruling);
  };

  return (
    <div className="reader">
      {challenge && (
        <p className="challenge-banner">
          <Icon name="swords" />
          <span>
            Challenge: <Name player={player} /> is after{' '}
            {/* With two players, the reader is the one whose block is at stake. */}
            {challenge.targetId === view.me?.id ? (
              'your'
            ) : (
              <>
                <Name player={target} />
                's
              </>
            )}{' '}
            {challenge.block.category} block.
          </span>
        </p>
      )}
      {/* When time runs out, the words and the clock change in place, so no button moves under a finger. */}
      <div className="reader-head">
        <div>
          {timeUp ? (
            <p className="kicker reader-time-up">Time's up. Make the call.</p>
          ) : (
            <p className="kicker">
              Read this aloud to <Name player={player} />
            </p>
          )}
          <p className={cx('reader-meta', turn.difficulty && `d-${turn.difficulty}`)}>
            {turn.category && <CategoryName category={turn.category} />}
            {turn.difficulty && <span className="difficulty-tag">{difficultyLabel(turn.difficulty)}</span>}
          </p>
        </div>
        <div className={cx('reader-clock', timeUp && 'is-up')}>
          {timeUp ? (
            <div className="clock clock-mini clock-stopped is-low" aria-hidden="true">
              <span className="clock-number">0</span>
            </div>
          ) : (
            <Clock deadline={turn.deadline} clockOffset={clockOffset} totalSeconds={view.rules.answerSeconds} className="clock-mini" />
          )}
          <span>{timeUp ? "time's up" : 'to answer'}</span>
        </div>
      </div>
      <p className="reader-question plate">{card.question}</p>
      <div className="reader-answer">
        <span className="label">Answer</span>
        <strong>{card.answer}</strong>
        {card.accepted.length > 0 && (
          <p>
            <span className="label">Also accept</span>
            {card.accepted.join(' · ')}
          </p>
        )}
        {card.pronunciation && (
          <p>
            <span className="label">Say it</span>
            {card.pronunciation}
          </p>
        )}
      </div>
      <div className="ruling-buttons">
        <button className="btn btn-big btn-good" disabled={ruled} onClick={() => rule('correct')}>
          Correct
        </button>
        <button className="btn btn-big btn-bad" disabled={ruled} onClick={() => rule('wrong')}>
          Not quite
        </button>
      </div>
      <button className="btn btn-skip" disabled={ruled} onClick={() => rule('skip')}>
        Skip: bad question
      </button>
    </div>
  );
}
