import type { NextConfig } from "next";

/** A neutral address added to the same Vercel project, linked from the README. */
const DEMO_HOST = "whatsapp-barber-booking.vercel.app";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // PGlite (local development database) ships WebAssembly; load it from node_modules as is.
  serverExternalPackages: ["@electric-sql/pglite"],
  // The public demo address opens straight on the demo, never on the shop's sign-in page.
  async redirects() {
    return [{ source: "/", has: [{ type: "host", value: DEMO_HOST }], destination: "/demo", permanent: false }];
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
