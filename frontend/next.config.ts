import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // @seep/shared ships TypeScript source.
  transpilePackages: ['@seep/shared'],
};

export default nextConfig;
