// The TV's sound effects. Only the TV makes sound: the phones stay silent.
//
// Browsers don't let a page make sound until someone has clicked it or pressed a key on it.
// So the sound is in one of three states:
//   'on'       it plays;
//   'off'      someone muted it here (this computer remembers that);
//   'blocked'  it is wanted, but the browser is still waiting for that first click.
// The first click or key press anywhere on the TV page turns a blocked sound on.
//
// soundCues.ts decides which sound goes with what; this file only plays them.
//
// Keeping time. A sound is played either now (playSound), or at moments that are known ahead of
// time (playAt): the clicks of a spin and the ticks of the clock. Those are handed to the
// browser's own sound clock a little early. That clock keeps time to a fraction of a
// millisecond whatever the page is busy with, so the clicks and ticks fall evenly even when the
// picture stutters. And between sounds the sound line is kept open (see keepSoundAwake), so the
// next sound doesn't start late or with its beginning cut off.

import { useSyncExternalStore } from 'react';
import blockFlies from '../sounds/block-flies.mp3';
import blockKept from '../sounds/block-kept.mp3';
import challenge from '../sounds/challenge.mp3';
import clockTick from '../sounds/clock-tick.wav';
import playerJoins from '../sounds/player-joins.mp3';
import rightAnswer from '../sounds/right-answer.mp3';
import timeUp from '../sounds/time-up.mp3';
import wheelTick from '../sounds/wheel-tick.wav';
import winner from '../sounds/winner.mp3';
import wrongAnswer from '../sounds/wrong-answer.mp3';
import { CLICK_EVERY } from '../spin';
import type { SoundName } from './soundCues';

export type SoundState = 'on' | 'off' | 'blocked';

/**
 * Each sound's file, and how loud it plays: 1 is as loud as the file, 0.5 is half.
 * Every file is saved about as loud as it can be, so these numbers set the balance. The gong
 * and the horns are strong sounds and are turned down the most; the clicks, the cello, the
 * whoosh and the applause are light ones and play nearly as they are.
 * To swap a sound, replace its file in client/src/sounds/ (keep the name).
 */
const SOUNDS: Record<SoundName, { file: string; volume: number }> = {
  wheelTick: { file: wheelTick, volume: 0.9 },
  clockTick: { file: clockTick, volume: 0.8 },
  rightAnswer: { file: rightAnswer, volume: 0.7 },
  wrongAnswer: { file: wrongAnswer, volume: 1 },
  timeUp: { file: timeUp, volume: 0.5 },
  challenge: { file: challenge, volume: 0.7 },
  blockFlies: { file: blockFlies, volume: 1 },
  blockKept: { file: blockKept, volume: 0.6 },
  playerJoins: { file: playerJoins, volume: 0.6 },
  winner: { file: winner, volume: 1 },
};

/** Where this computer remembers that the sound was muted. */
const STORAGE_KEY = 'trivia-scale-sound';
/**
 * How far ahead (ms) playAt hands its sounds to the browser's sound clock.
 * A page that hangs for less than this loses no click and no tick.
 */
const HAND_OVER_AHEAD = 1200;
/**
 * If the sound clock and the computer's clock come this far apart (ms), the sound output stalled
 * for a moment. The sounds still waiting are then timed again, so they don't all come late.
 */
const SLIPPED = 150;
/** The sound line is kept open for this long (ms) after the game last changed. */
const STAY_AWAKE = 10 * 60 * 1000;
/** How loud the hush is that keeps the line open: 1/16000 of full volume, far too quiet to hear. */
const HUSH = 0.00006;
/** Dead air at the start of a file is skipped: anything quieter than SILENT, up to LEAD_IN_LIMIT seconds. */
const LEAD_IN_LIMIT = 0.1;
const SILENT = 0.002;

let wanted = readWanted();
let started = false;
let context: AudioContext | null = null;
/** The sounds, decoded and ready to play. `skip` is the dead air (seconds) at the start of each. */
const ready = new Map<SoundName, { sound: AudioBuffer; skip: number }>();
/** The sounds playing now or about to, so that muting can cut them off. */
const playing = new Set<AudioBufferSourceNode>();
const listeners = new Set<() => void>();
/** The hush that keeps the sound line open, while it plays. */
let hush: AudioBufferSourceNode | null = null;
let awakeUntil = 0;
let awakeTimer = 0;

function readWanted(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'off';
  } catch {
    return true; // No storage (some private windows): the sound starts on each time.
  }
}

function changed(): void {
  tendHush();
  listeners.forEach((listener) => listener());
}

export function soundState(): SoundState {
  if (!wanted) return 'off';
  return context?.state === 'running' ? 'on' : 'blocked';
}

