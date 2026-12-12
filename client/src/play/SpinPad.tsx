// The spin pad: the player who is up flicks the wheel with a finger, or taps a button to spin it.
// Instead of spinning, they can challenge for a block in a taller tower.

import { useEffect, useState } from 'react';
import { canChallenge } from '../../../shared/config';
import type { PhoneView } from '../../../shared/types';
import { Icon } from '../icons';
import { socket } from '../socket';
import { cx, findPlayer, Name, Pips } from '../ui';
import { keepScreenAwake } from '../wakeLock';
import { Wheel } from '../Wheel';
import { ChallengePicker } from './ChallengePicker';

export function SpinPad({ view, clockOffset }: { view: PhoneView; clockOffset: number }) {
  const turn = view.turn!;
  const me = findPlayer(view, view.me?.id);
  const reader = findPlayer(view, turn.readerId);
  const [flicked, setFlicked] = useState(false);
  const [tooSlow, setTooSlow] = useState(false);
  /** True while the player is choosing a block to challenge for, in place of the wheel. */
  const [challenging, setChallenging] = useState(false);
  const spinning = view.phase === 'spinning';

  // If nothing happened after a flick (a lost message), let the player flick again.
  useEffect(() => {
    if (!flicked) return;
    const timer = window.setTimeout(() => setFlicked(false), 5000);
    return () => window.clearTimeout(timer);
  }, [flicked]);

  const spin = (strength: number) => {
    keepScreenAwake();
    setFlicked(true);
    setTooSlow(false);
    socket.emit('spin', strength);
  };

  // A challenge takes one of the player's challenges, and a taller tower to take a block from.
  // With challenges switched off (0 in the settings), the button and its note are left out. Once
  // a player has used theirs up, the button goes and the note says so.
  const perGame = view.rules.challengesPerGame;
  const challengesOn = perGame > 0;
  const challengesLeft = me?.challengesLeft ?? 0;
  const usedUp = challengesLeft <= 0;
  const hasTarget = me !== undefined && view.players.some((player) => canChallenge(me, player));
  const challengeNote = usedUp
    ? perGame === 1
      ? 'You have used your challenge for this game.'
      : 'You have no challenges left in this game.'
    : hasTarget
      ? 'Or challenge for a block from a taller tower.'
      : 'No taller tower to challenge yet.';

  if (challenging && !spinning) return <ChallengePicker view={view} onBack={() => setChallenging(false)} />;

  return (
    <div className="spin-pad">
      <p className="kicker">Your turn!</p>
      <h1>{spinning ? 'Spinning… watch the TV!' : 'Flick the wheel!'}</h1>
      <Wheel
        spin={turn.spin}
        clockOffset={clockOffset}
        onFlick={spinning || flicked ? undefined : spin}
        onWeakFlick={() => setTooSlow(true)}
        className="wheel-phone"
      />
      {/* Once the wheel spins, the buttons hide but keep their room, so the wheel doesn't jump. */}
      <div className={cx('spin-controls', spinning && 'is-hidden')} inert={spinning}>
        <p className={cx('spin-hint', tooSlow && 'is-warning')}>
          {tooSlow ? 'Faster! Swipe it round and let go.' : 'Swipe it round with your finger and let go. A harder flick spins longer.'}
        </p>
        <div className="spin-actions">
          <button className="btn spin-button" disabled={flicked} onClick={() => spin(0.45 + Math.random() * 0.4)}>
            Just spin it for me
          </button>
          {challengesOn && !usedUp && (
            <button
              className="btn btn-duel challenge-button"
              disabled={flicked || !hasTarget}
              onClick={() => {
                keepScreenAwake();
                setChallenging(true);
              }}
            >
              <span>
                <Icon name="swords" /> Challenge
              </span>
              <Pips left={challengesLeft} total={perGame} />
            </button>
          )}
        </div>
        {challengesOn && <p className="challenge-reason">{challengeNote}</p>}
      </div>
      <p className="muted spin-reader">
        <Name player={reader} /> reads this turn.
      </p>
    </div>
  );
}
