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
