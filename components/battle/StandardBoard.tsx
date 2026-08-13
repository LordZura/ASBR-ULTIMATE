'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { MODE_META } from './modeMeta';
import type { Session } from '@/domain/types';
import { scoreSession } from '@/domain/reducers';
import { useCanonical } from '@/lib/hooks';
import {
  acceptDraw,
  cancelSession,
  completeSession,
  createSession,
  generateDraw,
  reopenSession,
  rerollSlot,
  resetDraw,
  setParticipants,
  setPhase,
  toggleLock,
} from '@/lib/actions';
import { Button, EmptyState, Panel, PanelHeader } from '@/components/ui/primitives';
import { InkSlash } from '@/components/ui/decor';
import { AlgorithmPicker, FiltersPanel, ParticipantPicker, ScoringPicker } from './SetupPanel';
import { HeroVillainSetup, MirrorSetup, PartWarSetup } from './ModeSetups';
import { OddsPanel, PowerComparison } from './OddsPanel';
import { OrderPanel } from './OrderPanel';
import { ScoreTracker } from './ScoreTracker';
import { VersusSpread } from './VersusSpread';
import { VictoryScreen } from './VictoryScreen';
import { useSides } from './useSides';

/**
 * The board used by Team Battle, Part War, Hero vs Villain and Mirror. They
 * share the same spine — set up, draw, reveal, (order), score, win — and differ
 * only in which setup panel appears and how the pools are built.
 */
