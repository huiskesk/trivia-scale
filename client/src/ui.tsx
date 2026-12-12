// Small pieces shared by the TV and phone screens.

import { useEffect, useMemo, useReducer, type CSSProperties, type ReactNode, type Ref } from 'react';
import { difficultyLabel, FAMILYS_CHOICE, PLAYERS_CHOICE, type Category, type Wedge } from '../../shared/config';
import type { Block, PlayerInfo, PublicView } from '../../shared/types';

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

/** Icons for every wedge of the wheel: the categories, plus the two choice wedges. */
export const WEDGE_ICONS: Record<Wedge, string> = {
  ...CATEGORY_ICONS,
  [PLAYERS_CHOICE]: '🙋',
  [FAMILYS_CHOICE]: '👪',
};

/**
 * Each category's color as [light, main, dark]: blocks and buttons shade from light at the top to
 * dark at the bottom. The ten hues are spread round the color wheel so no two look alike.
 */
export const CATEGORY_COLORS: Record<Category, [string, string, string]> = {
  History: ['#f87171', '#dc2626', '#991b1b'],
  Geography: ['#4ade80', '#16a34a', '#166534'],
  Science: ['#60a5fa', '#2563eb', '#1e3a8a'],
  Literature: ['#e3a857', '#b7791f', '#7c4a0c'],
  Philosophy: ['#a78bfa', '#7c3aed', '#4c1d95'],
  'Art & Music': ['#f472b6', '#db2777', '#9d174d'],
  Sports: ['#2dd4bf', '#0d9488', '#115e59'],
  Automotive: ['#fb923c', '#ea580c', '#9a3412'],
  Technology: ['#38bdf8', '#0284c7', '#075985'],
  Entertainment: ['#e879f9', '#c026d3', '#86198f'],
};

/** Wedge colors as [light, main, dark]. Neighbors on the wheel never share a hue, and the two choice wedges are light. */
export const WEDGE_COLORS: Record<Wedge, [string, string, string]> = {
  ...CATEGORY_COLORS,
  [PLAYERS_CHOICE]: ['#fff3bf', '#facc15', '#d39e00'],
  [FAMILYS_CHOICE]: ['#ffffff', '#e2e8f0', '#a9b4c7'],
};

/** Lets CSS use a category's colors as var(--cat-hi), var(--cat) and var(--cat-lo). */
export function categoryStyle(category: Category): CSSProperties {
  const [hi, main, lo] = CATEGORY_COLORS[category];
  return { '--cat-hi': hi, '--cat': main, '--cat-lo': lo } as CSSProperties;
}

/** A category's icon and name. */
export function CategoryName({ category }: { category: Category }) {
  return <WedgeName wedge={category} />;
}

