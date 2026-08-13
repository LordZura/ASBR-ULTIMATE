'use client';

import * as React from 'react';
import { SOURCE_ORDER, SOURCE_TITLES } from '@/data/fighters';
import { ALGORITHM_BLURB } from '@/domain/randomizer/config';
import { TIERS, TIER_ORDER } from '@/domain/tiers';
import type {
  AlgorithmId,
  FighterSource,
  Player,
  RandomizerFilters,
  ScoringMode,
  Session,
  TierValue,
} from '@/domain/types';
import { cn, readableOn } from '@/lib/cn';
import { usePlayers, useRoster } from '@/lib/hooks';
import { createPlayer, setParticipants, updateSessionSettings } from '@/lib/actions';
import {
  Button,
  Field,
  Panel,
  PanelHeader,
  Segmented,
  TextInput,
} from '@/components/ui/primitives';
import { TierDot } from '@/components/fighters/TierBadge';

export function ParticipantPicker({
  session,
  labelA = 'Player 1',
  labelB = 'Player 2',
}: {
  session: Session;
  labelA?: string;
  labelB?: string;
}) {
  const players = usePlayers();
  const [newName, setNewName] = React.useState('');

  const pick = (side: 'a' | 'b', id: string) => {
    const a = side === 'a' ? id : session.playerAId;
    const b = side === 'b' ? id : session.playerBId;
    // Swap rather than reject if someone taps the player already on the other
    // side — that's almost always what they meant.
    if (a && b && a === b) {
      void setParticipants(session.id, side === 'a' ? id : session.playerBId, side === 'b' ? id : session.playerAId);
      return;
    }
    void setParticipants(session.id, a ?? null, b ?? null);
  };

  return (
    <Panel>
      <PanelHeader kicker="Who's playing" title="Players" />
      <div className="grid gap-3 p-3 sm:grid-cols-2 sm:p-4">
        {(['a', 'b'] as const).map((side) => {
          const selectedId = side === 'a' ? session.playerAId : session.playerBId;
          return (
            <div key={side}>
              <span className="mb-1.5 block font-ui text-[0.62rem] font-bold uppercase tracking-mega text-paper/50">
                {side === 'a' ? labelA : labelB}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {players.map((p) => (
                  <PlayerChip
                    key={p.id}
                    player={p}
                    selected={selectedId === p.id}
                    onClick={() => pick(side, p.id)}
                  />
                ))}
                {players.length === 0 ? (
                  <p className="font-ui text-xs text-paper/45">No players yet — add one below.</p>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-2 border-t-2 border-ink/60 p-3 sm:p-4">
        <TextInput
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="Add a player…"
          className="min-w-0 flex-1"
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              void createPlayer(newName).then(() => setNewName(''));
            }
          }}
        />
        <Button
          variant="accent"
          onClick={() => void createPlayer(newName).then(() => setNewName(''))}
          disabled={!newName.trim()}
        >
          Add
        </Button>
      </div>
    </Panel>
  );
}

export function PlayerChip({
  player,
  selected,
  onClick,
  disabled,
}: {
  player: Player;
  selected?: boolean;
  onClick?: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      className={cn(
        'flex min-h-[42px] items-center gap-2 border-2 border-ink px-2.5 py-1 font-display text-sm uppercase tracking-shout',
        selected ? '' : 'bg-ink-soft text-paper/70 hover:text-paper',
        disabled && 'cursor-not-allowed opacity-40',
      )}
      style={selected ? { background: player.color, color: readableOn(player.color) } : undefined}
    >
      <span
        aria-hidden
        className="inline-block h-3 w-3 border-2 border-ink"
        style={{ background: player.color }}
      />
      {player.name}
    </button>
  );
}

export function AlgorithmPicker({ session }: { session: Session }) {
  const mirror = session.mode === 'mirror';
  const options: { value: AlgorithmId; label: string; disabled?: boolean; hint?: string }[] = [
    { value: 'balanced', label: 'Balanced' },
    { value: 'chaos', label: 'Chaos' },
    {
      value: 'comeback',
      label: 'Comeback',
      disabled: mirror,
      ...(mirror
        ? { hint: 'Comeback is disabled in Mirror — both players receive identical fighters, so per-player luck could not favour anyone.' }
        : {}),
    },
  ];

  return (
    <Panel>
      <PanelHeader kicker="How fighters are drawn" title="Algorithm" />
      <div className="p-3 sm:p-4">
        <Segmented
          value={session.algorithm}
          onChange={(v) => void updateSessionSettings(session.id, { algorithm: v })}
          options={options}
        />
        <p className="mt-2.5 font-ui text-xs leading-relaxed text-paper/60">
          {ALGORITHM_BLURB[session.algorithm]}
        </p>
        {mirror ? (
          <p className="mt-1.5 font-ui text-[0.7rem] text-paper/40">
            Comeback is unavailable here — see the note on the button.
          </p>
        ) : null}
      </div>
    </Panel>
  );
}

export function ScoringPicker({ session }: { session: Session }) {
  const options: { value: ScoringMode; label: string }[] = [
    { value: 'total-points', label: 'Total Points' },
    { value: 'knockout', label: 'Knockout' },
  ];
  return (
    <Panel>
      <PanelHeader kicker="ASBR team battle rules" title="Scoring" />
      <div className="space-y-3 p-3 sm:p-4">
        <Segmented
          value={session.scoring}
          onChange={(v) => void updateSessionSettings(session.id, { scoring: v })}
          options={options}
        />
        <p className="font-ui text-xs leading-relaxed text-paper/60">
          {session.scoring === 'total-points'
            ? 'Three fixed matchups — slot 1 vs slot 1, and so on. One point each, so it finishes 3–0 or 2–1.'
            : 'The winner stays on and the loser is eliminated. It ends when one side has lost all three fighters.'}
        </p>
        <Field label="Fighters per player">
          <Segmented
            size="sm"
            value={String(session.teamSize)}
            onChange={(v) => void updateSessionSettings(session.id, { teamSize: Number(v) })}
            options={[
              { value: '1', label: '1' },
              { value: '2', label: '2' },
              { value: '3', label: '3' },
              { value: '4', label: '4' },
              { value: '5', label: '5' },
            ]}
          />
        </Field>
        {session.teamSize !== 3 ? (
          <p className="font-ui text-[0.7rem] text-paper/40">
            Three is the usual. Other sizes work everywhere, and Part 8 becomes selectable in Part War
            at a size of two.
          </p>
        ) : null}
      </div>
    </Panel>
  );
}

export function FiltersPanel({ session }: { session: Session }) {
  const roster = useRoster();
  const [open, setOpen] = React.useState(false);
  const f = session.filters;

  const patch = (next: Partial<RandomizerFilters>) =>
    void updateSessionSettings(session.id, { filters: { ...f, ...next } });

  const toggleSource = (s: FighterSource) => {
    const has = f.sources.includes(s);
    patch({ sources: has ? f.sources.filter((x) => x !== s) : [...f.sources, s] });
  };

  const toggleTier = (t: TierValue) => {
    const has = f.tiers.includes(t);
    patch({ tiers: has ? f.tiers.filter((x) => x !== t) : [...f.tiers, t] });
  };

  const eligible = roster.filter(
    (x) =>
      x.enabled &&
      (f.sources.length === 0 || f.sources.includes(x.source)) &&
      (f.tiers.length === 0 || f.tiers.includes(x.tierValue)) &&
      !f.excluded.includes(x.id),
  ).length;

  const needed = session.teamSize * 2;
  const short = eligible < needed;
  const activeCount =
    f.sources.length + f.tiers.length + f.excluded.length + f.excludedA.length + f.excludedB.length;

  return (
    <Panel>
      <PanelHeader
        kicker="Optional"
        title="Filters"
        right={
          <div className="flex items-center gap-2">
            <span
              className={cn(
                'font-ui text-[0.66rem] uppercase tracking-shout',
                short ? 'text-blood' : 'text-paper/45',
              )}
            >
              {eligible} eligible / {needed} needed
            </span>
            <Button size="sm" variant="ghost" onClick={() => setOpen((o) => !o)}>
              {open ? 'Hide' : activeCount > 0 ? `${activeCount} active` : 'Open'}
            </Button>
          </div>
        }
      />
      {open ? (
        <div className="space-y-4 p-3 sm:p-4">
          <div>
            <span className="mb-1.5 block font-ui text-[0.62rem] uppercase tracking-mega text-paper/50">
              Parts — none selected means all
            </span>
            <div className="flex flex-wrap gap-1.5">
              {SOURCE_ORDER.map((s) => {
                const on = f.sources.includes(s);
                return (
                  <button
                    key={String(s)}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleSource(s)}
                    className={cn(
                      'min-h-[38px] border-2 border-ink px-2 font-display text-[0.68rem] uppercase tracking-shout',
                      on ? 'text-ink' : 'bg-ink-soft text-paper/60 hover:text-paper',
                    )}
                    style={on ? { background: 'var(--accent)' } : undefined}
                  >
                    {SOURCE_TITLES[s]}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="mb-1.5 block font-ui text-[0.62rem] uppercase tracking-mega text-paper/50">
              Tiers — none selected means all
            </span>
            <div className="flex flex-wrap gap-1.5">
              {TIER_ORDER.map((t) => {
                const on = f.tiers.includes(t);
                return (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleTier(t)}
                    className={cn(
                      'flex min-h-[38px] items-center gap-1.5 border-2 border-ink px-2 font-display text-[0.68rem] uppercase',
                      on ? 'text-ink' : 'bg-ink-soft text-paper/60 hover:text-paper',
                    )}
                    style={on ? { background: TIERS[t].color } : undefined}
                  >
                    <TierDot tier={t} />
                    {TIERS[t].label}
                  </button>
                );
              })}
            </div>
          </div>

          {short ? (
            <p className="border-2 border-blood bg-blood/10 px-3 py-2 font-ui text-xs text-paper">
              Only {eligible} fighters match, but {needed} are needed. Loosen a filter — the draw will
              never quietly ignore one to make the numbers work.
            </p>
          ) : null}

          {activeCount > 0 ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                patch({ sources: [], tiers: [], excluded: [], excludedA: [], excludedB: [], ownership: [] })
              }
            >
              Clear all filters
            </Button>
          ) : null}
        </div>
      ) : null}
    </Panel>
  );
}

export function TeamSizeNotice({ session }: { session: Session }) {
  if (session.teamSize === 3) return null;
  return (
    <p className="font-ui text-xs text-paper/45">
      Team size is {session.teamSize}, not the usual 3.
    </p>
  );
}
