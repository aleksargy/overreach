// Offline shell. As it installs it keeps everything the app opens with, so a deploy that's been
// opened once with signal opens without. Pages are network-first so a deploy shows up on the next
// open; hashed build assets are cache-first because their names change when they do. What's only
// sent for when it's wanted (the run map's outlines and streets) is kept once it has been.
// The API is never cached: Garmin data lives in IndexedDB on the phone.
// The build names the cache after a hash of what it ships and lists its files here
// (scripts/service-worker.ts), so a deploy that changes anything installs a fresh cache, manifest
// and icons included, and drops the old one. A file it can't get leaves the old one in place.
const CACHE = 'overreach-__BUILD__'
const BUILT = []
const SHELL = ['/', '/manifest.webmanifest', '/favicon.png', '/icons/apple-touch-icon.png', ...BUILT]
// The page last sent, kept apart from the one that belongs to these files: it can be a newer
// deploy's, opened on a weak signal, and its code may never have come.
const LATEST = '/latest'

// a file that's gone is answered with the page, as if all were well
const isPage = (res) => (res.headers.get('content-type') ?? '').includes('text/html')

/** Keeps everything the app opens with. If one of them doesn't come, this version isn't installed. */
async function keepAll() {
  const got = await Promise.all(
    SHELL.map(async (path) => {
      const res = await fetch(path)
      if (!res.ok || (path !== '/' && isPage(res))) throw new Error(`${path} didn't come`)
      return res
    }),
  )
  const c = await caches.open(CACHE)
  await Promise.all(got.map((res, i) => c.put(SHELL[i], res)))
}

/** Keeps a copy of what was sent, even if the app is closed right after. */
function keep(e, as, res) {
  const copy = res.clone()
  e.waitUntil(caches.open(CACHE).then((c) => c.put(as, copy)))
}

/** Without signal: the page last sent, or if some of its code isn't here, the one whose files all are. */
async function offline() {
  const latest = await caches.match(LATEST)
  if (latest) {
    const code = [...(await latest.clone().text()).matchAll(/"(\/assets\/[^"]+)"/g)].map((m) => m[1])
    if ((await Promise.all(code.map((path) => caches.match(path)))).every(Boolean)) return latest
  }
  return (await caches.match('/')) ?? Response.error()
}

self.addEventListener('install', (e) => {
  e.waitUntil(keepAll().then(() => self.skipWaiting()))
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (e) => {
  const req = e.request
  const url = new URL(req.url)
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/.netlify/')) return

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && isPage(res)) keep(e, LATEST, res)
          return res
        })
        .catch(offline),
    )
    return
  }

  e.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ??
        fetch(req).then((res) => {
          if (res.ok && !isPage(res) && (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/'))) keep(e, req, res)
          return res
        }),
    ),
  )
})
