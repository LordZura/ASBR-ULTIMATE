'use client';

import * as React from 'react';
import { motion } from 'framer-motion';
import { scoreSession } from '@/domain/reducers';
import { knockoutFrontline, totalPointsPairings } from '@/domain/rules';
import type { Fighter, FinishMethod, Session } from '@/domain/types';
import { cn, readableOn } from '@/lib/cn';
import { useFighterMap, useMotion } from '@/lib/hooks';
import { usePrefs } from '@/lib/store';
import { play } from '@/lib/audio';
import { recordBattle, undoLast, voidBattle } from '@/lib/actions';
import { FighterPortrait } from '@/components/fighters/FighterPortrait';
import { Button, Panel, PanelHeader, ScoreNumber, Segmented, Toggle } from '@/components/ui/primitives';

const FINISHES: { value: FinishMethod; label: string }[] = [
  { value: 'normal', label: 'Normal' },
  { value: 'hha', label: 'HHA' },
  { value: 'gha', label: 'GHA' },
  { value: 'time-up', label: 'Time Up' },
  { value: 'perfect', label: 'Perfect' },
  { value: 'double-ko', label: 'Double KO' },
];

export type SideLabels = { a: string; b: string; colorA: string; colorB: string };

/**
 * The tracker. Both real ASBR Team Battle structures are first-class here:
 * Total Points plays three fixed slot-vs-slot matchups worth a point each,
 * Knockout eliminates the loser and keeps the winner on until one side is out.
 *
 * The fast path is deliberately two taps: pick the winning fighter, done.
 * Finish method, stage and notes are behind a "Details" switch so they never
 * slow down the normal case.
 */
