'use client';

import * as React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { cn } from '@/lib/cn';
import { usePrefs } from '@/lib/store';
import { play, unlockAudio } from '@/lib/audio';
import { Segmented, Slider, Toggle } from '@/components/ui/primitives';

/** Quick/Showtime, sound, motion and fullscreen — all strictly device-local. */
export function PresentationControls() {
  const prefs = usePrefs();
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      /* Fullscreen can be refused; nothing else depends on it. */
    }
  };

  return (
    <div className="relative" ref={ref}>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => {
            play('tick');
            prefs.set('presentation', prefs.presentation === 'quick' ? 'showtime' : 'quick');
          }}
          className={cn(
            'min-h-[34px] border-2 border-ink px-2 font-display text-[0.6rem] uppercase tracking-shout',
            prefs.presentation === 'showtime' ? 'text-ink' : 'bg-ink-soft text-paper/70',
          )}
          style={prefs.presentation === 'showtime' ? { background: 'var(--accent)' } : undefined}
          title="Quick keeps the layout but removes forced pauses. Showtime plays the full sequence."
        >
          {prefs.presentation === 'showtime' ? 'Showtime' : 'Quick'}
        </button>

        <button
          type="button"
          onClick={() => {
            prefs.toggle('muted');
            if (prefs.muted) void unlockAudio();
          }}
          className="min-h-[34px] border-2 border-ink bg-ink-soft px-2 font-display text-[0.6rem] uppercase text-paper/70"
          aria-pressed={prefs.muted}
          title={prefs.muted ? 'Sound off' : 'Sound on'}
        >
          {prefs.muted ? '🔇' : '🔊'}
        </button>

        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="min-h-[34px] border-2 border-ink bg-ink-soft px-2 font-display text-[0.6rem] uppercase text-paper/70"
          title="Presentation options"
        >
          ⋯
        </button>
      </div>

      <AnimatePresence>
        {open ? (
          <motion.div
            initial={{ opacity: 0, y: -8, clipPath: 'inset(0 0 100% 0)' }}
            animate={{ opacity: 1, y: 0, clipPath: 'inset(0 0 0% 0)' }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
            className="absolute right-0 top-full z-50 mt-2 w-[min(88vw,20rem)] border-2 border-ink bg-ink-panel p-3 cut-both"
          >
            <p className="mb-2 font-ui text-[0.62rem] uppercase tracking-mega text-paper/45">
              This device only
            </p>

            <div className="space-y-2.5">
              <Segmented
                size="sm"
                value={prefs.presentation}
                onChange={(v) => prefs.set('presentation', v)}
                options={[
                  { value: 'quick', label: 'Quick' },
                  { value: 'showtime', label: 'Showtime' },
                ]}
              />

              <Slider
                label="Master volume"
                value={prefs.masterVolume}
                onChange={(v) => {
                  prefs.set('masterVolume', v);
                  void unlockAudio();
                }}
                format={(v) => `${Math.round(v * 100)}%`}
              />
              <Slider
                label="Effects"
                value={prefs.effectsVolume}
                onChange={(v) => prefs.set('effectsVolume', v)}
                format={(v) => `${Math.round(v * 100)}%`}
              />
              <Slider
                label="Ambience"
                value={prefs.ambienceVolume}
                onChange={(v) => prefs.set('ambienceVolume', v)}
                format={(v) => `${Math.round(v * 100)}%`}
              />
              <Slider
                label="Motion intensity"
                min={0}
                max={1.5}
                step={0.1}
                value={prefs.motionIntensity}
                onChange={(v) => prefs.set('motionIntensity', v)}
                format={(v) => `${Math.round(v * 100)}%`}
              />

              <Toggle
                checked={prefs.reducedMotion}
                onChange={(v) => prefs.set('reducedMotion', v)}
                label="Reduced motion"
                hint="Removes all movement. Overrides Showtime."
              />
              <Toggle
                checked={prefs.screenShake}
                onChange={(v) => prefs.set('screenShake', v)}
                label="Screen shake"
              />
              <Toggle
                checked={prefs.highContrast}
                onChange={(v) => prefs.set('highContrast', v)}
                label="High contrast"
                hint="Drops the halftone and texture layers."
              />
              <Toggle
                checked={prefs.tvMode}
                onChange={(v) => prefs.set('tvMode', v)}
                label="TV / stream mode"
                hint="Hides editing furniture and scales everything up."
              />

              <button type="button" className="btn btn-ghost w-full" onClick={() => void toggleFullscreen()}>
                Toggle fullscreen
              </button>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
