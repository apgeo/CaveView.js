// Checks the main probe does not reach: turning and zooming the model with the pointer (page
// scrolled and not), typing in one of the viewer's own text fields, what the page sees as the
// target of an event that starts inside the viewer, and the surface menu after it has painted.
// Usage: node spike/probe-extra.mjs <chromium|webkit> <outDir>
import fs from 'fs'
const { chromium, webkit } = await import(process.env.SPIKE_PLAYWRIGHT || '@playwright/test')

const [engine, outDir] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const results = { engine, console: [] }
const save = () => fs.writeFileSync(`${outDir}/extra.json`, JSON.stringify(results, null, 1))
const type = engine === 'webkit' ? webkit : chromium
const browser = await type.launch({ args: engine === 'webkit' ? [] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
results.browserVersion = browser.version()
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, locale: 'en-US' })
page.setDefaultTimeout(10000)
page.on('pageerror', e => results.console.push(`[pageerror] ${e.message.slice(0, 240)}`))
const sleep = ms => page.waitForTimeout(ms)
const shot = name => page.screenshot({ path: `${outDir}/extra-${name}.png`, timeout: 40000 }).catch(e => results.console.push(`[screenshot ${name}] ${String(e.message).slice(0, 100)}`))

const camera = i => page.evaluate(i => {
  const s = window.__spike.instances[i].shadow
  const canvas = s.querySelector('#main-cave-canvas canvas')
  const { camera } = window.__spike.r3f.get(canvas).store.getState()
  const d = camera.getWorldDirection(camera.position.clone())
  const r = canvas.getBoundingClientRect()
  return { dir: [d.x, d.y, d.z].map(v => Math.round(v * 1000) / 1000), pos: camera.position.toArray().map(v => Math.round(v * 100) / 100), zoom: Math.round(camera.zoom * 1000) / 1000, canvas: [r.left, r.top, r.width, r.height].map(Math.round) }
}, i)
const differs = (a, b) => JSON.stringify(a) !== JSON.stringify(b)

