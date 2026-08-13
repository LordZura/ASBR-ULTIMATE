'use client';

import type { Session } from '@/domain/types';
import { BtbBoard } from '@/components/btb/BtbBoard';
import { DraftBoard } from '@/components/draft/DraftBoard';
import { RankedBoard } from '@/components/ranked/RankedBoard';
import { StandardBoard } from './StandardBoard';

/** Route a live session to the board its mode needs. */
export function SessionBoard({ session }: { session: Session }) {
  switch (session.mode) {
    case 'ranked':
      return <RankedBoard session={session} />;
    case 'draft':
      return <DraftBoard session={session} />;
    case 'btb':
      return <BtbBoard session={session} />;
    default:
      return <StandardBoard session={session} />;
  }
}
