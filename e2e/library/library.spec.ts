import fs from 'node:fs'
import { test, expect, type Page } from '@playwright/test'
import {
  box, canvas, events, kept, leftBehind, mountViewer, NOTHING_LEFT, openModel, showModel, waitForStillBox, whenReady,
} from '../host/controllerHost'
import { linksNotAllowed, offOriginLinks, pressEverything, watchOutbound } from './walk'

// The built library, as a host gets it: the folder scripts/build-library.mjs made, served as plain
// files, and a host page that imports `mount` from it. What is checked here is what only the built
// files can show: that they find one another wherever the folder is served from, that a viewer
// made from them sends nothing off its server whatever is pressed in it, and that it runs under
// the content security policy a careful host sets.

test.use({ locale: 'en-US', timezoneId: 'UTC', viewport: { width: 1400, height: 900 } })

const LIBRARY = '/lib/lochviewer.js'
const PAGE = '/e2e/host/controller.html'
const SIMPLE = '/test_simple.lox'
// Walls and a terrain surface calibrated to S-JTSK: the only kind of model a map source applies
// to. With the simple one alone, a viewer that would fetch map tiles has nothing to fetch them for.
const SURFACE = '/test_model2.lox'
// The switch that draws the walls with the rock texture the viewer is published with.
const RENDERED_WALLS = '3D Render model'

async function openHostPage(page: Page, query = '') {
  await page.goto(`${PAGE}?lib=${LIBRARY}${query ? `&${query}` : ''}`)
  await expect(page.locator('body')).toHaveAttribute('data-library', 'loaded', { timeout: 60_000 })
}

/**
 * Opens each menu of a viewer's compact strip and presses every item in it, opening the menu again
 * where an item closed it. The walk presses the strip's buttons; an item chosen closes its menu,
 * and a menu opened by the walk is closed again by its next press, so the items are pressed here.
 */
async function pressStripMenus(page: Page, id: string) {
  const viewer = box(page, id)
  const menus = viewer.getByRole('toolbar', { name: 'View controls' }).locator('[aria-haspopup="menu"]')
  const pressed: string[] = []
  for (let m = 0; m < await menus.count(); m++) {
    const button = menus.nth(m)
    await button.click()
    const count = await viewer.getByRole('menu').locator('button').count()
    for (let i = 0; i < count; i++) {
      if (await viewer.getByRole('menu').count() === 0) await button.click()
      const item = viewer.getByRole('menu').locator('button').nth(i)
      pressed.push(`${await button.getAttribute('aria-label')}|${await item.getAttribute('aria-label') ?? await item.innerText()}`)
      await item.click({ timeout: 5000 })
    }
    if (await viewer.getByRole('menu').count()) await page.keyboard.press('Escape')
  }
  return pressed
}

/** Fails the test if the page opens a message box of the browser, by any route. */
function recordDialogs(page: Page) {
  const seen: string[] = []
  page.on('dialog', dialog => { seen.push(`${dialog.type()}: ${dialog.message()}`); void dialog.dismiss() })
  return seen
}

test('the module gives a host mount, the interface number and the error class, and nothing else', async ({ page }) => {
  await openHostPage(page)
  const given = await page.evaluate(() => {
    const { library } = (window as unknown as { __lv: { library: Record<string, unknown> } }).__lv
    return { names: Object.keys(library).sort(), api: library.API_VERSION, mount: typeof library.mount, error: typeof library.ControllerError }
  })
  expect(given).toEqual({ names: ['API_VERSION', 'ControllerError', 'mount'], api: 1, mount: 'function', error: 'function' })
})

