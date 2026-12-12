// The category wheel: 12 wedges inside a gold rim with a ring of lights, and a pointer at the top
// that ticks as each wedge goes by. The TV shows it big. The phone of the player who is up shows it
// too, and there a finger can flick it round: the harder the flick, the longer it spins. The server
// decides where it lands, and every screen animates the same spin from wherever its wheel happens to be.

import { useEffect, useLayoutEffect, useRef, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { FAMILYS_CHOICE, PLAYERS_CHOICE, WHEEL, type Wedge } from '../../shared/config';
import type { SpinInfo } from '../../shared/types';
import { cx, WEDGE_COLORS, WEDGE_ICONS } from './ui';

const SLICE = 360 / WHEEL.length;
const RADIUS = 100;
/** Lights round the rim: two to a wedge. */
const BULBS = WHEEL.length * 2;
const BULB_RADIUS = RADIUS + 6.2;
/** Degrees per millisecond the TV's wheel drifts while it waits for a flick. */
const IDLE_SPEED = 0.006;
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
  /** Turn slowly while waiting for a spin, so the TV's wheel never sits dead still. */
  idle?: boolean;
  className?: string;
}

export function Wheel({ spin, clockOffset, landedWedge = null, onStop, onFlick, onWeakFlick, idle = false, className }: WheelProps) {
  const rootRef = useRef<HTMLDivElement>(null);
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

  // While it waits for a spin, the TV's wheel drifts slowly.
  const waiting = idle && !spin;
  useEffect(() => {
    if (!waiting) return;
    let last = performance.now();
    let frame = requestAnimationFrame(function drift(now: number) {
      turnTo(angle.current + (now - last) * IDLE_SPEED);
      last = now;
      frame = requestAnimationFrame(drift);
    });
    return () => {
      cancelAnimationFrame(frame);
      restingAngle = mod(angle.current, 360);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting]);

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
    // The rim lights race while the wheel turns.
    rootRef.current?.classList.add('is-spinning');
    const step = () => {
      const progress = Math.min(1, Math.max(0, (Date.now() - startedHere) / spin.duration));
      turnTo(from + (to - from) * easeOut(progress));
      if (progress < 1) {
        frame = requestAnimationFrame(step);
        return;
      }
      restingAngle = mod(to, 360);
      rootRef.current?.classList.remove('is-spinning');
      latest.current.onStop?.(spin.startedAt);
    };
    step();
    return () => {
      cancelAnimationFrame(frame);
      rootRef.current?.classList.remove('is-spinning');
    };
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
    <div ref={rootRef} className={cx('wheel', flickable && 'is-flickable', landedWedge !== null && 'has-landed', className)}>
      <svg
        ref={svgRef}
        viewBox="-114 -114 228 228"
        role="img"
        aria-label="The category wheel"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <defs>
          {/* Each wedge shades from dark at the hub to light at the rim. */}
          {WHEEL.map((wedge, index) => {
            const [light, main, dark] = WEDGE_COLORS[wedge];
            return (
              <radialGradient key={wedge} id={`wedge-fill-${index}`} gradientUnits="userSpaceOnUse" cx="0" cy="0" r={RADIUS}>
                <stop offset="0.12" stopColor={dark} />
                <stop offset="0.62" stopColor={main} />
                <stop offset="1" stopColor={light} />
              </radialGradient>
            );
          })}
          <linearGradient id="wheel-gold" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fff3c4" />
            <stop offset="0.3" stopColor="#ffcf4a" />
            <stop offset="0.55" stopColor="#b9770e" />
            <stop offset="0.75" stopColor="#ffe08a" />
            <stop offset="1" stopColor="#e08a00" />
          </linearGradient>
          <radialGradient id="wheel-hub-fill" cx="0.35" cy="0.3" r="0.9">
            <stop offset="0" stopColor="#fffbe6" />
            <stop offset="0.35" stopColor="#ffd75e" />
            <stop offset="1" stopColor="#a35f00" />
          </radialGradient>
          <radialGradient id="wheel-gloss-fill" cx="0.3" cy="0.2" r="0.85">
            <stop offset="0" stopColor="#fff" stopOpacity="0.34" />
            <stop offset="0.45" stopColor="#fff" stopOpacity="0.05" />
            <stop offset="1" stopColor="#000" stopOpacity="0.22" />
          </radialGradient>
        </defs>

        <circle className="wheel-housing" r={RADIUS + 12} />
        <g ref={rotorRef}>
          {WHEEL.map((wedge, index) => {
            const start = index * SLICE;
            const lines = LABEL_LINES[wedge] ?? [wedge];
            const size = labelSize(lines);
            const light = wedge === PLAYERS_CHOICE || wedge === FAMILYS_CHOICE;
            return (
              <g key={wedge} className={cx('wedge', light && 'is-light', landedWedge === index && 'is-landed')}>
                <path
                  d={`M 0 0 L ${point(start, RADIUS)} A ${RADIUS} ${RADIUS} 0 0 1 ${point(start + SLICE, RADIUS)} Z`}
                  fill={`url(#wedge-fill-${index})`}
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
        <circle className="wheel-gloss" r={RADIUS} />
        <circle className="wheel-rim" r={RADIUS + 1.2} />
        {Array.from({ length: BULBS }, (_, index) => {
          const [x, y] = point((index * 360) / BULBS, BULB_RADIUS).split(' ');
          return (
            <circle
              key={index}
              className={cx('wheel-bulb', index % 2 === 1 && 'is-odd')}
              cx={x}
              cy={y}
              r={2.5}
              style={{ '--i': index } as CSSProperties}
            />
          );
        })}
        <circle className="wheel-hub" r={15} />
        <circle className="wheel-hub-cap" r={6.5} />
      </svg>
      <svg ref={pointerRef} className="wheel-pointer" viewBox="0 0 24 31" aria-hidden="true">
        <defs>
          <linearGradient id="wheel-pointer-fill" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#fff6cf" />
            <stop offset="0.5" stopColor="#ffcf4a" />
            <stop offset="1" stopColor="#d98200" />
          </linearGradient>
        </defs>
        <path d="M12 30 L3.4 12.6 A9.7 9.7 0 1 1 20.6 12.6 Z" />
        <circle cx="12" cy="9.2" r="3.4" />
      </svg>
    </div>
  );
}
