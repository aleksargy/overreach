// What a build writes into the service worker (public/sw.js): a name for its cache, and the files it keeps as it installs.

import type { Rolldown } from 'vite'

/**
 * What the app opens with: all a build makes but the page itself, which the worker keeps as "/", and the pieces that are
 * only sent for when they're wanted (the run map's outlines and streets).
 */
export const opensWith = (bundle: Rolldown.OutputBundle): string[] =>
  Object.values(bundle)
    .filter((f) => !f.fileName.endsWith('.html') && !(f.type === 'chunk' && f.isDynamicEntry))
    .map((f) => `/${f.fileName}`)
    .sort()

const NAME = `'overreach-__BUILD__'`
const FILES = 'const BUILT = []'

/** The worker as a build ships it. */
export function stamp(worker: string, build: string, files: string[]): string {
  if (!worker.includes(NAME) || !worker.includes(FILES)) throw new Error('public/sw.js has lost what the build fills in')
  return worker.replace(NAME, `'overreach-${build}'`).replace(FILES, `const BUILT = ${JSON.stringify(files)}`)
}
