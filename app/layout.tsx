import type { Metadata, Viewport } from 'next';
import { Anton, Barlow, Noto_Sans_JP } from 'next/font/google';
import './globals.css';
import { AppShell } from '@/components/layout/AppShell';

const display = Anton({
  weight: '400',
  subsets: ['latin'],
  variable: '--font-display',
  display: 'swap',
});

const ui = Barlow({
  weight: ['400', '500', '600', '700'],
  subsets: ['latin'],
  variable: '--font-ui',
  display: 'swap',
});

const jp = Noto_Sans_JP({
  weight: ['700', '900'],
  subsets: ['latin'],
  variable: '--font-jp',
  display: 'swap',
  preload: false,
});

export const metadata: Metadata = {
  title: 'ASBR ULTIMATE',
  description:
    'Unofficial friend-group companion for JoJo’s Bizarre Adventure: All-Star Battle R — team battles, Community Ranked, Better Team Battle, and live shared scoring.',
  applicationName: 'ASBR ULTIMATE',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'ASBR ULTIMATE', statusBarStyle: 'black-translucent' },
  icons: { icon: '/icon.svg', apple: '/icon.svg' },
};

export const viewport: Viewport = {
  themeColor: '#0A0908',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${ui.variable} ${jp.variable}`}>
      <body data-mode="standard">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
