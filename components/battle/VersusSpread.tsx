'use client';

import * as React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { TIERS } from '@/domain/tiers';
import type { AnimationCue, Fighter, Player } from '@/domain/types';
import { cn, readableOn } from '@/lib/cn';
import { useCue, useMotion } from '@/lib/hooks';
import { playTierReveal, play } from '@/lib/audio';
import { FighterCard, MysteryCard } from '@/components/fighters/FighterCard';
import { ImpactRays, InkBurst, SpeedLines, StarField } from '@/components/ui/decor';
import { Button, ScoreNumber } from '@/components/ui/primitives';

export type SideInfo = {
  key: 'a' | 'b';
  label: string;
  color: string;
  player?: Player | null;
  team: Fighter[];
  power?: number;
  locked?: string[];
  score?: number;
};

/**
 * How many cards have landed at a given point in the shared cue.
 *
 * The first 22% of the cue is the wind-up (silhouettes, speed lines, riser),
 * the last 12% is the camera pulling back into the full spread; the cards land
 * one at a time across the middle. Because it is a pure function of the SHARED
 * progress value, a phone that joins halfway through renders exactly the frame
 * the TV is already on.
 */
export function revealedCount(progress: number, total: number): number {
  if (total <= 0) return 0;
  const start = 0.22;
  const end = 0.88;
  if (progress <= start) return 0;
  if (progress >= end) return total;
  return Math.floor(((progress - start) / (end - start)) * total) + 1;
}

/** Cards land alternating A, B, A, B… so neither side is fully revealed first. */
function revealOrder(size: number): { side: 'a' | 'b'; index: number }[] {
  const out: { side: 'a' | 'b'; index: number }[] = [];
  for (let i = 0; i < size; i += 1) {
    out.push({ side: 'a', index: i });
    out.push({ side: 'b', index: i });
  }
  return out;
}

export function VersusSpread({
  sideA,
  sideB,
  cue,
  active = true,
  onLockToggle,
  onRerollSlot,
  compact = false,
  showPower = true,
  className,
}: {
  sideA: SideInfo;
  sideB: SideInfo;
  cue?: AnimationCue;
  active?: boolean;
  onLockToggle?: (side: 'a' | 'b', fighterId: string) => void;
  onRerollSlot?: (side: 'a' | 'b', slot: number) => void;
  compact?: boolean;
  showPower?: boolean;
  className?: string;
}) {
  const { showtime, enabled } = useMotion();
  const cueState = useCue(cue, active);
  const size = Math.max(sideA.team.length, sideB.team.length);
  const order = React.useMemo(() => revealOrder(size), [size]);
  const total = order.length;

  const landed =
    cueState.phase === 'done' || cueState.phase === 'idle'
      ? total
      : revealedCount(cueState.progress, total);

  // Fire the tier sting exactly once per card, on the device that is watching.
  const sounded = React.useRef(new Set<string>());
  React.useEffect(() => {
    if (!showtime || !cue) return;
    for (let i = 0; i < landed; i += 1) {
      const slot = order[i];
      if (!slot) continue;
      const key = `${cue.id}:${slot.side}:${slot.index}`;
      if (sounded.current.has(key)) continue;
      sounded.current.add(key);
      const team = slot.side === 'a' ? sideA.team : sideB.team;
      const f = team[slot.index];
      if (f) playTierReveal(TIERS[f.tierValue].intensity);
    }
  }, [landed, order, cue, showtime, sideA.team, sideB.team]);

  const isVisible = (side: 'a' | 'b', index: number): boolean => {
    const pos = order.findIndex((o) => o.side === side && o.index === index);
    return pos === -1 || pos < landed;
  };

  const strongestRevealed = React.useMemo(() => {
    let best = 0;
    for (let i = 0; i < landed; i += 1) {
      const slot = order[i];
      if (!slot) continue;
      const team = slot.side === 'a' ? sideA.team : sideB.team;
      const f = team[slot.index];
      if (f) best = Math.max(best, TIERS[f.tierValue].intensity);
    }
    return best;
  }, [landed, order, sideA.team, sideB.team]);

  return (
    <div className={cn('relative', className)}>
      {/* Character-responsive lighting: the strongest revealed fighter drives
          how hot the whole board is lit. */}
      <div
        aria-hidden
        className="decor absolute inset-0 -z-10 transition-opacity duration-700"
        style={{
          opacity: 0.18 + strongestRevealed * 0.5,
          background: `radial-gradient(90% 70% at 50% 40%, color-mix(in srgb, var(--accent) 34%, transparent) 0%, transparent 62%)`,
        }}
      />

      <AnimatePresence>
        {cueState.phase === 'pending' && showtime ? (
          <WindUp countdownMs={cueState.countdownMs} seed={cueState.seed} onSkip={cueState.skip} />
        ) : null}
      </AnimatePresence>

      {cueState.phase === 'playing' && showtime ? (
        <>
          <SpeedLines className="-z-10" color="var(--accent)" opacity={0.18 + strongestRevealed * 0.3} />
          <div className="pointer-events-none absolute right-2 top-2 z-30">
            <Button size="sm" variant="ghost" onClick={cueState.skip} className="pointer-events-auto">
              Skip
            </Button>
          </div>
        </>
      ) : null}

      <div
        data-testid="versus-teams"
        className={cn(
          'grid items-stretch gap-2 sm:gap-3',
          compact ? 'grid-cols-[1fr_auto_1fr]' : 'grid-cols-1 lg:grid-cols-[1fr_auto_1fr]',
        )}
      >
        <TeamColumn
          side={sideA}
          size={size}
          align="left"
          isVisible={(i) => isVisible('a', i)}
          onLockToggle={onLockToggle ? (id) => onLockToggle('a', id) : undefined}
          onReroll={onRerollSlot ? (slot) => onRerollSlot('a', slot) : undefined}
          compact={compact}
          showPower={showPower}
        />

        <VersusGlyph landed={landed} total={total} playing={cueState.phase === 'playing'} />

        <TeamColumn
          side={sideB}
          size={size}
          align="right"
          isVisible={(i) => isVisible('b', i)}
          onLockToggle={onLockToggle ? (id) => onLockToggle('b', id) : undefined}
          onReroll={onRerollSlot ? (slot) => onRerollSlot('b', slot) : undefined}
          compact={compact}
          showPower={showPower}
        />
      </div>

      {enabled && landed >= total && cueState.phase !== 'idle' && showtime ? (
        <StarField seed={`${cue?.seed ?? 'x'}|final`} count={22} className="-z-10" />
      ) : null}
    </div>
  );
}

