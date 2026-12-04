// Is the host page still usable while the viewer shows its menu or its phone-width drawer?
// The main probes ask this with a short wait; on a slow engine a short wait cannot tell
// "blocked" from "slow", so this asks again with a long one and says how long it took.
// Usage: node spike/probe-hostclick.mjs <chromium|webkit> <outDir>
import fs from 'fs'
const { chromium, webkit } = await import(process.env.SPIKE_PLAYWRIGHT || '@playwright/test')
const [engine, outDir] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const results = { engine }
const type = engine === 'webkit' ? webkit : chromium
const browser = await type.launch({ args: engine === 'webkit' ? [] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const sleep = (page, ms) => page.waitForTimeout(ms)
const hostClick = async (page, selector) => {
  await page.evaluate(sel => { window.__hits = 0; document.querySelector(sel).addEventListener('click', () => window.__hits++, { once: true }) }, selector)
  const started = Date.now()
  try { await page.locator(selector).click({ timeout: 30000, position: { x: 6, y: 6 } }) } catch (e) { return `blocked after ${Date.now() - started} ms: ${String(e.message).split('\n').filter(l => /intercept|inert|stable|visible|scroll/.test(l)).slice(-2).join(' | ').slice(0, 220)}` }
  return `${await page.evaluate(() => window.__hits) ? 'reached' : 'click sent but not received'} in ${Date.now() - started} ms`
}
const loaded = page => page.waitForFunction(() => window.__spike?.instances[0]?.shadow.querySelector('#main-cave-canvas canvas'), null, { timeout: 180000 })
try {
  // 1. the surface menu, opened without the top layer and then with it
  let page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, locale: 'en-US' })
  await page.goto('http://127.0.0.1:5302/spike/shadow.html?instances=1&model=/test_model2.lox')
  await loaded(page)
  await sleep(page, 6000)
  results.idle = await hostClick(page, '#host-title')
  await page.evaluate(() => window.__spike.instances[0].shadow.querySelector('dialog.viewer-surface-menu').show())
  await sleep(page, 1500)
  results.menuOpenNotModal = await hostClick(page, '#host-title')
  await page.screenshot({ path: `${outDir}/hostclick-menu.png`, timeout: 40000 }).catch(() => {})
  await page.evaluate(() => { const d = window.__spike.instances[0].shadow.querySelector('dialog.viewer-surface-menu'); d.close(); d.showModal() })
  await sleep(page, 1500)
  results.menuOpenModal = await hostClick(page, '#host-title')
  await page.close()

  // 2. the phone-width drawer in a narrow box on a wide page
  page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, locale: 'en-US' })
  await page.goto('http://127.0.0.1:5302/spike/shadow.html?instances=1&size=narrow&model=/test_model2.lox')
  await loaded(page)
  await sleep(page, 6000)
  await page.locator('#viewer-a .nav-mobile-launcher').click({ timeout: 30000 })
  await sleep(page, 1500)
  results.drawerOpen = await page.evaluate(() => !!window.__spike.instances[0].shadow.querySelector('.navigation-sidebar.is-mobile-open'))
  results.hostWhileDrawerOpen = await hostClick(page, '#host-para-a')
  results.inertInDocument = await page.evaluate(() => document.querySelectorAll('[inert]').length)
} catch (e) { results.error = String(e.message || e).slice(0, 400) }
fs.writeFileSync(`${outDir}/hostclick.json`, JSON.stringify(results, null, 1))
console.log(JSON.stringify(results, null, 1))
await browser.close()
