'use client';

import * as React from 'react';
import { bannedFighterIds, currentBanSide, rankedCanChange, RANKED_WINS_NEEDED } from '@/domain/rules';
import { changeForMatch } from '@/domain/elo';
import type { Fighter, Session } from '@/domain/types';
import { cn, readableOn } from '@/lib/cn';
import { useCanonical, useEloLedger, useFighterMap, useMotion } from '@/lib/hooks';
import { play } from '@/lib/audio';
import {
  cancelSession,
  commitBan,
  completeRankedSet,
  createSession,
  initializeRanked,
  recordBattle,
  reopenSession,
  setParticipants,
  setRankedSelection,
  undoLastBan,
} from '@/lib/actions';
import { ParticipantPicker } from '@/components/battle/SetupPanel';
import { ModeHeader } from '@/components/battle/StandardBoard';
import { VictoryScreen } from '@/components/battle/VictoryScreen';
import { useSides } from '@/components/battle/useSides';
import { FighterPicker } from '@/components/fighters/FighterPicker';
import { FighterCard } from '@/components/fighters/FighterCard';
import { FighterPortrait } from '@/components/fighters/FighterPortrait';
import { Button, Panel, PanelHeader, ScoreNumber } from '@/components/ui/primitives';
import { InkBurst } from '@/components/ui/decor';

/**
 * COMMUNITY RANKED — the friend group's own ladder.
 *
 * Six bans in A–B–B–A–A–B order, a best-of-5, and Elo applied exactly once when
 * the set finishes. Labelled clearly everywhere so nobody confuses it with
 * ASBR's official online ranking.
 */
export function RankedBoard({ session }: { session: Session }) {
  const sides = useSides(session);
  const ledger = useEloLedger();
  const state = useCanonical();

  const eloBeforeA = ledger.ratings[session.playerAId ?? ''] ?? 1000;
  const eloBeforeB = ledger.ratings[session.playerBId ?? ''] ?? 1000;

  // ── complete ──────────────────────────────────────────────────────────────
  if (session.phase === 'complete') {
    const aWon = session.winnerSide === 'a';
    const change = changeForMatch(ledger, `ma_${session.id}`);
    const winnerBefore = aWon ? (change?.beforeA ?? eloBeforeA) : (change?.beforeB ?? eloBeforeB);
    const winnerAfter = aWon ? (change?.afterA ?? eloBeforeA) : (change?.afterB ?? eloBeforeB);
    return (
      <VictoryScreen
        headline="Community Ranked — set winner"
        winnerLabel={aWon ? sides.labelA : sides.labelB}
        loserLabel={aWon ? sides.labelB : sides.labelA}
        winnerColor={aWon ? sides.colorA : sides.colorB}
        loserColor={aWon ? sides.colorB : sides.colorA}
        winnerTeam={aWon ? sides.teamA : sides.teamB}
        loserTeam={aWon ? sides.teamB : sides.teamA}
        scoreWinner={aWon ? session.scoreA : session.scoreB}
        scoreLoser={aWon ? session.scoreB : session.scoreA}
        winnerPlayer={aWon ? sides.playerA : sides.playerB}
        seed={session.id}
        eloDelta={change ? { before: winnerBefore, after: winnerAfter } : null}
        onRematch={() => {
          void (async () => {
            const id = await createSession('ranked');
            if (id) {
              await setParticipants(id, session.playerAId, session.playerBId);
              await initializeRanked(id);
            }
          })();
        }}
        onReopen={() => void reopenSession(session.id)}
      />
    );
  }

  // ── setup ─────────────────────────────────────────────────────────────────
  if (!session.ranked) {
    return (
      <div className="space-y-3">
        <ModeHeader session={session} onCancel={() => void cancelSession(session.id)} />
        <RankedExplainer />
        <div className="grid gap-3 lg:grid-cols-2">
          <ParticipantPicker session={session} />
          <RatingsPreview
            labelA={sides.labelA}
            labelB={sides.labelB}
            colorA={sides.colorA}
            colorB={sides.colorB}
            eloA={eloBeforeA}
            eloB={eloBeforeB}
            assists={state.settings.rankedAssistsEnabled}
          />
        </div>
        <div className="flex flex-col items-center gap-2">
          <Button
            size="hero"
            variant="accent"
            disabled={!sides.ready}
            onClick={() => void initializeRanked(session.id)}
            sfx="riser"
          >
            Start the ban phase
          </Button>
          {!sides.ready ? (
            <p className="font-ui text-xs text-paper/45">Pick two players to continue.</p>
          ) : null}
        </div>
      </div>
    );
  }

  // ── ban phase ─────────────────────────────────────────────────────────────
  if (session.phase === 'ban') {
    return <BanPhase session={session} sides={sides} />;
  }

  // ── selection + scoring ───────────────────────────────────────────────────
  return <SetPhase session={session} sides={sides} />;
}

