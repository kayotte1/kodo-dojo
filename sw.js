// Kodo Dojo service worker: offline app shell + cached Python runtime.
const VERSION = "kodo-v2";
const SHELL = [
	"./", "index.html", "styles.css", "app.js", "config.js", "sync.js", "manifest.json",
	"content/luau.js", "content/python.js", "content/glossary.js",
	"engine/luau-core.js", "engine/py-core.js",
	"workers/luau-worker.js", "workers/py-worker.js",
	"vendor/luau-web/index.js", "vendor/luau-web/lib/Luau.Web.Asyncify.js", "vendor/luau-web/lib/Luau.Web.JSPI.js",
	"icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png"
];

self.addEventListener("install", (e) => {
	e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
	e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== "kodo-cdn").map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
	const url = new URL(e.request.url);
	if (e.request.method !== "GET") return;
	// Pyodide from jsDelivr: cache-first (versioned URLs never change).
	if (url.hostname === "cdn.jsdelivr.net" && url.pathname.includes("pyodide")) {
		e.respondWith(caches.open("kodo-cdn").then(async (c) => {
			const hit = await c.match(e.request);
			if (hit) return hit;
			const res = await fetch(e.request);
			if (res.ok) c.put(e.request, res.clone());
			return res;
		}));
		return;
	}
	if (url.origin !== location.origin) return;
	// App files: network-first so updates land, cache fallback for offline.
	e.respondWith(fetch(e.request).then((res) => {
		if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
		return res;
	}).catch(() => caches.match(e.request).then((r) => r || caches.match("index.html"))));
});
