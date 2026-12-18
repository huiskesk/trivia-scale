import { afterEach, describe, expect, it, vi } from 'vitest';

/** A stand-in for the browser's storage, holding what an older version of the page left behind. */
function fakeStorage(items: Record<string, string>): Storage {
  const map = new Map(Object.entries(items));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
    clear: () => map.clear(),
    key: (index: number) => [...map.keys()][index] ?? null,
    get length() {
      return map.size;
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("the phone's seat token", () => {
  it('lives only in the page: a page that has just loaded has none, whatever the browser kept', async () => {
    const tab = fakeStorage({ 'trivia-scale-seat': 'old-tab-token' });
    const browser = fakeStorage({ 'trivia-scale-seat': 'old-browser-token', 'trivia-scale-name': 'Ann' });
    vi.stubGlobal('sessionStorage', tab);
    vi.stubGlobal('localStorage', browser);

    const { readSeatToken, saveSeatToken, forgetSeatToken } = await import('../client/src/seatToken');
    // Nothing is read from the browser, so a phone that has played before starts on the name screen.
    expect(readSeatToken()).toBeNull();
    // The copies an older version kept are deleted. The name that fills the name box stays.
    expect(tab.getItem('trivia-scale-seat')).toBeNull();
    expect(browser.getItem('trivia-scale-seat')).toBeNull();
    expect(browser.getItem('trivia-scale-name')).toBe('Ann');

    // While the page is open it holds its seat, to pick up after a dropped connection.
    saveSeatToken('this-game');
    expect(readSeatToken()).toBe('this-game');
    expect(tab.length).toBe(0);
    expect(browser.length).toBe(1);
    forgetSeatToken();
    expect(readSeatToken()).toBeNull();
  });

  it('starts empty again when the page is loaded again', async () => {
    const first = await import('../client/src/seatToken');
    first.saveSeatToken('this-game');
    vi.resetModules(); // a reload: the page's memory is gone
    const reloaded = await import('../client/src/seatToken');
    expect(reloaded.readSeatToken()).toBeNull();
  });

  it('works where the browser has no storage at all', async () => {
    vi.stubGlobal('sessionStorage', undefined);
    vi.stubGlobal('localStorage', undefined);
    const { readSeatToken, saveSeatToken } = await import('../client/src/seatToken');
    saveSeatToken('this-game');
    expect(readSeatToken()).toBe('this-game');
  });
});
