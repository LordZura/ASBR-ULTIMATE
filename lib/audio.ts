'use client';

// ─────────────────────────────────────────────────────────────────────────────
// Original sound design, synthesised at runtime.
//
// Everything here is generated with the Web Audio API from oscillators and
// noise buffers — nothing is sampled from the real game, so there is no ripped
// music or voice work anywhere in the bundle and nothing to download.
//
// Audio is strictly decorative: it never gates a state change and never delays
// a write. If the context is blocked, missing, or muted, every call is a no-op
// and the app behaves identically.
// ─────────────────────────────────────────────────────────────────────────────

import { usePrefs } from '@/lib/store';

export type Sfx =
  | 'click'
  | 'tick'
  | 'slide'
  | 'slash'
  | 'select'
  | 'riser'
  | 'boom'
  | 'stamp'
  | 'ban'
  | 'lock'
  | 'victory'
  | 'error';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;

function ensureContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (ctx) return ctx;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = 0.0001;
    master.connect(ctx.destination);
    return ctx;
  } catch {
    return null;
  }
}

/**
 * Browsers block audio until a real gesture, so the shell shows one explicit
 * "Enable sound" control that calls this.
 */
export async function unlockAudio(): Promise<boolean> {
  const c = ensureContext();
  if (!c) return false;
  try {
    if (c.state === 'suspended') await c.resume();
    usePrefs.getState().set('soundUnlocked', true);
    return c.state === 'running';
  } catch {
    return false;
  }
}

function noise(c: AudioContext): AudioBuffer {
  if (noiseBuffer) return noiseBuffer;
  const length = Math.floor(c.sampleRate * 0.8);
  const buffer = c.createBuffer(1, length, c.sampleRate);
  const data = buffer.getChannelData(0);
  // Deterministic pseudo-noise so the texture is identical every session.
  let seed = 0x2f6e2b1;
  for (let i = 0; i < length; i += 1) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = (seed / 4294967296) * 2 - 1;
  }
  noiseBuffer = buffer;
  return buffer;
}

function gainFor(kind: 'fx' | 'ambience'): number {
  const p = usePrefs.getState();
  if (p.muted || !p.soundUnlocked) return 0;
  const base = kind === 'fx' ? p.effectsVolume : p.ambienceVolume;
  return Math.max(0, Math.min(1, base * p.masterVolume));
}

type ToneOptions = {
  type?: OscillatorType;
  from: number;
  to?: number;
  duration: number;
  volume?: number;
  delay?: number;
  curve?: 'exp' | 'linear';
};

function tone(c: AudioContext, out: GainNode, o: ToneOptions): void {
  const osc = c.createOscillator();
  const g = c.createGain();
  const start = c.currentTime + (o.delay ?? 0);
  osc.type = o.type ?? 'square';
  osc.frequency.setValueAtTime(o.from, start);
  if (o.to !== undefined) {
    if (o.curve === 'linear') osc.frequency.linearRampToValueAtTime(o.to, start + o.duration);
    else osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), start + o.duration);
  }
  const vol = Math.max(0.0001, o.volume ?? 0.25);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(vol, start + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, start + o.duration);
  osc.connect(g);
  g.connect(out);
  osc.start(start);
  osc.stop(start + o.duration + 0.05);
}

function hit(
  c: AudioContext,
  out: GainNode,
  o: { duration: number; volume?: number; delay?: number; lowpass?: number; highpass?: number },
): void {
  const src = c.createBufferSource();
  src.buffer = noise(c);
  const g = c.createGain();
  const filter = c.createBiquadFilter();
  const start = c.currentTime + (o.delay ?? 0);
  if (o.highpass) {
    filter.type = 'highpass';
    filter.frequency.value = o.highpass;
  } else {
    filter.type = 'lowpass';
    filter.frequency.value = o.lowpass ?? 1800;
  }
  const vol = Math.max(0.0001, o.volume ?? 0.2);
  g.gain.setValueAtTime(vol, start);
  g.gain.exponentialRampToValueAtTime(0.0001, start + o.duration);
  src.connect(filter);
  filter.connect(g);
  g.connect(out);
  src.start(start);
  src.stop(start + o.duration + 0.05);
}

