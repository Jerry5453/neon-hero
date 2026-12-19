"use client";

import { useEffect } from "react";

// 自愈错误边界：部署后 SW 缓存新旧 chunk 混杂会触发客户端异常。
// 自动清 SW+缓存并重载一次（60 秒内只试一次防循环），不行就给手动按钮。
async function recover() {
  try {
    if ("serviceWorker" in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister().catch(() => false)));
    }
    if ("caches" in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k).catch(() => false)));
    }
  } catch { /* 清理失败也照样重载 */ }
  const url = new URL(window.location.href);
  url.searchParams.set("v", String(Date.now()));
  window.location.replace(url.toString());
}

export default function ErrorPage({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    console.error("[neon] client error", error);
    try {
      const last = Number(sessionStorage.getItem("neon-recover-at") || 0);
      if (Date.now() - last > 60_000) {
        sessionStorage.setItem("neon-recover-at", String(Date.now()));
        void recover();
      }
    } catch { /* sessionStorage 不可用就等手动 */ }
  }, [error]);

  return (
    <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", background: "#0a0a0a", color: "#fff", padding: 24, textAlign: "center" }}>
      <div>
        <p style={{ fontSize: 20, marginBottom: 12 }}>页面更新后缓存对不上，正在自动恢复…</p>
        <p style={{ opacity: 0.6, marginBottom: 24, fontSize: 14 }}>如果没自动好，点下面按钮清缓存重进，稿件不会丢。</p>
        <button
          type="button"
          onClick={() => void recover()}
          style={{ borderRadius: 999, border: "1px solid rgba(255,255,255,.35)", background: "transparent", color: "#fff", padding: "12px 28px", fontSize: 16 }}
        >
          清缓存并重新打开
        </button>
      </div>
    </main>
  );
}
