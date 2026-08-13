'use client';

// Decorative print layers. All of these are inert (`.decor`), seeded so every
// device draws the identical burst, and cheap: transforms and opacity only, no
// layout-affecting properties, and particle counts scale down on small screens.

import * as React from 'react';
import { motion } from 'framer-motion';
import { createRng } from '@/domain/rng';
import { cn } from '@/lib/cn';
import { useMotion } from '@/lib/hooks';

export function Halftone({
  className,
  size = 6,
  opacity = 0.14,
  color = 'currentColor',
  drift = false,
}: {
  className?: string;
  size?: number;
  opacity?: number;
  color?: string;
  drift?: boolean;
}) {
  return (
    <div
      aria-hidden
      className={cn('decor absolute inset-0', drift && 'animate-halftone-drift', className)}
      style={{
        backgroundImage: `radial-gradient(${color} 1px, transparent 1.15px)`,
        backgroundSize: `${size}px ${size}px`,
        opacity,
      }}
    />
  );
}

export function SpeedLines({
  className,
  opacity = 0.2,
  color = 'currentColor',
}: {
  className?: string;
  opacity?: number;
  color?: string;
}) {
  return (
    <div
      aria-hidden
      className={cn('decor absolute inset-0', className)}
      style={{
        background: `repeating-conic-gradient(from 0deg at 50% 50%, ${color} 0deg .3deg, transparent .3deg 2.6deg)`,
        WebkitMaskImage: 'radial-gradient(circle at 50% 50%, transparent 26%, #000 70%)',
        maskImage: 'radial-gradient(circle at 50% 50%, transparent 26%, #000 70%)',
        opacity,
      }}
    />
  );
}

export function ImpactRays({
  className,
  color = 'currentColor',
  opacity = 0.35,
  spin = false,
}: {
  className?: string;
  color?: string;
  opacity?: number;
  spin?: boolean;
}) {
  const { enabled } = useMotion();
  return (
    <motion.div
      aria-hidden
      className={cn('decor absolute inset-0', className)}
      style={{
        background: `repeating-conic-gradient(from 0deg at 50% 50%, ${color} 0deg 2deg, transparent 2deg 8.5deg)`,
        WebkitMaskImage: 'radial-gradient(circle at 50% 50%, #000 6%, transparent 64%)',
        maskImage: 'radial-gradient(circle at 50% 50%, #000 6%, transparent 64%)',
        opacity,
      }}
      animate={spin && enabled ? { rotate: 360 } : undefined}
      transition={{ duration: 26, ease: 'linear', repeat: Infinity }}
    />
  );
}

export function Crosshatch({ className, opacity = 0.09 }: { className?: string; opacity?: number }) {
  return <div aria-hidden className={cn('decor absolute inset-0 crosshatch', className)} style={{ opacity }} />;
}

/**
 * Seeded ink splatter. Given the same seed every device renders the same
 * splatter in the same places, which is what makes the reveal feel shared
 * rather than merely simultaneous.
 */
export function InkBurst({
  seed,
  count = 14,
  color = 'var(--accent)',
  className,
  play: playing = true,
}: {
  seed: string;
  count?: number;
  color?: string;
  className?: string;
  play?: boolean;
}) {
  const { enabled, scale } = useMotion();
  const blobs = React.useMemo(() => {
    const rng = createRng(`${seed}|ink`);
    return Array.from({ length: count }, (_, i) => ({
      id: i,
      x: 50 + (rng.next() - 0.5) * 130,
      y: 50 + (rng.next() - 0.5) * 130,
      r: 3 + rng.next() * 16,
      delay: rng.next() * 0.24,
      rot: rng.next() * 360,
      squash: 0.5 + rng.next(),
    }));
  }, [seed, count]);

  if (!enabled || !playing) return null;

  return (
    <div aria-hidden className={cn('decor absolute inset-0 overflow-visible', className)}>
      {blobs.map((b) => (
        <motion.span
          key={b.id}
          className="absolute block"
          style={{
            left: `${b.x}%`,
            top: `${b.y}%`,
            width: b.r,
            height: b.r * b.squash,
            background: color,
            borderRadius: '46% 54% 38% 62% / 58% 42% 58% 42%',
            rotate: b.rot,
          }}
          initial={{ scale: 0, opacity: 0 }}
          animate={{ scale: [0, 1.35, 1], opacity: [0, 1, 0] }}
          transition={{ duration: 0.72 / Math.max(0.4, scale), delay: b.delay, ease: 'easeOut' }}
        />
      ))}
    </div>
  );
}

/** Paper fragments for the victory sequence. */
export function PaperFragments({
  seed,
  count = 18,
  className,
}: {
  seed: string;
  count?: number;
  className?: string;
}) {
  const { enabled, scale } = useMotion();
  const bits = React.useMemo(() => {
    const rng = createRng(`${seed}|paper`);
    return Array.from({ length: count }, (_, i) => ({
      id: i,
      x: rng.next() * 100,
      w: 6 + rng.next() * 26,
      h: 4 + rng.next() * 16,
      delay: rng.next() * 0.5,
      drift: (rng.next() - 0.5) * 160,
      rot: (rng.next() - 0.5) * 720,
      tone: rng.next() > 0.5 ? '#F4EFE2' : '#CFC3AC',
    }));
  }, [seed, count]);

  if (!enabled) return null;

  return (
    <div aria-hidden className={cn('decor absolute inset-0 overflow-hidden', className)}>
      {bits.map((b) => (
        <motion.span
          key={b.id}
          className="absolute block"
          style={{ left: `${b.x}%`, top: '-8%', width: b.w, height: b.h, background: b.tone }}
          initial={{ y: '-10%', opacity: 0, rotate: 0 }}
          animate={{ y: '115%', x: b.drift, opacity: [0, 1, 1, 0], rotate: b.rot }}
          transition={{ duration: 2.4 / Math.max(0.4, scale), delay: b.delay, ease: 'easeIn' }}
        />
      ))}
    </div>
  );
}