function TeamColumn({
  side,
  size,
  align,
  isVisible,
  onLockToggle,
  onReroll,
  compact,
  showPower,
}: {
  side: SideInfo;
  size: number;
  align: 'left' | 'right';
  isVisible: (index: number) => boolean;
  onLockToggle?: (fighterId: string) => void;
  onReroll?: (slot: number) => void;
  compact: boolean;
  showPower: boolean;
}) {
  const { enabled } = useMotion();
  const locked = new Set(side.locked ?? []);

  return (
    <section
      className="relative"
      aria-label={`${side.label} team`}
      style={{ ['--side' as string]: side.color }}
    >
      <header
        className={cn(
          'mb-2 flex items-center gap-2 border-2 border-ink px-3 py-1.5',
          align === 'right' ? 'flex-row-reverse text-right' : '',
        )}
        style={{ background: side.color, color: readableOn(side.color) }}
      >
        <span className="font-display text-base uppercase leading-none sm:text-xl">{side.label}</span>
        {typeof side.score === 'number' ? (
          <span className="ml-auto font-display text-2xl leading-none">{side.score}</span>
        ) : null}
      </header>

      <div
        className={cn(
          'grid gap-2',
          compact ? 'grid-cols-3' : 'grid-cols-3 lg:grid-cols-1 xl:grid-cols-3',
        )}
      >
        {Array.from({ length: size }, (_, i) => {
          const fighter = side.team[i];
          const visible = fighter && isVisible(i);
          return (
            <div key={i} className="relative">
              <AnimatePresence mode="wait" initial={false}>
                {visible && fighter ? (
                  <motion.div
                    key={`f-${fighter.id}`}
                    initial={
                      enabled
                        ? { scale: 1.9, opacity: 0, rotate: align === 'left' ? -12 : 12, y: -30 }
                        : false
                    }
                    animate={{ scale: 1, opacity: 1, rotate: 0, y: 0 }}
                    transition={{ type: 'spring', stiffness: 520, damping: 24, mass: 0.7 }}
                    className="relative"
                  >
                    <FighterCard
                      fighter={fighter}
                      size={compact ? 'xs' : 'sm'}
                      slotIndex={i}
                      locked={locked.has(fighter.id)}
                      accent={side.color}
                      {...(onLockToggle ? { onLockToggle: () => onLockToggle(fighter.id) } : {})}
                      {...(onReroll ? { onReroll: () => onReroll(i) } : {})}
                    />
                    <InkBurst seed={`${fighter.id}|${i}`} color={TIERS[fighter.tierValue].color} count={10} />
                  </motion.div>
                ) : (
                  <motion.div key={`m-${i}`} exit={{ opacity: 0, scale: 0.9 }}>
                    <MysteryCard size={compact ? 'xs' : 'sm'} />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        })}
      </div>

      {showPower && typeof side.power === 'number' ? (
        <p
          className={cn(
            'mt-1.5 font-ui text-[0.66rem] uppercase tracking-shout text-paper/45',
            align === 'right' && 'text-right',
          )}
        >
          Team power {side.power}
        </p>
      ) : null}
    </section>
  );
}

function VersusGlyph({ landed, total, playing }: { landed: number; total: number; playing: boolean }) {
  const { enabled } = useMotion();
  const done = landed >= total;
  return (
    <div className="relative flex items-center justify-center py-1 lg:py-0">
      <div aria-hidden className="decor absolute inset-0">
        <ImpactRays color="var(--accent)" opacity={done ? 0.28 : 0.1} spin={playing} />
      </div>
      <motion.span
        className="relative font-display text-4xl leading-none stroke-ink lg:text-6xl"
        style={{ color: 'var(--accent)' }}
        animate={enabled ? { scale: done ? [1, 1.15, 1] : 1, rotate: done ? [-4, 4, -4] : -4 } : undefined}
        transition={{ duration: 0.7 }}
        aria-hidden
      >
        VS
      </motion.span>
    </div>
  );
}

/** The 1.5-second wind-up before a shared reveal, in sync on every device. */
function WindUp({
  countdownMs,
  seed,
  onSkip,
}: {
  countdownMs: number;
  seed: string;
  onSkip: () => void;
}) {
  React.useEffect(() => {
    play('riser');
  }, []);
  const seconds = Math.max(0, Math.ceil(countdownMs / 1000));
  return (
    <motion.div
      className="absolute inset-0 z-30 grid place-items-center bg-ink/88"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <SpeedLines color="var(--accent)" opacity={0.32} />
      <InkBurst seed={seed} count={18} color="var(--accent)" />
      <div className="relative text-center">
        <p className="font-display text-sm uppercase tracking-mega text-paper/60">Drawing fighters</p>
        <ScoreNumber value={seconds} size="lg" />
        <div className="mt-3">
          <Button size="sm" variant="ghost" onClick={onSkip}>
            Skip
          </Button>
        </div>
      </div>
    </motion.div>
  );
}
