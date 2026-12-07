// The category wheel: 12 wedges, with a pointer at the top that ticks as each wedge goes by.
// The TV shows it big. The phone of the player who is up shows it too, and there a finger can
// flick it round: the harder the flick, the longer it spins. The server decides where it lands,
// and every screen animates the same spin from wherever its wheel happens to be.

import { useEffect, useLayoutEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { FAMILYS_CHOICE, PLAYERS_CHOICE, WHEEL, type Wedge } from '../../shared/config';
import type { SpinInfo } from '../../shared/types';
import { cx, WEDGE_COLORS, WEDGE_ICONS } from './ui';

const SLICE = 360 / WHEEL.length;
const RADIUS = 100;
/** Labels run along the radius between the hub and the icon. */
const LABEL_FROM = 22;
const LABEL_TO = 76;
/** Flick speeds, in degrees per millisecond: slower than this doesn't spin; this fast or faster is the hardest spin. */
const SLOWEST_FLICK = 0.25;
const FASTEST_FLICK = 1.6;

/** Where the wheel rests between spins, so the next spin starts where the last one stopped. */
let restingAngle = 0;

const mod = (value: number, by: number) => ((value % by) + by) % by;
/** Fast at first, then slowing to a stop, like a real wheel. */
const easeOut = (progress: number) => 1 - Math.pow(1 - progress, 3);

/** The angle (clockwise degrees) a spin ends at: whole turns in its direction, then on to its landing spot. */
export function spinEnd(from: number, spin: SpinInfo): number {
  const landing = -(spin.wedge + spin.offset) * SLICE;
  const extra = mod(spin.direction * (landing - from), 360);
  return from + spin.direction * (spin.turns * 360 + extra);
}

/** The wedge under the pointer when the wheel is turned to this angle. */
export function wedgeAt(angle: number): number {
  return Math.floor(mod(-angle, 360) / SLICE) % WHEEL.length;
}

/** A point on the wheel, `radius` from the middle, at `angle` degrees clockwise from the top. */
function point(angle: number, radius: number): string {
  const radians = (angle * Math.PI) / 180;
  return `${(radius * Math.sin(radians)).toFixed(2)} ${(-radius * Math.cos(radians)).toFixed(2)}`;
}

/** Long names go on two lines. */
const LABEL_LINES: Partial<Record<Wedge, string[]>> = {
  [PLAYERS_CHOICE]: ["Player's", 'Choice'],
  [FAMILYS_CHOICE]: ["Family's", 'Choice'],
  'Art & Music': ['Art &', 'Music'],
};

function labelSize(lines: string[]): number {
  const longest = Math.max(...lines.map((line) => line.length));
  return Math.min(9, (LABEL_TO - LABEL_FROM) / (longest * 0.62));
}

interface Drag {
  pointerId: number;
  centerX: number;
  centerY: number;
  /** The finger's angle around the middle at the last move. */
  fingerAngle: number;
  /** Recent wheel angles, to measure how fast the finger was going when it let go. */
  samples: Array<{ time: number; angle: number }>;
}

interface WheelProps {
  spin: SpinInfo | null;
  /** Add to Date.now() to get the server's clock. */
  clockOffset: number;
  /** Light up this wedge once the wheel has stopped on it. */
  landedWedge?: number | null;
  /** Called when a spin finishes, with its startedAt. */
  onStop?: (startedAt: number) => void;
  /** Lets a finger flick the wheel: called with the strength, from -1 to 1 (negative is counterclockwise). */
  onFlick?: (strength: number) => void;
  /** Called when a drag ends too slowly to count as a flick. */
  onWeakFlick?: () => void;
  className?: string;
}

export function Wheel({ spin, clockOffset, landedWedge = null, onStop, onFlick, onWeakFlick, className }: WheelProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const rotorRef = useRef<SVGGElement>(null);
  const pointerRef = useRef<SVGSVGElement>(null);
  const angle = useRef(restingAngle);
  const shownWedge = useRef(wedgeAt(restingAngle));
  const drag = useRef<Drag | null>(null);
  const coasting = useRef<number | null>(null);
  // The latest props, for animation frames that outlive a render.
  const latest = useRef({ clockOffset, onStop });
  latest.current = { clockOffset, onStop };
  const flickable = Boolean(onFlick) && !spin;

  /** Turns the wheel, and flicks the pointer each time a new wedge comes under it. */
  const turnTo = (value: number) => {
    angle.current = value;
    rotorRef.current?.setAttribute('transform', `rotate(${value.toFixed(2)})`);
    const under = wedgeAt(value);
    if (under !== shownWedge.current) {
      shownWedge.current = under;
      pointerRef.current?.animate?.([{ transform: 'rotate(-26deg)' }, { transform: 'rotate(0deg)' }], {
        duration: 160,
        easing: 'ease-out',
      });
    }
  };

  const stopCoasting = () => {
    if (coasting.current !== null) cancelAnimationFrame(coasting.current);
    coasting.current = null;
  };

  // Show the wheel where it rests before anything moves it.
  useLayoutEffect(() => {
    turnTo(angle.current);
    return stopCoasting;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Play each spin once, from wherever this wheel is now. A screen that loads in the middle of a
  // spin joins it part way through, and one that loads after it shows where it landed.
  const spinKey = spin?.startedAt ?? null;
  useEffect(() => {
    if (!spin) return;
    stopCoasting();
    const from = angle.current;
    const to = spinEnd(from, spin);
    const startedHere = spin.startedAt - latest.current.clockOffset;
    let frame = 0;
    const step = () => {
      const progress = Math.min(1, Math.max(0, (Date.now() - startedHere) / spin.duration));
      turnTo(from + (to - from) * easeOut(progress));
      if (progress < 1) {
        frame = requestAnimationFrame(step);
        return;
      }
      restingAngle = mod(to, 360);
      latest.current.onStop?.(spin.startedAt);
    };
    step();
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spinKey]);

  // ----- Flicking it with a finger -----

  const fingerAngle = (event: ReactPointerEvent, drag: { centerX: number; centerY: number }) =>
    (Math.atan2(event.clientX - drag.centerX, -(event.clientY - drag.centerY)) * 180) / Math.PI;

  const onPointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!flickable || !svgRef.current) return;
    const box = svgRef.current.getBoundingClientRect();
    const center = { centerX: box.left + box.width / 2, centerY: box.top + box.height / 2 };
    stopCoasting();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      pointerId: event.pointerId,
      ...center,
      fingerAngle: fingerAngle(event, center),
      samples: [{ time: event.timeStamp, angle: angle.current }],
    };
  };

  const onPointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    const current = drag.current;
    if (!current || event.pointerId !== current.pointerId) return;
    const now = fingerAngle(event, current);
    const moved = mod(now - current.fingerAngle + 180, 360) - 180;
    current.fingerAngle = now;
    turnTo(angle.current + moved);
    current.samples.push({ time: event.timeStamp, angle: angle.current });
    while (current.samples.length > 2 && event.timeStamp - current.samples[0].time > 120) current.samples.shift();
  };

  const onPointerUp = (event: ReactPointerEvent<SVGSVGElement>) => {
    const current = drag.current;
    if (!current || event.pointerId !== current.pointerId) return;
    drag.current = null;
    const first = current.samples[0];
    const last = current.samples[current.samples.length - 1];
    // A finger that stopped before letting go didn't flick.
    const stillMoving = event.timeStamp - last.time < 90;
    const speed = stillMoving ? (last.angle - first.angle) / Math.max(1, last.time - first.time) : 0;
    if (Math.abs(speed) < SLOWEST_FLICK) {
      onWeakFlick?.();
      return;
    }
    coast(speed);
    const strength = Math.min(1, (Math.abs(speed) - SLOWEST_FLICK) / (FASTEST_FLICK - SLOWEST_FLICK));
    onFlick?.(Math.sign(speed) * Math.max(0.05, strength));
  };

  /** Keeps the wheel turning after a flick until the server's spin arrives. */
  const coast = (speed: number) => {
    let last = performance.now();
    let velocity = speed;
    const step = (now: number) => {
      const elapsed = now - last;
      last = now;
      velocity *= Math.pow(0.9985, elapsed);
      turnTo(angle.current + velocity * elapsed);
      coasting.current = Math.abs(velocity) > 0.01 ? requestAnimationFrame(step) : null;
    };
    coasting.current = requestAnimationFrame(step);
  };

  return (
    <div className={cx('wheel', flickable && 'is-flickable', landedWedge !== null && 'has-landed', className)}>
      <svg
        ref={svgRef}
        viewBox="-104 -104 208 208"
        role="img"
        aria-label="The category wheel"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <circle className="wheel-shadow" r={RADIUS + 2} />
        <g ref={rotorRef}>
          {WHEEL.map((wedge, index) => {
            const start = index * SLICE;
            const lines = LABEL_LINES[wedge] ?? [wedge];
            const size = labelSize(lines);
            const light = wedge === PLAYERS_CHOICE || wedge === FAMILYS_CHOICE;
            return (
              <g key={wedge} className={cx('wedge', landedWedge === index && 'is-landed')}>
                <path
                  d={`M 0 0 L ${point(start, RADIUS)} A ${RADIUS} ${RADIUS} 0 0 1 ${point(start + SLICE, RADIUS)} Z`}
                  fill={WEDGE_COLORS[wedge]}
                />
                <g transform={`rotate(${start + SLICE / 2})`}>
                  <text className="wedge-icon" y={-86} textAnchor="middle" dominantBaseline="central">
                    {WEDGE_ICONS[wedge]}
                  </text>
                  <text
                    className="wedge-label"
                    transform={`translate(0 ${-(LABEL_FROM + LABEL_TO) / 2}) rotate(-90)`}
                    textAnchor="middle"
                    fontSize={size}
                    fill={light ? '#1d1400' : '#fff'}
                  >
                    {lines.map((line, lineIndex) => (
                      <tspan key={line} x={0} y={(lineIndex - (lines.length - 1) / 2) * size * 1.08} dominantBaseline="central">
                        {line}
                      </tspan>
                    ))}
                  </text>
                </g>
              </g>
            );
          })}
          {WHEEL.map((wedge, index) => {
            const [x, y] = point(index * SLICE, RADIUS - 3.5).split(' ');
            return <circle key={wedge} className="wheel-peg" cx={x} cy={y} r={2} />;
          })}
        </g>
        <circle className="wheel-rim" r={RADIUS} />
        <circle className="wheel-hub" r={15} />
      </svg>
      <svg ref={pointerRef} className="wheel-pointer" viewBox="0 0 20 26" aria-hidden="true">
        <path d="M2 2 H18 L10 24 Z" />
      </svg>
    </div>
  );
}