try {
  await page.goto('http://127.0.0.1:5302/spike/shadow.html?model=/test_model2.lox')
  await page.waitForFunction(() => window.__spike?.instances.length === 2 && window.__spike.instances.every(i => i.shadow.querySelector('#main-cave-canvas canvas') && window.__spike.r3f.get(i.shadow.querySelector('#main-cave-canvas canvas'))), null, { timeout: 180000 })
  await sleep(7000)

  // ---- turning and zooming, page at the top and scrolled ----
  results.pointer = {}
  for (const scrollY of [0, 170]) {
    await page.evaluate(y => window.scrollTo(0, y), scrollY)
    await sleep(800)
    const a0 = await camera(0), b0 = await camera(1)
    const [x, y, w, h] = a0.canvas
    const px = x + w * 0.72, py = y + h * 0.3
    await page.mouse.move(px, py)
    await page.mouse.down()
    await page.mouse.move(px + 110, py + 25, { steps: 8 })
    await page.mouse.up()
    await sleep(1500)
    const a1 = await camera(0)
    await page.mouse.move(px, py)
    await page.mouse.wheel(0, -400)
    await sleep(1500)
    const a2 = await camera(0), b2 = await camera(1)
    results.pointer[`scroll ${scrollY}`] = {
      dragTurnedA: differs(a0.dir, a1.dir), dirBefore: a0.dir, dirAfter: a1.dir,
      wheelZoomedA: differs(a1.pos, a2.pos) || differs(a1.zoom, a2.zoom), posBefore: a1.pos, posAfter: a2.pos, zoom: [a1.zoom, a2.zoom],
      bUntouched: !differs(b0, b2),
      pageScrollAfterWheel: await page.evaluate(() => window.scrollY),
    }
    save()
  }
  await page.evaluate(() => window.scrollTo(0, 0))
  await sleep(500)
  await shot('1-after-turning')

  // ---- what the page sees of an event that starts inside the viewer ----
  await page.evaluate(() => {
    window.__seen = []
    for (const type of ['mousedown', 'keydown']) {
      document.addEventListener(type, e => window.__seen.push({
        type, target: `${e.target?.tagName}#${e.target?.id || ''}`, origin: e.composedPath()[0]?.tagName,
        originClass: String(e.composedPath()[0]?.className || '').slice(0, 30),
      }), true)
    }
  })

  // ---- the share dialog: a text field of the viewer's own ----
  const opened = await page.evaluate(() => {
    const s = window.__spike.instances[0].shadow
    const buttons = Array.from(s.querySelectorAll('button')).filter(b => /Share as iframe/i.test(b.title + b.textContent + (b.getAttribute('aria-label') || '')))
    buttons[0]?.click()
    return buttons.length
  })
  await sleep(2500)
  results.share = { buttonsFound: opened }
  Object.assign(results.share, await page.evaluate(() => {
    const s = window.__spike.instances[0].shadow, root = window.__spike.instances[0].root.getBoundingClientRect()
    const overlay = s.querySelector('.share-overlay')
    if (!overlay) return { overlay: null }
    const r = overlay.getBoundingClientRect(), d = overlay.firstElementChild.getBoundingClientRect()
    const inside = b => b.left >= root.left - 0.5 && b.top >= root.top - 0.5 && b.right <= root.right + 0.5 && b.bottom <= root.bottom + 0.5
    const fields = Array.from(overlay.querySelectorAll('input, textarea')).map(e => ({ type: e.type, readOnly: e.readOnly, visible: e.getClientRects().length > 0 }))
    const field = Array.from(overlay.querySelectorAll('input')).find(e => ['text', 'number'].includes(e.type) && !e.readOnly && e.getClientRects().length > 0)
    field?.setAttribute('data-spike-input', '1')
    return { overlay: [r.left - root.left, r.top - root.top, r.width, r.height].map(Math.round), overlayInside: inside(r), dialogInside: inside(d), fields, field: field ? { type: field.type, value: field.value } : null }
  }))
  await shot('2-share-dialog')
  if (results.share.field) {
    const input = page.locator('#viewer-a [data-spike-input]')
    const before = { a: await camera(0), opts: await page.evaluate(() => window.__spike.instances[0].shadow.querySelector('.viewer-tool[aria-pressed]') && Array.from(window.__spike.instances[0].shadow.querySelectorAll('.viewer-tool')).map(b => b.getAttribute('aria-pressed')).join('')) }
    await input.click()
    await page.keyboard.press('End')
    for (const key of ['o', '1', 'h', 'c', '2']) { await page.keyboard.press(key); await sleep(700) }
    await sleep(1500)
    const after = { a: await camera(0), opts: await page.evaluate(() => Array.from(window.__spike.instances[0].shadow.querySelectorAll('.viewer-tool')).map(b => b.getAttribute('aria-pressed')).join('')) }
    results.share.typing = {
      valueBefore: results.share.field.value, valueAfter: await input.inputValue(),
      documentActive: await page.evaluate(() => `${document.activeElement?.tagName}#${document.activeElement?.id}`),
      shadowActive: await page.evaluate(() => window.__spike.instances[0].shadow.activeElement?.tagName),
      shortcutsFired: differs(before.a.dir, after.a.dir) || before.opts !== after.opts,
      toolbarBefore: before.opts, toolbarAfter: after.opts,
    }
    await shot('3-share-typed')
  }
  results.seenByDocument = await page.evaluate(() => window.__seen.slice(0, 4))
  await page.evaluate(() => window.__spike.instances[0].shadow.querySelector('.share-close-btn')?.click())
  await sleep(800)
  save()

  // ---- the surface menu, given time to paint ----
  await page.locator('#viewer-a').getByRole('button', { name: 'Add image to surface', exact: true }).click()
  await sleep(5000)
  results.surfaceMenu = await page.evaluate(() => {
    const s = window.__spike.instances[0].shadow, root = window.__spike.instances[0].root.getBoundingClientRect()
    const d = s.querySelector('dialog.viewer-surface-menu'), r = d.getBoundingClientRect()
    return { open: d.open, modal: d.matches(':modal'), box: [r.left - root.left, r.top - root.top, r.width, r.height].map(Math.round), fromRootRight: Math.round(root.right - r.right) }
  })
  await shot('4-surface-menu')
  await page.evaluate(() => window.__spike.instances[0].shadow.querySelector('dialog.viewer-surface-menu').close())
} catch (e) {
  results.error = String(e.message || e).slice(0, 600)
}
save()
await browser.close()
console.log(JSON.stringify(results, null, 1))
