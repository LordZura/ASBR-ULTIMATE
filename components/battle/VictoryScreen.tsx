'use client';

import * as React from 'react';
import { motion } from 'framer-motion';
import type { Fighter, Player } from '@/domain/types';
import { cn, readableOn } from '@/lib/cn';
import { useMotion } from '@/lib/hooks';
import { play } from '@/lib/audio';
import { FighterPortrait } from '@/components/fighters/FighterPortrait';
import { ImpactRays, InkBurst, PaperFragments, StarField, GlyphSwarm } from '@/components/ui/decor';
import { Button, ScoreNumber } from '@/components/ui/primitives';

/**
 * The winner sequence: the loser drains to monochrome ink, the winner comes
 * forward, the score counts up, then it settles into a practical result screen
 * with the actions you actually want next. Skippable at any point, and skipping
 * changes nothing shared — it only affects this screen.
 */
export function VictoryScreen({
  winnerLabel,
  loserLabel,
  winnerColor,
  loserColor,
  winnerTeam,
  loserTeam,
  scoreWinner,
  scoreLoser,
  winnerPlayer,
  seed,
  eloDelta,
  onRematch,
  onNewBattle,
  onReopen,
  headline,
}: {
  winnerLabel: string;
  loserLabel: string;
  winnerColor: string;
  loserColor: string;
  winnerTeam: Fighter[];
  loserTeam: Fighter[];
  scoreWinner: number;
  scoreLoser: number;
  winnerPlayer?: Player | null;
  seed: string;
  eloDelta?: { before: number; after: number } | null;
  onRematch?: () => void;
  onNewBattle?: () => void;
  onReopen?: () => void;
  headline?: string;
}) {
  const { enabled, showtime, shake } = useMotion();
  const [settled, setSettled] = React.useState(!showtime);
  const [shown, setShown] = React.useState(showtime ? 0 : scoreWinner);

  React.useEffect(() => {
    if (!showtime) {
      setShown(scoreWinner);
      setSettled(true);
      return;
    }
    play('victory');
    let n = 0;
    const id = window.setInterval(() => {
      n += 1;
      setShown(n);
      play('stamp');
      if (n >= scoreWinner) window.clearInterval(id);
    }, 260);
    const settle = window.setTimeout(() => setSettled(true), 2400);
    return () => {
      window.clearInterval(id);
      window.clearTimeout(settle);
    };
  }, [showtime, scoreWinner]);

  return (
    <div
      className={cn(
        'relative overflow-hidden border-2 border-ink bg-ink cut-both',
        shake && showtime && !settled && 'shake',
      )}
    >
      <div
        aria-hidden
        className="decor absolute inset-0"
        style={{
          background: `radial-gradient(120% 90% at 50% 20%, ${winnerColor}3A 0%, transparent 62%)`,
        }}
      />
      <ImpactRays color={winnerColor} opacity={showtime ? 0.3 : 0.14} spin={showtime && !settled} />
      <GlyphSwarm seed={`${seed}|win`} count={5} />
      {showtime && !settled ? (
        <>
          <PaperFragments seed={`${seed}|frag`} count={22} />
          <StarField seed={`${seed}|stars`} color={winnerColor} count={30} />
          <InkBurst seed={`${seed}|burst`} color={winnerColor} count={20} />
        </>
      ) : null}

      <div className="relative p-4 sm:p-6">
        <p className="text-center font-display text-xs uppercase tracking-mega text-paper/45">
          {headline ?? 'Winner'}
        </p>

        <motion.h2
          className="mt-1 text-center font-display leading-[0.86] stroke-ink"
          style={{ color: winnerColor, fontSize: 'clamp(2.4rem, 9vw, 6rem)' }}
          initial={enabled ? { scale: 2.2, opacity: 0, rotate: -8 } : false}
          animate={{ scale: 1, opacity: 1, rotate: -2 }}
          transition={{ type: 'spring', stiffness: 260, damping: 18 }}
        >
          {winnerLabel}
        </motion.h2>

        <div className="mt-3 flex items-center justify-center gap-4">
          <ScoreNumber value={shown} size="xl" color={winnerColor} />
          <span className="font-display text-3xl text-paper/25">–</span>
          <ScoreNumber value={scoreLoser} size="lg" color="#5A544C" />
        </div>

        {eloDelta ? (
          <EloReveal before={eloDelta.before} after={eloDelta.after} color={winnerColor} />
        ) : null}

        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <TeamStrip label={winnerLabel} color={winnerColor} team={winnerTeam} winner />
          <TeamStrip label={loserLabel} color={loserColor} team={loserTeam} />
        </div>

        {winnerPlayer ? (
          <p className="mt-3 text-center font-ui text-sm text-paper/55">
            Recorded for {winnerPlayer.name}.
          </p>
        ) : null}

        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {onRematch ? (
            <Button variant="accent" onClick={onRematch}>
              Rematch
            </Button>
          ) : null}
          {onNewBattle ? (
            <Button variant="solid" onClick={onNewBattle}>
              New random battle
            </Button>
          ) : null}
          {onReopen ? (
            <Button variant="ghost" onClick={onReopen}>
              Reopen &amp; correct
            </Button>
          ) : null}
          {showtime && !settled ? (
            <Button variant="ghost" onClick={() => setSettled(true)}>
              Skip
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function TeamStrip({
  label,
  color,
  team,
  winner,
}: {
  label: string;
  color: string;
  team: Fighter[];
  winner?: boolean;
}) {
  return (
    <div className={cn('border-2 border-ink bg-ink-panel', !winner && 'opacity-70')}>
      <div
        className="px-2.5 py-1 font-display text-sm uppercase"
        style={{ background: color, color: readableOn(color) }}
      >
        {label}
        {winner ? ' — winner' : ''}
      </div>
      <div className="grid grid-cols-3 gap-1 p-1.5">
        {team.map((f) => (
          <div
            key={f.id}
            className={cn(
              'relative aspect-[3/4] overflow-hidden border-2 border-ink',
              // The losing side drains into monochrome ink — a manga device,
              // not a value judgement.
              !winner && 'saturate-0 contrast-125',
            )}
          >
            <FighterPortrait fighter={f} showFallbackText={false} />
            <span className="absolute inset-x-0 bottom-0 bg-ink/85 px-1 py-0.5 font-display text-[0.5rem] uppercase leading-tight text-paper">
              {f.name}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Elo is only ever shown AFTER the result is committed. */
function EloReveal({ before, after, color }: { before: number; after: number; color: string }) {
  const delta = after - before;
  const { showtime } = useMotion();
  return (
    <motion.div
      className="mt-4 flex flex-wrap items-center justify-center gap-2 font-display uppercase"
      initial={showtime ? { opacity: 0, y: 12 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: showtime ? 1.1 : 0 }}
    >
      <span className="border-2 border-ink bg-ink-soft px-2.5 py-1 text-sm text-paper/55">
        {before}
      </span>
      <span className="text-paper/35">→</span>
      <span
        className="border-2 border-ink px-2.5 py-1 text-sm"
        style={{ background: delta >= 0 ? color : '#5A544C', color: readableOn(delta >= 0 ? color : '#5A544C') }}
      >
        {delta >= 0 ? `+${delta}` : delta}
      </span>
      <span className="text-paper/35">→</span>
      <span className="border-2 border-ink bg-paper px-2.5 py-1 text-sm text-ink">{after}</span>
      <span className="w-full text-center font-ui text-[0.62rem] normal-case tracking-normal text-paper/40">
        Community Ranked rating — this app’s private ladder, not ASBR’s online rank.
      </span>
    </motion.div>
  );
}
