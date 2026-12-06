// Keeps the screen from sleeping during a game, so a locked phone doesn't stall a turn.
// Browsers allow this only on secure (https) pages, such as the Replit address.

let wanted = false;
let lock: WakeLockSentinel | null = null;
let requesting = false;

/** Call from a tap: from then on, the page asks the browser to keep the screen awake. */
export function keepScreenAwake(): void {
  wanted = true;
  void requestLock();
}

async function requestLock(): Promise<void> {
  if (!wanted || lock || requesting || document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
  requesting = true;
  try {
    lock = await navigator.wakeLock.request('screen');
    lock.addEventListener('release', () => {
      lock = null;
    });
  } catch {
    lock = null; // Not allowed here (for example on plain http); the game still works.
  } finally {
    requesting = false;
  }
}

// The browser drops the lock whenever the page is hidden, so ask again when it comes back.
document.addEventListener('visibilitychange', () => {
  void requestLock();
});
