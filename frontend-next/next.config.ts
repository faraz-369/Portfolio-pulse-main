import path from "node:path";

import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /**
   * The repo root (not this folder) is the tracing root, because a stray
   * lockfile in the user's home directory otherwise wins inference.
   */
  outputFileTracingRoot: path.join(__dirname, ".."),
  poweredByHeader: false,
  reactStrictMode: true,
};

export default nextConfig;