test('a viewer made from the built files shows a model, fetching its worker and its fonts from beside its script', async ({ page, context, baseURL }) => {
  const watch = await watchOutbound(context, baseURL!)
  await openHostPage(page)
  await mountViewer(page, 'box-a', { chrome: 'full' })
  const ready = await whenReady(page, 'box-a')
  expect(ready).toMatchObject({ failed: false, value: { api: 1, viewer: 'dankez-caveview' } })
  const loaded = await showModel(page, 'box-a', SURFACE)
  expect(loaded).toMatchObject({ openId: 1, format: '.lox', stations: 4, stationRefs: true })
  expect(loaded.layers).toEqual(expect.arrayContaining(['scraps', 'terrain']))
  expect((await waitForStillBox(page, 'box-a')).length).toBeGreaterThan(20_000)
  await page.evaluate(() => document.fonts.ready)
  // The icons are drawn with the icon font, not as the words that name them.
  expect(await page.evaluate(() => Array.from(document.fonts).map(face => `${face.family.replace(/"/g, '')}:${face.status}`).sort()))
    .toEqual(['LochViewer Inter:loaded', 'LochViewer JetBrains Mono:loaded', 'LochViewer Material Symbols:loaded'])
  const requested = watch.requested()
  // The model is read in one worker and its terrain surface shaded in another.
  expect(requested.filter(path => /worker/.test(path)).sort()).toEqual([
    expect.stringMatching(/^\/lib\/assets\/parser\.worker-[\w-]+\.js$/),
    expect.stringMatching(/^\/lib\/assets\/terrainShading\.worker-[\w-]+\.js$/),
  ])
  expect(requested.filter(path => /\.woff2$/.test(path)).sort()).toEqual([
    expect.stringMatching(/^\/lib\/assets\/InterVariable-[\w-]+\.woff2$/),
    expect.stringMatching(/^\/lib\/assets\/JetBrainsMono-[\w-]+\.woff2$/),
    expect.stringMatching(/^\/lib\/assets\/MaterialSymbolsOutlined-subset-[\w-]+\.woff2$/),
  ])
  // Everything the page asked for is the host page, the model the page fetched, or the library's own.
  expect(requested.filter(path => !path.startsWith('/lib/') && !path.startsWith('/e2e/host/') && path !== SURFACE)).toEqual([])
  expect(await watch.sweep(page)).toEqual([])
})

test.describe('assetBase', () => {
  test('a viewer told where its files are fetches its worker, its fonts and its texture from there', async ({ page, context, baseURL }) => {
    const watch = await watchOutbound(context, baseURL!)
    await openHostPage(page)
    await mountViewer(page, 'box-a', { chrome: 'full', assetBase: '/files' })
    await showModel(page, 'box-a', SIMPLE)
    await page.evaluate(() => document.fonts.ready)
    // The wall texture is fetched when the textured walls are switched on.
    const viewer = box(page, 'box-a')
    await viewer.getByRole('navigation', { name: 'Control categories' }).getByRole('button', { name: 'Cave & Model' }).click()
    const details = viewer.locator('.nav-panel').getByRole('button', { name: /Details/ })
    for (let i = 0; i < await details.count(); i++) await details.nth(i).click()
    await viewer.getByRole('switch', { name: RENDERED_WALLS }).click()
    await expect.poll(() => watch.requested().filter(path => /cave_limestone/.test(path))).toEqual(['/files/assets/cave_limestone.webp'])
    const requested = watch.requested()
    const own = requested.filter(path => /worker|\.woff2$|cave_limestone/.test(path))
    expect(own.filter(path => path.startsWith('/lib/'))).toEqual([])
    expect(own.filter(path => /parser\.worker/.test(path))).toEqual([expect.stringMatching(/^\/files\/assets\/parser\.worker-[\w-]+\.js$/)])
    expect(own.filter(path => /\.woff2$/.test(path))).toHaveLength(3)
    fs.writeFileSync(test.info().outputPath('requested.txt'), requested.join('\n') + '\n')
  })

  test('a folder that does not hold them: the open fails with worker_failed, which is not the file\'s fault', async ({ page }) => {
    await openHostPage(page)
    await mountViewer(page, 'box-a', { assetBase: '/nowhere/' })
    await whenReady(page, 'box-a')
    const outcome = await openModel(page, 'box-a', SIMPLE)
    expect(outcome).toMatchObject({ failed: true, name: 'ControllerError', code: 'worker_failed' })
    expect((await events(page, 'box-a', 'error')).map(error => [error.code, error.openId])).toEqual([['worker_failed', 1]])
    // A viewer beside it, left to find its files by itself, is not affected.
    await mountViewer(page, 'box-b')
    await showModel(page, 'box-b', SIMPLE)
  })
})

