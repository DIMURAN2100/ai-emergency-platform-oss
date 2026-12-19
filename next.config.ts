import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  output: 'standalone',
  experimental: {
    optimizePackageImports: ['echarts', 'echarts-for-react'],
  },
}

export default nextConfig
