import { describe, expect, it } from 'vitest';
import { CLICK_EVERY, easeOut, SLICE, spinClicks, spinEnd, wedgeAt } from '../client/src/spin';
import { WHEEL } from '../shared/config';
import type { SpinInfo } from '../shared/types';

/** A spin as the server sends it. The real game spins for 4 to 6.4 seconds and 3 to 6 whole turns. */
function aSpin(over: Partial<SpinInfo> = {}): SpinInfo {
  return { wedge: 3, offset: 0.5, turns: 6, direction: 1, duration: 6160, startedAt: 0, ...over };
}

/** The wheel's angle at a moment of a spin, the way Wheel.tsx draws it. */
function angleAt(from: number, to: number, duration: number, time: number): number {
  return from + (to - from) * easeOut(time / duration);
}

/** The gaps between one click and the next. */
function gapsOf(clicks: number[]): number[] {
  return clicks.slice(1).map((click, index) => click - clicks[index]);
}

/** Many different spins: hard and gentle, both ways round, from all sorts of resting angles, to every wedge. */
function manySpins(): Array<{ from: number; to: number; duration: number }> {
  const spins = [];
  for (const strength of [0.05, 0.3, 0.6, 0.9, 1]) {
    for (const direction of [1, -1] as const) {
      for (let index = 0; index < WHEEL.length; index++) {
        const from = index * 31.7 - 100;
        const spin = aSpin({
          wedge: index,
          offset: 0.2 + ((index * 7) % 10) * 0.06,
          turns: 3 + Math.round(strength * 3),
          direction,
          duration: Math.round(4000 * (1 + 0.6 * strength)),
        });
        spins.push({ from, to: spinEnd(from, spin), duration: spin.duration });
      }
    }
  }
  return spins;
}

describe('where a spin ends', () => {
  it('lands on the wedge the server picked, after its whole turns', () => {
    for (const direction of [1, -1] as const) {
      for (let wedge = 0; wedge < WHEEL.length; wedge++) {
        const from = 47.5;
        const to = spinEnd(from, aSpin({ wedge, direction, turns: 4 }));
        expect(wedgeAt(to)).toBe(wedge);
        expect(Math.abs(to - from)).toBeGreaterThanOrEqual(4 * 360);
        expect(Math.abs(to - from)).toBeLessThan(5 * 360);
        expect(Math.sign(to - from)).toBe(direction);
      }
    }
  });
});

describe("the wheel's clicks", () => {
  it('fall inside the spin, in order', () => {
    for (const { from, to, duration } of manySpins()) {
      const clicks = spinClicks(from, to, duration);
      expect(clicks.length).toBeGreaterThan(20);
      expect(clicks[0]).toBeGreaterThanOrEqual(0);
      expect(clicks[clicks.length - 1]).toBeLessThanOrEqual(duration);
      for (const gap of gapsOf(clicks)) expect(gap).toBeGreaterThan(0);
    }
  });

  it('only ever slow down: no gap is shorter than the one before it', () => {
    for (const { from, to, duration } of manySpins()) {
      const gaps = gapsOf(spinClicks(from, to, duration));
      for (let index = 1; index < gaps.length; index++) {
        expect(gaps[index]).toBeGreaterThanOrEqual(gaps[index - 1] - 0.001);
      }
    }
  });

  it('never come in a buzz: the hardest spin still leaves a twentieth of a second between clicks', () => {
    for (const { from, to, duration } of manySpins()) {
      expect(Math.min(...gapsOf(spinClicks(from, to, duration)))).toBeGreaterThan(50);
    }
  });

  it('start as a quick, even rattle on a hard spin', () => {
    const from = 12.3;
    const to = spinEnd(from, aSpin());
    const gaps = gapsOf(spinClicks(from, to, 6160));
    // The first second: each gap is within a few milliseconds of the one before.
    for (let index = 1; index < 15; index++) {
      expect(gaps[index]).toBeLessThan(CLICK_EVERY);
      expect(gaps[index] - gaps[index - 1]).toBeLessThan(2);
    }
  });

  it('fall exactly as a wedge edge passes the pointer, once the wheel has slowed', () => {
    for (const { from, to, duration } of manySpins()) {
      const clicks = spinClicks(from, to, duration);
      const gaps = gapsOf(clicks);
      // From the first gap longer than CLICK_EVERY on, the wheel is slow enough for every edge to click.
      const slowFrom = gaps.findIndex((gap) => gap > CLICK_EVERY + 0.5) + 1;
      expect(slowFrom).toBeGreaterThan(0);
      expect(clicks.length - slowFrom).toBeGreaterThanOrEqual(5);
      for (let index = slowFrom; index < clicks.length; index++) {
        const angle = angleAt(from, to, duration, clicks[index]);
        // On an edge: the angle is a whole number of wedges.
        expect(Math.abs(angle / SLICE - Math.round(angle / SLICE))).toBeLessThan(1e-6);
        // And the wedge under the pointer changes at that moment.
        expect(wedgeAt(angleAt(from, to, duration, clicks[index] - 1))).not.toBe(wedgeAt(angleAt(from, to, duration, clicks[index] + 1)));
        // No edge is skipped: since the click before, the wheel turned exactly one wedge.
        if (index > slowFrom) {
          const before = angleAt(from, to, duration, clicks[index - 1]);
          expect(Math.abs(angle - before)).toBeCloseTo(SLICE, 6);
        }
      }
    }
  });

  it('end with the last edge before the wheel stops', () => {
    for (const { from, to, duration } of manySpins()) {
      const clicks = spinClicks(from, to, duration);
      const angle = angleAt(from, to, duration, clicks[clicks.length - 1]);
      // Less than one wedge is left to turn, and the pointer is already on the wedge the wheel lands on.
      expect(Math.abs(to - angle)).toBeLessThan(SLICE);
      expect(wedgeAt(angleAt(from, to, duration, clicks[clicks.length - 1] + 1))).toBe(wedgeAt(to));
    }
  });

  it('are the same for a spin the other way round', () => {
    for (const { from, to, duration } of manySpins()) {
      const clicks = spinClicks(from, to, duration);
      const mirrored = spinClicks(-from, -to, duration);
      expect(mirrored.length).toBe(clicks.length);
      clicks.forEach((click, index) => expect(mirrored[index]).toBeCloseTo(click, 6));
    }
  });

  it('click on every edge of a wheel that is slow from the start', () => {
    // A lazy turn of four wedges over five seconds: never fast enough to rattle.
    const clicks = spinClicks(5, 5 + 4 * SLICE, 5000);
    expect(clicks.length).toBe(4);
    clicks.forEach((click, index) => {
      expect(angleAt(5, 5 + 4 * SLICE, 5000, click)).toBeCloseTo((index + 1) * SLICE, 6);
    });
  });

  it('are none at all for a wheel that does not turn', () => {
    expect(spinClicks(40, 40, 5000)).toEqual([]);
    expect(spinClicks(40, 400, 0)).toEqual([]);
  });
});
