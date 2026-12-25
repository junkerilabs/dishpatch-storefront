import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["demo.localhost"],
  cacheComponents: true,
  partialPrefetching: true,
  async headers() {
    return [
      {
        // A font file's address holds its package version, so it never changes.
        source: "/theme-fonts/files/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