/** The sound's state, for a component: it redraws when the state changes. */
export function useSoundState(): SoundState {
  return useSyncExternalStore(subscribe, soundState);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** What makes sound in a browser. Older Safari has it under another name. */
const Maker: typeof AudioContext | undefined =
  window.AudioContext ?? (window as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

/** False in a browser that can't play these sounds at all. Then the TV shows no Sound button. */
export const soundSupported = Boolean(Maker);

/** The browser's sound output, made the first time it is needed. Null if this browser has none. */
function output(): AudioContext | null {
  if (context) return context;
  if (!Maker) return null;
  try {
    context = new Maker();
  } catch {
    return null;
  }
  context.addEventListener('statechange', changed);
  for (const name of Object.keys(SOUNDS) as SoundName[]) void load(context, name);
  return context;
}

async function load(audio: AudioContext, name: SoundName): Promise<void> {
  try {
    const response = await fetch(SOUNDS[name].file);
    if (!response.ok) return;
    const data = await response.arrayBuffer();
    // The older, callback form of decodeAudioData: every browser has it.
    const sound = await new Promise<AudioBuffer>((resolve, reject) => audio.decodeAudioData(data, resolve, reject));
    ready.set(name, { sound, skip: leadIn(sound) });
  } catch {
    // A sound that won't load is left out. The game plays on without it.
  }
}

/**
 * Seconds of dead air at the start of a decoded sound. Some browsers leave a few hundredths of
 * a second of silence in front of an MP3. Skipping it starts every sound on time in any browser.
 */
function leadIn(sound: AudioBuffer): number {
  const limit = Math.min(sound.length, Math.floor(LEAD_IN_LIMIT * sound.sampleRate));
  let first = limit;
  for (let channel = 0; channel < sound.numberOfChannels; channel++) {
    const samples = sound.getChannelData(channel);
    for (let index = 0; index < first; index++) {
      if (Math.abs(samples[index]) >= SILENT) {
        first = index;
        break;
      }
    }
  }
  // Nothing at all in the first tenth of a second: a sound that starts late on purpose. Play all of it.
  if (first >= limit) return 0;
  // Start a thousandth of a second before the first sound, so its attack is whole.
  return Math.max(0, first / sound.sampleRate - 0.001);
}

/** Asks the browser to let the sound play. It only says yes when this is called from a click or a key press. */
function unlock(): void {
  const audio = output();
  if (!audio || audio.state === 'running') return;
  audio.resume().catch(() => {
    // Still not allowed. The next click tries again.
  });
}

function onGesture(): void {
  if (wanted) unlock();
}

/**
 * Call once when the TV page opens. It gets the sounds ready, and turns them on at the first
 * click or key press. (A browser that allows sound without a click plays from the start.)
 */
export function startSound(): void {
  if (started) return;
  started = true;
  for (const gesture of ['pointerdown', 'click', 'keydown']) document.addEventListener(gesture, onGesture, true);
  // A computer that slept, or a tab left in the background, can pause the sound. Wake it when the page is back.
  document.addEventListener('visibilitychange', () => {
    if (wanted && context && document.visibilityState === 'visible') unlock();
  });
  if (wanted) output();
}

/** Turns the sound on or off, and remembers it. Call it from a click or a key press. */
export function setSoundOn(on: boolean): void {
  wanted = on;
  try {
    localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off');
  } catch {
    // Without storage the choice lasts until the page is reloaded.
  }
  if (on) {
    unlock();
  } else {
    // Cut off whatever is playing, and anything about to.
    for (const source of [...playing]) halt(source);
  }
  changed();
}

/** Stops a sound that is playing, or calls off one that hasn't started yet. */
function halt(source: AudioBufferSourceNode): void {
  try {
    source.stop();
  } catch {
    // It had already finished.
  }
  playing.delete(source);
}

interface Variation {
  /** Louder or quieter than usual: 1 is usual. */
  volume?: number;
  /** Higher or lower than usual: 1 is usual. */
  rate?: number;
}

/**
 * Starts a sound at a moment on the browser's sound clock (in seconds, as context.currentTime counts).
 * Gives back the thing that plays it, or null when the sound is off or the file isn't ready.
 */
function begin(name: SoundName, when: number, { volume = 1, rate = 1 }: Variation = {}): AudioBufferSourceNode | null {
  const file = ready.get(name);
  if (!context || !file || soundState() !== 'on') return null;
  const source = context.createBufferSource();
  const level = context.createGain();
  source.buffer = file.sound;
  source.playbackRate.value = rate;
  level.gain.value = SOUNDS[name].volume * volume;
  source.connect(level);
  level.connect(context.destination);
  source.onended = () => {
    playing.delete(source);
    source.disconnect();
    level.disconnect();
  };
  playing.add(source);
  source.start(when, file.skip);
  return source;
}

/** Plays a sound now, if the sound is on. `delay` is milliseconds to wait before it starts. */
export function playSound(name: SoundName, { delay = 0, ...variation }: Variation & { delay?: number } = {}): void {
  if (context) begin(name, context.currentTime + delay / 1000, variation);
}

/**
 * Plays a sound at each of these moments, which are known ahead of time. The moments are on this
 * computer's clock, as Date.now() gives it, in order. `vary` can make each one a little different.
 * Gives back a function that calls off the ones still to come.
 *
 * Each sound is handed to the browser's sound clock about a second before its moment, so it
 * falls exactly on time: a timer or a drawn frame can be late, the sound clock is not.
 * Moments that pass while the sound is off are skipped. If the sound comes on part way through,
 * the rest play.
 */
export function playAt(name: SoundName, times: number[], vary?: (index: number) => Variation): () => void {
  // Count on the page's steady clock: Date.now() can be set forward or back while this runs.
  const shift = performance.now() - Date.now();
  const due = times.map((time) => time + shift);
  let next = 0;
  let timer = 0;
  let over = false;
  /** One moment as both clocks see it: the page's clock (ms) and the sound clock (seconds). */
  let tie: { page: number; sound: number } | null = null;
  /** Handed over, but not sounding yet. */
  let waiting: Array<{ index: number; when: number; source: AudioBufferSourceNode }> = [];

  const callOffWaiting = () => {
    for (const { source } of waiting) halt(source);
    waiting = [];
  };

  const handOver = () => {
    if (over) return;
    const now = performance.now();
    let nap = 100;
    if (context && soundState() === 'on') {
      const soundNow = context.currentTime;
      waiting = waiting.filter(({ when }) => when > soundNow);
      if (tie && waiting.length > 0 && Math.abs(tie.sound + (now - tie.page) / 1000 - soundNow) * 1000 > SLIPPED) {
        // The sound output stalled: take the waiting sounds back and time them again.
        next = waiting[0].index;
        callOffWaiting();
      }
      // While sounds are waiting, the later ones are timed from the same moment, so they stay evenly apart.
      if (!tie || waiting.length === 0) tie = { page: now, sound: soundNow };
      for (; next < due.length && due[next] <= now + HAND_OVER_AHEAD; next++) {
        // A moment that has already gone by is left out: played late, it would spoil the rhythm.
        if (due[next] < now) continue;
        const when = Math.max(soundNow, tie.sound + (due[next] - tie.page) / 1000);
        const source = begin(name, when, vary?.(next));
        if (source) waiting.push({ index: next, when, source });
      }
      if (waiting.length === 0 && next < due.length) nap = Math.max(20, due[next] - HAND_OVER_AHEAD - now);
    } else {
      // The sound is off, or the browser is still waiting for a click: let the moments go by.
      callOffWaiting();
      tie = null;
      while (next < due.length && due[next] < now) next++;
    }
    if (next >= due.length && waiting.length === 0) {
      over = true;
      return;
    }
    timer = window.setTimeout(handOver, nap);
  };
  handOver();

  return () => {
    if (over) return;
    over = true;
    window.clearTimeout(timer);
    // A sound that has begun rings out. The ones still to come are called off.
    const soundNow = context?.currentTime ?? 0;
    for (const { when, source } of waiting) if (when > soundNow) halt(source);
    waiting = [];
  };
}

/**
 * The wheel's clicks for a whole spin, at the moments spinClicks worked out (see spin.ts).
 * No two clicks of a real wheel sound quite alike, so each varies a little. And clicks that come
 * thick and fast are each a little lighter, so a fast wheel is no louder than a slow one.
 */
export function playWheelClicks(times: number[]): () => void {
  return playAt('wheelTick', times, (index) => {
    const gap = times.length > 1 ? times[Math.max(1, index)] - times[Math.max(1, index) - 1] : CLICK_EVERY;
    const lightness = Math.min(1, Math.sqrt(gap / CLICK_EVERY));
    return { volume: (0.8 + Math.random() * 0.2) * lightness, rate: 0.94 + Math.random() * 0.12 };
  });
}

/**
 * Call whenever the game changes. It keeps the sound line open for the next ten minutes.
 *
 * After a stretch of silence a browser can stop sending sound to the speakers, and a wireless
 * speaker or a TV can stop listening. Waking them takes a moment, so the next sound would start
 * late or lose its first instant. While a game is on, a hush far too quiet to hear plays between
 * the sounds, to keep the line from going to sleep. It stops ten minutes after the game last
 * changed, or when the sound is muted, so an idle TV page lets the computer rest.
 */
export function keepSoundAwake(): void {
  awakeUntil = Date.now() + STAY_AWAKE;
  window.clearTimeout(awakeTimer);
  awakeTimer = window.setTimeout(tendHush, STAY_AWAKE + 100);
  tendHush();
}

/** Starts or stops the hush, to match whether the line should be open now. */
function tendHush(): void {
  const open = soundState() === 'on' && Date.now() < awakeUntil;
  if (open && !hush && context) {
    // One second of the faintest noise, played round and round.
    const second = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const samples = second.getChannelData(0);
    for (let index = 0; index < samples.length; index++) samples[index] = (Math.random() * 2 - 1) * HUSH;
    hush = context.createBufferSource();
    hush.buffer = second;
    hush.loop = true;
    hush.connect(context.destination);
    hush.start();
  } else if (!open && hush) {
    try {
      hush.stop();
    } catch {
      // It had already stopped.
    }
    hush.disconnect();
    hush = null;
  }
}
