'use client';

import * as React from 'react';
import { describeOdds } from '@/domain/randomizer';
import { PROTECTED_TIERS, TIERS } from '@/domain/tiers';
import type { ComebackSideDiagnostics, DrawRecord, Player } from '@/domain/types';
import { cn, pct } from '@/lib/cn';
import { MeterBar, Panel, PanelHeader } from '@/components/ui/primitives';
import { usePrefs } from '@/lib/store';

/**
 * Comeback's transparency panel.
 *
 * The old tracker's pity system was a black box — you could feel it working but
 * never see it. Everything that shaped the draw is shown here: the exact tier
 * odds used, both luck meters, the loss-streak bonus and whether the guarantee
 * fired (or why it couldn't). Collapsed by default in Quick.
 */
export function OddsPanel({
  draw,
  playerA,
  playerB,
  defaultOpen,
}: {
  draw: DrawRecord;
  playerA?: Player | null;
  playerB?: Player | null;
  defaultOpen?: boolean;
}) {
  const presentation = usePrefs((s) => s.presentation);
  const [open, setOpen] = React.useState(defaultOpen ?? presentation === 'showtime');

  if (draw.algorithm !== 'comeback' || !draw.comeback) return null;

  return (
    <Panel>
      <PanelHeader
        kicker="Comeback"
        title="Why you got these"
        right={
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            className="btn btn-ghost min-h-[34px] px-2.5 text-[0.68rem]"
          >
            {open ? 'Hide' : 'Show odds'}
          </button>
        }
      />
      {open ? (
        <div className="grid gap-3 p-3 sm:grid-cols-2 sm:p-4">
          <SideOdds diagnostics={draw.comeback.a} player={playerA} label="Player 1" />
          <SideOdds diagnostics={draw.comeback.b} player={playerB} label="Player 2" />
        </div>
      ) : null}
    </Panel>
  );
}

function SideOdds({
  diagnostics,
  player,
  label,
}: {
  diagnostics: ComebackSideDiagnostics;
  player?: Player | null;
  label: string;
}) {
  const rows = describeOdds(diagnostics.odds);
  const config = { luckCap: 60, guaranteeThreshold: 42 };

  return (
    <div className="border-2 border-ink bg-ink-soft p-3">
      <h3 className="mb-2 flex items-center gap-2 text-sm">
        {player ? (
          <span
            aria-hidden
            className="inline-block h-3 w-3 border-2 border-ink"
            style={{ background: player.color }}
          />
        ) : null}
        {player?.name ?? label}
      </h3>

      <div className="space-y-1">
        <p className="font-ui text-[0.6rem] uppercase tracking-mega text-paper/45">Tier odds used</p>
        {rows.map((r) => (
          <div key={r.tier} className="flex items-center gap-2">
            <span
              className="w-[5.5rem] shrink-0 font-display text-[0.66rem] uppercase"
              style={{ color: TIERS[r.tier].color }}
            >
              {r.label}
            </span>
            <div className="h-2 flex-1 border-2 border-ink bg-ink">
              <div
                className="h-full"
                style={{ width: `${Math.min(100, r.pct)}%`, background: TIERS[r.tier].color }}
              />
            </div>
            <span className="w-12 shrink-0 text-right font-ui text-[0.68rem] tabular-nums text-paper/70">
              {r.pct.toFixed(2)}%
            </span>
          </div>
        ))}
      </div>

      <div className="mt-3 space-y-1.5">
        <p className="font-ui text-[0.6rem] uppercase tracking-mega text-paper/45">Luck meters</p>
        {PROTECTED_TIERS.slice()
          .reverse()
          .map((tier) => {
            const before = diagnostics.luckBefore[tier] ?? 0;
            const after = diagnostics.luckAfter[tier] ?? 0;
            const rising = after > before;
            return (
              <MeterBar
                key={tier}
                value={before}
                max={config.luckCap}
                color={TIERS[tier].color}
                label={
                  <>
                    <span>{TIERS[tier].label}</span>
                    <span className={cn('tabular-nums', rising ? 'text-paper/70' : 'text-paper/40')}>
                      {before.toFixed(1)} → {after.toFixed(1)}
                    </span>
                  </>
                }
              />
            );
          })}
      </div>

      <dl className="mt-3 space-y-1 font-ui text-[0.7rem]">
        <div className="flex justify-between">
          <dt className="text-paper/45">Loss streak</dt>
          <dd className="text-paper/80">
            {diagnostics.lossStreak === 0 ? 'none' : `${diagnostics.lossStreak} in a row`}
          </dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-paper/45">Very Strong guarantee</dt>
          <dd
            className={cn(
              diagnostics.guaranteeArmed ? 'text-gold' : 'text-paper/60',
              diagnostics.guaranteeHonored && 'text-emerald',
            )}
          >
            {!diagnostics.guaranteeArmed
              ? `charging (${(diagnostics.luckBefore[3] ?? 0).toFixed(0)}/${config.guaranteeThreshold})`
              : diagnostics.guaranteeHonored
                ? 'fired'
                : 'armed, held back'}
          </dd>
        </div>
      </dl>

      {diagnostics.guaranteeNote ? (
        <p className="mt-2 border-l-2 border-gold pl-2 font-ui text-[0.7rem] leading-relaxed text-paper/60">
          {diagnostics.guaranteeNote}
        </p>
      ) : null}

      <p className="mt-2 font-ui text-[0.66rem] leading-relaxed text-paper/35">
        Odds are picked tier-first, then uniformly inside the tier. Rerolling doesn’t move any of
        these numbers — only an accepted team does.
      </p>
    </div>
  );
}

export function PowerComparison({ draw }: { draw: DrawRecord }) {
  if (draw.algorithm !== 'balanced' || draw.powerA === undefined || draw.powerB === undefined) {
    return null;
  }
  const diff = Math.abs(draw.powerA - draw.powerB);
  return (
    <p className="text-center font-ui text-xs text-paper/50">
      Team power {draw.powerA} vs {draw.powerB} —{' '}
      {diff === 0 ? 'dead even, the fairest split available.' : `a gap of ${diff}, the smallest possible from these six.`}
    </p>
  );
}

export { pct };
