import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import type { Rolldown } from 'vite'
import { opensWith, stamp } from '../scripts/service-worker'

const SOURCE = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8')
const ORIGIN = 'https://app.test'

/** a deploy: its page, which names its code, what the page opens with, and a piece it only sends for on the run map */
const deploy = (n: number) => ({
  build: `build-${n}`,
  page: `page ${n}: "/assets/index-${n}.js" "/assets/index-${n}.css"`,
  opens: [`/assets/index-${n}.js`, `/assets/index-${n}.css`, `/assets/ball-${n}.webp`],
  map: `/assets/45_15-${n}.js`,
})
type Deploy = ReturnType<typeof deploy>
/** the files every deploy has */
const ALWAYS = ['/manifest.webmanifest', '/favicon.png', '/icons/apple-touch-icon.png']
/** what the server says when something's wrong with it */
const SORRY = 'page: something went wrong'

/** a phone with the app on it: the caches its service workers share, and a network that can go */
function phone() {
  const caches = new Map<string, Map<string, string>>()
  let site: Deploy | undefined
  /** what the server fails to answer */
  let failing: (path: string) => boolean = () => false
  /** what the network can't bring */
  let cut: (path: string) => boolean = () => false
  const path = (req: string | { url: string }) => new URL(typeof req === 'string' ? req : req.url, ORIGIN).pathname
  const reply = (body: string) => ({
    ok: body !== SORRY,
    body,
    headers: new Headers({ 'content-type': body.startsWith('page') ? 'text/html; charset=UTF-8' : 'application/javascript' }),
    text: async () => body,
    clone: () => reply(body),
  })
  const fetch = async (req: string | { url: string }) => {
    const p = path(req)
    if (!site || cut(p)) throw new TypeError('Load failed')
    if (failing(p)) return reply(SORRY)
    // every address that isn't one of its files is the page, as Netlify has it: a file that's gone too
    return reply([...ALWAYS, ...site.opens, site.map].includes(p) ? p : site.page)
  }
  const cache = (name: string) => {
    const kept = caches.get(name) ?? new Map<string, string>()
    caches.set(name, kept)
    return {
      put: async (req: string | { url: string }, res: { body: string }) => {
        await new Promise((r) => setTimeout(r)) // it takes a moment, and a worker nobody asks to wait is gone by then
        kept.set(path(req), res.body)
      },
    }
  }

  /** a deploy's worker, as the browser runs it */
  const worker = (d: Deploy) => {
    const on = new Map<string, (e: unknown) => void>()
    runInNewContext(stamp(SOURCE, d.build, d.opens), {
      URL,
      Response: { error: () => undefined },
      location: { origin: ORIGIN },
      fetch,
      caches: {
        open: async (name: string) => cache(name),
        keys: async () => [...caches.keys()],
        delete: async (name: string) => caches.delete(name),
        match: async (req: string | { url: string }) => {
          for (const kept of caches.values()) if (kept.has(path(req))) return reply(kept.get(path(req))!)
          return undefined
        },
      },
      self: { addEventListener: (type: string, fn: (e: unknown) => void) => on.set(type, fn), skipWaiting: async () => undefined, clients: { claim: async () => undefined } },
    })
    const wait = async (type: string) => {
      let done: Promise<unknown> | undefined
      on.get(type)!({ waitUntil: (p: Promise<unknown>) => (done = p) })
      await done
    }
    return {
      install: async () => {
        await wait('install')
        await wait('activate')
      },
      /** what a request gets: a page's body or a file's, undefined for nothing */
      get: async (at: string, mode = 'no-cors') => {
        let res: Promise<{ body: string } | undefined> | undefined
        const kept: Promise<unknown>[] = []
        on.get('fetch')!({ request: { url: ORIGIN + at, method: 'GET', mode }, respondWith: (p: typeof res) => (res = p), waitUntil: (p: Promise<unknown>) => kept.push(p) })
        const got = await Promise.resolve(res).catch(() => undefined)
        await Promise.all(kept)
        return got?.body
      },
    }
  }
  /** opens the app through a worker: the page, then what that page opens with */
  const open = async (via: ReturnType<typeof worker>, d: Deploy) => {
    const page = await via.get('/lift', 'navigate')
    const files = await Promise.all(d.opens.map((f) => via.get(f)))
    return { page, files }
  }
  return {
    worker,
    open,
    caches,
    online: (d: Deploy, without: typeof cut = () => false) => {
      site = d
      cut = without
      failing = () => false
    },
    failing: (at: typeof failing) => (failing = at),
    offline: () => (site = undefined),
  }
}

