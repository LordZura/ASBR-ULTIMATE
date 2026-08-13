import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'ASBR ULTIMATE',
    short_name: 'ASBR',
    description:
      'Unofficial friend-group companion for JoJo’s Bizarre Adventure: All-Star Battle R.',
    start_url: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: '#0A0908',
    theme_color: '#0A0908',
    icons: [
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
    ],
  };
}
