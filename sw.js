// The game is not here any more: this throws away what the old one kept and leaves
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith('rebufo')) await caches.delete(k); await self.registration.unregister(); })()))
