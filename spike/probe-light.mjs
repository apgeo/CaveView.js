// The same host page with the application rendered straight into the page (no shadow root):
// records what its rules do to the host and what the host's rules do to it.
// Usage: node spike/probe-light.mjs <chromium|webkit> <outDir>
// SPIKE_PLAYWRIGHT names another Playwright install (a path to its index.mjs) when a newer
// pair of engines than this checkout's own is wanted.
const { chromium, webkit } = await import(process.env.SPIKE_PLAYWRIGHT || '@playwright/test')
import fs from 'fs'
const [engine, outDir] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const type = engine === 'webkit' ? webkit : chromium
const browser = await type.launch({ args: engine === 'webkit' ? [] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, locale: 'en-US' })
page.setDefaultTimeout(8000)
const out = {}
for (const hostile of ['1', '0']) {
  await page.goto(`http://127.0.0.1:5302/spike/shadow.html?defer=1&mode=light&instances=1&hostile=${hostile}`)
  await page.waitForFunction(() => window.__spike && window.__mountAll)
  await page.waitForTimeout(800)
  await page.evaluate(() => { window.__before = window.__spike.snapshot(); window.__mountAll() })
  await page.waitForTimeout(3000)
  out[`hostile=${hostile}`] = await page.evaluate(() => {
    const a = window.__before, b = window.__spike.snapshot(), diff = []
    for (const id of Object.keys(a.rects)) if (id !== 'host-status' && JSON.stringify(a.rects[id]) !== JSON.stringify(b.rects[id])) diff.push(`rect ${id}: ${a.rects[id]} -> ${b.rects[id]}`)
    let styleChanges = 0
    const sample = []
    for (const id of Object.keys(a.styles)) for (const prop of Object.keys(a.styles[id])) if (a.styles[id][prop] !== b.styles[id][prop]) { styleChanges++; if (sample.length < 14) sample.push(`${id}.${prop}: ${a.styles[id][prop].slice(0, 30)} -> ${b.styles[id][prop].slice(0, 30)}`) }
    return { rectChanges: diff, styleChanges, sample, bodyOverflow: getComputedStyle(document.body).overflow, lang: [a.lang, b.lang], scroll: [a.scroll, b.scroll] }
  })
  await page.screenshot({ path: `${outDir}/light-hostile${hostile}.png`, fullPage: true })
}
fs.writeFileSync(`${outDir}/light.json`, JSON.stringify(out, null, 1))
console.log(JSON.stringify(out, null, 1))
await browser.close()
