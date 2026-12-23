import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // The Sgodean frontend already serves its public images directly.
  images: { unoptimized: true },
  typescript: { ignoreBuildErrors: false },
  experimental: { cpus: 2 },
}
export default nextConfig
