'use client';

import * as React from 'react';
import { COMEBACK_DEFAULTS, cloneComebackConfig } from '@/domain/randomizer/config';
import { PROTECTED_TIERS, TIERS, TIER_ORDER } from '@/domain/tiers';
import type { AlgorithmId, ComebackConfig, ScoringMode } from '@/domain/types';
import { cn, pct } from '@/lib/cn';
import { useCanonical, useConnection } from '@/lib/hooks';
import { updateSettings } from '@/lib/actions';
import { usePrefs } from '@/lib/store';
import { unlockAudio } from '@/lib/audio';
import { SUPABASE_URL } from '@/lib/supabase/credentials';
import { Halftone } from '@/components/ui/decor';
import {
  Button,
  Field,
  Panel,
  PanelHeader,
  Segmented,
  Slider,
  Toggle,
} from '@/components/ui/primitives';

export default function SettingsPage() {
  const state = useCanonical();
  const prefs = usePrefs();
  const { status, errorMessage } = useConnection();
  const s = state.settings;

  return (
    <div className="space-y-4">
      <header className="relative overflow-hidden border-2 border-ink bg-ink-panel px-4 py-4 cut-slant-r">
        <Halftone color="var(--accent)" opacity={0.08} />
        <span aria-hidden className="decor absolute -right-3 -top-7 font-jp text-[6rem] font-black leading-none text-paper/[0.06]">
          設
        </span>
        <p className="relative font-ui text-[0.62rem] uppercase tracking-mega text-paper/45">
          Shared settings apply everywhere · device settings stay on this screen
        </p>
        <h1 className="relative text-3xl sm:text-4xl">Settings</h1>
      </header>

      <div className="grid gap-3 lg:grid-cols-2">
        <Panel>
          <PanelHeader kicker="Shared" title="Defaults for new sessions" />
          <div className="space-y-3 p-3 sm:p-4">
            <Field label="Fighters per player">
              <Segmented
                size="sm"
                value={String(s.defaultTeamSize)}
                onChange={(v) => void updateSettings({ defaultTeamSize: Number(v) })}
                options={[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: String(n) }))}
              />
            </Field>
            <Field label="Algorithm">
              <Segmented
                size="sm"
                value={s.defaultAlgorithm}
                onChange={(v) => void updateSettings({ defaultAlgorithm: v as AlgorithmId })}
                options={[
                  { value: 'balanced', label: 'Balanced' },
                  { value: 'chaos', label: 'Chaos' },
                  { value: 'comeback', label: 'Comeback' },
                ]}
              />
            </Field>
            <Field label="Scoring">
              <Segmented
                size="sm"
                value={s.defaultScoring}
                onChange={(v) => void updateSettings({ defaultScoring: v as ScoringMode })}
                options={[
                  { value: 'total-points', label: 'Total Points' },
                  { value: 'knockout', label: 'Knockout' },
                ]}
              />
            </Field>
            <Toggle
              checked={s.rankedAssistsEnabled}
              onChange={(v) => void updateSettings({ rankedAssistsEnabled: v })}
              label="Assists in Community Ranked"
              hint="Off hides the Assist slot entirely."
            />
            <Field label="Rivalry minimum" hint="Completed meetings before a pairing counts as a rivalry.">
              <Segmented
                size="sm"
                value={String(s.rivalryMinimum)}
                onChange={(v) => void updateSettings({ rivalryMinimum: Number(v) })}
                options={[3, 5, 8, 10].map((n) => ({ value: String(n), label: String(n) }))}
              />
            </Field>
          </div>
        </Panel>

        <Panel>
          <PanelHeader kicker="This device only" title="Presentation" />
          <div className="space-y-3 p-3 sm:p-4">
            <Field label="Preset" hint="Quick keeps the layout but removes forced pauses.">
              <Segmented
                size="sm"
                value={prefs.presentation}
                onChange={(v) => prefs.set('presentation', v)}
                options={[
                  { value: 'quick', label: 'Quick' },
                  { value: 'showtime', label: 'Showtime' },
                ]}
              />
            </Field>
            <Toggle checked={!prefs.muted} onChange={(v) => { prefs.set('muted', !v); if (v) void unlockAudio(); }} label="Sound" />
            <Slider label="Master volume" value={prefs.masterVolume} onChange={(v) => prefs.set('masterVolume', v)} format={(v) => `${Math.round(v * 100)}%`} />
            <Slider label="Effects" value={prefs.effectsVolume} onChange={(v) => prefs.set('effectsVolume', v)} format={(v) => `${Math.round(v * 100)}%`} />
            <Slider label="Ambience" value={prefs.ambienceVolume} onChange={(v) => prefs.set('ambienceVolume', v)} format={(v) => `${Math.round(v * 100)}%`} />
            <Slider label="Motion intensity" min={0} max={1.5} step={0.1} value={prefs.motionIntensity} onChange={(v) => prefs.set('motionIntensity', v)} format={(v) => `${Math.round(v * 100)}%`} />
            <Toggle checked={prefs.reducedMotion} onChange={(v) => prefs.set('reducedMotion', v)} label="Reduced motion" hint="Overrides Showtime and all animation." />
            <Toggle checked={prefs.screenShake} onChange={(v) => prefs.set('screenShake', v)} label="Screen shake" />
            <Toggle checked={prefs.highContrast} onChange={(v) => prefs.set('highContrast', v)} label="High contrast" />
            <Toggle checked={prefs.tvMode} onChange={(v) => prefs.set('tvMode', v)} label="TV / stream mode" />
            <Button variant="ghost" onClick={() => prefs.reset()}>
              Reset this device
            </Button>
          </div>
        </Panel>
      </div>

      <ComebackSettings config={s.comeback} />

      <Panel>
        <PanelHeader kicker="Connection" title="Shared board" />
        <div className="space-y-2 p-3 font-ui text-sm sm:p-4">
          <Row label="Status">
            <span
              className={cn(
                'font-display text-[0.72rem] uppercase',
                status === 'LIVE' ? 'text-emerald' : status === 'OFFLINE' || status === 'ERROR' ? 'text-blood' : 'text-gold',
              )}
            >
              {status}
            </span>
          </Row>
          <Row label="Room">
            <code className="text-paper/70">main</code>
          </Row>
          <Row label="Supabase project">
            <code className="break-all text-[0.72rem] text-paper/50">{SUPABASE_URL}</code>
          </Row>
          {errorMessage ? <p className="text-blood">{errorMessage}</p> : null}
          <p className="pt-1 text-[0.7rem] leading-relaxed text-paper/40">
            There is no login by design. Everyone with the link shares one board and has equal
            control — this is a private friend-group tool, not a public service. The browser key it
            uses is meant to be public.
          </p>
        </div>
      </Panel>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-2">
      <span className="text-paper/45">{label}</span>
      <span>{children}</span>
    </div>
  );
}