test('a library imported from another origin than the page\'s refuses to mount, and fetches none of its own files', async ({ page, baseURL }) => {
  // The same server under another name is another origin.
  const elsewhere = new URL(LIBRARY, baseURL!.replace('127.0.0.1', 'localhost')).href
  const requested: string[] = []
  page.on('request', request => { requested.push(request.url()) })
  await page.goto(`${PAGE}?lib=${encodeURIComponent(elsewhere)}`)
  await expect(page.locator('body')).toHaveAttribute('data-library', 'loaded', { timeout: 60_000 })
  // With its files left beside the script, and with a folder of the page's own server named for them.
  for (const [id, options] of [['box-a', { chrome: 'full' }], ['box-b', { chrome: 'full', assetBase: '/files' }]] as const) {
    const outcome = await page.evaluate(([id, options]) => (window as unknown as { __lv: { mount(id: string, options: object): unknown } }).__lv.mount(id, options), [id, options] as const)
    expect(outcome).toMatchObject({ failed: true, name: 'ControllerError', code: 'invalid_argument', detail: expect.stringMatching(/script was loaded from is not on the page's own origin/) })
    expect(await page.evaluate(id => document.getElementById(id)!.shadowRoot, id)).toBeNull()
  }
  await page.waitForTimeout(1500)
  expect(requested.filter(address => /worker|\.woff2$|cave_limestone/.test(address))).toEqual([])
  // Only the script and the parts it imports came from the other origin.
  const fromElsewhere = requested.filter(address => address.startsWith(new URL(elsewhere).origin))
  expect(fromElsewhere.filter(address => !/\/lib\/(lochviewer|assets\/(viewer|vendor-[\w-]+)-[\w-]+)\.js$/.test(address))).toEqual([])
})

test('themed viewers from the built files: a colour that would fetch is refused, and dark, light and own colours fetch nothing off the origin', async ({ page, context, baseURL }) => {
  const watch = await watchOutbound(context, baseURL!)
  await openHostPage(page)
  const fetching = 'var(--lv-test, url(https://lochviewer-test.invalid/theme.png))'
  for (const colors of [{ background: fetching }, { legs: fetching }, { stations: 'currentColor' }, { box: 'color-mix(in srgb, red, blue)' }]) {
    expect((await mountViewer(page, 'box-a', { chrome: 'full', theme: { base: 'dark', colors } }))?.code, JSON.stringify(colors)).toBe('invalid_argument')
  }
  const themes: [string, unknown][] = [
    ['dark', 'dark'],
    ['light', 'light'],
    ['own', { base: 'light', colors: { background: 'rgb(20 40 60)', legs: 'orange', splays: '#0f0', stations: 'hsl(330, 90%, 60%)', stationLabels: '#ffffff', box: '#ff0' } }],
  ]
  for (const [name, theme] of themes) {
    expect(await mountViewer(page, 'box-a', { chrome: 'compact', theme, view: { stationLabels: true, box: true } })).toBeNull()
    await showModel(page, 'box-a', SIMPLE)
    await waitForStillBox(page, 'box-a')
    await box(page, 'box-a').screenshot({ path: test.info().outputPath(`theme-${name}.png`) })
    const failed = await page.evaluate(() => {
      const c = (window as unknown as { __lv: { controller(id: string): { setTheme(t: unknown): void } } }).__lv.controller('box-a')
      try { c.setTheme({ base: 'dark', colors: { background: 'var(--lv-test, url(https://lochviewer-test.invalid/set.png))' } }); return null } catch (e) { return (e as { code: string }).code }
    })
    expect(failed).toBe('invalid_argument')
    await page.evaluate(() => (window as unknown as { __lv: { destroy(id: string): void } }).__lv.destroy('box-a'))
  }
  await page.waitForTimeout(1000)
  expect(await watch.sweep(page)).toEqual([])
})

for (const model of [SIMPLE, SURFACE]) {
  test(`a viewer with its full interface (${model}): no request leaves the origin whatever is pressed, no message box, nothing stored`, async ({ page, context, baseURL, browserName }) => {
    // The model with walls and a terrain surface, drawn in software, takes WebKit most of an hour to walk.
    test.setTimeout((model === SURFACE ? 75 : 40) * 60_000)
    const watch = await watchOutbound(context, baseURL!)
    const dialogs = recordDialogs(page)
    await openHostPage(page)
    await mountViewer(page, 'box-a', { chrome: 'full', language: 'en' })
    await showModel(page, 'box-a', model)
    await waitForStillBox(page, 'box-a')
    const viewer = box(page, 'box-a')

    // The station card, or the card of a point of the model: pressed for in a few places of the plan.
    const area = (await canvas(page, 'box-a').boundingBox())!
    await page.mouse.click(area.x + area.width * 0.85, area.y + area.height * 0.5)
    await page.keyboard.press('1')
    await waitForStillBox(page, 'box-a')
    for (const [fx, fy] of [[0.5, 0.5], [0.45, 0.55], [0.55, 0.45], [0.5, 0.6], [0.4, 0.5]]) {
      if (await viewer.locator('.station-detail-card').count()) break
      await page.mouse.click(area.x + area.width * fx, area.y + area.height * fy)
      await page.waitForTimeout(browserName === 'webkit' ? 1500 : 500)
    }
    // Every view preset and shortcut the keyboard offers, each toggle pressed twice.
    for (const key of ['1', '2', '3', '4', 'o', 'o', 'c', 'c', 'h', 'h']) await page.keyboard.press(key)

    const links = new Set<string>()
    const { pressed, missed } = await pressEverything(page, 'box-a', links)
    expect(pressed.length, 'controls pressed').toBeGreaterThan(40)
    // Then the compact strip, every control and every menu of it, in a viewer of its own beside it
    // at a phone's width (its controls folded into menus) and in this one at full width.
    await page.evaluate(() => { const b = document.getElementById('box-b')!; b.style.width = '360px'; b.style.height = '640px' })
    await mountViewer(page, 'box-b', { chrome: 'compact', language: 'en' })
    await showModel(page, 'box-b', model)
    const phone = await pressEverything(page, 'box-b', links)
    const phoneMenus = await pressStripMenus(page, 'box-b')
    await page.evaluate(() => (window as unknown as { __lv: { controller(id: string): { setChrome(level: string): void } } }).__lv.controller('box-a').setChrome('compact'))
    const strip = await pressEverything(page, 'box-a', links)
    const stripMenus = await pressStripMenus(page, 'box-a')
    fs.writeFileSync(test.info().outputPath('controls-pressed.txt'), [
      ...pressed, '', 'compact, phone width:', ...phone.pressed, ...phoneMenus, '', 'compact:', ...strip.pressed, ...stripMenus, '',
      'not pressed:', ...missed, ...phone.missed, ...strip.missed, '', 'links off the origin:', ...links,
    ].join('\n') + '\n')
    const stripButton = /^BUTTON\|\|(Stations|Station names|Splays|Passage walls from the survey|Drawn walls|Entrances|Plan|Elevation looking \w+|Orthographic projection|Colouring|Layers|Views)\|/
    expect(strip.pressed.filter(label => stripButton.test(label)).length, 'strip controls pressed').toBeGreaterThanOrEqual(11)
    // At a phone's width the strip, with its switch to the slim toolbar at the end, folds the station
    // layers into the layers menu too; the slim toolbar shows them again.
    expect(phone.pressed.filter(label => stripButton.test(label)).length, 'strip controls pressed at a phone\'s width').toBeGreaterThanOrEqual(6)
    // Every item of every menu: the six colourings, and at the phone's width the five views too.
    expect(stripMenus, 'strip menu items pressed').toHaveLength(6)
    expect(phoneMenus.length, 'strip menu items pressed at a phone\'s width').toBeGreaterThanOrEqual(11)
    // The language, by every switch that offers it.
    for (const lang of ['SK', 'DE', 'FR', 'EN']) {
      const buttons = viewer.getByRole('button', { name: lang, exact: true })
      for (let i = 0; i < await buttons.count(); i++) await buttons.nth(i).click({ timeout: 1500 }).catch(() => {})
    }

    await page.waitForTimeout(3000)
    await offOriginLinks(page, 'box-a', links)
    expect.soft(await watch.sweep(page), 'requests that left the origin').toEqual([])
    expect.soft(linksNotAllowed(links), 'links to another site').toEqual([])
    expect.soft(dialogs, 'message boxes of the browser').toEqual([])
    expect.soft((await kept(page)).dialogs, 'message boxes asked for').toEqual([])
    expect.soft(await page.evaluate(async () => ({
      local: Object.keys(localStorage), session: Object.keys(sessionStorage), databases: ((await indexedDB.databases?.()) ?? []).map(db => db.name), cookies: document.cookie,
    })), 'what the viewer stored in the browser').toEqual({ local: [], session: [], databases: [], cookies: '' })
    // No map source is offered at all, nor a share link.
    expect.soft(await viewer.locator('option[value^="wms-"]').count(), 'map sources offered').toBe(0)
    expect.soft(await viewer.getByRole('button', { name: 'Share', exact: true }).count(), 'share buttons').toBe(0)
  })
}

test('under a content security policy that allows the page\'s own server only, inline styles included, the viewer loads, draws and breaks no rule', async ({ page, browserName }) => {
  const violations: string[] = []
  await page.exposeFunction('__violation', (text: string) => { violations.push(text) })
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', event => {
      void (window as unknown as { __violation(text: string): void }).__violation(`${event.violatedDirective} ${event.blockedURI} ${event.sourceFile}:${event.lineNumber}:${event.columnNumber} [${event.sample}]`)
    })
  })
  const response = await page.goto(`${PAGE}?lib=${LIBRARY}&csp=1`)
  expect(response!.headers()['content-security-policy']).toContain("default-src 'none'")
  await expect(page.locator('body')).toHaveAttribute('data-library', 'loaded', { timeout: 60_000 })
  await mountViewer(page, 'box-a', { chrome: 'full' })
  const loaded = await showModel(page, 'box-a', SURFACE)
  expect(loaded.stations).toBe(4)
  const viewer = box(page, 'box-a')
  await expect(viewer.getByRole('group', { name: 'Quick tools' })).toBeVisible()
  // The viewer's own rules took effect: its toolbar is laid out as a row, not as unstyled text.
  expect((await viewer.locator('.topbar').boundingBox())!.height).toBeLessThan(80)
  await page.evaluate(() => document.fonts.ready)
  expect(await page.evaluate(() => Array.from(document.fonts).filter(face => face.status !== 'loaded').map(face => face.family))).toEqual([])
  expect((await waitForStillBox(page, 'box-a')).length).toBeGreaterThan(20_000)
  // The compact strip and its menus are styled by the same sheet.
  await mountViewer(page, 'box-b', { chrome: 'compact', theme: 'light' })
  await showModel(page, 'box-b', SIMPLE)
  const strip = box(page, 'box-b').getByRole('toolbar', { name: 'View controls' })
  expect((await strip.boundingBox())!.height).toBeLessThan(60)
  await strip.getByRole('button', { name: 'Colouring' }).click()
  await expect(box(page, 'box-b').getByRole('menu')).toBeVisible()
  // A station card, a measurement panel and the help window carry inline layout of their own.
  const tools = viewer.getByRole('group', { name: 'Quick tools' })
  await tools.getByRole('button', { name: /^Measurement/ }).click()
  await expect(viewer.locator('.measurement-panel')).toBeVisible()
  // WebKit reports two kinds that are not the viewer's: the style the browser itself gives a
  // <select> of the full interface (reported against the script line that created the element; a
  // <select> on a page without a viewer is reported the same), and the stylesheet the test tool
  // puts into the page to hold animations still for a picture (reported with no script at all).
  // Every other report, and every report in another browser, is the viewer's.
  const selects = await page.evaluate(() => ['box-a', 'box-b'].reduce((n, id) => n + document.getElementById(id)!.shadowRoot!.querySelectorAll('select').length, 0))
  let allowed = browserName === 'webkit' ? selects : 0
  const ours = violations.filter(v => {
    if (browserName !== 'webkit') return true
    if (/^style-src-elem inline :\d+:\d+ /.test(v)) return false
    if (/^style-src-attr inline \S+vendor-react-[\w-]+\.js:\d+:\d+ \[\]$/.test(v) && allowed > 0) { allowed--; return false }
    return true
  })
  expect(ours).toEqual([])
})

