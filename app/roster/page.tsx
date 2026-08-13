'use client';

import * as React from 'react';
import { motion } from 'framer-motion';
import { SOURCE_ORDER, SOURCE_THEME, SOURCE_TITLES } from '@/data/fighters';
import { TIERS, TIER_ORDER } from '@/domain/tiers';
import type { Alignment, Fighter, FighterSource, OwnershipGroup, TierValue } from '@/domain/types';
import { cn, readableOn } from '@/lib/cn';
import { useCanonical, useMotion, useRoster } from '@/lib/hooks';
import { play } from '@/lib/audio';
import {
  restoreTierDefaults,
  setFighterAlignment,
  setFighterEnabled,
  setFighterTier,
  toggleOwnershipGroup,
} from '@/lib/actions';
import { FighterPortrait } from '@/components/fighters/FighterPortrait';
import { TierBadge } from '@/components/fighters/TierBadge';
import { Halftone } from '@/components/ui/decor';
import {
  Button,
  Panel,
  PanelHeader,
  Segmented,
  TextInput,
  Toggle,
} from '@/components/ui/primitives';

type Tab = 'tiers' | 'alignment' | 'availability';

const OWNERSHIP_LABEL: Record<OwnershipGroup, string> = {
  base: 'Base game',
  'free-update': 'Free updates',
  dlc: 'Paid DLC',
};

export default function RosterPage() {
  const [tab, setTab] = React.useState<Tab>('tiers');
  const roster = useRoster();
  const state = useCanonical();

  return (
    <div className="space-y-4">
      <header className="relative overflow-hidden border-2 border-ink bg-ink-panel px-4 py-4 cut-slant-r">
        <Halftone color="var(--accent)" opacity={0.08} />
        <span aria-hidden className="decor absolute -right-3 -top-7 font-jp text-[6rem] font-black leading-none text-paper/[0.06]">
          選
        </span>
        <p className="relative font-ui text-[0.62rem] uppercase tracking-mega text-paper/45">
          {roster.length} fighters · {roster.filter((f) => f.enabled).length} enabled
        </p>
        <h1 className="relative text-3xl sm:text-4xl">Roster &amp; Tiers</h1>
        <p className="relative mt-1 max-w-2xl font-ui text-sm text-paper/55">
          These tiers are <em>ours</em> — the group’s own read on who’s strong, carried over from the
          old tracker. They are not a competitive tier list, and changing them only affects future
          draws: every session freezes the tiers it started with.
        </p>
      </header>

      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'tiers', label: 'Power tiers' },
          { value: 'alignment', label: 'Alignments' },
          { value: 'availability', label: 'Availability' },
        ]}
      />

      {tab === 'tiers' ? <TierEditor /> : null}
      {tab === 'alignment' ? <AlignmentEditor /> : null}
      {tab === 'availability' ? (
        <AvailabilityEditor disabledOwnership={state.settings.disabledOwnership} />
      ) : null}
    </div>
  );
}

// ── tier editor ─────────────────────────────────────────────────────────────

