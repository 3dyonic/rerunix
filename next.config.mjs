/** @type {import('next').NextConfig} */
const nextConfig = {
  // A local tool: no telemetry banner, no image service, no powered-by header.
  output: "standalone",
  poweredByHeader: false,
  images: { unoptimized: true },
  devIndicators: false,
  agentRules: false,
  experimental: { agentUpgrade: false },
};
export default nextConfig;
