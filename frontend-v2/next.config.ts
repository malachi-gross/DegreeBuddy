import type { NextConfig } from "next";
// NEXT_DIST_DIR lets a second dev server (or a test build) run beside the main one without sharing `.next`.
const nextConfig: NextConfig = { distDir: process.env.NEXT_DIST_DIR || ".next" };
export default nextConfig;
