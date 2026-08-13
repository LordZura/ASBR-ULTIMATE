'use client';

import * as React from 'react';
import { cn } from '@/lib/cn';
import { play } from '@/lib/audio';

// ── Panel ───────────────────────────────────────────────────────────────────

type PanelProps = React.HTMLAttributes<HTMLDivElement> & {
  cut?: 'tl' | 'tr' | 'br' | 'both' | 'blade' | 'torn' | 'none';
  tone?: 'panel' | 'paper' | 'ink' | 'accent';
  as?: 'div' | 'section' | 'article' | 'aside';
};

const CUTS: Record<NonNullable<PanelProps['cut']>, string> = {
  tl: 'cut-tl',
  tr: 'cut-tr',
  br: 'cut-br',
  both: 'cut-both',
  blade: 'cut-blade',
  torn: 'cut-torn',
  none: '',
};

/** The base manga panel. Everything on screen sits inside one of these. */
export function Panel({
  cut = 'both',
  tone = 'panel',
  as: Tag = 'div',
  className,
  children,
  ...rest
}: PanelProps) {
  return (
    <Tag
      className={cn(
        'panel relative',
        CUTS[cut],
        tone === 'paper' && 'bg-paper text-ink',
        tone === 'ink' && 'bg-ink text-paper',
        tone === 'accent' && 'text-ink',
        className,
      )}
      style={tone === 'accent' ? { background: 'var(--accent)' } : undefined}
      {...rest}
    >
      {children}
    </Tag>
  );
}

// ── Section heading ─────────────────────────────────────────────────────────

export function PanelHeader({
  title,
  kicker,
  right,
  className,
}: {
  title: React.ReactNode;
  kicker?: React.ReactNode;
  right?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex items-end justify-between gap-3 border-b-2 border-ink/70 bg-ink/40 px-4 py-2.5',
        className,
      )}
    >
      <div className="min-w-0">
        {kicker ? (
          <div className="font-ui text-[0.62rem] font-bold uppercase tracking-mega text-paper/45">
            {kicker}
          </div>
        ) : null}
        <h2 className="truncate text-lg leading-none sm:text-xl">{title}</h2>
      </div>
      {right ? <div className="shrink-0">{right}</div> : null}
    </div>
  );
}

// ── Button ──────────────────────────────────────────────────────────────────

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'solid' | 'accent' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'hero';
  sfx?: Parameters<typeof play>[0] | null;
};

export function Button({
  variant = 'solid',
  size = 'md',
  sfx = 'click',
  className,
  onClick,
  ...rest
}: ButtonProps) {
  return (
    <button
      type="button"
      className={cn(
        'btn',
        variant === 'accent' && 'btn-accent',
        variant === 'ghost' && 'btn-ghost',
        variant === 'danger' && 'btn-danger',
        size === 'sm' && 'min-h-[38px] px-3 py-1.5 text-[0.78rem]',
        size === 'hero' && 'btn-hero',
        className,
      )}
      onClick={(e) => {
        if (sfx) play(sfx);
        onClick?.(e);
      }}
      {...rest}
    />
  );
}

// ── Stamp / tag ─────────────────────────────────────────────────────────────

export function Stamp({
  children,
  color,
  className,
  rotate = -3,
}: {
  children: React.ReactNode;
  color?: string;
  className?: string;
  rotate?: number;
}) {
  return (
    <span
      className={cn('stamp text-[0.65rem] leading-tight', className)}
      style={{ color: color ?? 'var(--accent)', transform: `rotate(${rotate}deg)` }}
    >
      {children}
    </span>
  );
}

export function Tag({
  children,
  color,
  className,
  title,
}: {
  children: React.ReactNode;
  color?: string;
  className?: string;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={cn(
        'inline-flex items-center gap-1 border px-1.5 py-0.5 font-ui text-[0.6rem] font-bold uppercase tracking-shout',
        className,
      )}
      style={{ borderColor: color ?? 'rgba(244,239,226,.35)', color: color ?? 'inherit' }}
    >
      {children}
    </span>
  );
}

// ── Form controls ───────────────────────────────────────────────────────────

export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: React.ReactNode;
  hint?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={cn('block', className)}>
      <span className="mb-1 block font-ui text-[0.66rem] font-bold uppercase tracking-mega text-paper/55">
        {label}
      </span>
      {children}
      {hint ? <span className="mt-1 block font-ui text-xs text-paper/45">{hint}</span> : null}
    </label>
  );
}

export const TextInput = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(function TextInput({ className, ...rest }, ref) {
  return (
    <input
      ref={ref}
      className={cn(
        'w-full border-2 border-ink bg-ink-soft px-3 py-2.5 font-ui text-base text-paper',
        'placeholder:text-paper/30 focus:border-[color:var(--accent)] focus:outline-none',
        'min-h-[44px]',
        className,
      )}
      {...rest}
    />
  );
});

export function Select({
  className,
  children,
  ...rest
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        'w-full min-h-[44px] appearance-none border-2 border-ink bg-ink-soft px-3 py-2.5',
        'font-ui text-base text-paper focus:border-[color:var(--accent)] focus:outline-none',
        className,
      )}
      {...rest}
    >
      {children}
    </select>
  );
}

