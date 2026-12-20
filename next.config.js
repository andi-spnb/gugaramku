/** @type {import('next').NextConfig} */
const nextConfig = {
  // Aktifkan strict mode untuk React
  reactStrictMode: true,

  // Konfigurasi gambar (semua gambar lokal di public/; gambar QRIS dari
  // pengaturan memakai unoptimized sehingga tidak perlu remotePatterns)
  images: {
    formats: ['image/avif', 'image/webp'],
  },

  // Experimental features
  experimental: {
    // Optimasi untuk server actions
    serverActions: {
      bodySizeLimit: '2mb',
    },
  },

  // Headers keamanan
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          {
            // SAMEORIGIN (bukan DENY) supaya iframe cetak struk same-origin
            // tetap boleh dibuat; halaman tetap tidak bisa di-frame situs lain.
            key: 'X-Frame-Options',
            value: 'SAMEORIGIN',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
        ],
      },
    ];
  },

  // Redirect rules
  async redirects() {
    return [
      {
        source: '/',
        destination: '/kasir',
        permanent: false,
      },
    ];
  },
};

module.exports = nextConfig;
