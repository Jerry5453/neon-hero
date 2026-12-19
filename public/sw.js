// NEON HORIZON 提词器 service worker：离线可打开。
// 策略：导航请求 network-first（部署新版立刻生效，离线回退缓存首页）；
// 静态资源 stale-while-revalidate。路径相对 scope，适配 Pages 子路径。
const CACHE = "neon-teleprompter-v3";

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
      if (cached && req.mode !== "navigate") {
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
