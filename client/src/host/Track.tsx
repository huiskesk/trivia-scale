// The climb track across the bottom of the TV: a staircase from Start to the Top,
// with each player's token on their step. Tokens slide when a player moves.

import type { CSSProperties } from 'react';
import type { PlayerInfo } from '../../../shared/types';
import { cx, playerStyle } from '../ui';

interface TrackProps {
  players: PlayerInfo[];
  trackLength: number;
  /** The player who is up, whose token is outlined. */
  upId: string | null;
  winnerId: string | null;
}

/** Height of a step's block, in vh: each step is a little higher than the one before. */
const blockHeight = (step: number) => 3.6 + step * 1.6;

export function Track({ players, trackLength, upId, winnerId }: TrackProps) {
  const columnWidth = 100 / (trackLength + 1);
  const steps = Array.from({ length: trackLength + 1 }, (_, step) => step);

  // Players on the same step stand on top of each other, in turn order.
  const stacks = new Map<number, string[]>();
  for (const player of players) stacks.set(player.step, [...(stacks.get(player.step) ?? []), player.id]);

  return (
    <section className="track" aria-label="Climb track" style={{ '--columns': trackLength + 1 } as CSSProperties}>
      {steps.map((step) => (
        <div
          key={step}
          className={cx('track-step', step === trackLength && 'is-top')}
          style={{ left: `${step * columnWidth}%`, width: `${columnWidth}%`, height: `${blockHeight(step)}vh` }}
        >
          <span className="track-label">{step === 0 ? 'Start' : step === trackLength ? 'Top' : step}</span>
        </div>
      ))}

      {players.map((player) => {
        const level = stacks.get(player.step)!.indexOf(player.id);
        return (
          <div
            key={player.id}
            className={cx('token', player.id === upId && 'is-up', player.id === winnerId && 'is-winner', !player.connected && 'is-offline')}
            style={
              {
                ...playerStyle(player.color),
                // Long names get a smaller font so they fit on their step (see .token span in styles.css).
                '--chars': player.name.length,
                left: `${player.step * columnWidth}%`,
                width: `${columnWidth}%`,
                bottom: `calc(${blockHeight(player.step) + 1.3}vh + ${level} * var(--token-gap))`,
              } as CSSProperties
            }
          >
            <span>{player.name}</span>
          </div>
        );
      })}
    </section>
  );
}
