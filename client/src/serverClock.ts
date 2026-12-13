// How far the server's clock is ahead of this screen's clock.
//
// Every message from the server carries the server's time as it left. The message arrives a
// little later, so "the server's time minus ours" always comes out a little low: by however
// long that message took to get here. A message that was held up gives a worse measurement,
// never a better one. So the highest of the recent measurements is the nearest to the truth.
// Using that one keeps the countdown steady: it doesn't jump each time a slow message arrives.

/** How many measurements are kept. A game sends several messages a turn, so this is about a turn's worth. */
const KEPT = 8;
/** A measurement this far (ms) below the others means this screen's clock was set forward: start again from it. */
const CLOCK_WAS_SET = 2000;

/** Adds a measurement (the server's time in a message, minus this screen's time as it arrived) to the recent ones. */
export function addMeasurement(recent: readonly number[], measured: number): number[] {
  if (recent.length > 0 && measured < Math.max(...recent) - CLOCK_WAS_SET) return [measured];
  return [...recent, measured].slice(-KEPT);
}

/** The best estimate from the recent measurements: add it to Date.now() to get the server's clock. */
export function clockOffsetFrom(recent: readonly number[]): number {
  return recent.length > 0 ? Math.max(...recent) : 0;
}
