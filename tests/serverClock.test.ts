import { describe, expect, it } from 'vitest';
import { addMeasurement, clockOffsetFrom } from '../client/src/serverClock';

/** Feeds measurements in one after another, as messages arrive. */
function after(...measurements: number[]): number[] {
  return measurements.reduce<number[]>((recent, measured) => addMeasurement(recent, measured), []);
}

describe("the estimate of the server's clock", () => {
  it('is zero before any message has arrived', () => {
    expect(clockOffsetFrom([])).toBe(0);
  });

  it('is the highest recent measurement: the message that travelled fastest', () => {
    // The server is 5000 ms ahead. Messages took 80, 40 and 120 ms, so they measured that much less.
    expect(clockOffsetFrom(after(4920, 4960, 4880))).toBe(4960);
  });

  it('does not move when a slow message arrives', () => {
    const steady = after(4960, 4950);
    expect(clockOffsetFrom(addMeasurement(steady, 4700))).toBe(4960);
  });

  it('improves at once when a faster message arrives', () => {
    expect(clockOffsetFrom(addMeasurement(after(4900, 4920), 4990))).toBe(4990);
  });

  it('forgets old measurements, so a clock that drifts is followed', () => {
    // One very good old measurement, then eight later ones that all say a little less.
    const recent = after(5000, 4900, 4901, 4902, 4903, 4904, 4905, 4906, 4907);
    expect(recent).toHaveLength(8);
    expect(clockOffsetFrom(recent)).toBe(4907);
  });

  it("starts again when this screen's clock is set forward", () => {
    // The clock here jumped an hour ahead: every measurement is now an hour lower.
    const recent = addMeasurement(after(5000, 4990), 5000 - 3_600_000);
    expect(clockOffsetFrom(recent)).toBe(5000 - 3_600_000);
  });

  it("follows at once when this screen's clock is set back", () => {
    expect(clockOffsetFrom(addMeasurement(after(5000, 4990), 5000 + 3_600_000))).toBe(5000 + 3_600_000);
  });
});
