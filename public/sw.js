// NEON HORIZON 提词器 service worker：离线可打开。
// 策略：同源 GET 运行时缓存（stale-while-revalidate），导航请求离线回退缓存首页。
// 路径全部相对 scope，天然适配 GitHub Pages 的 /neon-hero/ 子路径。
const CACHE = "neon-teleprompter-v2";

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.add("./")).then(() => self.skipWaiting()).catch(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // 字体等跨域不缓存

  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(req, { ignoreSearch: req.mode === "navigate" });
      const network = fetch(req)
        .then((res) => {
          if (res.ok) cache.put(req, res.clone()).catch(() => {});
          return res;
        })
        .catch(() => null);
      if (cached) {
        e.waitUntil(network.catch(() => {}));
        return cached;
      }
      const res = await network;
      if (res) return res;
      if (req.mode === "navigate") {
        const home = await cache.match("./", { ignoreSearch: true });
        if (home) return home;
      }
      return new Response("离线且无缓存", { status: 503 });
    })
  );
});
