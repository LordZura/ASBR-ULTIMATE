'use client';

import * as React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { currentDraftSide, draftTeam, remainingDraftPool } from '@/domain/rules';
import { scoreSession } from '@/domain/reducers';
import type { Fighter, Session } from '@/domain/types';
import { cn, readableOn } from '@/lib/cn';
import { useCue, useFighterMap, useMotion } from '@/lib/hooks';
import { play } from '@/lib/audio';
import {
  acceptDraw,
  cancelSession,
  commitDraftPick,
  completeSession,
  createSession,
  generateDraw,
  reopenSession,
  resetDraft,
  setDraftFirstSide,
  setParticipants,
  setPhase,
} from '@/lib/actions';
import { AlgorithmPicker, FiltersPanel, ParticipantPicker, ScoringPicker } from '@/components/battle/SetupPanel';
import { ModeHeader } from '@/components/battle/StandardBoard';
import { OrderPanel } from '@/components/battle/OrderPanel';
import { ScoreTracker } from '@/components/battle/ScoreTracker';
import { VersusSpread } from '@/components/battle/VersusSpread';
import { VictoryScreen } from '@/components/battle/VictoryScreen';
import { useSides } from '@/components/battle/useSides';
import { FighterCard } from '@/components/fighters/FighterCard';
import { Button, Panel, PanelHeader, Segmented } from '@/components/ui/primitives';
import { ImpactRays, InkBurst } from '@/components/ui/decor';

/**
 * DRAFT ARENA — six face-up fighters, one shared pool, snake order.
 *
 * The pool is drawn uniformly on purpose: both players choose from the SAME six,
 * so per-player Comeback weighting would be meaningless at best. Once the first
 * pick lands the pool is locked; rerolling means resetting the whole draft.
 */