export function StandardBoard({ session }: { session: Session }) {
  const router = useRouter();
  const state = useCanonical();
  const sides = useSides(session);
  const meta = MODE_META[session.mode];
  const summary = scoreSession(session);

  const needsOrder =
    session.scoring === 'knockout' ||
    (session.mode === 'mirror' && (session.mirror?.scrambledOrder ?? false));

  const onAccept = async () => {
    const ok = await acceptDraw(session.id);
    if (ok && needsOrder) await setPhase(session.id, 'order');
  };

  const rematch = async () => {
    const id = await createSession(session.mode, {
      algorithm: session.algorithm,
      scoring: session.scoring,
      teamSize: session.teamSize,
      filters: session.filters,
    });
    if (id) {
      await setParticipants(id, session.playerAId, session.playerBId);
      router.refresh();
    }
  };

  // ── complete ──────────────────────────────────────────────────────────────
  if (session.phase === 'complete') {
    const aWon = session.winnerSide === 'a';
    return (
      <VictoryScreen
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
        headline={`${meta.name} — winner`}
        onRematch={() => void rematch()}
        onNewBattle={() => void createSession(session.mode)}
        onReopen={() => void reopenSession(session.id)}
      />
    );
  }

  // ── setup ─────────────────────────────────────────────────────────────────
  if (session.phase === 'setup' || !session.draw) {
    const partWarBlocked =
      session.mode === 'part-war' && (!session.partWar?.sourceA || !session.partWar?.sourceB);

    return (
      <div className="space-y-3">
        <ModeHeader session={session} onCancel={() => void cancelSession(session.id)} />
        <div className="grid gap-3 lg:grid-cols-2">
          <ParticipantPicker session={session} />
          <AlgorithmPicker session={session} />
          <ScoringPicker session={session} />
          <FiltersPanel session={session} />
          {session.mode === 'part-war' ? (
            <div className="lg:col-span-2">
              <PartWarSetup session={session} />
            </div>
          ) : null}
          {session.mode === 'hero-villain' ? (
            <div className="lg:col-span-2">
              <HeroVillainSetup session={session} />
            </div>
          ) : null}
          {session.mode === 'mirror' ? (
            <div className="lg:col-span-2">
              <MirrorSetup session={session} />
            </div>
          ) : null}
        </div>

        <div className="flex flex-col items-center gap-2 pt-1">
          <Button
            size="hero"
            variant="accent"
            disabled={!sides.ready || partWarBlocked}
            onClick={() => void generateDraw(session.id)}
            sfx="slash"
          >
            {session.mode === 'mirror' ? 'Draw the shared lineup' : 'Draw fighters'}
          </Button>
          {!sides.ready ? (
            <p className="font-ui text-xs text-paper/45">Pick two players to continue.</p>
          ) : null}
          {partWarBlocked ? (
            <p className="font-ui text-xs text-paper/45">Choose two different Parts to continue.</p>
          ) : null}
        </div>
      </div>
    );
  }

  // ── reveal ────────────────────────────────────────────────────────────────
  if (session.phase === 'reveal') {
    return (
      <div className="relative space-y-3">
        <InkSlash />
        <ModeHeader session={session} onCancel={() => void cancelSession(session.id)} />

        <VersusSpread
          sideA={{
            key: 'a',
            label: sides.labelA,
            color: sides.colorA,
            player: sides.playerA,
            team: sides.teamA,
            ...(session.draw.powerA !== undefined ? { power: session.draw.powerA } : {}),
            locked: session.lockedA,
          }}
          sideB={{
            key: 'b',
            label: sides.labelB,
            color: sides.colorB,
            player: sides.playerB,
            team: sides.teamB,
            ...(session.draw.powerB !== undefined ? { power: session.draw.powerB } : {}),
            locked: session.lockedB,
          }}
          {...(session.animation ? { cue: session.animation } : {})}
          onLockToggle={(side, fighterId) => {
            const list = side === 'a' ? session.lockedA : session.lockedB;
            void toggleLock(session.id, side, fighterId, !list.includes(fighterId));
          }}
          onRerollSlot={(side, slot) => void rerollSlot(session.id, side, slot)}
        />

        <PowerComparison draw={session.draw} />

        <div className="flex flex-wrap justify-center gap-2">
          <Button size="hero" variant="accent" onClick={() => void onAccept()} sfx="lock">
            Accept &amp; start scoring
          </Button>
          <Button variant="solid" onClick={() => void generateDraw(session.id)} sfx="slash">
            Reroll all
          </Button>
          <Button variant="ghost" onClick={() => void resetDraw(session.id)}>
            Back to setup
          </Button>
        </div>

        <p className="text-center font-ui text-[0.7rem] text-paper/40">
          Hold a fighter to keep them through a reroll. Rerolling never affects Comeback luck or your
          collection — only accepting does.
        </p>

        <OddsPanel draw={session.draw} playerA={sides.playerA} playerB={sides.playerB} />
      </div>
    );
  }

  // ── order ─────────────────────────────────────────────────────────────────
  if (session.phase === 'order') {
    const both = session.orderCommittedA && session.orderCommittedB;
    return (
      <div className="space-y-3">
        <ModeHeader session={session} onCancel={() => void cancelSession(session.id)} />
        <Panel>
          <PanelHeader
            kicker={session.scoring === 'knockout' ? 'Knockout' : 'Mirror'}
            title="Set your fighter order"
          />
          <p className="p-3 font-ui text-sm text-paper/60">
            {session.scoring === 'knockout'
              ? 'Slot 1 fights first. The winner stays on, the loser is out.'
              : 'Both lineups are identical — arrange yours in secret, then reveal together.'}
          </p>
        </Panel>
        <OrderPanel
          session={session}
          labels={{ a: sides.labelA, b: sides.labelB, colorA: sides.colorA, colorB: sides.colorB }}
          secret={session.mode === 'mirror' && (session.mirror?.scrambledOrder ?? false)}
        />
        {both ? (
          <div className="flex justify-center">
            <Button size="hero" variant="accent" onClick={() => void setPhase(session.id, 'scoring')}>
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

  // ── scoring ───────────────────────────────────────────────────────────────
  return (
    <div className="space-y-3">
      <ModeHeader session={session} onCancel={() => void cancelSession(session.id)} />

      <VersusSpread
        compact
        showPower={false}
        active={false}
        sideA={{
          key: 'a',
          label: sides.labelA,
          color: sides.colorA,
          team: sides.teamA,
          score: session.scoreA,
        }}
        sideB={{
          key: 'b',
          label: sides.labelB,
          color: sides.colorB,
          team: sides.teamB,
          score: session.scoreB,
        }}
      />

      <ScoreTracker
        session={session}
        labels={{ a: sides.labelA, b: sides.labelB, colorA: sides.colorA, colorB: sides.colorB }}
      />

      {summary.decided ? (
        <div className="flex flex-col items-center gap-2">
          <Button size="hero" variant="accent" onClick={() => void completeSession(session.id)} sfx="victory">
            Finish &amp; save
          </Button>
          <p className="font-ui text-xs text-paper/45">
            {summary.winnerSide === 'a' ? sides.labelA : sides.labelB} wins {summary.scoreA}–
            {summary.scoreB}.
          </p>
        </div>
      ) : (
        <p className="text-center font-ui text-xs text-paper/45">
          {state.settings.defaultScoring === 'knockout' ? '' : ''}
          Record each battle as you play it.
        </p>
      )}
    </div>
  );
}

export function ModeHeader({
  session,
  onCancel,
  extra,
}: {
  session: Session;
  onCancel?: () => void;
  extra?: React.ReactNode;
}) {
  const meta = MODE_META[session.mode];
  return (
    <div className="relative flex flex-wrap items-center gap-3 overflow-hidden border-2 border-ink bg-ink-panel px-3 py-2 cut-slant-r">
      <span
        aria-hidden
        className="decor absolute -left-2 -top-3 font-jp text-6xl leading-none opacity-10"
        style={{ color: 'var(--accent)' }}
      >
        {meta.glyph}
      </span>
      <div className="relative min-w-0">
        <p className="font-ui text-[0.6rem] uppercase tracking-mega text-paper/45">{meta.tagline}</p>
        <h1 className="truncate text-xl leading-none sm:text-2xl">{meta.name}</h1>
      </div>
      <div className="relative ml-auto flex items-center gap-2">
        {extra}
        {onCancel ? (
          <Button size="sm" variant="ghost" onClick={onCancel}>
            End session
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export { EmptyState };
