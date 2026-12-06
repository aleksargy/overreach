// The country outlines the run map draws: Natural Earth's 1:50m countries (public domain, through the world-atlas
// package), every border and coastline once, as TopoJSON keeps them. Written to src/data/countries.txt: the first line
// is the quantization (scale x, scale y, translate x, translate y, in degrees), then one line an outline, its quantized
// steps in Google's polyline encoding. Run it again only to change the data: node scripts/countries.mjs
import { readFileSync, writeFileSync } from 'node:fs'

const topo = JSON.parse(readFileSync(new URL('../node_modules/world-atlas/countries-50m.json', import.meta.url), 'utf8'))
const { scale, translate } = topo.transform

/** One whole number in Google's polyline encoding: zig-zag for the sign, then five bits a character from '?'. */
function encode(v) {
  let n = v < 0 ? ~(v << 1) : v << 1
  let out = ''
  while (n >= 0x20) {
    out += String.fromCharCode((0x20 | (n & 0x1f)) + 63)
    n >>= 5
  }
  return out + String.fromCharCode(n + 63)
}

// each arc is already its first point and then steps, in the quantized grid
const lines = topo.arcs.map((arc) => arc.map(([dx, dy]) => encode(dx) + encode(dy)).join(''))
const text = [[...scale, ...translate].join(' '), ...lines].join('\n') + '\n'
writeFileSync(new URL('../src/data/countries.txt', import.meta.url), text)
console.log(`src/data/countries.txt: ${lines.length} outlines, ${topo.arcs.reduce((a, r) => a + r.length, 0)} points, ${(text.length / 1024).toFixed(0)} KB`)