function TierEditor() {
  const roster = useRoster();
  const { enabled } = useMotion();
  const [dragging, setDragging] = React.useState<string | null>(null);
  const [selected, setSelected] = React.useState<string | null>(null);
  const [query, setQuery] = React.useState('');

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return roster;
    return roster.filter(
      (f) =>
        f.name.toLowerCase().includes(q) ||
        f.sourceTitle.toLowerCase().includes(q) ||
        f.aliases.some((a) => a.toLowerCase().includes(q)),
    );
  }, [roster, query]);

  const move = (fighterId: string, tier: TierValue) => {
    play('lock');
    void setFighterTier(fighterId, tier);
    setSelected(null);
  };

  return (
    <div className="space-y-3">
      <Panel>
        <PanelHeader
          kicker="Drag a fighter into a lane, or tap one then tap a lane"
          title="Six lanes"
          right={
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                if (confirm('Restore every fighter to the group’s previous default tier?')) {
                  void restoreTierDefaults();
                }
              }}
            >
              Restore previous defaults
            </Button>
          }
        />
        <div className="p-3">
          <TextInput
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find a fighter…"
            aria-label="Find a fighter"
          />
          {selected ? (
            <p className="mt-2 font-ui text-xs text-paper/60">
              <strong className="text-paper">{roster.find((f) => f.id === selected)?.name}</strong>{' '}
              selected — tap a lane header to move them, or tap the card again to cancel.
            </p>
          ) : null}
        </div>
      </Panel>

      <div className="space-y-3">
        {TIER_ORDER.map((tier) => {
          const meta = TIERS[tier];
          const members = filtered.filter((f) => f.tierValue === tier);
          return (
            <section
              key={tier}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
              }}
              onDrop={(e) => {
                e.preventDefault();
                const id = e.dataTransfer.getData('text/plain') || dragging;
                if (id) move(id, tier);
                setDragging(null);
              }}
              className="relative overflow-hidden border-2 border-ink bg-ink-panel"
            >
              <button
                type="button"
                onClick={() => (selected ? move(selected, tier) : undefined)}
                className={cn(
                  'flex w-full items-center gap-2 px-3 py-2 text-left',
                  selected && 'cursor-copy',
                )}
                style={{ background: meta.color, color: readableOn(meta.color) }}
                aria-label={`Move the selected fighter to ${meta.label}`}
              >
                <span aria-hidden className="font-display text-xl leading-none">
                  {meta.glyph}
                </span>
                <span className="font-display text-lg uppercase leading-none sm:text-2xl">
                  {meta.label}
                </span>
                <span className="font-ui text-[0.62rem] font-bold uppercase tracking-shout opacity-70">
                  power {meta.power}
                </span>
                <span className="ml-auto font-display text-lg">{members.length}</span>
              </button>

              <p className="border-b-2 border-ink/50 px-3 py-1 font-ui text-[0.68rem] italic text-paper/40">
                {meta.blurb}
              </p>

              <div
                className="grid gap-1.5 p-2"
                style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(5.4rem, 1fr))' }}
              >
                {members.map((f) => (
                  <motion.div
                    key={f.id}
                    layout={enabled}
                    draggable
                    onDragStart={(e) => {
                      setDragging(f.id);
                      const ev = e as unknown as React.DragEvent;
                      ev.dataTransfer?.setData('text/plain', f.id);
                    }}
                    onDragEnd={() => setDragging(null)}
                    className={cn(dragging === f.id && 'opacity-40')}
                  >
                    <button
                      type="button"
                      onClick={() => setSelected((s) => (s === f.id ? null : f.id))}
                      className={cn(
                        'relative block w-full overflow-hidden border-2 border-ink text-left',
                        selected === f.id && 'ring-2 ring-paper',
                      )}
                      aria-pressed={selected === f.id}
                    >
                      <span className="relative block aspect-[3/4]">
                        <FighterPortrait fighter={f} showFallbackText={false} />
                        <span className="absolute inset-x-0 bottom-0 bg-ink/88 px-1 py-0.5 font-display text-[0.52rem] uppercase leading-tight text-paper">
                          {f.name}
                        </span>
                      </span>
                      <span
                        aria-hidden
                        className="absolute inset-x-0 top-0 h-1"
                        style={{ background: SOURCE_THEME[f.source].primary }}
                      />
                    </button>
                    <select
                      value={f.tierValue}
                      onChange={(e) => move(f.id, Number(e.target.value) as TierValue)}
                      aria-label={`Tier for ${f.name}`}
                      className="mt-0.5 w-full border-2 border-ink bg-ink-soft px-1 py-0.5 font-ui text-[0.58rem] text-paper/70"
                    >
                      {TIER_ORDER.map((t) => (
                        <option key={t} value={t}>
                          {TIERS[t].label}
                        </option>
                      ))}
                    </select>
                  </motion.div>
                ))}
                {members.length === 0 ? (
                  <p className="col-span-full py-4 text-center font-ui text-xs text-paper/30">
                    Nobody here.
                  </p>
                ) : null}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

// ── alignment editor ────────────────────────────────────────────────────────

function AlignmentEditor() {
  const roster = useRoster();
  const [source, setSource] = React.useState<FighterSource | 'all'>('all');

  const shown = source === 'all' ? roster : roster.filter((f) => f.source === source);
  const counts = {
    hero: roster.filter((f) => f.alignment === 'hero').length,
    villain: roster.filter((f) => f.alignment === 'villain').length,
    neutral: roster.filter((f) => f.alignment === 'neutral').length,
  };

  return (
    <div className="space-y-3">
      <Panel>
        <PanelHeader
          kicker={`${counts.hero} heroes · ${counts.villain} villains · ${counts.neutral} neutral`}
          title="Hero vs Villain alignments"
        />
        <div className="p-3">
          <p className="mb-2 font-ui text-sm text-paper/55">
            Seeded with sensible defaults, but every one is editable — half this cast changes sides at
            least once. Neutrals are excluded from Hero vs Villain by default.
          </p>
          <div className="scroll-x flex gap-1.5">
            <button
              type="button"
              onClick={() => setSource('all')}
              className={cn(
                'min-h-[34px] shrink-0 border-2 border-ink px-2 font-display text-[0.64rem] uppercase',
                source === 'all' ? 'bg-[color:var(--accent)] text-ink' : 'bg-ink-soft text-paper/55',
              )}
            >
              All
            </button>
            {SOURCE_ORDER.map((s) => (
              <button
                key={String(s)}
                type="button"
                onClick={() => setSource(s)}
                className={cn(
                  'min-h-[34px] shrink-0 border-2 border-ink px-2 font-display text-[0.64rem] uppercase',
                  source === s ? 'text-ink' : 'bg-ink-soft text-paper/55',
                )}
                style={source === s ? { background: SOURCE_THEME[s].primary } : undefined}
              >
                {SOURCE_TITLES[s]}
              </button>
            ))}
          </div>
        </div>
      </Panel>

      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {shown.map((f) => (
          <AlignmentRow key={f.id} fighter={f} />
        ))}
      </div>
    </div>
  );
}

function AlignmentRow({ fighter }: { fighter: Fighter }) {
  const options: { value: Alignment; label: string; color: string }[] = [
    { value: 'hero', label: 'Hero', color: '#FFC02E' },
    { value: 'villain', label: 'Villain', color: '#C8102E' },
    { value: 'neutral', label: 'Neutral', color: '#8A8A96' },
  ];
  return (
    <div className="flex items-center gap-2 border-2 border-ink bg-ink-panel p-1.5">
      <span className="relative h-14 w-11 shrink-0 overflow-hidden border-2 border-ink">
        <FighterPortrait fighter={fighter} showFallbackText={false} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-display text-sm uppercase">{fighter.name}</span>
        <span className="block font-ui text-[0.6rem] uppercase tracking-shout" style={{ color: SOURCE_THEME[fighter.source].primary }}>
          {fighter.sourceTitle}
        </span>
      </span>
      <span className="flex shrink-0 flex-col gap-0.5">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            onClick={() => void setFighterAlignment(fighter.id, o.value)}
            aria-pressed={fighter.alignment === o.value}
            className={cn(
              'min-h-[24px] border-2 border-ink px-1.5 font-display text-[0.55rem] uppercase',
              fighter.alignment === o.value ? 'text-ink' : 'bg-ink-soft text-paper/45',
            )}
            style={fighter.alignment === o.value ? { background: o.color } : undefined}
          >
            {o.label}
          </button>
        ))}
      </span>
    </div>
  );
}

