'use client';

import * as React from 'react';
import { motion } from 'framer-motion';
import type { Fighter, Session } from '@/domain/types';
import { cn, readableOn } from '@/lib/cn';
import { useFighterMap } from '@/lib/hooks';
import { clearOrder, commitOrder } from '@/lib/actions';
import { FighterPortrait } from '@/components/fighters/FighterPortrait';
import { Button, Panel, PanelHeader } from '@/components/ui/primitives';
import { TierBadge } from '@/components/fighters/TierBadge';

/**
 * Fighter ordering.
 *
 * Used by Knockout (who goes first matters), by Draft Arena after picking, and
 * by Mirror's optional Scrambled Order. Both sides arrange independently and
 * commit; in Mirror the orders stay hidden until both are in, which is the
 * whole point of scrambling.
 */
export function OrderPanel({
  session,
  labels,
  secret = false,
}: {
  session: Session;
  labels: { a: string; b: string; colorA: string; colorB: string };
  secret?: boolean;
}) {
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <SideOrder session={session} side="a" label={labels.a} color={labels.colorA} secret={secret} />
      <SideOrder session={session} side="b" label={labels.b} color={labels.colorB} secret={secret} />
    </div>
  );
}

function SideOrder({
  session,
  side,
  label,
  color,
  secret,
}: {
  session: Session;
  side: 'a' | 'b';
  label: string;
  color: string;
  secret: boolean;
}) {
  const fighters = useFighterMap();
  const committed = side === 'a' ? session.orderCommittedA : session.orderCommittedB;
  const otherCommitted = side === 'a' ? session.orderCommittedB : session.orderCommittedA;
  const source =
    (side === 'a' ? session.orderA : session.orderB) ??
    (side === 'a' ? session.draw?.teamA : session.draw?.teamB) ??
    [];

  const [order, setOrder] = React.useState<string[]>(source);
  React.useEffect(() => setOrder(source), [source.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps

  const move = (index: number, direction: -1 | 1) => {
    const next = order.slice();
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    const a = next[index] as string;
    const b = next[target] as string;
    next[index] = b;
    next[target] = a;
    setOrder(next);
  };

  const hidden = secret && committed && !otherCommitted;

  return (
    <Panel>
      <PanelHeader
        kicker={`Order · ${committed ? 'locked in' : 'arranging'}`}
        title={<span style={{ color }}>{label}</span>}
        right={
          committed ? (
            <Button size="sm" variant="ghost" onClick={() => void clearOrder(session.id, side)}>
              Change
            </Button>
          ) : (
            <Button size="sm" variant="accent" onClick={() => void commitOrder(session.id, side, order)}>
              Lock order
            </Button>
          )
        }
      />
      <div className="space-y-1.5 p-3">
        {hidden ? (
          <p className="py-6 text-center font-ui text-sm text-paper/50">
            Order locked and hidden until {side === 'a' ? labels(session, 'b') : labels(session, 'a')} is
            ready.
          </p>
        ) : (
          order.map((id, i) => {
            const f = fighters[id];
            if (!f) return null;
            return (
              <motion.div
                layout
                key={id}
                className={cn(
                  'flex items-center gap-2 border-2 border-ink bg-ink-soft p-1.5',
                  committed && 'opacity-80',
                )}
              >
                <span
                  className="grid h-8 w-8 shrink-0 place-items-center font-display text-sm"
                  style={{ background: color, color: readableOn(color) }}
                >
                  {i + 1}
                </span>
                <span className="relative h-12 w-9 shrink-0 overflow-hidden border-2 border-ink">
                  <FighterPortrait fighter={f} showFallbackText={false} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-display text-sm uppercase">{f.name}</span>
                  <TierBadge tier={f.tierValue} size="xs" />
                </span>
                {!committed ? (
                  <span className="flex shrink-0 flex-col gap-0.5">
                    <button
                      type="button"
                      onClick={() => move(i, -1)}
                      disabled={i === 0}
                      className="min-h-[22px] border border-paper/25 px-2 font-display text-[0.6rem] text-paper/70 disabled:opacity-25"
                      aria-label={`Move ${f.name} up`}
                    >
                      ▲
                    </button>
                    <button
                      type="button"
                      onClick={() => move(i, 1)}
                      disabled={i === order.length - 1}
                      className="min-h-[22px] border border-paper/25 px-2 font-display text-[0.6rem] text-paper/70 disabled:opacity-25"
                      aria-label={`Move ${f.name} down`}
                    >
                      ▼
                    </button>
                  </span>
                ) : null}
              </motion.div>
            );
          })
        )}
      </div>
    </Panel>
  );
}

function labels(_session: Session, side: 'a' | 'b'): string {
  return side === 'a' ? 'Player 1' : 'Player 2';
}

export type { Fighter };
