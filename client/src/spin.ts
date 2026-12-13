// The wheel's arithmetic: where a spin ends, which wedge is under the pointer, and when the
// wheel clicks. Nothing here touches the screen, so the tests can check it.

import { WHEEL } from '../../shared/config';
import type { SpinInfo } from '../../shared/types';

/** The size of one wedge, in degrees. */
export const SLICE = 360 / WHEEL.length;

export const mod = (value: number, by: number) => ((value % by) + by) % by;

/** Fast at first, then slowing to a stop, like a real wheel. `progress` runs from 0 to 1. */
export const easeOut = (progress: number) => 1 - Math.pow(1 - progress, 3);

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

/**
 * Once the wedges pass the pointer slower than one every this many milliseconds, each of them clicks.
 * A hard spin starts much faster than that: a wedge every 25 ms, which would be a buzz.
 */
export const CLICK_EVERY = 70;
/**
 * While the wheel is faster than that, the clicks only speed up by this share of the extra speed.
 * So a fast wheel rattles at an even pace that eases as it slows, and never changes pace in a jump.
 */
const EXTRA_KEPT = 0.2;

/**
 * When the wheel clicks during a spin from one angle to another: milliseconds after the spin
 * starts, in order.
 *
 * The whole spin is known the moment it starts, so every click can be worked out ahead of time
 * and handed to the sound clock (see playAt in host/sound.ts). The clicks then keep perfect time
 * even if the picture stutters.
 *
 * The pace of the clicks follows the wheel and only ever slows down. From the moment the wedges
 * are CLICK_EVERY apart, each click falls exactly as a wedge edge passes the pointer.
 */
export function spinClicks(from: number, to: number, duration: number): number[] {
  const total = Math.abs(to - from);
  if (!(total > 0) || !(duration > 0)) return [];
  // Degrees from the start to the first wedge edge. Edges are at every multiple of SLICE.
  const first = to > from ? SLICE - mod(from, SLICE) : mod(from, SLICE) || SLICE;
  /** How many edges have passed the pointer by this time, counted in fractions too. */
  const edgesBy = (time: number) => (total * easeOut(time / duration) - first) / SLICE + 1;
  /** The moment edge number `count` passes. */
  const edgeTime = (count: number) => {
    const share = Math.min(1, (first + (count - 1) * SLICE) / total);
    return duration * (1 - Math.cbrt(1 - share));
  };

  // The wheel only slows down. `calm` is the moment its edges come CLICK_EVERY apart:
  // before it the wheel is too fast to click on every edge, and from it on every edge clicks.
  const slowness = (duration * SLICE) / (3 * total * CLICK_EVERY);
  const calm = slowness >= 1 ? 0 : duration * (1 - Math.sqrt(slowness));
  const edgesByCalm = edgesBy(calm);
  /**
   * How many clicks have sounded by this time, counted in fractions too: a click sounds each
   * time this passes a whole number. After `calm` it is the count of edges. Before, it is
   * counted back from `calm` at the eased pace, so the two join without a gap or a jump.
   */
  const clicksBy = (time: number) =>
    time >= calm
      ? edgesBy(time)
      : edgesByCalm - (1 - EXTRA_KEPT) * ((calm - time) / CLICK_EVERY) - EXTRA_KEPT * (edgesByCalm - edgesBy(time));

  const clicks: number[] = [];
  const last = Math.floor(edgesBy(duration) + 1e-9);
  for (let count = Math.max(1, Math.floor(clicksBy(0)) + 1); count <= last; count++) {
    if (count > edgesByCalm) {
      clicks.push(edgeTime(count));
      continue;
    }
    // In the fast part there is no formula for the moment: close in on it by halving.
    let early = 0;
    let late = calm;
    for (let round = 0; round < 40; round++) {
      const middle = (early + late) / 2;
      if (clicksBy(middle) < count) early = middle;
      else late = middle;
    }
    clicks.push((early + late) / 2);
  }
  return clicks;
}
