import path from 'node:path';
import type { NextConfig } from 'next';

/** Security headers for every page. (A nonce-based CSP for scripts is out of scope; framing is blocked here.) */
const securityHeaders = [
  { key: 'X-Frame-Options', value: 'DENY' },
  {
    key: 'Content-Security-Policy',
    value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
  },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Docker: a self-contained server bundle. Tracing starts at the repo root so @seep/shared is included.
  output: 'standalone',
  outputFileTracingRoot: path.join(import.meta.dirname, '..'),
  // E2E runs a second dev server next to the normal one; each needs its own build dir.
  distDir: process.env.NEXT_DIST_DIR ?? '.next',
  // @seep/shared ships TypeScript source.
  transpilePackages: ['@seep/shared'],
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      // The service worker must never be cached stale, and may control the whole site.
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
    ];
  },
};

export default nextConfig;
