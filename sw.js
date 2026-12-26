// Network first, saved copy when offline, so venue Wi-Fi can fail during a demo.
import { LINES } from './lines.js';
const BOX = 'wobble-2';
const FILES = ['./', 'style.css', 'app.js', 'core.js', 'voice.js', 'lines.js', 'chain.js', 'chain.config.js', 'review.js', 'fonts/familjen.woff2', 'icon.svg', 'qr.svg', 'manifest.webmanifest'];
self.addEventListener('install', e => e.waitUntil(caches.open(BOX).then(async c => {
  await c.addAll(FILES);
  await Promise.all(Object.keys(LINES).map(id => c.add(`voice/${id}.wav`).catch(() => {})));
  await self.skipWaiting();
})));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const saved = () => caches.match(e.request, { ignoreSearch: true });
  const live = fetch(e.request).then(r => { if (r.ok) { const copy = r.clone(); caches.open(BOX).then(c => c.put(e.request, copy)); } return r; });
  const slow = new Promise(r => setTimeout(r, 3000)).then(saved).then(r => r || live);   // connected, but nothing is coming through
  e.respondWith(Promise.race([live, slow]).catch(async () => await saved() || Response.error()));
});