function RankedExplainer() {
  return (
    <Panel tone="panel">
      <PanelHeader kicker="Read this once" title="How Community Ranked works" />
      <ul className="grid gap-1.5 p-3 font-ui text-sm text-paper/65 sm:grid-cols-2 sm:p-4">
        <li>• Six bans total, three each, in A–B–B–A–A–B order.</li>
        <li>• Best-of-5. First to three battle wins takes the set.</li>
        <li>• Game 1 is a blind pick — both reveal at once.</li>
        <li>• After each game the winner is locked in; only the loser may change.</li>
        <li>• Elo moves once, after the set. A 3–0 doesn’t move it further than a 3–2.</li>
        <li>• This is our private ladder — nothing to do with ASBR’s online rank.</li>
      </ul>
    </Panel>
  );
}

function RatingsPreview({
  labelA,
  labelB,
  colorA,
  colorB,
  eloA,
  eloB,
  assists,
}: {
  labelA: string;
  labelB: string;
  colorA: string;
  colorB: string;
  eloA: number;
  eloB: number;
  assists: boolean;
}) {
  return (
    <Panel>
      <PanelHeader kicker="Community Ranked" title="Current ratings" />
      <div className="grid grid-cols-2 gap-2 p-3 sm:p-4">
        {[
          { label: labelA, color: colorA, elo: eloA },
          { label: labelB, color: colorB, elo: eloB },
        ].map((r) => (
          <div key={r.label} className="border-2 border-ink bg-ink-soft p-3 text-center">
            <p className="truncate font-display text-sm uppercase" style={{ color: r.color }}>
              {r.label}
            </p>
            <ScoreNumber value={r.elo} size="md" color={r.color} />
          </div>
        ))}
      </div>
      <p className="px-3 pb-3 font-ui text-[0.7rem] text-paper/40 sm:px-4 sm:pb-4">
        Assists are {assists ? 'enabled' : 'disabled'} for Ranked — change it in Settings.
      </p>
    </Panel>
  );
}

// ── ban phase ───────────────────────────────────────────────────────────────

