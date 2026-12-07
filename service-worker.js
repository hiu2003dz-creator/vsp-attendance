// Mỗi lần cập nhật ứng dụng, tăng số phiên bản này.
const CACHE_NAME = "vsp-cc-cache-v70";
const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.json",
  "./ui.css",
  "./firebase-config.js",
  "./firebase-client.js"
];
const SHELL_URLS = new Set(APP_SHELL.map(path => new URL(path, self.registration.scope).href));
const SHELL_PAGES = new Set(["./", "./index.html"].map(path => new URL(path, self.registration.scope).pathname));

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL))
  );

  // Cho phép worker mới chuyển sang trạng thái kích hoạt ngay.
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(cacheNames => Promise.all(
        cacheNames.map(cacheName => {
          if (
            cacheName.startsWith("vsp-cc-cache-") &&
            cacheName !== CACHE_NAME
          ) {
            return caches.delete(cacheName);
          }
        })
      ))
      .then(() => self.clients.claim())
  );
});

function fetchWithTimeout(request, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Network timeout")), timeoutMs);

    fetch(request)
      .then(response => {
        clearTimeout(timer);
        resolve(response);
      })
      .catch(error => {
        clearTimeout(timer);
        reject(error);
      });
  });
}

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  const isPage = request.mode === "navigate" && SHELL_PAGES.has(url.pathname);
  // Only the employee app shell is public/offline. Never cache admin pages,
  // third-party routes, data requests or arbitrary same-origin responses.
  if (!isPage && !SHELL_URLS.has(url.href)) return;

  event.respondWith((async () => {
    try {
      // Trang điều hướng luôn kiểm tra GitHub để nhận giao diện mới.
      const networkRequest = request.mode === "navigate"
        ? new Request(request, { cache: "no-store" })
        : request;

      const networkResponse = await fetchWithTimeout(networkRequest, 8000);

      if (
        networkResponse &&
        networkResponse.status === 200 &&
        networkResponse.type === "basic"
      ) {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(isPage ? "./index.html" : request, networkResponse.clone());
      }

      return networkResponse;
    } catch (error) {
      const cachedResponse = await caches.match(request);
      if (cachedResponse) return cachedResponse;

      if (isPage) {
        const cachedIndex = await caches.match("./index.html");
        if (cachedIndex) return cachedIndex;
      }

      return new Response("Bạn đang ngoại tuyến và tài nguyên này chưa được lưu.", {
        status: 503,
        headers: { "Content-Type": "text/plain; charset=utf-8" }
      });
    }
  })());
});
