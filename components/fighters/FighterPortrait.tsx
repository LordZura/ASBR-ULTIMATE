'use client';

import * as React from 'react';
import { SOURCE_THEME } from '@/data/fighters';
import { TIERS } from '@/domain/tiers';
import type { Fighter } from '@/domain/types';
import { cn } from '@/lib/cn';

/**
 * A portrait that CANNOT show a broken image.
 *
 * Portraits are hot-linked from a wiki CDN, so any of them can vanish. When one
 * does, we draw a deliberate inked silhouette in the fighter's own Part colours
 * with their name and Part still legible — the composition survives, and it
 * reads as an art choice rather than a bug. Baoh currently always renders this
 * way because no verified portrait URL exists for him.
 */
export function FighterPortrait({
  fighter,
  className,
  imgClassName,
  eager = false,
  showFallbackText = true,
}: {
  fighter: Fighter;
  className?: string;
  imgClassName?: string;
  eager?: boolean;
  showFallbackText?: boolean;
}) {
  const src = fighter.localImagePath ?? fighter.imageUrl;
  const [failed, setFailed] = React.useState(!src);
  const theme = SOURCE_THEME[fighter.source];
  const tier = TIERS[fighter.tierValue];
  const focal = fighter.focal ?? { x: 50, y: 16 };

  React.useEffect(() => {
    setFailed(!src);
  }, [src]);

  return (
    <div
      className={cn('relative h-full w-full overflow-hidden bg-ink', className)}
      style={{
        backgroundImage: `radial-gradient(120% 90% at 50% 8%, ${theme.primary}44 0%, transparent 62%)`,
      }}
    >
      {/* Part-coloured plate sits under everything, so the composition keeps its
          intended colour even when the photo never arrives. */}
      <div
        aria-hidden
        className="decor absolute inset-0"
        style={{
          background: `linear-gradient(163deg, ${theme.primary}2E 0%, transparent 46%, ${tier.color}22 100%)`,
        }}
      />

      {!failed && src ? (
        // A plain <img> on purpose: these are hot-linked CDN portraits behind a
        // hand-built fallback, so next/image would add an optimiser round-trip
        // and quota for no benefit, and would swallow the onError we rely on.
        <img
          src={src}
          alt={`${fighter.name} — ${fighter.sourceTitle}`}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          onError={() => setFailed(true)}
          className={cn('absolute inset-0 h-full w-full object-cover', imgClassName)}
          style={{ objectPosition: `${focal.x}% ${focal.y}%` }}
        />
      ) : (
        <InkSilhouette fighter={fighter} showText={showFallbackText} />
      )}
    </div>
  );
}

function InkSilhouette({ fighter, showText }: { fighter: Fighter; showText: boolean }) {
  const theme = SOURCE_THEME[fighter.source];
  return (
    <div className="absolute inset-0" role="img" aria-label={`${fighter.name} — portrait unavailable`}>
      <div
        aria-hidden
        className="decor absolute inset-0"
        style={{
          backgroundImage: `radial-gradient(currentColor 1px, transparent 1.2px)`,
          backgroundSize: '5px 5px',
          color: theme.primary,
          opacity: 0.3,
        }}
      />
      <svg
        aria-hidden
        viewBox="0 0 100 140"
        preserveAspectRatio="xMidYMax meet"
        className="absolute inset-0 h-full w-full"
      >
        {/* A deliberately stylised bust: shoulders, neck, head, hair mass. */}
        <g fill="#0A0908" opacity="0.94">
          <path d="M50 34c9.4 0 16 7.4 16 17.4 0 11-6.8 19.6-16 19.6S34 62.4 34 51.4C34 41.4 40.6 34 50 34Z" />
          <path d="M50 30c12 0 19 6.6 19.6 16.6.3 4.8-1.4 7.6-2.6 7.2-1-.4-.6-4.6-2.4-7.6-2-3.4-6-4.6-14.6-4.6s-12.6 1.2-14.6 4.6c-1.8 3-1.4 7.2-2.4 7.6-1.2.4-2.9-2.4-2.6-7.2C31 36.6 38 30 50 30Z" />
          <path d="M20 140c0-22 12-33 30-33s30 11 30 33H20Z" />
        </g>
        <path
          d="M20 140c0-22 12-33 30-33s30 11 30 33"
          fill="none"
          stroke={theme.primary}
          strokeWidth="2.2"
          opacity="0.75"
        />
      </svg>
      {showText ? (
        <div className="absolute inset-x-0 bottom-0 p-2 text-center">
          <div className="font-display text-[0.68rem] uppercase tracking-shout text-paper/80">
            {fighter.name}
          </div>
          <div
            className="font-ui text-[0.55rem] uppercase tracking-mega"
            style={{ color: theme.primary }}
          >
            {theme.label} · {fighter.sourceTitle}
          </div>
        </div>
      ) : null}
    </div>
  );
}
