import type { NextConfig } from "next";

/** A neutral address added to the same Vercel project, linked from the README. */
const DEMO_HOST = "whatsapp-barber-booking.vercel.app";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // PGlite (local development database) ships WebAssembly; load it from node_modules as is.
  serverExternalPackages: ["@electric-sql/pglite"],
  // The public demo address serves the demo and nothing else: the shop's sign-in, legal pages, API and
  // install manifest (which carry its real name) all send visitors back to /demo. Icons and assets stay.
  async redirects() {
    return [
      {
        source: "/:path((?!demo(?:/|$)|_next/|icon|apple-icon|pwa-|favicon\\.ico).*)",
        has: [{ type: "host", value: DEMO_HOST }],
        destination: "/demo",
        permanent: false,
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
