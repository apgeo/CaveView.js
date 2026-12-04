// Does scrolling the host page, or resizing the viewer's box, move the camera the user has set?
// Usage: node spike/probe-scroll.mjs <chromium|webkit> <outDir> <label>
import fs from 'fs'
const { chromium, webkit } = await import(process.env.SPIKE_PLAYWRIGHT || '@playwright/test')
const [engine, outDir, label = 'run'] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const results = { engine, label }
const type = engine === 'webkit' ? webkit : chromium
const browser = await type.launch({ args: engine === 'webkit' ? [] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, locale: 'en-US' })
const sleep = ms => page.waitForTimeout(ms)
const camera = () => page.evaluate(() => {
  const canvas = window.__spike.instances[0].shadow.querySelector('#main-cave-canvas canvas')
  const { camera, size } = window.__spike.r3f.get(canvas).store.getState()
  const d = camera.getWorldDirection(camera.position.clone())
  const r = canvas.getBoundingClientRect()
  return { dir: [d.x, d.y, d.z].map(v => Math.round(v * 100) / 100), pos: camera.position.toArray().map(v => Math.round(v * 10) / 10), canvas: [r.left, r.top, r.width, r.height].map(Math.round), sizeTop: Math.round(size.top) }
})
const same = (a, b) => JSON.stringify([a.dir, a.pos]) === JSON.stringify([b.dir, b.pos])
try {
  await page.goto('http://127.0.0.1:5302/spike/shadow.html?instances=1&model=/test_model2.lox')
  await page.waitForFunction(() => { const c = window.__spike?.instances[0]?.shadow.querySelector('#main-cave-canvas canvas'); return c && window.__spike.r3f.get(c) }, null, { timeout: 180000 })
  await sleep(7000)
  const start = await camera()
  const [x, y, w, h] = start.canvas
  await page.mouse.move(x + w * 0.72, y + h * 0.3)
  await page.mouse.down()
  await page.mouse.move(x + w * 0.72 + 110, y + h * 0.3 + 25, { steps: 8 })
  await page.mouse.up()
  await sleep(4000)
  const turned = await camera()
  await sleep(4000)
  const waited = await camera()
  await page.evaluate(() => window.scrollTo(0, 200))
  await sleep(5000)
  const scrolled = await camera()
  await page.evaluate(() => { document.getElementById('viewer-a').style.width = '900px' })
  await sleep(5000)
  const resized = await camera()
  Object.assign(results, {
    start: start.dir, turned: turned.dir, turnedByDrag: !same(start, turned),
    keptWhileWaiting: same(turned, waited), keptAcrossPageScroll: same(waited, scrolled), afterScroll: scrolled.dir,
    keptAcrossBoxResize: same(scrolled, resized), afterResize: resized.dir,
    measuredTop: [waited.sizeTop, scrolled.sizeTop], canvasAfterResize: resized.canvas,
  })
  await page.screenshot({ path: `${outDir}/scroll-${label}.png`, timeout: 40000 }).catch(() => {})
} catch (e) { results.error = String(e.message || e).slice(0, 400) }
fs.writeFileSync(`${outDir}/scroll-${label}.json`, JSON.stringify(results, null, 1))
console.log(JSON.stringify(results))
await browser.close()
