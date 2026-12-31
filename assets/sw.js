// Service Worker — Oficina do Uno Offline Cache (Network-First for fresh updates)
const CACHE_NAME = 'oficina-uno-v36';
const PRECACHE = [
  '/',
  '/index.html',
  '/manifest.json',
  '/textures.js',
  '/audio.js',
  '/effects.js',
  '/mechanic.js',
  '/uno.js',
  '/cockpit.js',
  '/world.js',
  '/traffic.js',
  '/multiplayer.js',
  '/game.js',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png',
  '/vendor/three/build/three.module.js',
  '/vendor/three/build/three.core.js',
  '/vendor/three/examples/jsm/loaders/GLTFLoader.js',
  '/vendor/three/examples/jsm/utils/BufferGeometryUtils.js',
  '/vendor/three/examples/jsm/utils/SkeletonUtils.js',
  '/vendor/three/examples/jsm/postprocessing/EffectComposer.js',
  '/vendor/three/examples/jsm/postprocessing/RenderPass.js',
  '/vendor/three/examples/jsm/postprocessing/UnrealBloomPass.js',
  '/vendor/three/examples/jsm/postprocessing/ShaderPass.js',
  '/vendor/three/examples/jsm/postprocessing/OutputPass.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Keep Three.js vendor files and local 3D .glb model fast (cache-first), and app HTML/JS network-first!
  if (url.pathname.startsWith('/vendor/') || url.pathname.startsWith('/models/')) {
    event.respondWith(
      caches.match(req).then((cached) => cached || fetch(req).then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy));
        }
        return res;
      }))
    );
    return;
  }

  event.respondWith(
    fetch(req, { cache: 'no-store' })
      .then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }))
  );
});
