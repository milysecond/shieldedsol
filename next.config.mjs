/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    serverActions: {
      bodySizeLimit: '2mb',
    },
  },
  async redirects() {
    return [
      { source: '/p/nimbus', destination: '/p/umbra', permanent: true },
      { source: '/p/nimbus/', destination: '/p/umbra', permanent: true },
      { source: '/add-protocol', destination: '/add', permanent: true },
      // Legacy static-site URLs still in Google's index (were 404)
      { source: '/index.html', destination: '/', permanent: true },
      { source: '/history.html', destination: '/history', permanent: true },
    ];
  },
};

export default nextConfig;