/** Fire one effect. Safe to call from anywhere, including render-adjacent code. */
export function play(sfx: Sfx): void {
  const level = gainFor('fx');
  if (level <= 0) return;
  const c = ensureContext();
  if (!c || !master || c.state !== 'running') return;

  const out = c.createGain();
  out.gain.value = level;
  out.connect(c.destination);

  switch (sfx) {
    case 'click':
      tone(c, out, { type: 'square', from: 520, to: 300, duration: 0.06, volume: 0.12 });
      break;
    case 'tick':
      tone(c, out, { type: 'triangle', from: 1400, to: 1100, duration: 0.035, volume: 0.06 });
      break;
    case 'slide':
      hit(c, out, { duration: 0.22, volume: 0.1, highpass: 2200 });
      tone(c, out, { type: 'sawtooth', from: 240, to: 620, duration: 0.2, volume: 0.06 });
      break;
    case 'slash':
      hit(c, out, { duration: 0.3, volume: 0.22, highpass: 1400 });
      tone(c, out, { type: 'sawtooth', from: 900, to: 120, duration: 0.28, volume: 0.1 });
      break;
    case 'select':
      tone(c, out, { type: 'square', from: 380, to: 760, duration: 0.09, volume: 0.16 });
      tone(c, out, { type: 'square', from: 760, duration: 0.07, volume: 0.1, delay: 0.07 });
      break;
    case 'lock':
      tone(c, out, { type: 'square', from: 200, to: 90, duration: 0.16, volume: 0.2 });
      hit(c, out, { duration: 0.1, volume: 0.16, lowpass: 900 });
      break;
    case 'ban':
      hit(c, out, { duration: 0.34, volume: 0.26, lowpass: 700 });
      tone(c, out, { type: 'sawtooth', from: 160, to: 46, duration: 0.36, volume: 0.2 });
      break;
    case 'riser':
      tone(c, out, { type: 'sawtooth', from: 90, to: 900, duration: 1.15, volume: 0.11 });
      tone(c, out, { type: 'triangle', from: 180, to: 1800, duration: 1.15, volume: 0.06 });
      break;
    case 'boom':
      tone(c, out, { type: 'sine', from: 150, to: 34, duration: 0.75, volume: 0.4 });
      hit(c, out, { duration: 0.5, volume: 0.3, lowpass: 500 });
      hit(c, out, { duration: 0.18, volume: 0.16, highpass: 3000 });
      break;
    case 'stamp':
      hit(c, out, { duration: 0.13, volume: 0.28, lowpass: 1200 });
      tone(c, out, { type: 'square', from: 320, to: 110, duration: 0.12, volume: 0.18 });
      break;
    case 'victory':
      [0, 0.11, 0.22, 0.4].forEach((delay, i) => {
        tone(c, out, {
          type: 'square',
          from: [392, 523, 659, 784][i] ?? 392,
          duration: i === 3 ? 0.65 : 0.16,
          volume: 0.16,
          delay,
        });
      });
      hit(c, out, { duration: 0.6, volume: 0.14, lowpass: 900, delay: 0.4 });
      break;
    case 'error':
      tone(c, out, { type: 'square', from: 220, to: 150, duration: 0.16, volume: 0.16 });
      tone(c, out, { type: 'square', from: 165, duration: 0.2, volume: 0.14, delay: 0.14 });
      break;
    default:
      break;
  }
}

/** Tier-specific reveal sting — louder and longer the rarer the fighter. */
export function playTierReveal(intensity: number): void {
  if (intensity >= 0.95) {
    play('riser');
    window.setTimeout(() => play('boom'), 620);
  } else if (intensity >= 0.7) {
    play('slash');
    window.setTimeout(() => play('stamp'), 120);
  } else if (intensity >= 0.45) {
    play('slash');
  } else {
    play('stamp');
  }
}
