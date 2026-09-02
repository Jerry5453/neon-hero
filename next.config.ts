import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Pure static export so the site deploys to GitHub Pages (no server needed).
  output: "export",
};

export default nextConfig;
