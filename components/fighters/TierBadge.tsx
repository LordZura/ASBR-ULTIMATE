'use client';

import { TIERS } from '@/domain/tiers';
import type { TierValue } from '@/domain/types';
import { cn } from '@/lib/cn';

const SHAPES: Record<string, string> = {
  crown: 'polygon(0 100%, 12% 22%, 30% 52%, 50% 0, 70% 52%, 88% 22%, 100% 100%)',
  bolt: 'polygon(38% 0, 100% 0, 62% 40%, 100% 40%, 22% 100%, 44% 52%, 0 52%)',
  blade: 'polygon(0 0, 100% 0, 78% 100%, 0 100%)',
  stamp: 'polygon(10% 0, 90% 0, 100% 10%, 100% 90%, 90% 100%, 10% 100%, 0 90%, 0 10%)',
  crack: 'polygon(0 18%, 46% 0, 40% 34%, 100% 24%, 58% 62%, 100% 82%, 30% 100%, 0 68%)',
  crumple: 'polygon(6% 12%, 52% 0, 96% 18%, 82% 54%, 100% 88%, 44% 100%, 8% 78%, 22% 46%)',
};

/**
 * Tier is communicated FOUR ways at once — colour, glyph, badge silhouette and
 * the written label — so it never depends on colour perception alone.
 */
export function TierBadge({
  tier,
  size = 'md',
  showLabel = true,
  className,
}: {
  tier: TierValue;
  size?: 'xs' | 'sm' | 'md';
  showLabel?: boolean;
  className?: string;
}) {
  const meta = TIERS[tier];
  return (
    <span
      className={cn('inline-flex items-center gap-1.5', className)}
      title={`${meta.label} — power ${meta.power}`}
    >
      <span
        aria-hidden
        className={cn(
          'inline-grid place-items-center font-display leading-none text-ink',
          size === 'xs' && 'h-4 w-4 text-[0.5rem]',
          size === 'sm' && 'h-5 w-5 text-[0.62rem]',
          size === 'md' && 'h-6 w-6 text-[0.75rem]',
        )}
        style={{ background: meta.color, clipPath: SHAPES[meta.shape] }}
      >
        {meta.glyph}
      </span>
      {showLabel ? (
        <span
          className={cn(
            'font-display uppercase tracking-shout',
            size === 'xs' ? 'text-[0.56rem]' : size === 'sm' ? 'text-[0.66rem]' : 'text-xs',
          )}
          style={{ color: meta.color }}
        >
          {meta.label}
        </span>
      ) : (
        <span className="sr-only">{meta.label}</span>
      )}
    </span>
  );
}

export function TierDot({ tier, className }: { tier: TierValue; className?: string }) {
  const meta = TIERS[tier];
  return (
    <span
      className={cn('inline-block h-2.5 w-2.5', className)}
      style={{ background: meta.color, clipPath: SHAPES[meta.shape] }}
      title={meta.label}
      aria-label={meta.label}
      role="img"
    />
  );
}
