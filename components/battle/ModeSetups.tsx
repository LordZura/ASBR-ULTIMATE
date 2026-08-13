'use client';

import * as React from 'react';
import { SOURCE_THEME, SOURCE_TITLES } from '@/data/fighters';
import { alignmentAvailability, partWarAvailability } from '@/domain/rules';
import type { Alignment, FighterSource, Session } from '@/domain/types';
import { cn } from '@/lib/cn';
import { useRoster } from '@/lib/hooks';
import {
  randomizePartWarSources,
  setHeroVillainSides,
  setMirrorScrambled,
  setPartWarSources,
} from '@/lib/actions';
import { Button, Panel, PanelHeader, Toggle } from '@/components/ui/primitives';

// ── Part War ────────────────────────────────────────────────────────────────

export function PartWarSetup({ session }: { session: Session }) {
  const roster = useRoster();
  const availability = partWarAvailability(roster, session.teamSize);
  const chosenA = session.partWar?.sourceA ?? null;
  const chosenB = session.partWar?.sourceB ?? null;

  const choose = (source: FighterSource) => {
    if (chosenA === source) return void setPartWarSources(session.id, null, chosenB);
    if (chosenB === source) return void setPartWarSources(session.id, chosenA, null);
    if (!chosenA) return void setPartWarSources(session.id, source, chosenB);
    if (!chosenB) return void setPartWarSources(session.id, chosenA, source);
    return void setPartWarSources(session.id, source, chosenB);
  };

  return (
    <Panel>
      <PanelHeader
        kicker="Two eras enter"
        title="Choose the Parts"
        right={
          <Button size="sm" variant="accent" onClick={() => void randomizePartWarSources(session.id)}>
            Randomize
          </Button>
        }
      />
      <div className="p-3 sm:p-4">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {availability.map((p) => {
            const theme = SOURCE_THEME[p.source];
            const picked = chosenA === p.source ? 'a' : chosenB === p.source ? 'b' : null;
            return (
              <button
                key={String(p.source)}
                type="button"
                disabled={!p.available}
                onClick={() => choose(p.source)}
                title={p.reason}
                className={cn(
                  'relative overflow-hidden border-2 border-ink p-2 text-left transition-transform',
                  p.available ? 'hover:-translate-y-0.5' : 'cursor-not-allowed opacity-40',
                )}
                style={{
                  background: picked ? theme.primary : '#141210',
                  color: picked ? '#0A0908' : undefined,
                }}
              >
                <span
                  aria-hidden
                  className="decor absolute -right-2 -top-3 font-display text-5xl leading-none opacity-20"
                >
                  {theme.numeral}
                </span>
                <span className="relative block font-display text-[0.66rem] uppercase tracking-mega">
                  {theme.label}
                </span>
                <span className="relative block font-display text-sm uppercase leading-tight">
                  {SOURCE_TITLES[p.source]}
                </span>
                <span className={cn('relative block font-ui text-[0.62rem]', picked ? 'opacity-70' : 'text-paper/45')}>
                  {p.count} fighters
                </span>
                {picked ? (
                  <span className="relative mt-1 inline-block border-2 border-ink bg-ink px-1 font-display text-[0.55rem] uppercase text-paper">
                    {picked === 'a' ? 'Player 1' : 'Player 2'}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        {availability.some((p) => !p.available) ? (
          <ul className="mt-3 space-y-1 font-ui text-[0.7rem] text-paper/45">
            {availability
              .filter((p) => !p.available)
              .map((p) => (
                <li key={String(p.source)}>
                  <span className="text-paper/70">{SOURCE_TITLES[p.source]}:</span> {p.reason}
                </li>
              ))}
          </ul>
        ) : null}

        <p className="mt-3 font-ui text-[0.7rem] text-paper/40">
          Parts are drawn uniformly — a Part with twelve fighters is no likelier than one with four.
          Baoh is a guest from another manga and never appears in Part War.
        </p>
      </div>
    </Panel>
  );
}

// ── Hero vs Villain ─────────────────────────────────────────────────────────

export function HeroVillainSetup({ session }: { session: Session }) {
  const roster = useRoster();
  const availability = alignmentAvailability(roster, session.teamSize);
  const hv = session.heroVillain ?? { sideAAlignment: 'hero' as Alignment, sideBAlignment: 'villain' as Alignment };

  React.useEffect(() => {
    if (!session.heroVillain) void setHeroVillainSides(session.id, 'hero', 'villain');
  }, [session.heroVillain, session.id]);

  const heroes = availability.find((x) => x.alignment === 'hero');
  const villains = availability.find((x) => x.alignment === 'villain');
  const blocked = !heroes?.available || !villains?.available;

  return (
    <Panel>
      <PanelHeader
        kicker="Pick your allegiance"
        title="Sides"
        right={
          <Button
            size="sm"
            variant="accent"
            onClick={() => void setHeroVillainSides(session.id, hv.sideBAlignment, hv.sideAAlignment)}
          >
            Swap sides
          </Button>
        }
      />
      <div className="grid gap-2 p-3 sm:grid-cols-2 sm:p-4">
        {(['a', 'b'] as const).map((side) => {
          const alignment = side === 'a' ? hv.sideAAlignment : hv.sideBAlignment;
          const hero = alignment === 'hero';
          return (
            <div
              key={side}
              className="relative overflow-hidden border-2 border-ink p-3"
              style={{
                background: hero
                  ? 'linear-gradient(150deg, #FFC02E22, #2F6FB522)'
                  : 'linear-gradient(150deg, #C8102E22, #5B2A8633)',
              }}
            >
              <div
                aria-hidden
                className={cn('decor absolute inset-0', hero ? 'impact-rays' : 'crosshatch')}
                style={{ color: hero ? '#FFC02E' : '#C8102E', opacity: 0.16 }}
              />
              <p className="relative font-ui text-[0.62rem] uppercase tracking-mega text-paper/50">
                {side === 'a' ? 'Player 1' : 'Player 2'}
              </p>
              <p
                className="relative font-display text-2xl uppercase"
                style={{ color: hero ? '#FFC02E' : '#C8102E' }}
              >
                {hero ? 'Heroes' : 'Villains'}
              </p>
              <p className="relative font-ui text-xs text-paper/50">
                {(hero ? heroes?.count : villains?.count) ?? 0} available
              </p>
            </div>
          );
        })}
      </div>
      <div className="px-3 pb-3 sm:px-4 sm:pb-4">
        {blocked ? (
          <p className="border-2 border-blood bg-blood/10 px-3 py-2 font-ui text-xs">
            One alignment can’t field {session.teamSize} fighters right now. Edit alignments in Roster
            &amp; Tiers, or re-enable some fighters — the draw will never borrow from the other side to
            fill a gap.
          </p>
        ) : (
          <p className="font-ui text-[0.7rem] text-paper/40">
            Neutral fighters are excluded by default. Every alignment is editable in Roster &amp;
            Tiers, because JoJo allegiances are genuinely arguable.
          </p>
        )}
      </div>
    </Panel>
  );
}

// ── Mirror ──────────────────────────────────────────────────────────────────

export function MirrorSetup({ session }: { session: Session }) {
  const scrambled = session.mirror?.scrambledOrder ?? false;
  return (
    <Panel>
      <PanelHeader kicker="Same fighters, both sides" title="Mirror rules" />
      <div className="space-y-3 p-3 sm:p-4">
        <Toggle
          checked={scrambled}
          onChange={(v) => void setMirrorScrambled(session.id, v)}
          label="Scrambled order"
          hint="Both players arrange their identical lineup in secret, then reveal together."
        />
        <p className="font-ui text-[0.7rem] leading-relaxed text-paper/45">
          One lineup is drawn and handed to both players. Duplicates across the two sides are the
          point; duplicates inside a lineup are still forbidden. Comeback is switched off here because
          identical teams can’t favour anyone.
        </p>
      </div>
    </Panel>
  );
}
