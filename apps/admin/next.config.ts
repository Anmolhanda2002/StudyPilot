import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@asp/shared'],
  reactStrictMode: true,
  poweredByHeader: false,
};

export default nextConfig;
