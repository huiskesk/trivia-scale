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
/** A fast wheel passes 30 wedges a second. Clicks closer together than this (in milliseconds) are dropped. */
const TICK_GAP = 60;

let wanted = readWanted();
let started = false;
let context: AudioContext | null = null;
let lastTick = 0;
/** The sounds, decoded and ready to play. */
const ready = new Map<SoundName, AudioBuffer>();
/** The sounds playing now or about to, so that muting can cut them off. */
const playing = new Set<AudioBufferSourceNode>();
const listeners = new Set<() => void>();

function readWanted(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'off';
  } catch {
    return true; // No storage (some private windows): the sound starts on each time.
  }
}

function changed(): void {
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
    ready.set(name, sound);
  } catch {
    // A sound that won't load is left out. The game plays on without it.
  }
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
    for (const source of playing) {
      try {
        source.stop();
      } catch {
        // It had already finished.
      }
    }
    playing.clear();
  }
  changed();
}

interface PlayOptions {
  /** Milliseconds to wait before it starts. */
  delay?: number;
  /** Louder or quieter than usual: 1 is usual. */
  volume?: number;
  /** Higher or lower than usual: 1 is usual. */
  rate?: number;
}

/** Plays a sound, if the sound is on. */
export function playSound(name: SoundName, { delay = 0, volume = 1, rate = 1 }: PlayOptions = {}): void {
  const sound = ready.get(name);
  if (!context || !sound || soundState() !== 'on') return;
  const source = context.createBufferSource();
  const level = context.createGain();
  source.buffer = sound;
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
  source.start(context.currentTime + delay / 1000);
}

/** The wheel's click as a wedge passes the pointer. No two clicks of a real wheel sound quite alike, so each varies a little. */
export function playWheelTick(): void {
  const now = performance.now();
  if (now - lastTick < TICK_GAP) return;
  lastTick = now;
  playSound('wheelTick', { volume: 0.8 + Math.random() * 0.2, rate: 0.94 + Math.random() * 0.12 });
}
