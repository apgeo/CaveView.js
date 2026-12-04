// Probes the phone-width layout of the application inside a shadow root: once in a narrow
// browser window, once in a narrow container on a wide page.
// Usage: node spike/probe-narrow.mjs <chromium|webkit> <outDir> [--viewport=600x900] [--size=normal|narrow]
// SPIKE_PLAYWRIGHT names another Playwright install (a path to its index.mjs) when a newer
// pair of engines than this checkout's own is wanted.
const { chromium, webkit } = await import(process.env.SPIKE_PLAYWRIGHT || '@playwright/test')
import fs from 'fs'

const [engine, outDir, ...flags] = process.argv.slice(2)
const flag = (name, fallback) => (flags.find(f => f.startsWith(`--${name}=`)) || `--${name}=${fallback}`).split('=')[1]
const [vw, vh] = flag('viewport', '600x900').split('x').map(Number)
const size = flag('size', 'normal')
const tag = `${vw}x${vh}-${size}`
fs.mkdirSync(outDir, { recursive: true })
const results = { engine, viewport: [vw, vh], size, console: [] }
const save = () => fs.writeFileSync(`${outDir}/narrow-${tag}.json`, JSON.stringify(results, null, 1))

const type = engine === 'webkit' ? webkit : chromium
const browser = await type.launch({
  args: engine === 'webkit' ? [] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
})
const page = await browser.newPage({ viewport: { width: vw, height: vh }, locale: 'en-US' })
page.setDefaultTimeout(8000)
page.on('pageerror', e => results.console.push(`[pageerror] ${e.message.slice(0, 240)}`))
const sleep = ms => page.waitForTimeout(ms)
const shadowEval = (fn, arg) => page.evaluate(fn, arg)

try {
  await page.goto(`http://127.0.0.1:5302/spike/shadow.html?instances=2&model=/test_model2.lox${size === 'narrow' ? '&size=narrow' : ''}`)
  await page.waitForFunction(() => window.__spike?.instances[0] && (window.__spike.instances[0].shadow || window.__spike.instances[0].host).querySelector('#main-cave-canvas canvas'), null, { timeout: 180000 })
  await sleep(5000)
  await page.evaluate(() => document.getElementById('viewer-a').scrollIntoView({ block: 'start' }))
  await sleep(500)
  await page.screenshot({ path: `${outDir}/narrow-${tag}-1-loaded.png` })

  results.layout = await shadowEval(() => {
    const s = window.__spike.instances[0].shadow, root = window.__spike.instances[0].root.getBoundingClientRect()
    const launcher = s.querySelector('.nav-mobile-launcher')
    const side = s.querySelector('.navigation-sidebar')
    return {
      root: [Math.round(root.width), Math.round(root.height)],
      launcherShown: !!launcher && !launcher.hidden && getComputedStyle(launcher).display !== 'none',
      launcherHiddenAttr: launcher?.hidden ?? null, launcherDisplay: launcher ? getComputedStyle(launcher).display : null,
      sidebarWidth: side ? Math.round(side.getBoundingClientRect().width) : null,
      sidebarPosition: side ? getComputedStyle(side).position : null,
      topbarHiddenParts: Array.from(s.querySelectorAll('.topbar .hide-mobile-flex')).map(e => getComputedStyle(e).display),
      matchMediaSaysMobile: window.matchMedia('(max-width: 768px)').matches,
    }
  })
  save()

  // open the phone-width drawer if the layout offers it
  const launcher = page.locator('#viewer-a .nav-mobile-launcher')
  results.drawer = { offered: await launcher.isVisible().catch(() => false) }
  if (results.drawer.offered) {
    await launcher.click()
    await sleep(800)
    await page.screenshot({ path: `${outDir}/narrow-${tag}-2-drawer.png` })
    Object.assign(results.drawer, await shadowEval(() => {
      const s = window.__spike.instances[0].shadow, sb = window.__spike.instances[1].shadow
      return {
        inertInDocument: Array.from(document.querySelectorAll('[inert]')).map(e => `${e.tagName}#${e.id}`),
        inertInsideA: Array.from(s.querySelectorAll('[inert]')).map(e => `${e.tagName}.${String(e.className).slice(0, 30)}`),
        inertInsideB: sb.querySelectorAll('[inert]').length,
        hostInert: window.__spike.instances[0].host.inert,
        focusInA: s.activeElement ? `${s.activeElement.tagName}[${s.activeElement.getAttribute('aria-label') || ''}]` : null,
        documentActive: `${document.activeElement?.tagName}#${document.activeElement?.id}`,
      }
    }))
    // is the host page still usable?
    try {
      await page.evaluate(() => { window.__hostClicks = 0; document.getElementById('host-para-a').addEventListener('click', () => window.__hostClicks++) })
      await page.locator('#host-para-a').click({ timeout: 3000, position: { x: 5, y: 5 } })
      results.drawer.hostParagraphClick = await page.evaluate(() => window.__hostClicks) ? 'reached' : 'click did not arrive'
    } catch (e) { results.drawer.hostParagraphClick = `blocked: ${String(e.message).split('\n')[0].slice(0, 100)}` }
    results.drawer.stillOpenAfterHostClick = await shadowEval(() => !!window.__spike.instances[0].shadow.querySelector('.navigation-sidebar.is-mobile-open'))

    // Tab must walk the drawer's controls; record where focus goes on six presses
    await shadowEval(() => window.__spike.instances[0].shadow.querySelector('.nav-panel-header button')?.focus())
    const walk = []
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab')
      walk.push(await shadowEval(() => {
        const a = window.__spike.instances[0].shadow.activeElement
        return a ? (a.getAttribute('aria-label') || a.textContent || a.tagName).trim().slice(0, 24) : `outside (${document.activeElement?.tagName}#${document.activeElement?.id})`
      }))
    }
    results.drawer.tabWalk = walk
    await page.keyboard.press('Escape')
    await sleep(500)
    results.drawer.closedByEscape = await shadowEval(() => !window.__spike.instances[0].shadow.querySelector('.navigation-sidebar.is-mobile-open'))
    results.drawer.inertAfterClose = await shadowEval(() => document.querySelectorAll('[inert]').length + window.__spike.instances[0].shadow.querySelectorAll('[inert]').length)
  }
} catch (e) {
  results.error = String(e.message || e).slice(0, 400)
}
save()
await browser.close()
console.log(JSON.stringify(results, null, 1))