export function ScoreTracker({
  session,
  labels,
}: {
  session: Session;
  labels: SideLabels;
}) {
  const fighters = useFighterMap();
  const { shake } = useMotion();
  const presentation = usePrefs((s) => s.presentation);
  const [details, setDetails] = React.useState(false);
  const [finish, setFinish] = React.useState<FinishMethod>('normal');
  const [stage, setStage] = React.useState('');
  const [note, setNote] = React.useState('');
  const [flash, setFlash] = React.useState(0);

  const summary = scoreSession(session);
  const teamA = (session.orderA ?? session.draw?.teamA ?? []).map((id) => fighters[id]).filter(Boolean) as Fighter[];
  const teamB = (session.orderB ?? session.draw?.teamB ?? []).map((id) => fighters[id]).filter(Boolean) as Fighter[];

  const submit = async (
    slot: number,
    winnerSide: 'a' | 'b' | 'draw',
    winnerFighterId?: string,
    loserFighterId?: string,
  ) => {
    play(winnerSide === 'draw' ? 'stamp' : 'boom');
    setFlash((n) => n + 1);
    await recordBattle(session.id, {
      slot,
      winnerSide,
      ...(winnerFighterId ? { winnerFighterId } : {}),
      ...(loserFighterId ? { loserFighterId } : {}),
      ...(details ? { finish } : {}),
      ...(details && stage ? { stage } : {}),
      ...(details && note ? { note } : {}),
    });
    if (details) {
      setNote('');
      setFinish('normal');
    }
  };

  const live = session.battles.filter((b) => !b.voided);

  return (
    <Panel className={cn(shake && flash > 0 && 'shake')} key={`t${flash}`}>
      <PanelHeader
        kicker={session.scoring === 'knockout' ? 'Knockout' : 'Total Points'}
        title="Score"
        right={
          <div className="flex items-center gap-2">
            <ScoreNumber value={summary.scoreA} size="sm" color={labels.colorA} />
            <span className="font-display text-lg text-paper/35">–</span>
            <ScoreNumber value={summary.scoreB} size="sm" color={labels.colorB} />
          </div>
        }
      />

      <div className="p-3 sm:p-4">
        {session.scoring === 'total-points' ? (
          <TotalPointsBoard
            session={session}
            teamA={teamA}
            teamB={teamB}
            labels={labels}
            onPick={submit}
          />
        ) : (
          <KnockoutBoard session={session} teamA={teamA} teamB={teamB} labels={labels} onPick={submit} />
        )}

        <div className="mt-4 space-y-3">
          <Toggle
            checked={details}
            onChange={setDetails}
            label="Record extra detail"
            hint="Finish method, stage and a note. Off by default so the usual path stays two taps."
          />

          {details ? (
            <div className="grid gap-2.5 sm:grid-cols-2">
              <div>
                <span className="mb-1 block font-ui text-[0.62rem] uppercase tracking-mega text-paper/50">
                  Finish
                </span>
                <Segmented
                  size="sm"
                  value={finish}
                  onChange={setFinish}
                  options={FINISHES.map((f) => ({ value: f.value, label: f.label }))}
                />
              </div>
              <div className="grid gap-2">
                <input
                  value={stage}
                  onChange={(e) => setStage(e.target.value)}
                  placeholder="Stage / gimmick (optional)"
                  className="min-h-[42px] w-full border-2 border-ink bg-ink-soft px-3 font-ui text-sm text-paper placeholder:text-paper/30 focus:border-[color:var(--accent)] focus:outline-none"
                />
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Note (optional)"
                  className="min-h-[42px] w-full border-2 border-ink bg-ink-soft px-3 font-ui text-sm text-paper placeholder:text-paper/30 focus:border-[color:var(--accent)] focus:outline-none"
                />
              </div>
            </div>
          ) : null}
        </div>

        {live.length > 0 ? (
          <div className="mt-4">
            <h3 className="mb-2 font-ui text-[0.62rem] uppercase tracking-mega text-paper/45">
              Recorded battles
            </h3>
            <ul className="space-y-1.5">
              {session.battles.map((b, i) => {
                const w = b.winnerFighterId ? fighters[b.winnerFighterId] : undefined;
                const l = b.loserFighterId ? fighters[b.loserFighterId] : undefined;
                return (
                  <li
                    key={b.id}
                    className={cn(
                      'flex flex-wrap items-center gap-2 border-2 border-ink bg-ink-soft px-2.5 py-1.5 font-ui text-xs',
                      b.voided && 'opacity-45 line-through',
                    )}
                  >
                    <span className="font-display text-[0.66rem] text-paper/45">#{i + 1}</span>
                    <span
                      className="font-display text-[0.7rem] uppercase"
                      style={{ color: b.winnerSide === 'a' ? labels.colorA : b.winnerSide === 'b' ? labels.colorB : '#8A8A96' }}
                    >
                      {b.winnerSide === 'draw' ? 'Draw' : b.winnerSide === 'a' ? labels.a : labels.b}
                    </span>
                    {w ? <span className="text-paper/75">{w.name}</span> : null}
                    {l ? <span className="text-paper/40">defeated {l.name}</span> : null}
                    {b.finish && b.finish !== 'normal' ? (
                      <span className="border border-paper/25 px-1 text-[0.6rem] uppercase text-paper/55">
                        {b.finish}
                      </span>
                    ) : null}
                    {!b.voided ? (
                      <button
                        type="button"
                        onClick={() => void voidBattle(session.id, b.id, b.id)}
                        className="ml-auto font-display text-[0.62rem] uppercase text-paper/40 hover:text-blood"
                      >
                        Void
                      </button>
                    ) : (
                      <span className="ml-auto font-display text-[0.62rem] uppercase text-paper/35">
                        Voided
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button size="sm" variant="ghost" onClick={() => void undoLast(session.id)}>
                Undo last action
              </Button>
              {presentation === 'quick' ? null : (
                <span className="self-center font-ui text-[0.66rem] text-paper/35">
                  Undo is shared — it reverses on every device.
                </span>
              )}
            </div>
          </div>
        ) : null}
      </div>
    </Panel>
  );
}

function TotalPointsBoard({
  session,
  teamA,
  teamB,
  labels,
  onPick,
}: {
  session: Session;
  teamA: Fighter[];
  teamB: Fighter[];
  labels: SideLabels;
  onPick: (slot: number, side: 'a' | 'b' | 'draw', winner?: string, loser?: string) => void;
}) {
  const pairings = totalPointsPairings(
    teamA.map((f) => f.id),
    teamB.map((f) => f.id),
  );
  const played = new Map<number, (typeof session.battles)[number]>();
  for (const b of session.battles) if (!b.voided) played.set(b.slot, b);

  return (
    <div className="space-y-2.5">
      {pairings.map((p) => {
        const a = teamA.find((f) => f.id === p.aId);
        const b = teamB.find((f) => f.id === p.bId);
        const result = played.get(p.slot);
        if (!a || !b) return null;
        return (
          <div
            key={p.slot}
            className="grid grid-cols-[1fr_auto_1fr] items-stretch gap-2 border-2 border-ink bg-ink-soft p-2"
          >
            <MatchupButton
              fighter={a}
              color={labels.colorA}
              won={result?.winnerSide === 'a'}
              lost={result?.winnerSide === 'b'}
              disabled={!!result}
              onClick={() => onPick(p.slot, 'a', a.id, b.id)}
              align="left"
            />
            <div className="flex flex-col items-center justify-center gap-1 px-1">
              <span className="font-display text-[0.6rem] uppercase tracking-mega text-paper/40">
                Slot {p.slot + 1}
              </span>
              <span className="font-display text-lg text-paper/25">VS</span>
              {!result ? (
                <button
                  type="button"
                  onClick={() => onPick(p.slot, 'draw')}
                  className="border border-paper/25 px-1.5 py-0.5 font-display text-[0.55rem] uppercase text-paper/45 hover:border-paper/60 hover:text-paper"
                >
                  Draw
                </button>
              ) : null}
            </div>
            <MatchupButton
              fighter={b}
              color={labels.colorB}
              won={result?.winnerSide === 'b'}
              lost={result?.winnerSide === 'a'}
              disabled={!!result}
              onClick={() => onPick(p.slot, 'b', b.id, a.id)}
              align="right"
            />
          </div>
        );
      })}
    </div>
  );
}

function KnockoutBoard({
  session,
  teamA,
  teamB,
  labels,
  onPick,
}: {
  session: Session;
  teamA: Fighter[];
  teamB: Fighter[];
  labels: SideLabels;
  onPick: (slot: number, side: 'a' | 'b' | 'draw', winner?: string, loser?: string) => void;
}) {
  const front = knockoutFrontline(session);
  const a = teamA.find((f) => f.id === front.aId);
  const b = teamB.find((f) => f.id === front.bId);
  const summary = scoreSession(session);

  if (!a || !b) {
    return (
      <p className="py-6 text-center font-ui text-sm text-paper/50">
        Every fighter on one side has been eliminated. Finish the battle below.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between font-ui text-[0.66rem] uppercase tracking-shout text-paper/45">
        <span>{summary.survivorsA} left</span>
        <span>Battle {session.battles.filter((x) => !x.voided).length + 1}</span>
        <span>{summary.survivorsB} left</span>
      </div>
      <div className="grid grid-cols-[1fr_auto_1fr] items-stretch gap-2 border-2 border-ink bg-ink-soft p-2">
        <MatchupButton
          fighter={a}
          color={labels.colorA}
          onClick={() => onPick(session.battles.length, 'a', a.id, b.id)}
          align="left"
          big
        />
        <div className="flex flex-col items-center justify-center gap-1 px-1">
          <span className="font-display text-xl text-paper/25">VS</span>
          <button
            type="button"
            onClick={() => onPick(session.battles.length, 'draw')}
            className="border border-paper/25 px-1.5 py-0.5 font-display text-[0.55rem] uppercase text-paper/45 hover:border-paper/60 hover:text-paper"
          >
            Double KO
          </button>
        </div>
        <MatchupButton
          fighter={b}
          color={labels.colorB}
          onClick={() => onPick(session.battles.length, 'b', b.id, a.id)}
          align="right"
          big
        />
      </div>
      <p className="text-center font-ui text-xs text-paper/40">
        Tap whoever won. The loser is eliminated and the winner stays on.
      </p>
    </div>
  );
}

function MatchupButton({
  fighter,
  color,
  won,
  lost,
  disabled,
  onClick,
  align,
  big,
}: {
  fighter: Fighter;
  color: string;
  won?: boolean;
  lost?: boolean;
  disabled?: boolean;
  onClick: () => void;
  align: 'left' | 'right';
  big?: boolean;
}) {
  const { enabled } = useMotion();
  return (
    <motion.button
      type="button"
      onClick={onClick}
      disabled={disabled}
      whileHover={enabled && !disabled ? { y: -2 } : undefined}
      whileTap={!disabled ? { scale: 0.98 } : undefined}
      className={cn(
        'relative flex min-h-[64px] items-center gap-2 overflow-hidden border-2 border-ink px-2 py-1.5 text-left',
        align === 'right' && 'flex-row-reverse text-right',
        lost && 'opacity-45 saturate-0',
        disabled && !won && !lost && 'opacity-60',
        big && 'min-h-[96px]',
      )}
      style={{ background: won ? color : '#141210', color: won ? readableOn(color) : undefined }}
      aria-label={won ? `${fighter.name} won` : `Record ${fighter.name} as the winner`}
    >
      <span className={cn('relative shrink-0 overflow-hidden border-2 border-ink', big ? 'h-20 w-16' : 'h-14 w-11')}>
        <FighterPortrait fighter={fighter} showFallbackText={false} />
      </span>
      <span className="min-w-0">
        <span className={cn('block font-display uppercase leading-tight', big ? 'text-base' : 'text-sm')}>
          {fighter.name}
        </span>
        <span className={cn('block font-ui text-[0.6rem] uppercase tracking-shout', won ? 'opacity-70' : 'text-paper/40')}>
          {fighter.sourceTitle}
        </span>
      </span>
      {won ? (
        <span className="absolute right-1 top-1 border-2 border-ink bg-ink px-1 font-display text-[0.55rem] uppercase text-paper">
          Win
        </span>
      ) : null}
    </motion.button>
  );
}