/**
 * Switch with a redundant ON/OFF label — colour alone never carries the state.
 */
export function Toggle({
  checked,
  onChange,
  label,
  hint,
  disabled,
  className,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: React.ReactNode;
  hint?: React.ReactNode;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => {
        play('tick');
        onChange(!checked);
      }}
      className={cn(
        'flex w-full items-center justify-between gap-3 border-2 border-ink bg-ink-soft px-3 py-2.5 text-left',
        'min-h-[48px] transition-colors hover:border-[color:var(--accent)]',
        disabled && 'cursor-not-allowed opacity-45',
        className,
      )}
    >
      <span className="min-w-0">
        <span className="block font-ui text-sm font-semibold text-paper">{label}</span>
        {hint ? <span className="block font-ui text-xs text-paper/45">{hint}</span> : null}
      </span>
      <span
        className={cn(
          'shrink-0 border-2 px-2 py-0.5 font-display text-[0.7rem] tracking-shout',
          checked ? 'border-transparent text-ink' : 'border-paper/30 text-paper/50',
        )}
        style={checked ? { background: 'var(--accent)' } : undefined}
      >
        {checked ? 'ON' : 'OFF'}
      </span>
    </button>
  );
}

export function Slider({
  value,
  min = 0,
  max = 1,
  step = 0.05,
  onChange,
  label,
  format,
}: {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (next: number) => void;
  label: React.ReactNode;
  format?: (v: number) => string;
}) {
  return (
    <label className="block">
      <span className="mb-1 flex items-center justify-between font-ui text-[0.66rem] font-bold uppercase tracking-mega text-paper/55">
        <span>{label}</span>
        <span className="text-paper/80">{format ? format(value) : value.toFixed(2)}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-11 w-full cursor-pointer accent-[color:var(--accent)]"
      />
    </label>
  );
}

// ── Segmented control ───────────────────────────────────────────────────────

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  className,
  size = 'md',
}: {
  value: T;
  options: { value: T; label: React.ReactNode; hint?: string; disabled?: boolean }[];
  onChange: (next: T) => void;
  className?: string;
  size?: 'sm' | 'md';
}) {
  return (
    <div
      role="radiogroup"
      className={cn('flex flex-wrap gap-0 border-2 border-ink bg-ink-soft', className)}
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={o.disabled}
            title={o.hint}
            onClick={() => {
              play('tick');
              onChange(o.value);
            }}
            className={cn(
              'flex-1 border-r-2 border-ink px-3 font-display uppercase tracking-shout last:border-r-0',
              size === 'sm' ? 'min-h-[38px] text-[0.72rem]' : 'min-h-[46px] text-sm',
              active ? 'text-ink' : 'text-paper/60 hover:text-paper',
              o.disabled && 'cursor-not-allowed opacity-35',
            )}
            style={active ? { background: 'var(--accent)' } : undefined}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

// ── Empty state ─────────────────────────────────────────────────────────────

export function EmptyState({
  title,
  body,
  action,
  glyph = '？',
}: {
  title: string;
  body?: React.ReactNode;
  action?: React.ReactNode;
  glyph?: string;
}) {
  return (
    <div className="relative flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
      <div
        aria-hidden
        className="decor absolute inset-0 halftone text-paper"
        style={{ opacity: 0.06 }}
      />
      <div
        aria-hidden
        className="font-jp text-6xl font-black leading-none text-paper/10 sm:text-7xl"
      >
        {glyph}
      </div>
      <h3 className="text-xl">{title}</h3>
      {body ? <p className="max-w-sm font-ui text-sm text-paper/55">{body}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

// ── Score numerals ──────────────────────────────────────────────────────────

export function ScoreNumber({
  value,
  color,
  size = 'md',
  className,
}: {
  value: number | string;
  color?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-block font-display leading-none stroke-ink',
        size === 'sm' && 'text-3xl',
        size === 'md' && 'text-5xl',
        size === 'lg' && 'text-7xl',
        size === 'xl' && 'text-[clamp(4rem,14vw,11rem)]',
        className,
      )}
      style={{ color: color ?? 'var(--accent)' }}
    >
      {value}
    </span>
  );
}

// ── Bars ────────────────────────────────────────────────────────────────────

export function MeterBar({
  value,
  max = 1,
  color,
  label,
  className,
}: {
  value: number;
  max?: number;
  color?: string;
  label?: React.ReactNode;
  className?: string;
}) {
  const ratio = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  return (
    <div className={cn('w-full', className)}>
      {label ? (
        <div className="mb-1 flex items-center justify-between font-ui text-[0.66rem] uppercase tracking-shout text-paper/55">
          {label}
        </div>
      ) : null}
      <div
        className="h-2.5 w-full border-2 border-ink bg-ink"
        role="progressbar"
        aria-valuenow={Math.round(ratio * 100)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className="h-full transition-[width] duration-500"
          style={{ width: `${ratio * 100}%`, background: color ?? 'var(--accent)' }}
        />
      </div>
    </div>
  );
}
