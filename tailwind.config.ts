import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './app/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    './lib/**/*.{ts,tsx}',
    './domain/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        // Structural: deep printing black and warm paper stock.
        ink: {
          DEFAULT: '#0A0908',
          soft: '#141210',
          panel: '#1A1714',
          line: '#2A2521',
        },
        paper: {
          DEFAULT: '#F4EFE2',
          dim: '#E3DACA',
          deep: '#CFC3AC',
        },
        // Saturated accents. Modes, Parts, players and fighters drive which of
        // these are on screen at any moment.
        electric: '#EEFF41',
        violet: '#8B47D6',
        magenta: '#FF3DA5',
        blood: '#C8102E',
        gold: '#FFC02E',
        imperial: '#5B2A86',
        emerald: '#17A67A',
        azure: '#2F6FB5',
      },
      fontFamily: {
        display: ['var(--font-display)', 'Impact', 'sans-serif'],
        ui: ['var(--font-ui)', 'system-ui', 'sans-serif'],
        jp: ['var(--font-jp)', 'sans-serif'],
      },
      letterSpacing: {
        shout: '0.06em',
        mega: '0.18em',
      },
      boxShadow: {
        ink: '0 0 0 3px #0A0908',
        cut: '10px 10px 0 0 #0A0908',
        'cut-sm': '5px 5px 0 0 #0A0908',
        glow: '0 0 40px -8px currentColor',
      },
      keyframes: {
        'halftone-drift': {
          '0%': { backgroundPosition: '0 0, 0 0' },
          '100%': { backgroundPosition: '120px 90px, -80px 60px' },
        },
        'ink-wisp': {
          '0%, 100%': { transform: 'translate3d(0,0,0) rotate(0deg)', opacity: '0.16' },
          '50%': { transform: 'translate3d(2%, -3%, 0) rotate(3deg)', opacity: '0.28' },
        },
        breathe: {
          '0%, 100%': { transform: 'scale(1) translateY(0)' },
          '50%': { transform: 'scale(1.012) translateY(-0.4%)' },
        },
        'stamp-in': {
          '0%': { transform: 'scale(2.6) rotate(-14deg)', opacity: '0' },
          '60%': { transform: 'scale(0.94) rotate(-3deg)', opacity: '1' },
          '100%': { transform: 'scale(1) rotate(-3deg)', opacity: '1' },
        },
        'slash-wipe': {
          '0%': { transform: 'translateX(-120%) skewX(-18deg)' },
          '100%': { transform: 'translateX(220%) skewX(-18deg)' },
        },
        'marquee-x': {
          '0%': { transform: 'translateX(0)' },
          '100%': { transform: 'translateX(-50%)' },
        },
        'pulse-ring': {
          '0%': { transform: 'scale(0.85)', opacity: '0.9' },
          '100%': { transform: 'scale(1.6)', opacity: '0' },
        },
      },
      animation: {
        'halftone-drift': 'halftone-drift 40s linear infinite',
        'ink-wisp': 'ink-wisp 14s ease-in-out infinite',
        breathe: 'breathe 5.5s ease-in-out infinite',
        'stamp-in': 'stamp-in 380ms cubic-bezier(0.2, 1.4, 0.4, 1) both',
        'slash-wipe': 'slash-wipe 700ms cubic-bezier(0.7, 0, 0.2, 1) both',
        'marquee-x': 'marquee-x 26s linear infinite',
        'pulse-ring': 'pulse-ring 1.6s ease-out infinite',
      },
    },
  },
  plugins: [],
};

export default config;
