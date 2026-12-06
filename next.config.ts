import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Stepping stones, a static page in public/.
  async rewrites() {
    return [{ source: "/steps", destination: "/steps.html" }];
  },
};

export default nextConfig;