/** A wedge's icon and name. */
export function WedgeName({ wedge }: { wedge: Wedge }) {
  return (
    <>
      <span className="category-icon" aria-hidden="true">
        {WEDGE_ICONS[wedge]}
      </span>
      {wedge}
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

/** The night sky behind every screen: a glow that drifts slowly, and stars that twinkle. */
export function Sky() {
  return (
    <div className="sky" aria-hidden="true">
      <i className="sky-glow" />
      <i className="sky-stars" />
      <i className="sky-stars sky-stars-far" />
    </div>
  );
}

/**
 * One block of a tower. Its height is its size (1, 2 or 3 steps) times the CSS variable --unit,
 * which the tower around it sets. Its color and icon are its category's.
 */
export function BlockView(props: {
  block: Pick<Block, 'category' | 'difficulty' | 'size'> & Partial<Pick<Block, 'wonFrom'>>;
  className?: string;
  style?: CSSProperties;
  /** Show the category's name beside the icon (where there is room, as on a phone). */
  label?: boolean;
  blockRef?: Ref<HTMLDivElement>;
  children?: ReactNode;
}) {
  const { block } = props;
  return (
    <div
      ref={props.blockRef}
      className={cx('block', `d-${block.difficulty}`, block.wonFrom && 'is-won', props.className)}
      style={{ ...categoryStyle(block.category), '--size': block.size, ...props.style } as CSSProperties}
      title={`${block.category} · ${difficultyLabel(block.difficulty)}`}
    >
      <span className="block-icon" aria-hidden="true">
        {CATEGORY_ICONS[block.category]}
      </span>
      {props.label && <span className="block-label">{block.category}</span>}
      {props.children}
    </div>
  );
}

/** A player's round token: their initials in a ring of their color. */
export function Avatar({ player, mark, className }: { player: PlayerInfo | undefined; mark: string; className?: string }) {
  return (
    <span className={cx('avatar', className)} style={playerStyle(player?.color)} title={player?.name}>
      {mark}
    </span>
  );
}

/** The challenges a player has left, as lit and spent diamonds. */
export function Pips({ left, total, className }: { left: number; total: number; className?: string }) {
  // With challenges switched off (0 in the settings), there is nothing to count.
  if (total <= 0) return null;
  return (
    <span
      className={cx('pips', className)}
      role="img"
      aria-label={`${left} of ${total} ${total === 1 ? 'challenge' : 'challenges'} left`}
    >
      {Array.from({ length: total }, (_, index) => (
        <i key={index} className={cx('pip', index < left && 'is-lit')} />
      ))}
    </span>
  );
}

const CONFETTI_COLORS = ['#ffcf4a', '#fb7185', '#38bdf8', '#4ade80', '#a78bfa', '#fb923c', '#f472b6', '#ffffff'];

/**
 * Confetti. "rain" falls from the top for as long as it is shown; "burst" flies out from the
 * middle once. It fills the nearest positioned parent and never blocks taps.
 */
export function Confetti({ mode = 'rain', count = 70 }: { mode?: 'rain' | 'burst'; count?: number }) {
  const pieces = useMemo(
    () =>
      Array.from({ length: count }, (_, index) => {
        const angle = Math.random() * Math.PI * 2;
        const reach = 18 + Math.random() * 42;
        return {
          key: index,
          style: {
            '--x': `${(Math.random() * 100).toFixed(1)}%`,
            '--dx': `${(Math.cos(angle) * reach).toFixed(1)}`,
            '--dy': `${(Math.sin(angle) * reach - 12).toFixed(1)}`,
            '--delay': `${(Math.random() * (mode === 'rain' ? 4 : 0.12)).toFixed(2)}s`,
            '--time': `${(mode === 'rain' ? 3.2 + Math.random() * 2.6 : 1.3 + Math.random() * 0.9).toFixed(2)}s`,
            '--spin': `${Math.round(360 + Math.random() * 720) * (Math.random() < 0.5 ? -1 : 1)}deg`,
            '--sway': `${(Math.random() * 12 - 6).toFixed(1)}`,
            '--color': CONFETTI_COLORS[index % CONFETTI_COLORS.length],
            '--w': `${(0.6 + Math.random() * 0.7).toFixed(2)}`,
          } as CSSProperties,
        };
      }),
    [mode, count],
  );
  return (
    <div className={cx('confetti', `confetti-${mode}`)} aria-hidden="true">
      {pieces.map((piece) => (
        <i key={piece.key} style={piece.style} />
      ))}
    </div>
  );
}

/**
 * One or two letters for each player's token: "Kevin" → K, "Grandma Jo" → GJ, "Player 2" → P2.
 * When two one-word names start with the same letter, both get two letters: Ke, Ka.
 */
export function initials(names: string[]): string[] {
  const words = names.map((name) => name.trim().split(/\s+/).filter(Boolean));
  const firstLetter = (word: string | undefined) => (word ? Array.from(word)[0].toUpperCase() : '?');
  const short = words.map((parts) =>
    parts.length > 1 ? firstLetter(parts[0]) + firstLetter(parts[parts.length - 1]) : firstLetter(parts[0]),
  );
  return short.map((mark, index) => {
    const clashes = short.some((other, otherIndex) => otherIndex !== index && other === mark);
    if (!clashes || words[index].length !== 1) return mark;
    const letters = Array.from(words[index][0]);
    return letters[0].toUpperCase() + (letters[1] ?? '').toLowerCase();
  });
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
