import type { NextConfig } from "next";

// GitHub Pages serves PROJECT sites under a /<repo> subpath (e.g.
// https://user.github.io/neon-hero/). Without a matching basePath the exported
// HTML references /_next/… assets at the DOMAIN ROOT, which 404 on Pages —
// so CSS/JS never load and the app renders dead/unstyled.
// GITHUB_REPOSITORY ("owner/name") is set by GitHub Actions automatically;
// local `next dev` / `next build` leave it unset → basePath "" (root serving).
const base = process.env.GITHUB_REPOSITORY
  ? `/${process.env.GITHUB_REPOSITORY.split("/")[1]}`
  : "";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Pure static export so the site deploys to GitHub Pages (no server needed).
  output: "export",
  ...(base ? { basePath: base, assetPrefix: `${base}/`, trailingSlash: true } : {}),
};

export default nextConfig;
