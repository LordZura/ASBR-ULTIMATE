'use client';

// Two stores, deliberately separate.
//
//   useSyncStore  — the SHARED world. Mirrors the sync engine; every device
//                   agrees on it. Nothing here is written locally.
//   usePrefs      — the LOCAL device. Volume, motion, presentation preset,
//                   fullscreen. These are per-screen on purpose: a phone can be
//                   muted with reduced motion while the TV runs full Showtime,
//                   and both still show the same score at the same instant.

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { initialState, type ReduceResult } from '@/domain/reducers';
import type { CanonicalState, ConnectionStatus, PresentationPreset } from '@/domain/types';
import type { SharedEvent } from '@/domain/events/types';
import { syncEngine } from '@/lib/sync/engine';

// ── shared ──────────────────────────────────────────────────────────────────

type SyncStore = {
  status: ConnectionStatus;
  state: CanonicalState;
  events: SharedEvent[];
  rejections: ReduceResult['rejections'];
  setupSql: boolean;
  errorMessage: string | null;
  hydrated: boolean;
  started: boolean;
  start: () => void;
};

export const useSyncStore = create<SyncStore>((set, get) => ({
  status: 'CONNECTING',
  state: initialState(),
  events: [],
  rejections: [],
  setupSql: false,
  errorMessage: null,
  hydrated: false,
  started: false,
  start: () => {
    if (get().started) return;
    set({ started: true });
    const engine = syncEngine();
    engine.subscribe((snap) => {
      set({
        status: snap.status,
        state: snap.state,
        events: snap.events,
        rejections: snap.rejections,
        setupSql: snap.setupSql,
        errorMessage: snap.errorMessage,
        hydrated: snap.hydrated,
      });
    });
    void engine.start();
  },
}));

// ── local device preferences ────────────────────────────────────────────────

export type Prefs = {
  presentation: PresentationPreset;
  muted: boolean;
  masterVolume: number;
  effectsVolume: number;
  ambienceVolume: number;
  soundUnlocked: boolean;
  reducedMotion: boolean;
  motionIntensity: number;
  screenShake: boolean;
  highContrast: boolean;
  tvMode: boolean;
  /** Which side of a two-player board this device is "sitting on", if any. */
  mySide: 'a' | 'b' | null;
};

type PrefsStore = Prefs & {
  set: <K extends keyof Prefs>(key: K, value: Prefs[K]) => void;
  toggle: (key: 'muted' | 'reducedMotion' | 'screenShake' | 'highContrast' | 'tvMode') => void;
  reset: () => void;
};

const PREF_DEFAULTS: Prefs = {
  presentation: 'showtime',
  muted: false,
  masterVolume: 0.7,
  effectsVolume: 0.9,
  ambienceVolume: 0.35,
  soundUnlocked: false,
  reducedMotion: false,
  motionIntensity: 1,
  screenShake: true,
  highContrast: false,
  tvMode: false,
  mySide: null,
};

export const usePrefs = create<PrefsStore>()(
  persist(
    (set) => ({
      ...PREF_DEFAULTS,
      set: (key, value) => set({ [key]: value } as Partial<PrefsStore>),
      toggle: (key) => set((s) => ({ [key]: !s[key] }) as Partial<PrefsStore>),
      reset: () => set({ ...PREF_DEFAULTS }),
    }),
    { name: 'asbr:v2:prefs', version: 1 },
  ),
);

// ── transient toasts ────────────────────────────────────────────────────────

export type Toast = {
  id: string;
  kind: 'info' | 'success' | 'warn' | 'error';
  message: string;
};

type ToastStore = {
  toasts: Toast[];
  push: (kind: Toast['kind'], message: string) => void;
  dismiss: (id: string) => void;
};

let toastSeq = 0;

export const useToasts = create<ToastStore>((set) => ({
  toasts: [],
  push: (kind, message) => {
    toastSeq += 1;
    const id = `t${toastSeq}`;
    set((s) => ({ toasts: [...s.toasts, { id, kind, message }] }));
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
      }, 4200);
    }
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

export function toast(kind: Toast['kind'], message: string): void {
  useToasts.getState().push(kind, message);
}

/**
 * Effective motion budget for this device: 0 disables movement entirely.
 * Reduced Motion wins over everything, including Showtime.
 */
export function motionScale(prefs: Prefs): number {
  if (prefs.reducedMotion) return 0;
  return Math.max(0, Math.min(1.5, prefs.motionIntensity)) * (prefs.presentation === 'quick' ? 0.35 : 1);
}
