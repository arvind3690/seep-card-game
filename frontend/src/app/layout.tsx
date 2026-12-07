import type { Metadata, Viewport } from 'next';
import { Cinzel, Inter } from 'next/font/google';
import type { ReactNode } from 'react';
import { AppRuntime } from '@/components/app-runtime';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });
const cinzel = Cinzel({ subsets: ['latin'], variable: '--font-cinzel', display: 'swap' });

export const metadata: Metadata = {
  title: 'Seep',
  description: 'Play Seep with friends in real time. Virtual chips only.',
  applicationName: 'Seep',
  appleWebApp: { capable: true, title: 'Seep', statusBarStyle: 'black-translucent' },
};

export const viewport: Viewport = {
  themeColor: '#0B3D2E',
  colorScheme: 'dark',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${cinzel.variable}`}>
      <body className="min-h-dvh font-sans antialiased">
        <a
          href="#main"
          className="sr-only z-[100] rounded bg-gold px-3 py-2 text-black focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
        >
          Skip to content
        </a>
        {children}
        <AppRuntime />
      </body>
    </html>
  );
}
