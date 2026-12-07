import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // E2E runs a second dev server next to the normal one; each needs its own build dir.
  distDir: process.env.NEXT_DIST_DIR ?? '.next',
  // @seep/shared ships TypeScript source.
  transpilePackages: ['@seep/shared'],
};

export default nextConfig;
