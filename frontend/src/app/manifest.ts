import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Seep — the card game',
    short_name: 'Seep',
    description: 'Play the North Indian card game Seep live with friends. Virtual chips only.',
    start_url: '/lobby',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: '#0A0A0A',
    theme_color: '#0B3D2E',
    categories: ['games', 'entertainment'],
    icons: [
      { src: '/pwa-icon/192', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/pwa-icon/512', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/pwa-icon/maskable-512', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