/** Drifting Japanese glyphs — pure texture, hidden from assistive tech. */
export function GlyphSwarm({
  seed,
  glyphs = ['戦', '力', '運', '波', '幽', '波', '奇', '妙'],
  count = 8,
  className,
}: {
  seed: string;
  glyphs?: string[];
  count?: number;
  className?: string;
}) {
  const { enabled } = useMotion();
  const items = React.useMemo(() => {
    const rng = createRng(`${seed}|glyph`);
    return Array.from({ length: count }, (_, i) => ({
      id: i,
      ch: glyphs[rng.int(glyphs.length)] ?? '戦',
      x: rng.next() * 100,
      y: rng.next() * 100,
      size: 22 + rng.next() * 70,
      rot: (rng.next() - 0.5) * 40,
      dur: 10 + rng.next() * 14,
      opacity: 0.04 + rng.next() * 0.07,
    }));
  }, [seed, count, glyphs]);

  return (
    <div aria-hidden className={cn('decor absolute inset-0 overflow-hidden', className)}>
      {items.map((g) => (
        <motion.span
          key={g.id}
          className="absolute font-jp font-black leading-none text-paper"
          style={{
            left: `${g.x}%`,
            top: `${g.y}%`,
            fontSize: g.size,
            rotate: g.rot,
            opacity: g.opacity,
          }}
          animate={enabled ? { y: [0, -14, 0], opacity: [g.opacity, g.opacity * 1.7, g.opacity] } : undefined}
          transition={{ duration: g.dur, repeat: Infinity, ease: 'easeInOut' }}
        >
          {g.ch}
        </motion.span>
      ))}
    </div>
  );
}

/** Star particles, capped hard on small screens to protect frame rate. */
export function StarField({
  seed,
  count = 26,
  color = 'var(--accent)',
  className,
}: {
  seed: string;
  count?: number;
  color?: string;
  className?: string;
}) {
  const { enabled, scale } = useMotion();
  const [budget, setBudget] = React.useState(count);

  React.useEffect(() => {
    const narrow = window.matchMedia('(max-width: 768px)').matches;
    const lowCore = (navigator.hardwareConcurrency ?? 8) <= 4;
    setBudget(Math.round(count * (narrow ? 0.4 : 1) * (lowCore ? 0.5 : 1)));
  }, [count]);

  const stars = React.useMemo(() => {
    const rng = createRng(`${seed}|star`);
    return Array.from({ length: Math.max(4, budget) }, (_, i) => ({
      id: i,
      x: rng.next() * 100,
      y: rng.next() * 100,
      s: 4 + rng.next() * 12,
      delay: rng.next() * 0.6,
      dur: 0.8 + rng.next() * 0.9,
    }));
  }, [seed, budget]);

  if (!enabled) return null;

  return (
    <div aria-hidden className={cn('decor absolute inset-0 overflow-hidden', className)}>
      {stars.map((s) => (
        <motion.span
          key={s.id}
          className="absolute block"
          style={{
            left: `${s.x}%`,
            top: `${s.y}%`,
            width: s.s,
            height: s.s,
            background: color,
            clipPath:
              'polygon(50% 0%, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%)',
          }}
          initial={{ scale: 0, opacity: 0 }}
          animate={{ scale: [0, 1.2, 0], opacity: [0, 1, 0] }}
          transition={{ duration: s.dur / Math.max(0.4, scale), delay: s.delay, ease: 'easeOut' }}
        />
      ))}
    </div>
  );
}

/** A diagonal ink slash used as a phase-change wipe. */
export function InkSlash({ color = 'var(--accent)', className }: { color?: string; className?: string }) {
  const { enabled, ms } = useMotion();
  if (!enabled) return null;
  return (
    <motion.div
      aria-hidden
      className={cn('decor pointer-events-none absolute inset-0 overflow-hidden', className)}
      initial={{ opacity: 1 }}
      animate={{ opacity: 0 }}
      transition={{ duration: ms(560, 120) / 1000, delay: ms(300, 40) / 1000 }}
    >
      <motion.div
        className="absolute -inset-y-24 w-[46%]"
        style={{ background: color, filter: 'blur(1px)' }}
        initial={{ x: '-140%', skewX: -18 }}
        animate={{ x: '260%' }}
        transition={{ duration: ms(700, 140) / 1000, ease: [0.7, 0, 0.2, 1] }}
      />
    </motion.div>
  );
}

/** Loading state built from manga gutters rather than a spinner. */
export function GutterLoader({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center gap-4 py-16" role="status" aria-live="polite">
      <div className="flex gap-1.5">
        {[0, 1, 2, 3].map((i) => (
          <motion.span
            key={i}
            className="block h-16 w-5 border-2 border-ink bg-ink-panel"
            style={{ clipPath: 'polygon(24% 0, 100% 0, 76% 100%, 0 100%)' }}
            animate={{ opacity: [0.2, 1, 0.2], scaleY: [0.85, 1, 0.85] }}
            transition={{ duration: 1.1, repeat: Infinity, delay: i * 0.13 }}
          />
        ))}
      </div>
      <span className="font-display text-sm uppercase tracking-mega text-paper/50">{label}</span>
    </div>
  );
}
