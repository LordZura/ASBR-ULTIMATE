// ─────────────────────────────────────────────────────────────────────────────
// Who is allowed to be drawn, and what to say when the answer is "not enough
// people".
//
// Rule from the spec, enforced here rather than in each algorithm: filters are
// NEVER silently relaxed. If a pool cannot satisfy a draw we stop and name the
// filter that starved it.
// ─────────────────────────────────────────────────────────────────────────────

import { FIGHTERS, SOURCE_TITLES } from '@/data/fighters';
import { TIERS } from '@/domain/tiers';
import type {
  Alignment,
  Fighter,
  FighterSource,
  RandomizerFilters,
  SharedSettings,
  TierValue,
} from '@/domain/types';

export type Side = 'a' | 'b';

/** Static roster with the shared per-fighter overrides layered on top. */
export function resolveRoster(settings: SharedSettings): Fighter[] {
  const overrides = settings.fighterOverrides ?? {};
  const disabledOwnership = new Set(settings.disabledOwnership ?? []);
  return FIGHTERS.map((f) => {
    const o = overrides[f.id];
    const enabled =
      (o?.enabled ?? f.enabled) && !disabledOwnership.has(f.ownershipGroup);
    return {
      ...f,
      tierValue: o?.tierValue ?? f.tierValue,
      alignment: o?.alignment ?? f.alignment,
      enabled,
    };
  });
}

export function tierMapOf(roster: Fighter[]): Record<string, TierValue> {
  const out: Record<string, TierValue> = {};
  for (const f of roster) out[f.id] = f.tierValue;
  return out;
}

export type ShortageReason =
  | 'disabled'
  | 'sources'
  | 'tiers'
  | 'ownership'
  | 'alignment'
  | 'excluded'
  | 'bans'
  | 'side-excluded'
  | 'combined';

export type Shortage = {
  reason: ShortageReason;
  message: string;
  available: number;
  required: number;
};

export type EligibilityInput = {
  roster: Fighter[];
  filters: RandomizerFilters;
  /** Fighters removed by a Ranked ban phase — hard-excluded, never relaxed. */
  bans?: string[];
  side?: Side;
  alignment?: Alignment;
  sources?: FighterSource[];
};

/** The fighters a draw may consider, after every active filter. */
export function eligibleFighters(input: EligibilityInput): Fighter[] {
  const { roster, filters, bans = [], side, alignment, sources } = input;
  const excluded = new Set(filters.excluded);
  for (const b of bans) excluded.add(b);
  if (side === 'a') for (const id of filters.excludedA) excluded.add(id);
  if (side === 'b') for (const id of filters.excludedB) excluded.add(id);

  const sourceFilter = sources ?? filters.sources;
  const sourceSet = new Set<FighterSource>(sourceFilter);
  const tierSet = new Set<TierValue>(filters.tiers);
  const ownSet = new Set(filters.ownership);
  const wantAlignment =
    alignment ?? (side === 'a' ? filters.alignmentA : side === 'b' ? filters.alignmentB : undefined);

  return roster.filter((f) => {
    if (!f.enabled) return false;
    if (excluded.has(f.id)) return false;
    if (sourceSet.size > 0 && !sourceSet.has(f.source)) return false;
    if (tierSet.size > 0 && !tierSet.has(f.tierValue)) return false;
    if (ownSet.size > 0 && !ownSet.has(f.ownershipGroup)) return false;
    if (wantAlignment && f.alignment !== wantAlignment) return false;
    return true;
  });
}

function listSources(sources: FighterSource[]): string {
  return sources.map((s) => SOURCE_TITLES[s]).join(', ');
}

function listTiers(tiers: TierValue[]): string {
  return tiers.map((t) => TIERS[t].label).join(', ');
}

/**
 * Work out WHICH filter is responsible for a starved pool by relaxing one at a
 * time and seeing which relaxation would have been enough. The most specific
 * single culprit wins; if no single filter explains it, we say so.
 */
export function diagnoseShortage(
  input: EligibilityInput,
  required: number,
  available: number,
): Shortage {
  const { roster, filters, bans = [] } = input;
  const base = { available, required };

  const countWith = (patch: Partial<RandomizerFilters>, dropBans = false) =>
    eligibleFighters({
      ...input,
      filters: { ...filters, ...patch },
      bans: dropBans ? [] : bans,
    }).length;

  const candidates: { reason: ShortageReason; message: string; count: number }[] = [];

  if (filters.sources.length > 0) {
    candidates.push({
      reason: 'sources',
      message: `Part filter (${listSources(filters.sources)})`,
      count: countWith({ sources: [] }),
    });
  }
  if (filters.tiers.length > 0) {
    candidates.push({
      reason: 'tiers',
      message: `Tier filter (${listTiers(filters.tiers)})`,
      count: countWith({ tiers: [] }),
    });
  }
  if (filters.ownership.length > 0) {
    candidates.push({
      reason: 'ownership',
      message: 'Ownership filter',
      count: countWith({ ownership: [] }),
    });
  }
  if (filters.excluded.length > 0) {
    candidates.push({
      reason: 'excluded',
      message: `${filters.excluded.length} globally excluded fighter${filters.excluded.length === 1 ? '' : 's'}`,
      count: countWith({ excluded: [] }),
    });
  }
  const sideExcluded = input.side === 'a' ? filters.excludedA : input.side === 'b' ? filters.excludedB : [];
  if (sideExcluded.length > 0) {
    candidates.push({
      reason: 'side-excluded',
      message: `${sideExcluded.length} side-specific exclusion${sideExcluded.length === 1 ? '' : 's'}`,
      count: countWith(input.side === 'a' ? { excludedA: [] } : { excludedB: [] }),
    });
  }
  if (bans.length > 0) {
    candidates.push({
      reason: 'bans',
      message: `${bans.length} ban${bans.length === 1 ? '' : 's'}`,
      count: countWith({}, true),
    });
  }

  const disabledCount = roster.filter((f) => !f.enabled).length;
  if (disabledCount > 0) {
    candidates.push({
      reason: 'disabled',
      message: `${disabledCount} fighter${disabledCount === 1 ? '' : 's'} switched off in Roster & Tiers`,
      count: available + disabledCount,
    });
  }

  const culprit = candidates
    .filter((c) => c.count >= required)
    .sort((a, b) => a.count - b.count)[0];

  if (culprit) {
    return {
      ...base,
      reason: culprit.reason,
      message: `Only ${available} fighter${available === 1 ? '' : 's'} available but ${required} needed. The ${culprit.message} is what's blocking this — loosen it to continue.`,
    };
  }

  const named = candidates.map((c) => c.message).join(', ');
  return {
    ...base,
    reason: 'combined',
    message: named
      ? `Only ${available} fighter${available === 1 ? '' : 's'} available but ${required} needed. No single filter explains it — the combination of ${named} is too tight.`
      : `Only ${available} fighter${available === 1 ? '' : 's'} available but ${required} needed.`,
  };
}