/**
 * Every Comeback number is editable here — the point of rebuilding the old pity
 * system was that nobody could see or tune it.
 */
function ComebackSettings({ config }: { config: ComebackConfig }) {
  const [open, setOpen] = React.useState(false);
  const [draft, setDraft] = React.useState<ComebackConfig>(() => cloneComebackConfig(config));

  React.useEffect(() => setDraft(cloneComebackConfig(config)), [config]);

  const total = TIER_ORDER.reduce((sum, t) => sum + (draft.baseTierProbability[t] ?? 0), 0);
  const dirty = JSON.stringify(draft) !== JSON.stringify(config);

  const setTierProb = (tier: number, value: number) =>
    setDraft((d) => ({ ...d, baseTierProbability: { ...d.baseTierProbability, [tier]: value } }));

  return (
    <Panel>
      <PanelHeader
        kicker="Shared · advanced"
        title="Comeback randomizer"
        right={
          <div className="flex gap-2">
            {open ? (
              <>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setDraft(cloneComebackConfig(COMEBACK_DEFAULTS))}
                >
                  Restore defaults
                </Button>
                <Button
                  size="sm"
                  variant="accent"
                  disabled={!dirty}
                  onClick={() => void updateSettings({ comeback: draft })}
                >
                  Save
                </Button>
              </>
            ) : null}
            <Button size="sm" variant="ghost" onClick={() => setOpen((o) => !o)}>
              {open ? 'Close' : 'Open'}
            </Button>
          </div>
        }
      />
      {open ? (
        <div className="space-y-4 p-3 sm:p-4">
          <p className="font-ui text-sm text-paper/55">
            Comeback picks a <strong className="text-paper">tier</strong> first, then a fighter
            uniformly inside it. These baselines come straight from the old tracker’s weights, which
            worked out to these whole-tier odds — but unlike the old system they now stay put when a
            fighter is reclassified or filtered out.
          </p>

          <div>
            <p className="mb-1.5 font-ui text-[0.62rem] uppercase tracking-mega text-paper/45">
              Baseline tier probabilities — normalized on use ({pct(total, 2)} total)
            </p>
            <div className="space-y-2">
              {TIER_ORDER.map((tier) => (
                <div key={tier} className="flex items-center gap-2">
                  <span
                    className="w-[6rem] shrink-0 font-display text-[0.68rem] uppercase"
                    style={{ color: TIERS[tier].color }}
                  >
                    {TIERS[tier].label}
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={0.6}
                    step={0.00025}
                    value={draft.baseTierProbability[tier] ?? 0}
                    onChange={(e) => setTierProb(tier, Number(e.target.value))}
                    className="h-9 flex-1 accent-[color:var(--accent)]"
                    aria-label={`${TIERS[tier].label} baseline probability`}
                  />
                  <span className="w-16 shrink-0 text-right font-ui text-[0.7rem] tabular-nums text-paper/70">
                    {pct(draft.baseTierProbability[tier] ?? 0, 3)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <p className="mb-1.5 font-ui text-[0.62rem] uppercase tracking-mega text-paper/45">
                Luck boost per meter point
              </p>
              {PROTECTED_TIERS.slice().reverse().map((tier) => (
                <Slider
                  key={tier}
                  label={TIERS[tier].label}
                  min={0}
                  max={0.4}
                  step={0.005}
                  value={draft.luckBoost[tier] ?? 0}
                  onChange={(v) => setDraft((d) => ({ ...d, luckBoost: { ...d.luckBoost, [tier]: v } }))}
                  format={(v) => v.toFixed(3)}
                />
              ))}
            </div>
            <div>
              <p className="mb-1.5 font-ui text-[0.62rem] uppercase tracking-mega text-paper/45">
                Meter gain on a miss
              </p>
              {PROTECTED_TIERS.slice().reverse().map((tier) => (
                <Slider
                  key={tier}
                  label={TIERS[tier].label}
                  min={0}
                  max={8}
                  step={0.1}
                  value={draft.luckGain[tier] ?? 0}
                  onChange={(v) => setDraft((d) => ({ ...d, luckGain: { ...d.luckGain, [tier]: v } }))}
                  format={(v) => v.toFixed(1)}
                />
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Slider
              label="Meter cap"
              min={10}
              max={200}
              step={1}
              value={draft.luckCap}
              onChange={(v) => setDraft((d) => ({ ...d, luckCap: v }))}
              format={(v) => v.toFixed(0)}
            />
            <Slider
              label="Very Strong guarantee threshold"
              min={5}
              max={draft.luckCap}
              step={1}
              value={draft.guaranteeThreshold}
              onChange={(v) => setDraft((d) => ({ ...d, guaranteeThreshold: v }))}
              format={(v) => v.toFixed(0)}
            />
            <Slider
              label="Retained on a hit"
              min={0}
              max={1}
              step={0.01}
              value={draft.hitRetainFraction}
              onChange={(v) => setDraft((d) => ({ ...d, hitRetainFraction: v }))}
              format={(v) => pct(v, 0)}
            />
            <Slider
              label="Loss-streak cap"
              min={0}
              max={10}
              step={1}
              value={draft.lossStreakCap}
              onChange={(v) => setDraft((d) => ({ ...d, lossStreakCap: v }))}
              format={(v) => v.toFixed(0)}
            />
          </div>

          <div>
            <p className="mb-1.5 font-ui text-[0.62rem] uppercase tracking-mega text-paper/45">
              Extra multiplier per consecutive loss
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              {PROTECTED_TIERS.slice().reverse().map((tier) => (
                <Slider
                  key={tier}
                  label={TIERS[tier].label}
                  min={0}
                  max={0.5}
                  step={0.01}
                  value={draft.lossStreakMultiplier[tier] ?? 0}
                  onChange={(v) =>
                    setDraft((d) => ({
                      ...d,
                      lossStreakMultiplier: { ...d.lossStreakMultiplier, [tier]: v },
                    }))
                  }
                  format={(v) => `+${pct(v, 0)}/loss`}
                />
              ))}
            </div>
          </div>

          {dirty ? (
            <p className="border-2 border-gold bg-gold/10 px-3 py-2 font-ui text-xs">
              Unsaved changes. Saving updates every device immediately and affects future draws only —
              past sessions keep the settings they were played with.
            </p>
          ) : null}
        </div>
      ) : null}
    </Panel>
  );
}
