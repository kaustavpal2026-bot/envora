import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: { agentFeedback: true },
  poweredByHeader: false,
};

export default nextConfig;
