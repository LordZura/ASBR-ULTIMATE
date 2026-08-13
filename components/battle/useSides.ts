'use client';

import type { Fighter, Player, Session } from '@/domain/types';
import { useCanonical, useFighterMap } from '@/lib/hooks';

export type Sides = {
  playerA: Player | null;
  playerB: Player | null;
  labelA: string;
  labelB: string;
  colorA: string;
  colorB: string;
  teamA: Fighter[];
  teamB: Fighter[];
  ready: boolean;
};

const FALLBACK_A = '#FFC02E';
const FALLBACK_B = '#8B47D6';

/** Resolve both sides of a two-player session into names, colours and rosters. */
export function useSides(session: Session | null): Sides {
  const state = useCanonical();
  const fighters = useFighterMap();

  const playerA = session?.playerAId ? (state.players[session.playerAId] ?? null) : null;
  const playerB = session?.playerBId ? (state.players[session.playerBId] ?? null) : null;

  const idsA = session?.orderA ?? session?.draw?.teamA ?? [];
  const idsB = session?.orderB ?? session?.draw?.teamB ?? [];

  return {
    playerA,
    playerB,
    labelA: playerA?.name ?? 'Player 1',
    labelB: playerB?.name ?? 'Player 2',
    colorA: playerA?.color ?? FALLBACK_A,
    colorB: playerB?.color ?? FALLBACK_B,
    teamA: idsA.map((id) => fighters[id]).filter(Boolean) as Fighter[],
    teamB: idsB.map((id) => fighters[id]).filter(Boolean) as Fighter[],
    ready: !!playerA && !!playerB,
  };
}
