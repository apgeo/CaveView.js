// A picture of the application as the page itself, in a window the size of the test page's
// viewer box, to lay beside the picture of the same application inside a shadow root.
// Usage: node spike/shot-standalone.mjs <chromium|webkit> <outDir>
import fs from 'fs'
const { chromium, webkit } = await import(process.env.SPIKE_PLAYWRIGHT || '@playwright/test')
const [engine, outDir] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const type = engine === 'webkit' ? webkit : chromium
const browser = await type.launch({ args: engine === 'webkit' ? [] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: 1120, height: 640 }, locale: 'en-US' })
await page.goto('http://127.0.0.1:5302/')
await page.waitForTimeout(4000)
await page.screenshot({ path: `${outDir}/standalone-welcome.png`, timeout: 40000 })
await page.goto('http://127.0.0.1:5302/?model=/test_model2.lox')
await page.waitForSelector('#main-cave-canvas canvas', { timeout: 180000 })
await page.waitForTimeout(9000)
await page.screenshot({ path: `${outDir}/standalone-loaded.png`, timeout: 40000 })
// the same two states inside a shadow root on a page with no hostile rules, one instance
const host = await browser.newPage({ viewport: { width: 1600, height: 1000 }, locale: 'en-US' })
await host.goto('http://127.0.0.1:5302/spike/shadow.html?instances=1&hostile=0')
await host.waitForTimeout(4000)
await host.locator('#viewer-a').screenshot({ path: `${outDir}/shadow-welcome.png`, timeout: 40000 })
await host.goto('http://127.0.0.1:5302/spike/shadow.html?instances=1&hostile=1&model=/test_model2.lox')
await host.waitForFunction(() => window.__spike?.instances[0]?.shadow.querySelector('#main-cave-canvas canvas'), null, { timeout: 180000 })
await host.waitForTimeout(9000)
await host.locator('#viewer-a').screenshot({ path: `${outDir}/shadow-loaded-hostile.png`, timeout: 40000 })
await browser.close()
console.log('pictures in', outDir)
