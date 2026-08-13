'use client';

import * as React from 'react';
import { motion } from 'framer-motion';
import { SOURCE_THEME } from '@/data/fighters';
import { TIERS } from '@/domain/tiers';
import type { Fighter } from '@/domain/types';
import { cn } from '@/lib/cn';
import { useMotion } from '@/lib/hooks';
import { FighterPortrait } from './FighterPortrait';
import { TierBadge } from './TierBadge';

export type FighterCardProps = {
  fighter: Fighter;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  locked?: boolean;
  banned?: boolean;
  dimmed?: boolean;
  selected?: boolean;
  slotIndex?: number;
  showTier?: boolean;
  showSource?: boolean;
  onClick?: () => void;
  onLockToggle?: () => void;
  onReroll?: () => void;
  className?: string;
  accent?: string;
  idle?: boolean;
  eager?: boolean;
  footer?: React.ReactNode;
};

const SIZES = {
  xs: 'aspect-[3/4] text-[0.6rem]',
  sm: 'aspect-[3/4] text-[0.68rem]',
  md: 'aspect-[3/4] text-sm',
  lg: 'aspect-[3/4.2] text-base',
  xl: 'aspect-[3/4.4] text-lg',
};

export function FighterCard({
  fighter,
  size = 'md',
  locked = false,
  banned = false,
  dimmed = false,
  selected = false,
  slotIndex,
  showTier = true,
  showSource = true,
  onClick,
  onLockToggle,
  onReroll,
  className,
  accent,
  idle = true,
  eager = false,
  footer,
}: FighterCardProps) {
  const { enabled } = useMotion();
  const theme = SOURCE_THEME[fighter.source];
  const tier = TIERS[fighter.tierValue];
  const edge = accent ?? tier.color;
  const interactive = !!onClick;

  const Wrapper = interactive ? motion.button : motion.div;

  return (
    <Wrapper
      {...(interactive
        ? { type: 'button' as const, onClick, 'aria-pressed': selected }
        : {})}
      className={cn(
        'group relative block w-full cut-both border-2 border-ink bg-ink-panel text-left',
        SIZES[size],
        dimmed && 'opacity-40 saturate-50',
        interactive && 'cursor-pointer',
        className,
      )}
      style={{ boxShadow: selected ? `0 0 0 3px ${edge}` : undefined }}
      whileHover={enabled && interactive ? { y: -4, rotate: -0.6 } : undefined}
      whileTap={interactive ? { scale: 0.975 } : undefined}
      transition={{ type: 'spring', stiffness: 420, damping: 26 }}
    >
      <div className={cn('absolute inset-0', idle && enabled && 'animate-breathe')}>
        <FighterPortrait fighter={fighter} eager={eager} />
      </div>

      {/* Bottom ink gradient keeps the name legible over any artwork. */}
      <div
        aria-hidden
        className="decor absolute inset-x-0 bottom-0 h-3/5"
        style={{ background: 'linear-gradient(to top, #0A0908 12%, rgba(10,9,8,.72) 46%, transparent)' }}
      />

      {/* Tier edge — a hard coloured bar, not a subtle glow. */}
      <div aria-hidden className="decor absolute inset-x-0 bottom-0 h-[5px]" style={{ background: edge }} />

      {typeof slotIndex === 'number' ? (
        <span
          className="absolute left-0 top-0 grid h-6 w-7 place-items-center font-display text-xs text-ink"
          style={{ background: edge, clipPath: 'polygon(0 0, 100% 0, 68% 100%, 0 100%)' }}
        >
          {slotIndex + 1}
        </span>
      ) : null}

      {locked ? (
        <span className="absolute right-1 top-1 border-2 border-ink bg-paper px-1 font-display text-[0.55rem] uppercase text-ink">
          Held
        </span>
      ) : null}

      {/* A ban is stamped, slashed, desaturated AND labelled. */}
      {banned ? (
        <>
          <div aria-hidden className="decor absolute inset-0 bg-ink/70 saturate-0" />
          <div
            aria-hidden
            className="decor absolute inset-0"
            style={{
              background:
                'repeating-linear-gradient(135deg, rgba(200,16,46,.9) 0 5px, transparent 5px 15px)',
            }}
          />
          <span
            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rotate-[-14deg] border-[3px] border-blood bg-ink/85 px-2 py-0.5 font-display text-xs uppercase tracking-mega text-blood"
            style={{ whiteSpace: 'nowrap' }}
          >
            Banned
          </span>
        </>
      ) : null}

      <div className="absolute inset-x-0 bottom-0 p-2">
        {showSource ? (
          <div
            className="mb-0.5 font-ui text-[0.55rem] font-bold uppercase tracking-mega"
            style={{ color: theme.primary }}
          >
            {theme.label}
            {size !== 'xs' ? ` · ${fighter.sourceTitle}` : ''}
          </div>
        ) : null}
        <div className="font-display uppercase leading-[0.95] text-paper" style={{ fontSize: '1.02em' }}>
          {fighter.name}
        </div>
        {showTier ? <TierBadge tier={fighter.tierValue} size={size === 'xs' ? 'xs' : 'sm'} className="mt-1" /> : null}
        {footer}
      </div>

      {(onLockToggle || onReroll) && !banned ? (
        <div className="absolute right-1 top-1 flex flex-col gap-1">
          {onLockToggle ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onLockToggle();
              }}
              className={cn(
                'min-h-[30px] border-2 border-ink px-1.5 font-display text-[0.55rem] uppercase',
                locked ? 'bg-paper text-ink' : 'bg-ink/80 text-paper/80 hover:bg-paper hover:text-ink',
              )}
              aria-label={locked ? `Release ${fighter.name}` : `Hold ${fighter.name} through rerolls`}
            >
              {locked ? 'Held' : 'Hold'}
            </button>
          ) : null}
          {onReroll ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onReroll();
              }}
              className="min-h-[30px] border-2 border-ink bg-ink/80 px-1.5 font-display text-[0.55rem] uppercase text-paper/80 hover:bg-paper hover:text-ink"
              aria-label={`Reroll ${fighter.name}'s slot`}
            >
              Re
            </button>
          ) : null}
        </div>
      ) : null}
    </Wrapper>
  );
}

/** Face-down mystery card used before a reveal and in Mirror's opening beat. */
export function MysteryCard({
  className,
  label = '？',
  size = 'md',
}: {
  className?: string;
  label?: string;
  size?: FighterCardProps['size'];
}) {
  return (
    <div
      className={cn(
        'relative w-full cut-both border-2 border-ink bg-ink-panel',
        SIZES[size ?? 'md'],
        className,
      )}
    >
      <div
        aria-hidden
        className="decor absolute inset-0 halftone-coarse"
        style={{ color: 'var(--accent)', opacity: 0.14 }}
      />
      <div className="absolute inset-0 grid place-items-center">
        <span className="font-jp text-5xl font-black text-paper/25">{label}</span>
      </div>
      <div aria-hidden className="decor absolute inset-x-0 bottom-0 h-[5px] bg-paper/20" />
    </div>
  );
}
