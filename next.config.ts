import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["demo.localhost"],
  cacheComponents: true,
  partialPrefetching: true,
  async headers() {
    return [
      {
        // A design preview is private. Its link holds the token, so it is
        // never stored, indexed, or passed on to a picture's host.
        source: "/preview/:path*",
        headers: [
          { key: "Cache-Control", value: "private, no-store" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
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
