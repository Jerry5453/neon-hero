import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "NEON HORIZON · 口播提词器",
  description:
    "Mobile teleprompter — paste or upload a script (.txt/.docx), then scroll it at your speaking pace with speed, font-size, mirror and background controls.",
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
      </head>
      <body className="bg-bg text-white antialiased">
        {children}
      </body>
    </html>
  );
}