test('three keeps to itself: the library sets no global of the page, and a page with a three of its own sees no warning', async ({ page }) => {
  const warnings: string[] = []
  page.on('console', message => { if (/three/i.test(message.text())) warnings.push(message.text()) })
  await openHostPage(page)
  expect(await page.evaluate(() => 'lochviewer: ' + String((window as unknown as { __THREE__?: string }).__THREE__))).toBe('lochviewer: undefined')
  await mountViewer(page, 'box-a')
  await showModel(page, 'box-a', SIMPLE)
  expect(await page.evaluate(() => (window as unknown as { __THREE__?: string }).__THREE__)).toBeUndefined()
  // A page whose own three has set the global first.
  const other = await page.context().newPage()
  other.on('console', message => { if (/three/i.test(message.text())) warnings.push(message.text()) })
  await other.addInitScript(() => { (window as unknown as { __THREE__: string }).__THREE__ = '150' })
  await openHostPage(other)
  await mountViewer(other, 'box-a')
  await showModel(other, 'box-a', SIMPLE)
  expect(await other.evaluate(() => (window as unknown as { __THREE__?: string }).__THREE__)).toBe('150')
  expect(warnings).toEqual([])
})

test('mounted, shown a model and destroyed five times from the built files, the page is left with what it started with', async ({ page }) => {
  await openHostPage(page)
  const before = await kept(page)
  for (let round = 0; round < 5; round++) {
    await mountViewer(page, 'box-a', { chrome: round % 2 ? 'none' : 'full' })
    await showModel(page, 'box-a', round % 2 ? SIMPLE : SURFACE)
    const live = await page.evaluate(() => {
      const w = window as unknown as { __lv: { destroy(id: string): void }; __kept: { contexts(): number } }
      w.__lv.destroy('box-a')
      return w.__kept.contexts()
    })
    expect(live, `drawing contexts right after destroy ${round + 1}`).toBe(0)
  }
  // The worker that shades a terrain surface is stopped by an effect's clean-up, which React runs just after
  // the viewer has left the page.
  await expect.poll(async () => leftBehind(before, await kept(page)), { timeout: 5_000 }).toEqual(NOTHING_LEFT)
})