test('a deploy opened once with signal opens without', async () => {
  const [one, two] = [deploy(1), deploy(2)]
  const p = phone()
  p.online(one)
  const before = p.worker(one)
  await before.install()
  await p.open(before, one)

  // the next deploy: the page comes from the network, through the worker of the one before, while the new one installs
  p.online(two)
  assert.equal(await before.get('/', 'navigate'), two.page)
  await before.get(two.opens[0])
  const after = p.worker(two)
  await after.install()
  assert.deepEqual([...p.caches.keys()], ['overreach-build-2'], 'the cache of the one before is gone')

  p.offline()
  assert.deepEqual(await p.open(after, two), { page: two.page, files: two.opens })
  assert.equal(await after.get(two.map), undefined, 'the run map’s pieces are kept once they’ve been sent for')
  p.online(two)
  await after.get(two.map)
  p.offline()
  assert.equal(await after.get(two.map), two.map)
})

test('a deploy whose page came and its code didn’t leaves the one before as it was', async () => {
  const [one, two] = [deploy(1), deploy(2)]
  const p = phone()
  p.online(one)
  const before = p.worker(one)
  await before.install()

  // on a weak signal the page comes, being small, and nothing after it
  p.online(two, (at) => two.opens.includes(at))
  assert.deepEqual(await p.open(before, two), { page: two.page, files: [undefined, undefined, undefined] })
  await assert.rejects(p.worker(two).install())
  p.offline()
  assert.deepEqual(await p.open(before, one), { page: one.page, files: one.opens })
})

test('a deploy closed before its worker was done opens again: what it saved isn’t left to the one before', async () => {
  const [one, two] = [deploy(1), deploy(2)]
  const p = phone()
  p.online(one)
  const before = p.worker(one)
  await before.install()

  // its page and its code came, a strip didn't
  p.online(two, (at) => at === two.opens[2])
  await p.open(before, two)
  await assert.rejects(p.worker(two).install())
  p.offline()
  assert.deepEqual(await p.open(before, two), { page: two.page, files: [two.opens[0], two.opens[1], undefined] })
})

test('a file that’s gone is answered with the page, and that’s never kept as the file', async () => {
  const [one, two, three] = [deploy(1), deploy(2), deploy(3)]
  const p = phone()
  p.online(one)
  const before = p.worker(one)
  await before.install()

  // the next deploy goes live while the one before it is still installing: its files are gone
  p.online(three)
  await assert.rejects(p.worker(two).install())
  assert.equal(await before.get(one.map), three.page)
  p.offline()
  assert.deepEqual(await p.open(before, one), { page: one.page, files: one.opens })
  // and once it's back, as when a deploy is undone, it's the file again
  p.online(one)
  assert.equal(await before.get(one.map), one.map)
})

test('a page that says something went wrong isn’t kept', async () => {
  const one = deploy(1)
  const p = phone()
  p.online(one)
  const app = p.worker(one)
  await app.install()
  p.failing((at) => at === '/')
  assert.equal(await app.get('/', 'navigate'), SORRY)
  await assert.rejects(p.worker(one).install())
  p.offline()
  assert.deepEqual(await p.open(app, one), { page: one.page, files: one.opens })
})

test('what the app opens with is all a build makes but its page and what’s sent for later', () => {
  const file = (fileName: string, o: object = {}) => [fileName, { type: 'asset', fileName, ...o }] as const
  const chunk = (fileName: string, o: object) => file(fileName, { type: 'chunk', isEntry: false, isDynamicEntry: false, ...o })
  const bundle = Object.fromEntries([
    chunk('assets/index-1.js', { isEntry: true }),
    chunk('assets/preload-helper-1.js', {}),
    chunk('assets/45_15-1.js', { isDynamicEntry: true }),
    file('assets/index-1.css'),
    file('assets/ball-1.webp'),
    file('index.html'),
  ]) as unknown as Rolldown.OutputBundle
  assert.deepEqual(opensWith(bundle), ['/assets/ball-1.webp', '/assets/index-1.css', '/assets/index-1.js', '/assets/preload-helper-1.js'])
})

test('a worker the build can’t fill in stops the build', () => {
  assert.throws(() => stamp(SOURCE.replace('const BUILT = []', ''), 'x', []), /sw\.js/)
})
