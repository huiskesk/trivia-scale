// The game's own icons, drawn as simple engraved shapes in one color, so they match on every
// phone and TV (emoji look different on each device). Each is drawn on a 24 by 24 grid and takes
// the color of the text around it.

import type { ReactNode } from 'react';

export type IconName =
  | 'temple'
  | 'globe'
  | 'flask'
  | 'book'
  | 'owl'
  | 'lyre'
  | 'medal'
  | 'car'
  | 'cog'
  | 'masks'
  | 'player'
  | 'family'
  | 'swords'
  | 'laurel'
  | 'wreath'
  | 'shield'
  | 'hourglass'
  | 'check'
  | 'cross'
  | 'arrow'
  | 'back'
  | 'dots'
  | 'fleuron'
  | 'speaker'
  | 'speaker-off'
  | 'expand'
  | 'shrink';

/** A point `radius` from (cx, cy), at `degrees` clockwise from straight up. */
function polar(cx: number, cy: number, radius: number, degrees: number): [number, number] {
  const radians = (degrees * Math.PI) / 180;
  return [cx + radius * Math.sin(radians), cy - radius * Math.cos(radians)];
}

const at = ([x, y]: [number, number]) => `${x.toFixed(2)} ${y.toFixed(2)}`;

/** A circle as part of a path, so it can cut a hole in a filled shape. */
const ring = (cx: number, cy: number, radius: number) =>
  `M${cx} ${cy - radius}a${radius} ${radius} 0 1 0 0.01 0Z`;

/** A cog wheel with a hole in the middle. */
function cogPath(): string {
  const teeth = 8;
  const tip = 10.6;
  const root = 7.7;
  let path = '';
  for (let tooth = 0; tooth < teeth; tooth++) {
    const angle = (tooth * 360) / teeth;
    path += `${tooth === 0 ? 'M' : 'A7.7 7.7 0 0 1 '}${at(polar(12, 12, root, angle - 12.5))}`;
    path += `L${at(polar(12, 12, tip, angle - 7.5))}L${at(polar(12, 12, tip, angle + 7.5))}L${at(polar(12, 12, root, angle + 12.5))}`;
  }
  return `${path}A7.7 7.7 0 0 1 ${at(polar(12, 12, root, -12.5))}Z${ring(12, 12, 3.3)}`;
}

/** A five-pointed star. */
function starPath(cx: number, cy: number, outer: number, inner: number): string {
  let path = '';
  for (let point = 0; point < 10; point++) {
    path += `${point === 0 ? 'M' : 'L'}${at(polar(cx, cy, point % 2 === 0 ? outer : inner, point * 36))}`;
  }
  return `${path}Z`;
}

/** One leaf: an almond from its base, pointing `degrees` clockwise from straight up. */
function leaf(base: [number, number], degrees: number, length: number, width: number): string {
  const radians = (degrees * Math.PI) / 180;
  const along: [number, number] = [Math.sin(radians), -Math.cos(radians)];
  const across: [number, number] = [-along[1], along[0]];
  const tip: [number, number] = [base[0] + along[0] * length, base[1] + along[1] * length];
  const bulge = (side: number): [number, number] => [
    base[0] + along[0] * length * 0.45 + across[0] * width * side,
    base[1] + along[1] * length * 0.45 + across[1] * width * side,
  ];
  return `M${at(base)}Q${at(bulge(1))} ${at(tip)}Q${at(bulge(-1))} ${at(base)}Z`;
}

/**
 * A laurel wreath: two branches that rise from the bottom and nearly meet at the top. Each branch
 * has `pairs` pairs of leaves, and `size` scales the leaves: few big leaves read well when the
 * wreath is small, and many fine ones look better when it is drawn large.
 */
function laurelPaths(pairs: number, size: number): { leaves: string; stems: string } {
  const radius = 8;
  const step = 150 / pairs;
  let leaves = '';
  for (const side of [1, -1]) {
    // Angles run from the bottom (180) up the side to near the top.
    for (let pair = 0; pair < pairs; pair++) {
      const angle = 180 + side * (20 + pair * step);
      const base = polar(12, 12.4, radius, angle);
      // The way the branch is growing here, and leaves leaning out of and into the ring.
      const growing = angle + side * 90;
      leaves += leaf(base, growing + side * 40, 5.3 * size, 1.75 * size);
      leaves += leaf(base, growing - side * 34, 4.5 * size, 1.5 * size);
    }
    // The last leaf at the tip of the branch.
    const end = 180 + side * 170;
    leaves += leaf(polar(12, 12.4, radius, end - side * 8), end + side * 86, 4.6 * size, 1.5 * size);
  }
  const from = polar(12, 12.4, radius, 180 + 166);
  const to = polar(12, 12.4, radius, 180 - 166);
  // One stroke round the long way, through the bottom.
  const stems = `M${at(from)}A${radius} ${radius} 0 1 0 ${at(to)}`;
  return { leaves, stems };
}