export function DraftBoard({ session }: { session: Session }) {
  const sides = useSides(session);
  const summary = scoreSession(session);

  if (session.phase === 'complete') {
    const aWon = session.winnerSide === 'a';
    return (
      <VictoryScreen
        headline="Draft Arena — winner"
        winnerLabel={aWon ? sides.labelA : sides.labelB}
        loserLabel={aWon ? sides.labelB : sides.labelA}
        winnerColor={aWon ? sides.colorA : sides.colorB}
        loserColor={aWon ? sides.colorB : sides.colorA}
        winnerTeam={aWon ? sides.teamA : sides.teamB}
        loserTeam={aWon ? sides.teamB : sides.teamA}
        scoreWinner={aWon ? session.scoreA : session.scoreB}
        scoreLoser={aWon ? session.scoreB : session.scoreA}
        winnerPlayer={aWon ? sides.playerA : sides.playerB}
        seed={session.draw?.seed ?? session.id}
        onRematch={() => {
          void (async () => {
            const id = await createSession('draft', {
              scoring: session.scoring,
              teamSize: session.teamSize,
            });
            if (id) await setParticipants(id, session.playerAId, session.playerBId);
          })();
        }}
        onReopen={() => void reopenSession(session.id)}
      />
    );
  }

  if (!session.draft) {
    return (
      <div className="space-y-3">
        <ModeHeader session={session} onCancel={() => void cancelSession(session.id)} />
        <div className="grid gap-3 lg:grid-cols-2">
          <ParticipantPicker session={session} />
          <ScoringPicker session={session} />
          <FiltersPanel session={session} />
          <Panel>
            <PanelHeader kicker="How it works" title="Draft rules" />
            <ul className="space-y-1.5 p-3 font-ui text-sm text-paper/65 sm:p-4">
              <li>• Six fighters are turned face-up in the middle.</li>
              <li>• Snake order: A – B – B – A – A – B.</li>
              <li>• The first drafter is random; you can override it before picking starts.</li>
              <li>• The pool locks on the first pick — rerolling means resetting the draft.</li>
              <li>• Tier and Part are shown so you can draft on purpose, not by vibes.</li>
            </ul>
          </Panel>
        </div>
        <div className="flex flex-col items-center gap-2">
          <Button
            size="hero"
            variant="accent"
            disabled={!sides.ready}
            onClick={() => void generateDraw(session.id)}
            sfx="slash"
          >
            Turn over six fighters
          </Button>
          {!sides.ready ? (
            <p className="font-ui text-xs text-paper/45">Pick two players to continue.</p>
          ) : null}
        </div>
      </div>
    );
  }

  if (session.phase === 'draft') {
    return <DraftTable session={session} sides={sides} />;
  }

  if (session.phase === 'order') {
    const both = session.orderCommittedA && session.orderCommittedB;
    return (
      <div className="space-y-3">
        <ModeHeader session={session} onCancel={() => void cancelSession(session.id)} />
        <Panel>
          <PanelHeader kicker="Drafting complete" title="Arrange your three" />
          <p className="p-3 font-ui text-sm text-paper/60">
            Both players set their own order independently before scoring begins.
          </p>
        </Panel>
        <OrderPanel
          session={session}
          labels={{ a: sides.labelA, b: sides.labelB, colorA: sides.colorA, colorB: sides.colorB }}
        />
        {both ? (
          <div className="flex justify-center">
            <Button
              size="hero"
              variant="accent"
              onClick={() =>
                void acceptDraw(session.id).then(() => setPhase(session.id, 'scoring'))
              }
            >
              Start scoring
            </Button>
          </div>
        ) : (
          <p className="text-center font-ui text-xs text-paper/45">
            Both players need to lock their order.
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <ModeHeader session={session} onCancel={() => void cancelSession(session.id)} />
      <VersusSpread
        compact
        showPower={false}
        active={false}
        sideA={{ key: 'a', label: sides.labelA, color: sides.colorA, team: sides.teamA, score: session.scoreA }}
        sideB={{ key: 'b', label: sides.labelB, color: sides.colorB, team: sides.teamB, score: session.scoreB }}
      />
      <ScoreTracker
        session={session}
        labels={{ a: sides.labelA, b: sides.labelB, colorA: sides.colorA, colorB: sides.colorB }}
      />
      {summary.decided ? (
        <div className="flex justify-center">
          <Button size="hero" variant="accent" sfx="victory" onClick={() => void completeSession(session.id)}>
            Finish &amp; save
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function DraftTable({ session, sides }: { session: Session; sides: ReturnType<typeof useSides> }) {
  const fighters = useFighterMap();
  const { enabled } = useMotion();
  const cue = useCue(session.animation, true);
  const turn = currentDraftSide(session);
  const pool = remainingDraftPool(session);
  const teamA = draftTeam(session, 'a');
  const teamB = draftTeam(session, 'b');
  const picksMade = session.draft?.picks.length ?? 0;
  const poolLocked = session.draft?.locked ?? false;

  const turnLabel = turn === 'a' ? sides.labelA : turn === 'b' ? sides.labelB : '';
  const turnColor = turn === 'a' ? sides.colorA : sides.colorB;

  const pick = async (f: Fighter) => {
    if (!turn) return;
    play('lock');
    await commitDraftPick(session.id, turn, f.id);
  };

  return (
    <div className="space-y-3">
      <ModeHeader
        session={session}
        onCancel={() => void cancelSession(session.id)}
        extra={
          <Button size="sm" variant="ghost" onClick={() => void resetDraft(session.id)}>
            Reset draft
          </Button>
        }
      />

      {!poolLocked ? (
        <Panel>
          <PanelHeader kicker="Before the first pick" title="Who drafts first?" />
          <div className="p-3 sm:p-4">
            <Segmented
              value={session.draft?.firstSide ?? 'a'}
              onChange={(v) => void setDraftFirstSide(session.id, v)}
              options={[
                { value: 'a', label: sides.labelA },
                { value: 'b', label: sides.labelB },
              ]}
            />
            <p className="mt-2 font-ui text-[0.7rem] text-paper/40">
              Chosen at random already — override it here if you like. Locked as soon as someone picks.
            </p>
          </div>
        </Panel>
      ) : null}

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <DraftSide label={sides.labelA} color={sides.colorA} ids={teamA} size={session.teamSize} active={turn === 'a'} align="left" />

        <div className="relative order-first lg:order-none">
          <Panel className="h-full">
            <PanelHeader
              kicker={`Pick ${Math.min(picksMade + 1, session.teamSize * 2)} of ${session.teamSize * 2}`}
              title="The table"
            />
            <div className="relative p-3">
              <ImpactRays color={turnColor} opacity={0.14} spin={enabled} />

              {turn ? (
                <motion.div
                  key={turn + picksMade}
                  className="relative mb-3 flex items-center justify-center gap-2"
                  initial={enabled ? { opacity: 0, y: -8 } : false}
                  animate={{ opacity: 1, y: 0 }}
                >
                  <motion.span
                    aria-hidden
                    className="font-display text-2xl"
                    style={{ color: turnColor }}
                    animate={enabled ? { x: turn === 'a' ? [-4, 2, -4] : [4, -2, 4] } : undefined}
                    transition={{ duration: 1.4, repeat: Infinity }}
                  >
                    {turn === 'a' ? '▶' : '◀'}
                  </motion.span>
                  <span
                    className="border-2 border-ink px-3 py-1 font-display text-lg uppercase"
                    style={{ background: turnColor, color: readableOn(turnColor) }}
                  >
                    {turnLabel} picks
                  </span>
                </motion.div>
              ) : null}

              <div data-testid="draft-pool" className="relative grid grid-cols-3 gap-2">
                <AnimatePresence mode="popLayout">
                  {(session.draft?.pool ?? []).map((id) => {
                    const f = fighters[id];
                    if (!f) return null;
                    const taken = !pool.includes(id);
                    if (taken) return null;
                    return (
                      <motion.div
                        key={id}
                        layout
                        initial={enabled ? { opacity: 0, scale: 0.7, rotate: -8 } : false}
                        animate={{ opacity: 1, scale: 1, rotate: 0 }}
                        exit={enabled ? { opacity: 0, scale: 0.5, y: -60, rotate: 16 } : { opacity: 0 }}
                        transition={{ type: 'spring', stiffness: 400, damping: 28 }}
                      >
                        <FighterCard
                          fighter={f}
                          size="sm"
                          onClick={turn ? () => void pick(f) : undefined}
                          accent={turnColor}
                          eager
                        />
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
              </div>

              {cue.phase === 'playing' ? <InkBurst seed={cue.seed} count={16} color="var(--accent)" /> : null}

              {pool.length === 0 ? (
                <p className="py-6 text-center font-ui text-sm text-paper/50">
                  Table cleared. Arrange your teams next.
                </p>
              ) : null}
            </div>
          </Panel>
        </div>

        <DraftSide label={sides.labelB} color={sides.colorB} ids={teamB} size={session.teamSize} active={turn === 'b'} align="right" />
      </div>

      <p className="text-center font-ui text-xs text-paper/45">
        First accepted claim wins. If someone beats you to a card, your screen catches up instantly.
      </p>
    </div>
  );
}

function DraftSide({
  label,
  color,
  ids,
  size,
  active,
  align,
}: {
  label: string;
  color: string;
  ids: string[];
  size: number;
  active: boolean;
  align: 'left' | 'right';
}) {
  const fighters = useFighterMap();
  return (
    <Panel className={cn('relative transition-all', active && 'ring-2')} style={active ? { boxShadow: `0 0 0 3px ${color}` } : undefined}>
      <div
        className={cn('flex items-center gap-2 px-3 py-1.5', align === 'right' && 'flex-row-reverse')}
        style={{ background: color, color: readableOn(color) }}
      >
        <span className="font-display text-base uppercase">{label}</span>
        <span className="ml-auto font-ui text-[0.62rem] font-bold uppercase tracking-shout">
          {ids.length}/{size}
        </span>
      </div>
      <div className="grid grid-cols-3 gap-1.5 p-2 lg:grid-cols-1 xl:grid-cols-3">
        {Array.from({ length: size }, (_, i) => {
          const f = ids[i] ? fighters[ids[i] as string] : undefined;
          return f ? (
            <motion.div
              key={f.id}
              initial={{ scale: 1.4, opacity: 0, rotate: align === 'left' ? -14 : 14 }}
              animate={{ scale: 1, opacity: 1, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 420, damping: 22 }}
            >
              <FighterCard fighter={f} size="xs" accent={color} idle={false} />
            </motion.div>
          ) : (
            <div
              key={i}
              className="grid aspect-[3/4] place-items-center border-2 border-dashed border-paper/15 font-jp text-xl text-paper/15"
            >
              ？
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

export { AlgorithmPicker };
