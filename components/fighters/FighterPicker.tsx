'use client';

import * as React from 'react';
import { SOURCE_ORDER, SOURCE_TITLES } from '@/data/fighters';
import { TIERS, TIER_ORDER } from '@/domain/tiers';
import type { Fighter, FighterSource, TierValue } from '@/domain/types';
import { cn } from '@/lib/cn';
import { useRoster } from '@/lib/hooks';
import { FighterCard } from './FighterCard';
import { TierDot } from './TierBadge';
import { TextInput } from '@/components/ui/primitives';

/** Searchable roster grid used for bans, manual picks and Ranked selections. */
export function FighterPicker({
  onPick,
  disabledIds = [],
  bannedIds = [],
  selectedIds = [],
  emptyNote,
  compact = false,
  maxHeight = '26rem',
}: {
  onPick: (fighter: Fighter) => void;
  disabledIds?: string[];
  bannedIds?: string[];
  selectedIds?: string[];
  emptyNote?: string;
  compact?: boolean;
  maxHeight?: string;
}) {
  const roster = useRoster();
  const [query, setQuery] = React.useState('');
  const [source, setSource] = React.useState<FighterSource | 'all'>('all');
  const [tier, setTier] = React.useState<TierValue | 'all'>('all');

  const disabled = new Set(disabledIds);
  const banned = new Set(bannedIds);
  const selected = new Set(selectedIds);

  const results = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return roster.filter((f) => {
      if (!f.enabled) return false;
      if (source !== 'all' && f.source !== source) return false;
      if (tier !== 'all' && f.tierValue !== tier) return false;
      if (!q) return true;
      return (
        f.name.toLowerCase().includes(q) ||
        f.sourceTitle.toLowerCase().includes(q) ||
        f.aliases.some((a) => a.toLowerCase().includes(q))
      );
    });
  }, [roster, query, source, tier]);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <TextInput
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search fighters, Stands or Parts…"
          className="min-w-0 flex-1"
          aria-label="Search fighters"
        />
      </div>

      <div className="scroll-x flex gap-1.5 pb-1">
        <FilterChip active={source === 'all'} onClick={() => setSource('all')}>
          All Parts
        </FilterChip>
        {SOURCE_ORDER.map((s) => (
          <FilterChip key={String(s)} active={source === s} onClick={() => setSource(s)}>
            {SOURCE_TITLES[s]}
          </FilterChip>
        ))}
      </div>

      <div className="scroll-x flex gap-1.5 pb-1">
        <FilterChip active={tier === 'all'} onClick={() => setTier('all')}>
          All tiers
        </FilterChip>
        {TIER_ORDER.map((t) => (
          <FilterChip key={t} active={tier === t} onClick={() => setTier(t)} color={TIERS[t].color}>
            <TierDot tier={t} />
            {TIERS[t].label}
          </FilterChip>
        ))}
      </div>

      <div
        data-testid="fighter-grid"
        className="grid gap-1.5 overflow-y-auto pr-1"
        style={{
          maxHeight,
          gridTemplateColumns: `repeat(auto-fill, minmax(${compact ? '5.2rem' : '6.4rem'}, 1fr))`,
        }}
      >
        {results.map((f) => (
          <FighterCard
            key={f.id}
            fighter={f}
            size={compact ? 'xs' : 'sm'}
            idle={false}
            banned={banned.has(f.id)}
            dimmed={disabled.has(f.id) && !banned.has(f.id)}
            selected={selected.has(f.id)}
            {...(disabled.has(f.id) || banned.has(f.id) ? {} : { onClick: () => onPick(f) })}
          />
        ))}
      </div>

      {results.length === 0 ? (
        <p className="py-6 text-center font-ui text-sm text-paper/45">
          {emptyNote ?? 'No fighters match that search.'}
        </p>
      ) : null}
    </div>
  );
}

function FilterChip({
  active,
  onClick,
  children,
  color,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  color?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'flex min-h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap border-2 border-ink px-2 font-display text-[0.64rem] uppercase tracking-shout',
        active ? 'text-ink' : 'bg-ink-soft text-paper/55 hover:text-paper',
      )}
      style={active ? { background: color ?? 'var(--accent)' } : undefined}
    >
      {children}
    </button>
  );
}
