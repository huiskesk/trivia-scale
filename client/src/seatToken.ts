// A phone's seat token: the secret that lets this page take its seat back after its connection
// drops (a locked screen, a Wi-Fi blip).
//
// The token is kept only in the page's memory. Closing the page, reloading it or scanning the QR
// code again starts on the name screen, so a phone never joins a game by itself, however often
// it has played before. To get back into a game, a player taps their name.

let seatToken: string | null = null;

export function readSeatToken(): string | null {
  return seatToken;
}

export function saveSeatToken(token: string): void {
  seatToken = token;
}

/** Forget this page's seat (after leaving it, or after it was taken away). */
export function forgetSeatToken(): void {
  seatToken = null;
}

/**
 * Earlier versions kept the token in the browser, and a phone that had played before was put
 * straight back into its old seat. Those copies are deleted the first time the page loads.
 */
function deleteStoredTokens(): void {
  for (const store of [() => sessionStorage, () => localStorage]) {
    try {
      store().removeItem('trivia-scale-seat');
    } catch {
      // Storage can be unavailable (some private-browsing modes). Then there is nothing to delete.
    }
  }
}

deleteStoredTokens();
