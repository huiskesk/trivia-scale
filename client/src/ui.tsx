// Small pieces shared by the TV and phone screens.

import { useEffect, useReducer, type CSSProperties } from 'react';
import type { Category } from '../../shared/config';
import type { PlayerInfo, PublicView } from '../../shared/types';

/** Joins class names, skipping empty ones. */
export function cx(...names: Array<string | false | null | undefined>): string {
  return names.filter(Boolean).join(' ');
}

/** Lets CSS use a player's color as var(--player). */
export function playerStyle(color: string | undefined): CSSProperties {
  return { '--player': color ?? '#a7b1d8' } as CSSProperties;
}

export function findPlayer(view: PublicView, id: string | null | undefined): PlayerInfo | undefined {
  return view.players.find((player) => player.id === id);
}

/** A player's name in their color. */
export function Name({ player }: { player: PlayerInfo | undefined }) {
  return (
    <span className="name" style={{ color: player?.color }}>
      {player?.name ?? 'Someone'}
    </span>
  );
}

/** An icon for each category, so it can be recognized from across the room. */
export const CATEGORY_ICONS: Record<Category, string> = {
  History: '🏛️',
  Geography: '🌍',
  Science: '🔬',
  Literature: '📚',
  Philosophy: '🦉',
  'Art & Music': '🎨',
  Sports: '🏅',
  Automotive: '🚗',
  Technology: '💻',
  Entertainment: '🎬',
};

/** A category's icon and name. */
export function CategoryName({ category }: { category: Category }) {
  return (
    <>
      <span className="category-icon" aria-hidden="true">
        {CATEGORY_ICONS[category]}
      </span>
      {category}
    </>
  );
}

export function Brand() {
  return (
    <span className="brand">
      Trivia <span>Scale</span>
    </span>
  );
}

/** Milliseconds left until a deadline in server time, updated several times a second. */
export function useTimeLeft(deadline: number | null, clockOffset: number): number | null {
  const [, rerender] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    if (deadline === null) return;
    const timer = window.setInterval(rerender, 200);
    return () => window.clearInterval(timer);
  }, [deadline]);
  return deadline === null ? null : Math.max(0, deadline - (Date.now() + clockOffset));
}

/** The answer countdown: a ring that empties, with the seconds in the middle. */
export function Clock(props: { deadline: number | null; clockOffset: number; totalSeconds: number; className?: string }) {
  const msLeft = useTimeLeft(props.deadline, props.clockOffset);
  if (msLeft === null) return null;
  const seconds = Math.ceil(msLeft / 1000);
  const fraction = Math.min(1, msLeft / (props.totalSeconds * 1000));
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  return (
    <div className={cx('clock', props.className, seconds <= 5 && 'is-low')} role="timer" aria-label={`${seconds} seconds left`}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle className="clock-ring" cx="50" cy="50" r={radius} />
        <circle
          className="clock-progress"
          cx="50"
          cy="50"
          r={radius}
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - fraction)}
        />
      </svg>
      <span className="clock-number">{seconds}</span>
    </div>
  );
}
