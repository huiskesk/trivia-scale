// Small pieces shared by the TV and phone screens.

import { useEffect, useMemo, useReducer, useRef, type CSSProperties, type ReactNode, type Ref } from 'react';
import { difficultyLabel, FAMILYS_CHOICE, PLAYERS_CHOICE, type Category, type Wedge } from '../../shared/config';
import type { Block, PlayerInfo, PublicView } from '../../shared/types';
import { Icon, type IconName } from './icons';

/** Joins class names, skipping empty ones. */
export function cx(...names: Array<string | false | null | undefined>): string {
  return names.filter(Boolean).join(' ');
}

/** A number in Roman numerals (4 → IV), for the marks on the towers' scale and the turn count. */
export function roman(value: number): string {
  const parts: Array<[number, string]> = [
    [1000, 'M'],
    [900, 'CM'],
    [500, 'D'],
    [400, 'CD'],
    [100, 'C'],
    [90, 'XC'],
    [50, 'L'],
    [40, 'XL'],
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I'],
  ];
  // Roman numerals have no zero and no fractions: anything else is shown as it is.
  if (!Number.isInteger(value) || value < 1 || value > 3999) return String(value);
  let left = value;
  let numeral = '';
  for (const [amount, letters] of parts) {
    while (left >= amount) {
      numeral += letters;
      left -= amount;
    }
  }
  return numeral;
}

