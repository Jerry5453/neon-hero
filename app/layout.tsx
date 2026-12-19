import type { Metadata, Viewport } from "next";
import "./globals.css";

// Same derivation as next.config — Next metadata icon URLs do NOT get the
// basePath prefix automatically, so hand-written <link> tags carry it.
const base = process.env.GITHUB_REPOSITORY
  ? `/${process.env.GITHUB_REPOSITORY.split("/")[1]}`
  : "";

export const metadata: Metadata = {
  title: "NEON HORIZON · 口播提词器",
  description:
    "Mobile teleprompter — paste or upload a script (.txt/.docx), then scroll it at your speaking pace with speed, font-size, mirror and background controls.",
  applicationName: "NEON HORIZON 口播提词器",
  // PWA: enables "Add to Home Screen" → standalone fullscreen (the only way to
  // truly hide the browser chrome on iOS Safari / Android).
  // app/manifest.ts is linked automatically by Next (served under basePath).
  appleWebApp: {
    capable: true, // also emitted manually below (Next 15.5 drops this tag)
    title: "口播提词器",
    // black-translucent lets the app paint under the status bar in standalone.
    statusBarStyle: "black-translucent",
  },
};

export const viewport: Viewport = {
  themeColor: "#0a0a0a",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <head>
        {/* 部署后旧 SW 缓存可能让新 HTML 配上已删除的旧 chunk，脚本加载失败时
            React 还没接管、错误边界抓不到——这里在最前面兜底：清 SW+缓存重载一次。 */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){function rec(){try{var last=+sessionStorage.getItem("neon-recover-at")||0;if(Date.now()-last<60000)return;sessionStorage.setItem("neon-recover-at",String(Date.now()));}catch(e){return;}var done=function(){var u=new URL(location.href);u.searchParams.set("v",String(Date.now()));location.replace(u.toString());};var jobs=[];try{if("serviceWorker"in navigator)jobs.push(navigator.serviceWorker.getRegistrations().then(function(rs){return Promise.all(rs.map(function(r){return r.unregister().catch(function(){return false;});}));}));if("caches"in window)jobs.push(caches.keys().then(function(ks){return Promise.all(ks.map(function(k){return caches.delete(k).catch(function(){return false;});}));}));}catch(e){}Promise.all(jobs).then(done,done);setTimeout(done,3000);}window.addEventListener("error",function(e){var t=e.target;if(t&&(t.tagName==="SCRIPT"||t.tagName==="LINK")&&String(t.src||t.href||"").indexOf("_next/static")>-1)rec();},true);window.addEventListener("unhandledrejection",function(e){var m=String((e.reason&&e.reason.message)||e.reason||"");if(/ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module/i.test(m))rec();});})();`,
          }}
        />
        {/* Font fallback for build environments without network access */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Orbitron:wght@400..900&family=JetBrains+Mono:ital,wght@0,100..800;1,100..800&display=swap"
          rel="stylesheet"
        />
        {/* PWA icons + iOS standalone switch, hand-emitted so they carry the
            Pages basePath prefix (metadata icons would render root-absolute). */}
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <link rel="apple-touch-icon" href={`${base}/apple-touch-icon.png`} />
        <link rel="icon" type="image/png" sizes="192x192" href={`${base}/icon-192.png`} />
        <link rel="icon" type="image/png" sizes="512x512" href={`${base}/icon-512.png`} />
      </head>
      <body className="bg-bg text-white antialiased">
        {children}
      </body>
    </html>
  );
}
