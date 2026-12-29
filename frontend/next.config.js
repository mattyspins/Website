/** @type {import('next').NextConfig} */

const stagingBackend =
  "http://discerning-healing.railway.internal:3001";

const stagingDomain = process.env.RAILWAY_PUBLIC_DOMAIN;

const nextConfig = {
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "cdn.discordapp.com", pathname: "/**" },
      { protocol: "https", hostname: "kick.com", pathname: "/**" },
      { protocol: "https", hostname: "files.kick.com", pathname: "/**" },
    ],
    formats: ["image/avif", "image/webp"],
  },

  typescript: {
    ignoreBuildErrors: false,
  },

  eslint: {
    ignoreDuringBuilds: false,
  },

  env: {
    NEXT_PUBLIC_API_URL: stagingDomain
      ? `https://${stagingDomain}`
      : "https://staging-not-configured.invalid",
  },

  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${stagingBackend}/api/:path*`,
      },
      {
        source: "/socket.io/:path*",
        destination: `${stagingBackend}/socket.io/:path*`,
      },
    ];
  },
};

module.exports = nextConfig;