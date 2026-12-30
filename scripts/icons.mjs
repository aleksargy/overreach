// Draws the app's mark (scripts/mark.js: a pitch as one line of light, a ball of green light where it opens) at the
// sizes iOS, Android and a browser tab want. Run with `npm run icons` after changing the mark. Needs Playwright.
import { writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

// require() so a globally installed Playwright resolves too
const { chromium } = createRequire(import.meta.url)('playwright')

const out = new URL('../public/', import.meta.url)
// [file, the size it's designed at (px), real pixels to each, the mark's size in its tile, rounded corners]
const ICONS = [
  ['icons/apple-touch-icon.png', 180, 1, 1, false],
  ['icons/icon-192.png', 192, 1, 1, false],
  ['icons/icon-512.png', 512, 1, 1, false],
  // maskable icons get cropped to a circle on Android, so keep the pitch inside the safe zone
  ['icons/maskable-512.png', 512, 1, 0.78, false],
  // a browser tab shows it at 16 to 32 px: the small drawing (a thicker line, no centre circle), three pixels to each
  ['favicon.png', 32, 3, 1, true],
]

const browser = await chromium.launch()
const page = await browser.newPage()
await page.setContent('<canvas></canvas>')
await page.addScriptTag({ path: fileURLToPath(new URL('mark.js', import.meta.url)) })
for (const [file, n, k, zoom, round] of ICONS) {
  const png = await page.evaluate(
    ([n, k, zoom, round]) => {
      const cv = document.querySelector('canvas')
      window.mark(cv, n, k, zoom)
      if (round) window.rounded(cv)
      return cv.toDataURL('image/png').split(',')[1]
    },
    [n, k, zoom, round],
  )
  writeFileSync(new URL(file, out), Buffer.from(png, 'base64'))
}
await browser.close()
console.log('icons written')
