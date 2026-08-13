import type { ModeId } from '@/domain/types';

export type ModeMeta = {
  id: ModeId;
  name: string;
  tagline: string;
  blurb: string;
  glyph: string;
  accent: string;
  accent2: string;
  accent3: string;
  /** Shown on the home panel so nobody has to guess what a mode does. */
  bullets: string[];
};

export const MODE_META: Record<ModeId, ModeMeta> = {
  standard: {
    id: 'standard',
    name: 'Team Battle',
    tagline: 'The usual',
    blurb: 'Two players, three fighters each, straight into it. Draw, tap winners, done.',
    glyph: '闘',
    accent: '#EEFF41',
    accent2: '#8B47D6',
    accent3: '#FF3DA5',
    bullets: ['Total Points or Knockout', 'Hold a fighter and reroll the rest', 'Fastest path in the app'],
  },
  btb: {
    id: 'btb',
    name: 'Better Team Battle',
    tagline: 'Squads',
    blurb: 'Real people on real teams — 2v2, 3v3 or 4v4, one best-of-3 fixture per pairing.',
    glyph: '団',
    accent: '#FFC02E',
    accent2: '#2F6FB5',
    accent3: '#FF3DA5',
    bullets: ['Named, coloured human teams', 'Fixture points decide the event', 'Never touches Ranked Elo'],
  },
  ranked: {
    id: 'ranked',
    name: 'Community Ranked',
    tagline: 'For blood',
    blurb: 'Six bans, best-of-5, and the only mode in this app that moves your rating.',
    glyph: '位',
    accent: '#E8B93B',
    accent2: '#5B2A86',
    accent3: '#C8102E',
    bullets: ['A–B–B–A–A–B ban order', 'First to three wins', 'Elo updates once, after the set'],
  },
  'part-war': {
    id: 'part-war',
    name: 'Part War',
    tagline: 'Era vs era',
    blurb: 'One Part against another. Phantom Blood versus Golden Wind, settled properly.',
    glyph: '章',
    accent: '#FF8A3D',
    accent2: '#2F6FB5',
    accent3: '#C8102E',
    bullets: ['Parts drawn uniformly, not by size', 'Part 8 needs a team size of 2', 'Baoh sits this one out'],
  },
  'hero-villain': {
    id: 'hero-villain',
    name: 'Hero vs Villain',
    tagline: 'Take a side',
    blurb: 'Three heroes against three villains. Alignments are editable, because JoJo.',
    glyph: '義',
    accent: '#FFC02E',
    accent2: '#2F6FB5',
    accent3: '#C8102E',
    bullets: ['Neutrals excluded by default', 'Swap sides before you accept', 'Pools never bleed into each other'],
  },
  draft: {
    id: 'draft',
    name: 'Draft Arena',
    tagline: 'Choose well',
    blurb: 'Six fighters face-up on the table. Snake draft. First claim wins.',
    glyph: '選',
    accent: '#17A67A',
    accent2: '#FFC02E',
    accent3: '#8B47D6',
    bullets: ['One shared unbiased pool', 'A–B–B–A–A–B snake order', 'Pool locks on the first pick'],
  },
  mirror: {
    id: 'mirror',
    name: 'Mirror',
    tagline: 'No excuses',
    blurb: 'Both players get the exact same three fighters. Pure skill, allegedly.',
    glyph: '鏡',
    accent: '#E3DACA',
    accent2: '#8B47D6',
    accent3: '#3FC8E4',
    bullets: ['Identical lineups on both sides', 'Optional secret order scramble', 'Comeback is disabled here'],
  },
};

export const MODE_ORDER: ModeId[] = [
  'standard',
  'ranked',
  'btb',
  'draft',
  'part-war',
  'hero-villain',
  'mirror',
];
