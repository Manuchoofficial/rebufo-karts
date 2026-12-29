// Keeps the game on the device: what has been seen once opens again without internet, and everything can be saved in one go.
// Every file is stored under its own fingerprint (files.json), so an old piece is never mixed with a new version.
const C = 'rebufo-1', LIST = new URL('files.json', self.registration.scope).href, HOME = self.registration.scope; let map = null, ready = null, next = null, listed = null // map: the version kept here. next: the one just announced
const put = (c, k, r) => c.put(k, r).catch(() => 0) // a full disk must not break the game
const CODE = /\.(js|css|woff2|webmanifest)$/, own = f => CODE.test(f) && !/portada/.test(f) || /^assets\/(tracks|kart)\/(layouts|short|par|kart|driver)[\w]*\.(json|glb|webp)$/.test(f) /* the program, and what no race can do without */
/** looks for a new version. The old one is only thrown away when every piece of the new program is already here, so a cut half way never leaves a blank page */
async function refresh() {
  let told; listed = new Promise(r => { told = r }); const c = await caches.open(C); if (!map) map = await (await c.match(LIST))?.json() ?? null
  try {
    const r = await fetch(LIST, { cache: 'no-store' }); if (!r.ok) return; const txt = await r.text(), m = JSON.parse(txt); next = m; told(); const page = await fetch(HOME, { cache: 'no-store' }); if (!page.ok) return
    for (const [f, [h]] of Object.entries(m.files)) if (own(f)) { const k = key(f, h); if (!await c.match(k)) { const q = await fetch(new URL(f, HOME), { cache: 'no-cache' }); if (!q.ok) return; await c.put(k, q) } }
    await c.put(HOME, page); await c.put(LIST, new Response(txt, { headers: { 'content-type': 'application/json' } })); map = m; await clean(c)
  } catch { } finally { told() }
}
async function clean(c) { const good = new Set(Object.entries(map.files).map(([f, [h]]) => key(f, h))); good.add(LIST); good.add(HOME); const K = await c.keys(), have = new Set(K.map(q => q.url)); for (const q of K) { if (good.has(q.url)) continue; const f = decodeURIComponent(q.url.split('?v=')[0].slice(HOME.length)), h = map.files[f]?.[0]; if (h && !have.has(key(f, h))) continue; /* the new one is not here yet: the old one still serves without internet */ await c.delete(q) } }
const key = (f, h) => new URL(f, HOME).href + '?v=' + h, name = u => decodeURIComponent(u.pathname.slice(new URL(HOME).pathname.length))
self.addEventListener('install', e => { e.waitUntil((async () => { await refresh(); self.skipWaiting() })()) })
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))
/** music players ask for pieces of a file: cut them from the saved one */
async function part(r, range) { const b = await r.arrayBuffer(), m = /bytes=(\d*)-(\d*)/.exec(range), a = m?.[1] ? +m[1] : Math.max(0, b.byteLength - +(m?.[2] || 0)), z = m?.[1] && m[2] ? Math.min(+m[2], b.byteLength - 1) : b.byteLength - 1; return new Response(b.slice(a, z + 1), { status: 206, headers: { 'content-type': r.headers.get('content-type') ?? 'application/octet-stream', 'content-range': `bytes ${a}-${z}/${b.byteLength}`, 'content-length': String(z - a + 1), 'accept-ranges': 'bytes' } }) }
self.addEventListener('fetch', e => {
  const q = e.request, u = new URL(q.url); if (q.method !== 'GET' || !q.url.startsWith(HOME) || u.origin !== location.origin) return; const f = name(u)
  if (f === '' || f === 'index.html') { ready = refresh(); e.waitUntil(ready); return e.respondWith((async () => { const c = await caches.open(C); try { const r = await Promise.race([fetch(u.href, { cache: 'no-cache' }) /* the browser would keep the page of before for ten minutes */, new Promise((_, no) => setTimeout(() => no(1), 6000))]); if (r.ok) return r; throw 1 } catch { return await c.match(HOME) ?? Response.error() } })()) }
  if (f === 'files.json') return e.respondWith((async () => { await (ready ?? (ready = refresh())); return await (await caches.open(C)).match(LIST) ?? Response.error() })())
  e.respondWith((async () => { if (!ready) ready = refresh(); await Promise.race([listed, new Promise(r => setTimeout(r, 2500))]); const h = (next?.files[f] ?? map?.files[f])?.[0]; if (!h) return fetch(q); const c = await caches.open(C), k = key(f, h), range = q.headers.get('range'); let r = await c.match(k); if (!r) { try { r = await fetch(u.href, { cache: 'no-cache' }) } catch (e) { const o = map?.files[f]?.[0]; r = o && await c.match(key(f, o)) || await c.match((await c.keys()).find(q => q.url.startsWith(new URL(f, HOME).href + '?v=')) ?? '-'); if (!r) throw e } if (!r.ok || r.status !== 200) return r; await put(c, k, r.clone()) } return range ? part(r, range) : r })())
})
self.addEventListener('message', e => {
  const say = m => e.source?.postMessage(m), have = async () => { if (!map) await refresh(); if (!map) return null; const c = await caches.open(C), K = new Set((await c.keys()).map(q => q.url)); let a = 0, all = 0; const miss = []; for (const [f, [h, n]] of Object.entries(map.files)) { all += n; if (K.has(key(f, h))) a += n; else miss.push([f, h, n]) } return { a, all, miss, c } }
  if (e.data === 'have') e.waitUntil(have().then(x => say(x ? { have: x.a, all: x.all } : { have: 0, all: 0 })))
  if (e.data === 'all') e.waitUntil((async () => { const x = await have(); if (!x) return say({ bad: 1 }); let a = x.a, bad = 0; const L = x.miss; await Promise.all([0, 1, 2, 3].map(async () => { for (let q; (q = L.shift());) { try { const r = await fetch(new URL(q[0], HOME), { cache: 'no-cache' }); if (!r.ok) throw 1; await x.c.put(key(q[0], q[1]), r); a += q[2]; say({ have: a, all: x.all }) } catch { bad++ } } })); say({ have: a, all: x.all, done: 1, bad }) })())
  if (e.data === 'none') e.waitUntil((async () => { const x = await have(); if (x) for (const q of await x.c.keys()) if (/\?v=/.test(q.url) && /\/assets\/(audio|tex|props|trees|sky|tracks|menu)\//.test(q.url)) await x.c.delete(q); say({ have: 0, all: x?.all ?? 0, done: 1 }) })())
})