function BanPhase({ session, sides }: { session: Session; sides: ReturnType<typeof useSides> }) {
  const fighters = useFighterMap();
  const turn = currentBanSide(session);
  const bans = session.ranked?.bans ?? [];
  const banned = bannedFighterIds(session);
  const label = turn === 'a' ? sides.labelA : sides.labelB;
  const color = turn === 'a' ? sides.colorA : sides.colorB;

  return (
    <div className="space-y-3">
      <ModeHeader session={session} onCancel={() => void cancelSession(session.id)} />

      <Panel>
        <PanelHeader
          kicker={`Ban ${bans.length + 1} of 6`}
          title="Ban phase"
          right={
            <Button size="sm" variant="ghost" onClick={() => void undoLastBan(session.id)} disabled={bans.length === 0}>
              Undo last ban
            </Button>
          }
        />

        {turn ? (
          <div
            key={turn + bans.length}
            className="enter flex flex-wrap items-center gap-3 border-b-2 border-ink/60 px-3 py-3 sm:px-4"
            style={{
              ['--enter-x' as string]: turn === 'a' ? '-20px' : '20px',
              ['--enter-y' as string]: '0px',
            }}
          >
            <span className="font-ui text-[0.62rem] uppercase tracking-mega text-paper/50">
              Now banning
            </span>
            <span
              className="border-2 border-ink px-3 py-1 font-display text-xl uppercase"
              style={{ background: color, color: readableOn(color) }}
            >
              {label}
            </span>
          </div>
        ) : null}

        <div className="flex flex-wrap gap-1.5 border-b-2 border-ink/60 p-3 sm:p-4">
          {(session.ranked?.banOrder ?? []).map((side, i) => {
            const ban = bans[i];
            const f = ban ? fighters[ban.fighterId] : undefined;
            const isNext = i === bans.length;
            const sideColor = side === 'a' ? sides.colorA : sides.colorB;
            return (
              <div
                key={i}
                className={cn(
                  'relative w-[4.6rem] border-2 border-ink bg-ink-soft',
                  isNext && 'ring-2 ring-offset-0',
                )}
                style={isNext ? { boxShadow: `0 0 0 3px ${sideColor}` } : undefined}
              >
                <div
                  className="px-1 py-0.5 text-center font-display text-[0.52rem] uppercase"
                  style={{ background: sideColor, color: readableOn(sideColor) }}
                >
                  {side === 'a' ? sides.labelA : sides.labelB}
                </div>
                <div className="relative aspect-[3/4]">
                  {f ? (
                    <>
                      <div className="absolute inset-0 saturate-0">
                        <FighterPortrait fighter={f} showFallbackText={false} />
                      </div>
                      <div
                        aria-hidden
                        className="decor absolute inset-0"
                        style={{
                          background:
                            'repeating-linear-gradient(135deg, rgba(200,16,46,.85) 0 4px, transparent 4px 12px)',
                        }}
                      />
                      <span className="absolute inset-x-0 bottom-0 bg-ink/85 px-0.5 py-0.5 text-center font-display text-[0.45rem] uppercase leading-tight text-blood">
                        Banned
                      </span>
                      <InkBurst seed={f.id} color="#C8102E" count={8} />
                    </>
                  ) : (
                    <div className="grid h-full place-items-center font-jp text-2xl text-paper/15">
                      ？
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="p-3 sm:p-4">
          <FighterPicker
            bannedIds={banned}
            onPick={(f) => {
              if (!turn) return;
              play('ban');
              void commitBan(session.id, turn, f.id);
            }}
            emptyNote="No fighters left to ban with those filters."
          />
        </div>
      </Panel>

      <p className="text-center font-ui text-xs text-paper/45">
        Banned fighters are out for the whole set — they cannot be picked as a Main or an Assist.
      </p>
    </div>
  );
}

// ── selection + scoring ─────────────────────────────────────────────────────

function SetPhase({ session, sides }: { session: Session; sides: ReturnType<typeof useSides> }) {
  const fighters = useFighterMap();
  const banned = bannedFighterIds(session);
  const live = session.battles.filter((b) => !b.voided);
  const gameIndex = live.length;
  const selections = session.ranked?.selections ?? [];
  const current = selections.find((s) => s.gameIndex === gameIndex);
  const assistsEnabled = session.ranked?.assistsEnabled ?? true;

  const bothLocked = !!current?.a.locked && !!current?.b.locked;
  const decided = session.scoreA >= RANKED_WINS_NEEDED || session.scoreB >= RANKED_WINS_NEEDED;

  const record = async (winnerSide: 'a' | 'b') => {
    const winnerMain = winnerSide === 'a' ? current?.a.mainId : current?.b.mainId;
    const loserMain = winnerSide === 'a' ? current?.b.mainId : current?.a.mainId;
    play('boom');
    await recordBattle(session.id, {
      slot: gameIndex,
      winnerSide,
      ...(winnerMain ? { winnerFighterId: winnerMain } : {}),
      ...(loserMain ? { loserFighterId: loserMain } : {}),
    });
  };

  return (
    <div className="space-y-3">
      <ModeHeader session={session} onCancel={() => void cancelSession(session.id)} />

      <Panel>
        <PanelHeader
          kicker="Best of 5 · first to 3"
          title={decided ? 'Set complete' : `Game ${gameIndex + 1}`}
          right={
            <div className="flex items-center gap-2">
              <ScoreNumber value={session.scoreA} size="sm" color={sides.colorA} />
              <span className="font-display text-lg text-paper/35">–</span>
              <ScoreNumber value={session.scoreB} size="sm" color={sides.colorB} />
            </div>
          }
        />

        <div className="flex flex-wrap gap-1.5 border-b-2 border-ink/60 p-3">
          {Array.from({ length: 5 }, (_, i) => {
            const b = live[i];
            const won = b?.winnerSide;
            return (
              <span
                key={i}
                className={cn(
                  'grid h-8 w-8 place-items-center border-2 border-ink font-display text-sm',
                  !won && 'bg-ink-soft text-paper/25',
                )}
                style={
                  won
                    ? {
                        background: won === 'a' ? sides.colorA : sides.colorB,
                        color: readableOn(won === 'a' ? sides.colorA : sides.colorB),
                      }
                    : undefined
                }
                title={won ? `Game ${i + 1} won by ${won === 'a' ? sides.labelA : sides.labelB}` : `Game ${i + 1}`}
              >
                {won ? (won === 'a' ? '1' : '2') : i + 1}
              </span>
            );
          })}
        </div>

        {!decided ? (
          <div className="grid gap-3 p-3 lg:grid-cols-2 sm:p-4">
            {(['a', 'b'] as const).map((side) => (
              <SelectionCard
                key={side}
                session={session}
                side={side}
                gameIndex={gameIndex}
                banned={banned}
                assistsEnabled={assistsEnabled}
                label={side === 'a' ? sides.labelA : sides.labelB}
                color={side === 'a' ? sides.colorA : sides.colorB}
                revealed={bothLocked}
              />
            ))}
          </div>
        ) : null}

        {bothLocked && !decided ? (
          <div className="border-t-2 border-ink/60 p-3 sm:p-4">
            <p className="mb-2 text-center font-ui text-[0.66rem] uppercase tracking-mega text-paper/45">
              Who won game {gameIndex + 1}?
            </p>
            <div className="grid grid-cols-2 gap-2">
              {(['a', 'b'] as const).map((side) => {
                const mainId = side === 'a' ? current?.a.mainId : current?.b.mainId;
                const f = mainId ? fighters[mainId] : undefined;
                const color = side === 'a' ? sides.colorA : sides.colorB;
                return (
                  <button
                    key={side}
                    type="button"
                    onClick={() => void record(side)}
                    className="flex min-h-[64px] items-center gap-2 border-2 border-ink bg-ink-soft p-2 text-left hover:-translate-y-0.5"
                  >
                    {f ? (
                      <span className="relative h-14 w-11 shrink-0 overflow-hidden border-2 border-ink">
                        <FighterPortrait fighter={f} showFallbackText={false} />
                      </span>
                    ) : null}
                    <span className="min-w-0">
                      <span className="block font-display text-sm uppercase" style={{ color }}>
                        {side === 'a' ? sides.labelA : sides.labelB}
                      </span>
                      <span className="block truncate font-ui text-xs text-paper/55">
                        {f?.name ?? 'wins this game'}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
      </Panel>

      {decided ? (
        <div className="flex flex-col items-center gap-2">
          <Button
            size="hero"
            variant="accent"
            sfx="victory"
            onClick={() =>
              void completeRankedSet(session.id, session.scoreA > session.scoreB ? 'a' : 'b')
            }
          >
            Commit result &amp; update Elo
          </Button>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                void completeRankedSet(
                  session.id,
                  session.scoreA > session.scoreB ? 'a' : 'b',
                  'forfeit',
                )
              }
            >
              Record as forfeit
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                void completeRankedSet(
                  session.id,
                  session.scoreA > session.scoreB ? 'a' : 'b',
                  'no-contest',
                )
              }
            >
              No contest (no rating change)
            </Button>
          </div>
          <p className="font-ui text-xs text-paper/45">
            Elo is only revealed after the result is committed.
          </p>
        </div>
      ) : null}
    </div>
  );
}

function SelectionCard({
  session,
  side,
  gameIndex,
  banned,
  assistsEnabled,
  label,
  color,
  revealed,
}: {
  session: Session;
  side: 'a' | 'b';
  gameIndex: number;
  banned: string[];
  assistsEnabled: boolean;
  label: string;
  color: string;
  revealed: boolean;
}) {
  const fighters = useFighterMap();
  const { enabled } = useMotion();
  const selections = session.ranked?.selections ?? [];
  const sel = selections.find((s) => s.gameIndex === gameIndex);
  const mine = sel?.[side] ?? { mainId: null, assistId: null, locked: false };
  const [picking, setPicking] = React.useState<'main' | 'assist' | null>(null);

  const canChange = rankedCanChange(session, gameIndex, side);
  const locked = mine.locked;
  // Before both sides lock, game 1 is a blind pick: you never see the other
  // side's choice, only that they are ready.
  const hidden = gameIndex === 0 && !revealed;

  const main = mine.mainId ? fighters[mine.mainId] : undefined;
  const assist = mine.assistId ? fighters[mine.assistId] : undefined;

  const set = (patch: { mainId?: string | null; assistId?: string | null; locked?: boolean }) =>
    void setRankedSelection(
      session.id,
      gameIndex,
      side,
      patch.mainId !== undefined ? patch.mainId : mine.mainId,
      patch.assistId !== undefined ? patch.assistId : mine.assistId,
      patch.locked !== undefined ? patch.locked : mine.locked,
    );

  return (
    <div className="border-2 border-ink bg-ink-soft">
      <div
        className="flex items-center justify-between px-2.5 py-1.5"
        style={{ background: color, color: readableOn(color) }}
      >
        <span className="font-display text-sm uppercase">{label}</span>
        <span className="font-ui text-[0.6rem] font-bold uppercase tracking-shout">
          {locked ? 'Locked' : canChange ? 'Choosing' : 'Held from last game'}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2 p-2.5">
        <SlotButton
          title="Main"
          fighter={main}
          hidden={hidden && locked}
          disabled={locked}
          onClick={() => setPicking('main')}
          highlight={color}
        />
        {assistsEnabled ? (
          <SlotButton
            title="Assist"
            fighter={assist}
            hidden={hidden && locked}
            disabled={locked}
            onClick={() => setPicking('assist')}
            highlight={color}
          />
        ) : (
          <div className="grid place-items-center border-2 border-dashed border-paper/15 p-2 text-center font-ui text-[0.66rem] text-paper/35">
            Assists are off for Ranked
          </div>
        )}
      </div>

      <div className="flex gap-2 px-2.5 pb-2.5">
        {!locked ? (
          <Button
            size="sm"
            variant="accent"
            className="flex-1"
            disabled={!mine.mainId}
            onClick={() => {
              play('lock');
              set({ locked: true });
            }}
          >
            Lock in
          </Button>
        ) : canChange ? (
          <Button size="sm" variant="ghost" className="flex-1" onClick={() => set({ locked: false })}>
            Change
          </Button>
        ) : (
          <p className="flex-1 self-center font-ui text-[0.66rem] text-paper/40">
            You won the last game — your picks stay locked.
          </p>
        )}
      </div>

      {picking ? (
        <div className="border-t-2 border-ink/60 p-2.5">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-ui text-[0.62rem] uppercase tracking-mega text-paper/50">
              Choose {picking}
            </span>
            <button
              type="button"
              onClick={() => setPicking(null)}
              className="font-display text-[0.66rem] uppercase text-paper/45 hover:text-paper"
            >
              Close
            </button>
          </div>
          <FighterPicker
            compact
            maxHeight="18rem"
            bannedIds={banned}
            selectedIds={[mine.mainId, mine.assistId].filter(Boolean) as string[]}
            onPick={(f) => {
              play('select');
              set(picking === 'main' ? { mainId: f.id } : { assistId: f.id });
              setPicking(null);
            }}
          />
        </div>
      ) : null}

      {revealed && enabled ? <InkBurst seed={`${side}-${gameIndex}`} color={color} count={8} /> : null}
    </div>
  );
}

function SlotButton({
  title,
  fighter,
  hidden,
  disabled,
  onClick,
  highlight,
}: {
  title: string;
  fighter?: Fighter;
  hidden: boolean;
  disabled: boolean;
  onClick: () => void;
  highlight: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'relative block border-2 border-ink text-left',
        disabled && 'cursor-default',
      )}
      aria-label={fighter ? `${title}: ${fighter.name}` : `Choose ${title}`}
    >
      <span
        className="block px-1.5 py-0.5 font-display text-[0.55rem] uppercase tracking-mega"
        style={{ background: highlight, color: readableOn(highlight) }}
      >
        {title}
      </span>
      <span className="relative block aspect-[3/4]">
        {hidden ? (
          <span className="grid h-full place-items-center bg-ink font-jp text-3xl text-paper/20">
            ？
          </span>
        ) : fighter ? (
          <FighterCard fighter={fighter} size="xs" idle={false} showSource={false} />
        ) : (
          <span className="grid h-full place-items-center bg-ink-panel font-ui text-[0.62rem] uppercase text-paper/35">
            Tap to choose
          </span>
        )}
      </span>
    </button>
  );
}
