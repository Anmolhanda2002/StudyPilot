import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@asp/shared'],
  poweredByHeader: false,
};

export default nextConfig;
