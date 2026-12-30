// Keeps a copy of the app on the phone, so it works at the apiary with no signal.
// Change VERSION whenever any file changes.
const VERSION = "mite-check-3";
const FILES = ["./", "index.html", "style.css", "app.js", "logic.js", "worker.js", "manifest.webmanifest", "icon.svg", "icon-192.png", "icon-512.png",
  "model/varroa.onnx", "vendor/ort.wasm.min.mjs", "vendor/ort-wasm-simd-threaded.mjs", "vendor/ort-wasm-simd-threaded.wasm"];
self.addEventListener("install", (e) => e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n.startsWith("mite-check-") && n !== VERSION).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => { if (e.request.method === "GET" && new URL(e.request.url).origin === location.origin) e.respondWith(caches.match(e.request).then((r) => r ?? fetch(e.request))); });
