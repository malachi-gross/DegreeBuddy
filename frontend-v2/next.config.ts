import type { NextConfig } from "next";
// NEXT_DIST_DIR lets a second dev server (or a test build) run beside the main one without sharing `.next`.
// BACKEND_URL (no custom domain setup): forwards /api/* to the Python backend so the browser only talks to one site.
const backend = process.env.BACKEND_URL?.replace(/\/$/, "");
const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || ".next",
  experimental: { proxyTimeout: 120_000 },
  async rewrites() {
    return backend ? [{ source: "/api/:path*", destination: `${backend}/:path*` }] : [];
  },
};
export default nextConfig;