/** Lets CSS use a player's color as var(--player). */
export function playerStyle(color: string | undefined): CSSProperties {
  return { '--player': color ?? '#6a5843' } as CSSProperties;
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
export const CATEGORY_ICONS: Record<Category, IconName> = {
  History: 'temple',
  Geography: 'globe',
  Science: 'flask',
  Literature: 'book',
  Philosophy: 'owl',
  'Art & Music': 'lyre',
  Sports: 'medal',
  Automotive: 'car',
  Technology: 'cog',
  Entertainment: 'masks',
};

/** Icons for every wedge of the wheel: the categories, plus the two choice wedges. */
export const WEDGE_ICONS: Record<Wedge, IconName> = {
  ...CATEGORY_ICONS,
  [PLAYERS_CHOICE]: 'player',
  [FAMILYS_CHOICE]: 'family',
};

/**
 * Each category's color as [light, main, dark]: blocks and buttons shade from light at the top to
 * dark at the bottom. They are the colors of old marbles and painters' pigments (red marble, green
 * marble, lapis, ochre, porphyry, rose, verdigris, terracotta, azure and amethyst), spread round
 * the color wheel so no two look alike, and deep enough for cream lettering to read on them.
 */
export const CATEGORY_COLORS: Record<Category, [string, string, string]> = {
  History: ['#c4594a', '#a23a2c', '#7c2a20'],
  Geography: ['#5f9a6c', '#3f7a4d', '#2c5a38'],
  Science: ['#4f72c0', '#2c4f9e', '#1f3a78'],
  Literature: ['#c9983e', '#9c6d18', '#77500e'],
  Philosophy: ['#8c62ad', '#6b3f8f', '#4d2b6b'],
  'Art & Music': ['#d06f95', '#b34a73', '#8c3456'],
  Sports: ['#4a9a94', '#277873', '#1b5854'],
  Automotive: ['#d67842', '#b55222', '#8c3f18'],
  Technology: ['#559fcb', '#2a78aa', '#1d5a82'],
  Entertainment: ['#b95fbb', '#9a3a9c', '#742a76'],
};

/** Wedge colors as [light, main, dark]. Neighbors on the wheel never share a hue, and the two choice wedges are light: gold leaf and ivory. */
export const WEDGE_COLORS: Record<Wedge, [string, string, string]> = {
  ...CATEGORY_COLORS,
  [PLAYERS_CHOICE]: ['#f3e0a0', '#d9b556', '#a8802a'],
  [FAMILYS_CHOICE]: ['#fffaf0', '#efe5cf', '#cbbd9e'],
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
      <span className="category-icon">
        <Icon name={WEDGE_ICONS[wedge]} />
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

/**
 * What lies behind every screen. A phone is a page of parchment; the TV is a dark desk with two
 * pages lying on it. Which one is drawn follows the page (see main.tsx and theme.css).
 */
export function Backdrop() {
  return <div className="backdrop" aria-hidden="true" />;
}

/**
 * Where a block's marble veins start, so that no two blocks look cut from the same spot. The same
 * key always gives the same veins: a block keeps its look for the whole game.
 */
export function marbleStyle(key: string): CSSProperties {
  let hash = 7;
  for (let index = 0; index < key.length; index++) hash = (hash * 31 + key.charCodeAt(index)) >>> 0;
  return { '--vein-x': `${hash % 101}%`, '--vein-y': `${(hash >>> 7) % 101}%` } as CSSProperties;
}

/**
 * One block of a tower: a block of colored marble. Its height is its size (1, 2 or 3 steps) times
 * the CSS variable --unit, which the tower around it sets. Its color and icon are its category's.
 */
export function BlockView(props: {
  block: Pick<Block, 'category' | 'difficulty' | 'size'> & Partial<Pick<Block, 'id' | 'wonFrom'>>;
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
      style={
        {
          ...categoryStyle(block.category),
          ...marbleStyle(block.id ?? `${block.category}${block.size}`),
          '--size': block.size,
          ...props.style,
        } as CSSProperties
      }
      title={`${block.category} · ${difficultyLabel(block.difficulty)}`}
    >
      <span className="block-icon">
        <Icon name={CATEGORY_ICONS[block.category]} />
      </span>
      {props.label && <span className="block-label">{block.category}</span>}
      {/* A block won in a challenge carries a small crossed-swords mark. */}
      {block.wonFrom && <Icon name="swords" className="block-won" />}
      {props.children}
    </div>
  );
}

/** A player's round token: a medallion in their color, stamped with their initials. */
export function Avatar({ player, mark, className }: { player: PlayerInfo | undefined; mark: string; className?: string }) {
  return (
    <span className={cx('avatar', className)} style={playerStyle(player?.color)} title={player?.name}>
      {mark}
    </span>
  );
}

/** The winner's token inside a gold laurel wreath. The font size around it sets how big it is. */
export function Laurels({ player, mark, className }: { player: PlayerInfo | undefined; mark: string; className?: string }) {
  return (
    <div className={cx('laurels', className)} aria-hidden="true">
      <Icon name="wreath" className="laurels-wreath" />
      <Avatar player={player} mark={mark} />
    </div>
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

/** Gold leaf, laurel leaves and a few red petals. */
const CONFETTI_COLORS = ['#d9b556', '#b08a2e', '#5d7d43', '#ecd58f', '#3f6b33', '#c9a348', '#a4281c', '#86a05c'];

/**
 * Confetti: gold leaf and laurel leaves. "rain" falls from the top for as long as it is shown;
 * "burst" flies out from the middle once. It fills the nearest positioned parent and never blocks taps.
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

/**
 * Milliseconds left until a deadline in server time. It is updated several times a second, and
 * also just as each whole second passes, so the number on a clock changes right on time.
 */
export function useTimeLeft(deadline: number | null, clockOffset: number): number | null {
  const [, rerender] = useReducer((count: number) => count + 1, 0);
  const offset = useRef(clockOffset);
  offset.current = clockOffset;
  useEffect(() => {
    if (deadline === null) return;
    let timer = 0;
    const sleep = () => {
      const left = deadline - (Date.now() + offset.current);
      timer = window.setTimeout(wake, left > 0 ? Math.min(200, (left % 1000) + 1) : 200);
    };
    const wake = () => {
      rerender();
      sleep();
    };
    sleep();
    return () => window.clearTimeout(timer);
  }, [deadline]);
  return deadline === null ? null : Math.max(0, deadline - (Date.now() + clockOffset));
}

interface ClockProps {
  deadline: number | null;
  clockOffset: number;
  totalSeconds: number;
  className?: string;
}

/** The answer countdown: a dial whose gold ring empties, with the seconds in the middle. */
export function Clock(props: ClockProps) {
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
        {/* Twelve small marks inside the ring, like the hours on a dial. */}
        <circle className="clock-marks" cx="50" cy="50" r="35.5" pathLength="120" />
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