const COG = cogPath();
const LAUREL = laurelPaths(5, 1);
const WREATH = laurelPaths(9, 0.74);
const MEDAL_STAR = starPath(12, 15.4, 3.5, 1.5);

const stroke = (width: number) =>
  ({ fill: 'none', stroke: 'currentColor', strokeWidth: width, strokeLinecap: 'round', strokeLinejoin: 'round' }) as const;

/** A loudspeaker seen from the side. With waves it is sounding; with a cross it is muted. */
const SPEAKER = <path d="M2.6 9.1H6.9L12.4 4.4V19.6L6.9 14.9H2.6Z" />;

/** One sword pointing straight up; the challenge mark crosses two of them. */
const SWORD = (
  <>
    <path d="M12 1.2L13.4 3.7V14.4H10.6V3.7Z" />
    <rect x="8.2" y="14.4" width="7.6" height="1.7" rx="0.6" />
    <rect x="11.05" y="16.1" width="1.9" height="3.5" />
    <circle cx="12" cy="20.8" r="1.45" />
  </>
);

/** What each icon is made of. Shapes are filled with the current color unless they say otherwise. */
const SHAPES: Record<IconName, ReactNode> = {
  // History: the front of a temple.
  temple: (
    <>
      <path d="M12 1.8L22.2 7.8H1.8Z" />
      <rect x="3" y="8.8" width="18" height="1.8" />
      <rect x="4" y="11.5" width="2.4" height="7" />
      <rect x="8.53" y="11.5" width="2.4" height="7" />
      <rect x="13.07" y="11.5" width="2.4" height="7" />
      <rect x="17.6" y="11.5" width="2.4" height="7" />
      <rect x="3" y="19.3" width="18" height="1.6" />
      <rect x="1.8" y="21.4" width="20.4" height="1.6" />
    </>
  ),
  // Geography: a globe on its stand.
  globe: (
    <>
      <circle cx="12" cy="10.4" r="7.7" {...stroke(1.7)} />
      <ellipse cx="12" cy="10.4" rx="3.3" ry="7.7" {...stroke(1.3)} />
      <path d="M4.4 10.4H19.6M5.7 6.4H18.3M5.7 14.4H18.3" {...stroke(1.3)} />
      <path d="M12 18.2V20.6M7.6 21.6H16.4" {...stroke(1.9)} />
    </>
  ),
  // Science: a flask, half full.
  flask: (
    <>
      <path d="M9.4 2.8H14.6M10.2 3V8.6L4.9 18.2C4.2 19.6 5.2 21.2 6.8 21.2H17.2C18.8 21.2 19.8 19.6 19.1 18.2L13.8 8.6V3" {...stroke(1.7)} />
      <path d="M8.1 14.4H15.9L18 18.3C18.4 19.1 17.9 20.1 17 20.1H7C6.1 20.1 5.6 19.1 6 18.3Z" />
      <circle cx="10.6" cy="11.4" r="0.95" />
      <circle cx="13.1" cy="9.6" r="0.7" />
    </>
  ),
  // Literature: an open book.
  book: (
    <>
      <path d="M11.2 6.2C9.2 4.6 6.2 4.2 2.6 4.8V18.6C6.2 18 9.2 18.4 11.2 20Z" />
      <path d="M12.8 6.2C14.8 4.6 17.8 4.2 21.4 4.8V18.6C17.8 18 14.8 18.4 12.8 20Z" />
    </>
  ),
  // Philosophy: the owl of Athena.
  owl: (
    <>
      <path
        fillRule="evenodd"
        d={`M5.9 3.2L8.7 5.3C9.7 4.8 10.8 4.6 12 4.6C13.2 4.6 14.3 4.8 15.3 5.3L18.1 3.2L18.5 8.4C19.1 9.8 19.4 11.3 19.4 12.9C19.4 17.5 16.2 20.9 12 20.9C7.8 20.9 4.6 17.5 4.6 12.9C4.6 11.3 4.9 9.8 5.5 8.4Z${ring(9, 10.4, 2.55)}${ring(15, 10.4, 2.55)}M12 12.4L13.2 14.6H10.8Z`}
      />
      <circle cx="9" cy="10.4" r="1.1" />
      <circle cx="15" cy="10.4" r="1.1" />
      <path d="M9.7 20.6V22.6M14.3 20.6V22.6" {...stroke(1.5)} />
    </>
  ),
  // Art & Music: a lyre.
  lyre: (
    <>
      <path d="M9.3 18.6C4.6 16.2 3.9 9.2 7.2 3.6M14.7 18.6C19.4 16.2 20.1 9.2 16.8 3.6" {...stroke(1.9)} />
      <circle cx="7.1" cy="3.5" r="1.25" />
      <circle cx="16.9" cy="3.5" r="1.25" />
      <path d="M5.5 7.2H18.5" {...stroke(1.7)} />
      <path d="M10 7.2V18M12 7.2V18M14 7.2V18" {...stroke(1)} />
      <path d="M7.9 17.8H16.1L15.1 21.8H8.9Z" />
    </>
  ),
  // Sports: a medal on its ribbon.
  medal: (
    <>
      <path d="M5.9 1.8H10L12.9 8L10.2 9.8Z" />
      <path d="M18.1 1.8H14L11.1 8L13.8 9.8Z" />
      <path fillRule="evenodd" d={`${ring(12, 15.4, 6.2)}${MEDAL_STAR}`} />
    </>
  ),
  // Automotive: a motor car.
  car: (
    <>
      <path
        fillRule="evenodd"
        d="M2.4 16V13Q2.4 11.6 3.9 11.4L7.1 11L9.3 7.6Q9.8 6.9 10.7 6.9H15.4Q16.3 6.9 16.8 7.6L18.9 10.8L20.4 11.2Q21.6 11.5 21.6 12.8V16H19.9A3.1 3.1 0 0 0 13.7 16H10.3A3.1 3.1 0 0 0 4.1 16ZM10.9 8.4H12.5V10.9H9.3ZM13.8 8.4H15.3L16.9 10.9H13.8Z"
      />
      <path fillRule="evenodd" d={`${ring(7.2, 16.3, 2.3)}${ring(7.2, 16.3, 0.8)}`} />
      <path fillRule="evenodd" d={`${ring(16.8, 16.3, 2.3)}${ring(16.8, 16.3, 0.8)}`} />
    </>
  ),
  // Technology: a cog wheel.
  cog: <path fillRule="evenodd" d={COG} />,
  // Entertainment: the two masks of the theatre, comedy in front of tragedy. The back mask is drawn
  // as only the part that shows, a little clear of the front one.
  masks: (
    <>
      <path
        fillRule="evenodd"
        d="M10 3.4C12.8 2.3 18.6 2.3 21.4 3.4V8.2C21.4 12.2 18.9 15.2 15.7 15.2L15.38 15.18C15.43 14.7 15.45 14.1 15.45 13.6V12.11Q16.97 12.02 18.5 12.7Q16.97 11 15.45 11.23V8.6A0.85 0.85 0 0 0 14.86 7.79C13.3 7.2 11.6 6.95 10 6.89ZM12.1 6.6Q13.3 5.4 14.6 6.7Q13.3 7.1 12.1 6.6ZM16.9 6.7Q18.2 5.4 19.4 6.6Q18.2 7.1 16.9 6.7Z"
      />
      <path
        fillRule="evenodd"
        d="M2.6 8.6C5.6 7.4 11.6 7.4 14.6 8.6V13.6C14.6 17.8 11.9 21 8.6 21C5.3 21 2.6 17.8 2.6 13.6ZM4.6 12Q6 10.5 7.5 12Q6 12.9 4.6 12ZM9.7 12Q11.2 10.5 12.6 12Q11.2 12.9 9.7 12ZM5.2 15.1Q8.6 16.7 12 15.1Q11.4 19 8.6 19Q5.8 19 5.2 15.1Z"
      />
    </>
  ),
  // Player's Choice: one person.
  player: (
    <>
      <circle cx="12" cy="7.4" r="4.1" />
      <path d="M3.8 21.2C3.8 16.6 7.4 13.6 12 13.6C16.6 13.6 20.2 16.6 20.2 21.2Z" />
    </>
  ),
  // Family's Choice: three people.
  family: (
    <>
      <circle cx="12" cy="8.2" r="3.3" />
      <path d="M5.7 21.2C5.7 17.2 8.4 14.6 12 14.6C15.6 14.6 18.3 17.2 18.3 21.2Z" />
      <circle cx="4.8" cy="9.6" r="2.4" />
      <path d="M0.7 19.6C0.7 16.6 2.5 14.4 4.8 14.4C5.8 14.4 6.7 14.7 7.4 15.3C5.5 16.6 4.4 18.4 4.2 19.6Z" />
      <circle cx="19.2" cy="9.6" r="2.4" />
      <path d="M23.3 19.6C23.3 16.6 21.5 14.4 19.2 14.4C18.2 14.4 17.3 14.7 16.6 15.3C18.5 16.6 19.6 18.4 19.8 19.6Z" />
    </>
  ),
  // A challenge: two crossed swords.
  swords: (
    <>
      <g transform="rotate(45 12 12)">{SWORD}</g>
      <g transform="rotate(-45 12 12)">{SWORD}</g>
    </>
  ),
  // Winning: a laurel wreath.
  laurel: (
    <>
      <path d={LAUREL.stems} {...stroke(0.9)} />
      <path d={LAUREL.leaves} />
      <circle cx="12" cy="20.9" r="1.25" />
    </>
  ),
  // The same wreath with finer leaves, for drawing large round the winner's token.
  wreath: (
    <>
      <path d={WREATH.stems} {...stroke(0.6)} />
      <path d={WREATH.leaves} />
      <path d="M12 19.6L13.5 20.9L12 22.2L10.5 20.9Z" />
    </>
  ),
  // A block that was defended.
  shield: (
    <>
      <path fillRule="evenodd" d={`M12 2.3L20 4.9V11C20 16.2 16.7 19.9 12 21.8C7.3 19.9 4 16.2 4 11V4.9Z${ring(12, 10.8, 3.7)}`} />
      <circle cx="12" cy="10.8" r="1.8" />
    </>
  ),
  // Time is up.
  hourglass: (
    <>
      <rect x="5" y="2.3" width="14" height="2.1" rx="0.5" />
      <rect x="5" y="19.6" width="14" height="2.1" rx="0.5" />
      <path
        d="M7.2 4.4V7C7.2 9.6 10.2 10.8 11.1 12C10.2 13.2 7.2 14.4 7.2 17V19.6M16.8 4.4V7C16.8 9.6 13.8 10.8 12.9 12C13.8 13.2 16.8 14.4 16.8 17V19.6"
        {...stroke(1.5)}
      />
      <path d="M8.6 19.6C8.9 17.6 10.8 16.2 12 15C13.2 16.2 15.1 17.6 15.4 19.6Z" />
      <path d="M9.4 7.6H14.6C14.2 9.2 12.9 10 12 11C11.1 10 9.8 9.2 9.4 7.6Z" />
    </>
  ),
  check: <path d="M4.6 12.8L9.8 18L19.6 6.4" {...stroke(2.8)} />,
  cross: <path d="M6 6L18 18M18 6L6 18" {...stroke(2.8)} />,
  arrow: <path d="M3.5 12H19M13.6 6.4L19.4 12L13.6 17.6" {...stroke(2.2)} />,
  back: <path d="M14.5 5L7.5 12L14.5 19" {...stroke(2.6)} />,
  dots: (
    <>
      <circle cx="4.6" cy="12" r="2.1" />
      <circle cx="12" cy="12" r="2.1" />
      <circle cx="19.4" cy="12" r="2.1" />
    </>
  ),
  // A printer's ornament: a lozenge between two leaves.
  fleuron: (
    <>
      <path d="M12 8.4L15.2 12L12 15.6L8.8 12Z" />
      <path d="M7.6 12C6.1 9.5 3.4 9.5 1.2 12C3.4 14.5 6.1 14.5 7.6 12Z" />
      <path d="M16.4 12C17.9 9.5 20.6 9.5 22.8 12C20.6 14.5 17.9 14.5 16.4 12Z" />
    </>
  ),
  // The TV's two tools: sound on, sound off, go full screen, leave full screen.
  speaker: (
    <>
      {SPEAKER}
      <path d="M15.4 8.7A4.7 4.7 0 0 1 15.4 15.3M18 5.9A8.6 8.6 0 0 1 18 18.1" {...stroke(1.9)} />
    </>
  ),
  'speaker-off': (
    <>
      {SPEAKER}
      <path d="M15.6 8.9L21.8 15.1M21.8 8.9L15.6 15.1" {...stroke(2.3)} />
    </>
  ),
  expand: <path d="M4 9.2V4H9.2M14.8 4H20V9.2M20 14.8V20H14.8M9.2 20H4V14.8" {...stroke(2.2)} />,
  shrink: <path d="M9.2 4V9.2H4M20 9.2H14.8V4M14.8 20V14.8H20M4 14.8H9.2V20" {...stroke(2.2)} />,
};

/** An icon as big as the text around it, in the text's color. It is decoration: screen readers skip it. */
export function Icon({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg className={className ? `icon ${className}` : 'icon'} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {SHAPES[name]}
    </svg>
  );
}

/** The shapes of an icon alone, for drawing inside another picture (the wheel). They fill a 24 by 24 square. */
export function iconShapes(name: IconName): ReactNode {
  return SHAPES[name];
}
