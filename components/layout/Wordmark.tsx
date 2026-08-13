'use client';

import { motion } from 'framer-motion';
import { cn } from '@/lib/cn';
import { useMotion } from '@/lib/hooks';

/**
 * Original ASBR ULTIMATE wordmark. Built entirely from type and clipped shapes
 * — no game logo, no publisher mark, nothing borrowed.
 */
export function Wordmark({ size = 'md', className }: { size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const { enabled } = useMotion();
  return (
    <span className={cn('relative inline-flex select-none items-center gap-1.5', className)}>
      <span
        aria-hidden
        className="relative inline-grid place-items-center"
        style={{
          width: size === 'lg' ? 44 : size === 'md' ? 32 : 26,
          height: size === 'lg' ? 44 : size === 'md' ? 32 : 26,
          background: 'var(--accent)',
          clipPath: 'polygon(0 0, 100% 0, 78% 100%, 0 100%)',
        }}
      >
        <motion.span
          className="font-display leading-none text-ink"
          style={{ fontSize: size === 'lg' ? 26 : size === 'md' ? 19 : 15 }}
          animate={enabled ? { rotate: [-2, 2, -2] } : undefined}
          transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
        >
          A
        </motion.span>
      </span>
      <span className="flex flex-col leading-none">
        <span
          className={cn(
            'font-display uppercase leading-[0.82] text-paper chromatic',
            size === 'lg' ? 'text-3xl' : size === 'md' ? 'text-xl' : 'text-base',
          )}
        >
          ASBR
        </span>
        <span
          className={cn(
            'font-display uppercase leading-none tracking-mega',
            size === 'lg' ? 'text-base' : size === 'md' ? 'text-[0.68rem]' : 'text-[0.56rem]',
          )}
          style={{ color: 'var(--accent)' }}
        >
          Ultimate
        </span>
      </span>
    </span>
  );
}
