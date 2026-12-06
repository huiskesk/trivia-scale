// A phone keeps its seat token so it can rejoin after a drop.
// It is kept twice: for this browser tab (sessionStorage), and for the whole browser
// (localStorage), so a new tab opened after rescanning the QR code can still find it.
// The server lets a tab use the browser-wide copy only when that seat's phone is offline,
// which also means several tabs on one computer can play as different people while testing.

const KEY = 'trivia-scale-seat';

export function readSeatTokens(): { token: string | null; weakToken: string | null } {
  return { token: read(() => sessionStorage), weakToken: read(() => localStorage) };
}

export function saveSeatToken(token: string): void {
  write(() => sessionStorage, token);
  write(() => localStorage, token);
}

/** Forget this tab's seat (after leaving it, or after another phone took it). */
export function forgetSeatToken(): void {
  const mine = read(() => sessionStorage);
  remove(() => sessionStorage);
  if (mine && read(() => localStorage) === mine) remove(() => localStorage);
}

// Storage can be unavailable (for example in some private-browsing modes), so every access is guarded.
function read(store: () => Storage): string | null {
  try {
    return store().getItem(KEY);
  } catch {
    return null;
  }
}

function write(store: () => Storage, value: string): void {
  try {
    store().setItem(KEY, value);
  } catch {
    // Without storage the phone can still rejoin by picking its name again.
  }
}

function remove(store: () => Storage): void {
  try {
    store().removeItem(KEY);
  } catch {
    // Nothing to remove.
  }
}
