import type { MetadataRoute } from "next";

// Static export requires routes to opt into force-static explicitly.
export const dynamic = "force-static";

// Served at <basePath>/manifest.webmanifest (Next auto-links <rel="manifest">).
// display:standalone + iOS apple-web-app meta = 从主屏幕启动时没有 Safari/Chrome 界面，
// 达成手机端「真全屏」（网页内 JS 无法隐藏浏览器栏，这是平台唯一解）。
const base = process.env.GITHUB_REPOSITORY
  ? `/${process.env.GITHUB_REPOSITORY.split("/")[1]}`
  : "";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "NEON HORIZON · 口播提词器",
    short_name: "口播提词器",
    description:
      "粘贴或上传口播稿（.txt/.docx），大字号自动滚动提词；速度、字号、镜像、背景可调，支持全屏沉浸阅读。",
    id: `${base}/`,
    start_url: `${base}/`,
    scope: `${base}/`,
    display: "standalone",
    display_override: ["fullscreen"],
    orientation: "any",
    background_color: "#0a0a0a",
    theme_color: "#0a0a0a",
    icons: [
      { src: `${base}/icon-192.png`, sizes: "192x192", type: "image/png" },
      { src: `${base}/icon-512.png`, sizes: "512x512", type: "image/png" },
      { src: `${base}/icon-maskable-512.png`, sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
