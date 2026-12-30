// Renders each turning object as a strip of frames (src/assets/sprites/<name>.webp), from the shader the live object
// is drawn with, so a list of twenty of them costs nothing to show. Run with `npm run sprites` after changing an
// object in src/components/light/shader.ts. Needs Playwright, and a GPU: it's ray-marched at 16 samples a pixel.
// The frames in a strip follow from how far an object turns before it looks the same again; `SPRITES` in
// src/components/light/Sprite.tsx carries the same counts, and this prints them.
//
//   npm run sprites                 every object
//   npm run sprites -- ball shoe    just these
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { GLSL, OBJECTS, type ObjectShape } from '../src/components/light/shader'

// Node's own require, which leaves Playwright's bundle as it is (and finds a globally installed one too)
const { chromium } = createRequire(import.meta.url)('playwright') as typeof import('playwright')

/** a frame's side (px): three times the 52 px it's shown at */
const SIZE = 156
/** frames in half a turn */
const HALF = 40
/** samples a pixel, each way */
const AA = 4

const out = new URL('../src/assets/sprites/', import.meta.url)
mkdirSync(out, { recursive: true })
const shapes: Record<string, ObjectShape> = OBJECTS
const asked = process.argv.slice(2)
const names = asked.length ? asked : Object.keys(shapes)
for (const n of names) if (!(n in shapes)) throw new Error(`No object called ${n}: ${Object.keys(shapes).join(', ')}`)

// headless Chromium draws WebGL on the CPU unless it's told to use the GPU
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] })
const page = await browser.newPage()
page.on('console', (m) => console.log(m.text()))
for (const name of names) {
  const [frames, data] = await page.evaluate(
    ({ o, glsl, size, half, aa }) => {
      // a full turn of something that looks different all the way round gets three quarters of the frames it would
      const n = o.sweep ? Math.round(half * (o.sweep / Math.PI) * (o.sweep > Math.PI ? 0.75 : 1)) : 1
      const cv = document.createElement('canvas')
      cv.width = cv.height = size
      const g = cv.getContext('webgl2', { preserveDrawingBuffer: true, premultipliedAlpha: true, alpha: true })
      if (!g) throw new Error('No WebGL 2 here')
      const shader = (type: number, src: string) => {
        const s = g.createShader(type)!
        g.shaderSource(s, src)
        g.compileShader(s)
        if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(s) ?? 'The shader did not compile')
        return s
      }
      const pr = g.createProgram()
      g.attachShader(pr, shader(g.VERTEX_SHADER, '#version 300 es\nin vec2 a;void main(){gl_Position=vec4(a,0,1);}'))
      g.attachShader(pr, shader(g.FRAGMENT_SHADER, `#version 300 es\n#define OBJ ${o.n}\n#define AA ${aa}\n${glsl}`))
      g.linkProgram(pr)
      g.useProgram(pr)
      g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer())
      g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW)
      g.enableVertexAttribArray(0)
      g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0)
      const U = (k: string) => g.getUniformLocation(pr, k)
      const strip = document.createElement('canvas')
      strip.width = size * n
      strip.height = size
      const c = strip.getContext('2d')!
      g.viewport(0, 0, size, size)
      for (let i = 0; i < n; i++) {
        g.uniform2f(U('uRes'), size, size)
        g.uniform1f(U('uRot'), o.rot + (i / n) * o.sweep)
        g.uniform1f(U('uTilt'), o.tilt)
        g.uniform1f(U('uZoom'), o.zoom)
        g.clearColor(0, 0, 0, 0)
        g.clear(g.COLOR_BUFFER_BIT)
        g.drawArrays(g.TRIANGLES, 0, 3)
        g.finish()
        c.drawImage(cv, i * size, 0)
      }
      return [n, strip.toDataURL('image/webp', 0.86).split(',')[1]] as const
    },
    { o: shapes[name], glsl: GLSL, size: SIZE, half: HALF, aa: AA },
  )
  const file = Buffer.from(data, 'base64')
  writeFileSync(new URL(`${name}.webp`, out), file)
  console.log(`${name}: ${frames} ${frames === 1 ? 'frame' : 'frames'}, ${Math.round(file.length / 1024)} KB`)
}
await browser.close()
