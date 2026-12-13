// Full screen for the TV page: the game fills the whole screen, with no tabs and no address bar.
// Esc leaves it again. A browser only goes full screen from a click or a key press.
// Older Safari knows this only under "webkit" names, so both are tried. A browser that can't
// do it at all (an iPhone) reports that it isn't supported, and the TV shows no button.

import { useSyncExternalStore } from 'react';

type OldSafariDocument = Document & {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => void;
};
type OldSafariElement = HTMLElement & { webkitRequestFullscreen?: () => void };

const page = document as OldSafariDocument;
const root = document.documentElement as OldSafariElement;

export const fullscreenSupported =
  Boolean(page.fullscreenEnabled ?? page.webkitFullscreenEnabled) && Boolean(root.requestFullscreen ?? root.webkitRequestFullscreen);

function isFullscreen(): boolean {
  return Boolean(page.fullscreenElement ?? page.webkitFullscreenElement);
}

/** Goes full screen, or leaves it. Call it from a click or a key press. */
export function toggleFullscreen(): void {
  if (!fullscreenSupported) return;
  let asked: Promise<void> | void;
  if (isFullscreen()) asked = page.exitFullscreen ? page.exitFullscreen() : page.webkitExitFullscreen?.();
  else asked = root.requestFullscreen ? root.requestFullscreen() : root.webkitRequestFullscreen?.();
  // The browser may say no (for example inside a preview pane). Then nothing happens.
  Promise.resolve(asked).catch(() => {});
}

function subscribe(listener: () => void): () => void {
  document.addEventListener('fullscreenchange', listener);
  document.addEventListener('webkitfullscreenchange', listener);
  return () => {
    document.removeEventListener('fullscreenchange', listener);
    document.removeEventListener('webkitfullscreenchange', listener);
  };
}

/** True while the page is full screen. A component that uses it redraws when that changes. */
export function useFullscreen(): boolean {
  return useSyncExternalStore(subscribe, isFullscreen);
}