// ── availability editor ─────────────────────────────────────────────────────

function AvailabilityEditor({ disabledOwnership }: { disabledOwnership: OwnershipGroup[] }) {
  const roster = useRoster();
  const disabledSet = new Set(disabledOwnership);
  const groups: OwnershipGroup[] = ['base', 'free-update', 'dlc'];

  return (
    <div className="space-y-3">
      <Panel>
        <PanelHeader kicker="Don’t own the season passes?" title="Ownership groups" />
        <div className="grid gap-2 p-3 sm:grid-cols-3">
          {groups.map((g) => {
            const count = roster.filter((f) => f.ownershipGroup === g).length;
            return (
              <Toggle
                key={g}
                checked={!disabledSet.has(g)}
                onChange={(v) => void toggleOwnershipGroup(g, !v)}
                label={OWNERSHIP_LABEL[g]}
                hint={`${count} fighters`}
              />
            );
          })}
        </div>
        <p className="px-3 pb-3 font-ui text-[0.7rem] text-paper/45">
          Switching a group off removes every fighter in it from all randomizers, immediately, on
          every device. Paid DLC covers Risotto Nero, Rudol von Stroheim, Keicho Nijimura, Diego
          Brando (THE WORLD), Leone Abbacchio, Yuya Fungami and Wonder of U.
        </p>
      </Panel>

      <Panel>
        <PanelHeader
          kicker={`${roster.filter((f) => f.enabled).length} of ${roster.length} enabled`}
          title="Individual fighters"
        />
        <div
          className="grid gap-1.5 p-2"
          style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(5.4rem, 1fr))' }}
        >
          {roster.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => void setFighterEnabled(f.id, !f.enabled)}
              aria-pressed={f.enabled}
              className={cn(
                'relative block overflow-hidden border-2 border-ink text-left',
                !f.enabled && 'opacity-40 saturate-0',
              )}
            >
              <span className="relative block aspect-[3/4]">
                <FighterPortrait fighter={f} showFallbackText={false} />
                <span className="absolute inset-x-0 bottom-0 bg-ink/88 px-1 py-0.5 font-display text-[0.52rem] uppercase leading-tight text-paper">
                  {f.name}
                </span>
                {!f.enabled ? (
                  <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rotate-[-12deg] border-2 border-blood bg-ink/85 px-1 font-display text-[0.5rem] uppercase text-blood">
                    Off
                  </span>
                ) : null}
              </span>
              <span className="block bg-ink-soft px-1 py-0.5">
                <TierBadge tier={f.tierValue} size="xs" showLabel={false} />
              </span>
            </button>
          ))}
        </div>
      </Panel>
    </div>
  );
}
