import fs from 'node:fs'
import { test, expect, type BrowserContext, type FrameLocator, type Page } from '@playwright/test'
import { openModel, openModelFromHost, pressViewerKey, SIMPLE_MODEL, SURFACE_MODEL, twoClearStations, waitForCameraRest } from './characterisation/viewer'

// A viewer hosted by another page — opened with `?embed=true`, or handed its model with `?model=` —
// sends nothing to any server but the one it was served from, whatever is pressed in it. A map tile,
// a terrain download, a request through a public proxy or a web font would each tell another site
// that this page is showing a cave, and the map requests say where it is.
//
// Every request of the browser context is recorded (the page's, its frames', its workers', and any
// page it opens), with every websocket and the pages' own lists of loaded resources at the end. A
// request to another origin fails the test, and so does one to this server's map-forwarding routes,
// which pass the request on to the map service. Each such request is stopped before it is sent, so a
// failing run tells nobody anything either.
//
// The viewer is checked on two demo models: the simple one, and one with a terrain surface
// calibrated to S-JTSK, the only kind a map source applies to - with the simple one alone, a viewer
// that would fetch map tiles has nothing to fetch them for, and the check passes either way.

test.use({ locale: 'en-US', timezoneId: 'UTC' })

const FORWARDING_ROUTES = /\/(xyz|wms|wcs)-proxy\/|map-proxy\.php/
const TILE_CACHE_DB = 'caveview-map-tile-cache'

function sameOrigin(url: URL, origin: URL) {
  const scheme = url.protocol.replace(/^ws(s?):$/, 'http$1:')
  return scheme === origin.protocol && url.host === origin.host
}

/**
 * Records every request that would leave the page's origin, from now on, and stops it before it is
 * sent. Call before the first page is opened.
 */
async function watchOutbound(context: BrowserContext, baseURL: string) {
  const origin = new URL(baseURL)
  const outbound: string[] = []
  const leaves = (raw: string) => {
    if (/^(data|blob|about|chrome-extension):/.test(raw)) return false
    const url = new URL(raw)
    return !sameOrigin(url, origin) || FORWARDING_ROUTES.test(url.pathname)
  }
  const note = (raw: string) => { if (leaves(raw)) outbound.push(raw) }
  await context.route(url => leaves(url.href), route => {
    note(route.request().url())
    return route.abort('blockedbyclient')
  })
  await context.routeWebSocket(url => leaves(url.href), socket => {
    note(socket.url())
    return socket.close()
  })
  context.on('request', request => note(request.url()))
  // A page lists only its first 250 loaded resources unless asked for more, and a long walk loads
  // more than that.
  await context.addInitScript(() => performance.setResourceTimingBufferSize(100_000))
  return {
    outbound,
    /** Adds what each frame of the page lists as loaded, in case a request was not reported. */
    async sweep(page: Page) {
      for (const frame of page.frames()) {
        const loaded = await frame.evaluate(() => performance.getEntriesByType('resource').map(entry => entry.name)).catch(() => [] as string[])
        loaded.forEach(note)
      }
      return [...new Set(outbound)]
    },
  }
}

// Links in a hosted viewer that point to another site, each with why it may stay. A link is not a
// request, so the watch above does not see one until somebody follows it.
const ALLOWED_LINKS: { link: RegExp; why: string }[] = [
  {
    link: /^link\[canonical\] https:\/\/loch\.sss\.sk\/$/,
    why: 'a canonical link is never requested by the browser; it names the published application, nothing about the model',
  },
  {
    link: /^a https:\/\/loch\.sss\.sk\/?$/,
    why: "the help window's credit line, opened only by a person and without a referrer; it names the published application, nothing about the model",
  },
]

/** Adds to `into` every link and linked resource in the page's frames that points off its origin. */
async function collectOffOriginLinks(page: Page, into: Set<string>) {
  for (const frame of page.frames()) {
    const found = await frame.evaluate(() => {
      const out: string[] = []
      const own = location.origin
      const off = (href: string) => /^(https?|wss?):/i.test(href) && new URL(href).origin !== own
      for (const a of Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href], area[href]'))) {
        if (off(a.href)) out.push(`a ${a.href}`)
      }
      for (const link of Array.from(document.querySelectorAll<HTMLLinkElement>('link[href]'))) {
        if (off(link.href)) out.push(`link[${link.rel}] ${link.href}`)
      }
      return out
    }).catch(() => [] as string[])
    found.forEach(link => into.add(link))
  }
}

function linksNotAllowed(links: Set<string>) {
  return [...links].filter(link => !ALLOWED_LINKS.some(allowed => allowed.link.test(link)))
}

// Controls the walk below does not press: the ones that close the model or open another, open a file
// chooser, leave the page, take the whole screen, fold the sidebar away, record a video, or switch the
// language (pressed on their own at the end, since a switch renames everything already pressed).
const NOT_PRESSED = [
  /close model/i, /^(lox|ply|stl|tif)\b/i, /open file/i, /fullscreen/i, /open in new window/i,
  /^(sk|en|de|fr)$/i, /privacy/i, /select \.tif/i, /record/i, /collapse to icons/i,
]
// A window open on top of the page: its controls are walked first, then it is put away.
const WINDOWS = '[role="dialog"], [aria-modal="true"], .share-overlay'
// The language switches, wherever they are and whatever the interface's language is.
const LANGUAGE_GROUPS = '[aria-label="Language"], [aria-label="Jazyk"], [aria-label="Langue"], [aria-label="Sprache"], .viewer-language-bar'


// How long a press may wait for its control. A model with walls and a terrain surface, drawn in
// software, keeps WebKit busy for seconds at a time, and a shorter wait gives up on controls that
// are there and enabled.
const PRESS_TIMEOUT_MS = 5000

// Pressed last in each round, so that a window's own controls are pressed before it is closed.
const CLOSERS = /close|✕|×|cancel|exit|remove/i

/**
 * Presses every visible, enabled control, round after round, until a round finds none it has not
 * pressed (panels and details opened by one round are walked by the next). A select is set to each
 * of its options in turn. Adds what it pressed to `pressed`, and a control it could not press, with
 * the reason, to `missed`.
 */
async function pressRounds(page: Page, pressed: Set<string>, missed: Map<string, string>, links: Set<string>) {
  const attempts = new Map<string, number>()
  for (let round = 0; round < 40; round++) {
    // The links of every window and panel this round shows.
    await collectOffOriginLinks(page, links)
    const { inWindow, controls } = await page.evaluate(({ skip, windows, languages }) => {
      const patterns = skip.map(source => new RegExp(source, 'i'))
      const shown = (el: Element) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'
      const open = Array.from(document.querySelectorAll(windows)).filter(shown)
      const scope: ParentNode = open.length > 0 ? open[open.length - 1] : document
      const selector = 'button, [role="button"], [role="switch"], [role="tab"], [role="menuitem"], [role="radio"], input[type="checkbox"], input[type="radio"], select, summary'
      const counts = new Map<string, number>()
      const found: { id: string; label: string; tag: string; options: string[] }[] = []
      let next = Number(document.body.dataset.outboundNext || '0')
      for (const el of Array.from(scope.querySelectorAll<HTMLElement>(selector))) {
        if (el.closest('a[href]') || (el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') continue
        if (!shown(el) || el.closest(languages)) continue
        // The section switches are walked one by one, each with what it shows.
        if (el.closest('[aria-label="Control categories"]')) continue
        const label = (el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80)
        if (patterns.some(p => p.test(label))) continue
        const region = el.closest('[aria-label]')?.getAttribute('aria-label') || ''
        const base = `${el.tagName}|${el.getAttribute('role') || ''}|${region}|${label}`
        const n = (counts.get(base) || 0) + 1
        counts.set(base, n)
        if (!el.dataset.outboundProbe) el.dataset.outboundProbe = String(next++)
        const options = el instanceof HTMLSelectElement ? Array.from(el.options).map(o => o.value) : []
        found.push({ id: el.dataset.outboundProbe, label: `${base}#${n}`, tag: el.tagName.toLowerCase(), options })
      }
      document.body.dataset.outboundNext = String(next)
      return { inWindow: open.length > 0, controls: found }
    }, { skip: NOT_PRESSED.map(p => p.source), windows: WINDOWS, languages: LANGUAGE_GROUPS })
    const fresh = controls.filter(c => !pressed.has(c.label) && (attempts.get(c.label) || 0) < 3)
    if (fresh.length === 0) {
      if (!inWindow) return
      // Everything in the window is pressed: put it away, by Escape or else by its backdrop.
      await page.keyboard.press('Escape')
      if (await page.locator(WINDOWS).filter({ visible: true }).count()) await page.mouse.click(5, 360)
      if (await page.locator(WINDOWS).filter({ visible: true }).count()) return
      continue
    }
    fresh.sort((a, b) => Number(CLOSERS.test(a.label)) - Number(CLOSERS.test(b.label)))
    for (const control of fresh) {
      attempts.set(control.label, (attempts.get(control.label) || 0) + 1)
      const element = page.locator(`[data-outbound-probe="${control.id}"]`)
      try {
        if (control.tag === 'select') {
          for (const value of control.options) await element.selectOption(value, { timeout: PRESS_TIMEOUT_MS })
        } else {
          await element.click({ timeout: PRESS_TIMEOUT_MS })
        }
        pressed.add(control.label)
        missed.delete(control.label)
      } catch (error) {
        // Gone, covered (by a window another press opened) or replaced since it was listed: the
        // next round lists what is there then, and tries again.
        const why = String(error).split('\n').find(line => /intercepts|not visible|not enabled|detached|outside/.test(line)) || String(error).split('\n')[0]
        missed.set(control.label, why.trim().slice(0, 160))
      }
    }
  }
}

/** Presses everything on the page, then every section of the sidebar with what it shows. */
async function pressEverything(page: Page, links: Set<string>) {
  const pressed = new Set<string>()
  const missed = new Map<string, string>()
  // At phone width the controls sit in a drawer behind the menu button, which an embedded viewer's
  // slim bar lies over, so it is opened from the keyboard.
  const menu = page.getByRole('button', { name: 'Open menu' })
  if (await menu.isVisible()) await menu.press('Enter')
  await pressRounds(page, pressed, missed, links)
  const categories = page.getByRole('navigation', { name: 'Control categories' }).getByRole('button')
  const count = await categories.count()
  for (let i = 0; i < count; i++) {
    const category = categories.nth(i)
    if (!await category.isVisible()) {
      // At phone width the sections sit in a drawer behind the menu button.
      await page.getByRole('button', { name: 'Open menu' }).press('Enter').catch(() => {})
    }
    const name = await category.getAttribute('aria-label') || await category.innerText()
    try {
      await category.click({ timeout: 3000 })
      pressed.add(`section|${name}`)
    } catch (error) {
      missed.set(`section|${name}`, String(error).split('\n')[0].slice(0, 120))
    }
    await pressRounds(page, pressed, missed, links)
  }
  return { pressed: [...pressed], missed: [...missed].map(([label, why]) => `${label}: ${why}`) }
}

/** Opens the station card of a station clear of the others, so its controls are walked too. */
async function openStationCard(page: Page) {
  const pair = await twoClearStations(page)
  if (!pair) return false
  await page.mouse.click(pair.a.x, pair.a.y)
  return page.locator('.station-detail-card').isVisible()
}

async function tileCacheOpened(page: Page) {
  return page.evaluate(async (name) => {
    const list = await indexedDB.databases?.()
    return (list || []).some(db => db.name === name)
  }, TILE_CACHE_DB)
}

/** Presses everything a hosted viewer offers, then checks what it sent, kept and links to. */
async function pressAllAndCheck(page: Page, watch: Awaited<ReturnType<typeof watchOutbound>>, isMobile: boolean) {
  if (!isMobile) {
    // A measurement between two stations, then the card of a single one.
    await pressViewerKey(page, '1')
    await waitForCameraRest(page)
    const tools = page.getByRole('group', { name: 'Quick tools' })
    if (await tools.count()) {
      await tools.getByRole('button', { name: 'Measurement: Off', exact: true }).click()
      const pair = await twoClearStations(page)
      if (pair) {
        await page.mouse.click(pair.a.x, pair.a.y)
        await page.mouse.click(pair.b.x, pair.b.y)
      }
      await page.keyboard.press('Escape')
    }
    await openStationCard(page)
  }

  // Every view preset and shortcut the keyboard offers, each toggle pressed twice.
  for (const key of ['1', '2', '3', '4', 'o', 'o', 'c', 'c', 'h', 'h']) await pressViewerKey(page, key)

  const links = new Set<string>()
  const { pressed, missed } = await pressEverything(page, links)
  fs.writeFileSync(test.info().outputPath('controls-pressed.txt'), [...pressed, '', 'not pressed:', ...missed, '', 'links off the origin:', ...links].join('\n') + '\n')
  expect(pressed.length, 'controls pressed').toBeGreaterThan(isMobile ? 10 : 40)

  // The language, by every switch that offers it. It is not remembered for the next visit.
  for (const lang of ['SK', 'DE', 'FR', 'EN']) {
    const buttons = page.getByRole('button', { name: lang, exact: true })
    for (let i = 0; i < await buttons.count(); i++) await buttons.nth(i).click({ timeout: 1500 }).catch(() => {})
  }
  expect.soft(await page.evaluate(() => localStorage.getItem('cv-language')), 'the language remembered').toBeNull()

  await page.waitForTimeout(3000)
  await collectOffOriginLinks(page, links)
  expect.soft(await watch.sweep(page), 'requests that left the origin').toEqual([])
  expect.soft(await tileCacheOpened(page), 'the map-tile cache was opened').toBe(false)
  expect.soft(linksNotAllowed(links), 'links to another site').toEqual([])
}

/**
 * How long a walk may take. The model with walls and a terrain surface, drawn in software, takes
 * WebKit up to half an hour to walk.
 */
function walkTimeout(model: string) {
  return (model === SURFACE_MODEL ? 60 : 30) * 60_000
}

for (const model of [SIMPLE_MODEL, SURFACE_MODEL]) {
  for (const [label, query] of [
    ['embedded, sidebar allowed', `model=${model}&embed=true&sidebar=1`],
    ['handed a model by address', `model=${model}`],
  ] as const) {
    test(`hosted (${label}, ${model}): no request leaves the origin, whatever is pressed`, async ({ page, context, baseURL, isMobile }) => {
      test.setTimeout(walkTimeout(model))
      const watch = await watchOutbound(context, baseURL!)
      await openModel(page, query)
      await pressAllAndCheck(page, watch, isMobile)
    })
  }

  test(`hosted (handed a model by message, ${model}): no request leaves the origin, whatever is pressed`, async ({ page, context, baseURL, isMobile }) => {
    test.setTimeout(walkTimeout(model))
    const watch = await watchOutbound(context, baseURL!)
    // The viewer, opened in a window with nothing in its address, is sent the model's bytes by the
    // page that opened it, as a host page does.
    const viewer = await openModelFromHost(page, context, model)
    await pressAllAndCheck(viewer, watch, isMobile)
    expect.soft(await watch.sweep(page), 'requests of the opening page that left the origin').toEqual([])
  })
}

const CANVAS = '#main-cave-canvas canvas, #nextgen-cave-canvas canvas'
// Long enough for a texture download to have sent its first requests: the standalone control below
// shows them well inside it.
const DOWNLOAD_SETTLES_MS = 10_000

/** Fails the test on any error the page reports about a map texture: a sign it tried to fetch one. */
function watchTextureErrors(page: Page) {
  const errors: string[] = []
  page.on('console', message => {
    if (message.type() === 'error' && /map texture|mapov/i.test(message.text())) errors.push(message.text().slice(0, 200))
  })
  return errors
}

for (const query of [
  `model=${SURFACE_MODEL}&terrain=texture&tsrc=wms-orto&labels=gps&snames=1`,
  `model=${SURFACE_MODEL}&embed=true&terrain=texture&tsrc=wms-orto&labels=gps&snames=1`,
  `model=${SURFACE_MODEL}&terrain=texture&tsrc=wms-orto-freemap`,
]) {
  test(`hosted, a map source named in the address (${query}): it is not used`, async ({ page, context, baseURL }) => {
    const watch = await watchOutbound(context, baseURL!)
    const textureErrors = watchTextureErrors(page)
    await openModel(page, query)
    await page.waitForTimeout(DOWNLOAD_SETTLES_MS)
    expect.soft(await watch.sweep(page), 'requests that left the origin').toEqual([])
    expect.soft(textureErrors, 'a map texture was tried').toEqual([])
    // Labels of latitude and longitude are not drawn either.
    await expect(page.locator('body')).not.toContainText(/-?\d+\.\d{6}, -?\d+\.\d{6}/)
    const links = new Set<string>()
    await collectOffOriginLinks(page, links)
    expect.soft(linksNotAllowed(links), 'links to another site').toEqual([])
  })
}

// The walk above presses what it finds, and on the model with a terrain surface the texture source
// sits behind a switch and a folded panel it does not always reach. So each control that could pick
// a map source or download terrain is pressed here on purpose: every texture source offered, every
// entry of the toolbar's image menu, and the terrain download if there is one.
for (const query of [`model=${SURFACE_MODEL}&terrain=texture`, `model=${SURFACE_MODEL}&embed=true&sidebar=1&terrain=texture`]) {
  test(`hosted (${query}): every texture source and terrain control offered sends nothing`, async ({ page, context, baseURL, isMobile }) => {
    test.skip(isMobile, 'At phone width the sidebar is a drawer; the hosted walk covers it there.')
    const watch = await watchOutbound(context, baseURL!)
    await openModel(page, query)

    const sourceSelect = page.locator('select').filter({ has: page.locator('option[value="custom"]', { hasText: 'Custom File' }) })
    // The slim bar of an embedded viewer lies over the top of the category column, so the section
    // is reached from the keyboard; the source sits in the terrain panel's folded details.
    await page.getByRole('navigation', { name: 'Control categories' }).getByRole('button', { name: 'Surface & Terrain' }).press('Enter')
    await page.getByRole('button', { name: 'Terrain (Surface) Details' }).click()
    await expect(sourceSelect.first(), 'the texture source is offered').toBeVisible()
    const offered = await sourceSelect.first().evaluate(el => Array.from((el as HTMLSelectElement).options).map(o => o.value))
    for (const value of offered) {
      await sourceSelect.first().selectOption(value)
      await page.waitForTimeout(1500)
    }
    const terrainDownload = page.getByRole('button', { name: /Download & View Terrain/ })
    if (await terrainDownload.count()) await terrainDownload.first().click()

    const imageMenuButton = page.getByRole('button', { name: 'Add image to surface' })
    if (await imageMenuButton.count()) {
      const entries = page.getByRole('dialog', { name: 'Add image to surface' }).getByRole('button')
      await imageMenuButton.first().click()
      const names = (await entries.allInnerTexts()).filter(name => !/from file|calibration|close/i.test(name))
      for (const name of names) {
        if (!await entries.first().isVisible()) await imageMenuButton.first().click()
        await entries.filter({ hasText: name }).first().click()
        await page.waitForTimeout(1500)
      }
    }

    await page.waitForTimeout(DOWNLOAD_SETTLES_MS)
    fs.writeFileSync(test.info().outputPath('offered.txt'), `texture sources: ${offered.join(', ')}\n`)
    expect.soft(await watch.sweep(page), 'requests that left the origin').toEqual([])
    expect.soft(offered, 'texture sources offered').toEqual(['custom', 'none'])
  })
}

// A bare address with a map source in it, then the demo model with a terrain surface: the steps a
// host page's own viewer can take before the host hands it anything.
const MAP_SOURCE_ADDRESS = '/?terrain=texture&tsrc=wms-orto-freemap'

/** Opens the demo model with a terrain surface from the welcome screen. */
async function openSurfaceDemo(viewer: Page | FrameLocator) {
  const demo = viewer.locator('.btn-demo').nth(1)
  await expect(demo).toBeVisible({ timeout: 60_000 })
  await demo.click()
  await expect(viewer.locator(CANVAS).first()).toBeVisible({ timeout: 60_000 })
}

/** Answers `path` on the application's own origin with a page of the given body. */
async function hostPage(context: BrowserContext, baseURL: string, path: string, body: string) {
  await context.route(new URL(path, baseURL).href, route => route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><html><head><meta charset="utf-8"><title>Host</title></head><body style="margin:0">${body}</body></html>`,
  }))
}

test('standalone control: the same steps do ask the map service, and the watch sees it', async ({ page, context, baseURL }) => {
  const watch = await watchOutbound(context, baseURL!)
  await page.goto(MAP_SOURCE_ADDRESS)
  await openSurfaceDemo(page)
  // Each request is stopped before it is sent.
  await expect.poll(() => watch.outbound.length, { timeout: DOWNLOAD_SETTLES_MS }).toBeGreaterThan(0)
  expect(watch.outbound.some(url => new URL(url).host === 'ortofoto.tiles.freemap.sk'), watch.outbound.slice(0, 5).join('\n')).toBe(true)
})

test('framed with a bare address, before any message: a demo with a map source sends nothing', async ({ page, context, baseURL }) => {
  const watch = await watchOutbound(context, baseURL!)
  await hostPage(context, baseURL!, '/__frame-host.html',
    `<iframe id="viewer" src="${MAP_SOURCE_ADDRESS}" style="border:0;width:100vw;height:100vh"></iframe>`)
  await page.goto('/__frame-host.html')
  const viewer = page.frameLocator('#viewer')
  await openSurfaceDemo(viewer)
  await page.waitForTimeout(DOWNLOAD_SETTLES_MS)
  expect.soft(await watch.sweep(page), 'requests that left the origin').toEqual([])
  const links = new Set<string>()
  await collectOffOriginLinks(page, links)
  expect.soft(linksNotAllowed(links), 'links to another site').toEqual([])
})

test('opened by another page with a bare address, before any message: a demo with a map source sends nothing', async ({ page, context, baseURL }) => {
  const watch = await watchOutbound(context, baseURL!)
  await hostPage(context, baseURL!, '/__opener-host.html', '<p>host</p>')
  await page.goto('/__opener-host.html')
  const [viewer] = await Promise.all([
    context.waitForEvent('page'),
    page.evaluate(address => { window.open(address, '_blank') }, MAP_SOURCE_ADDRESS),
  ])
  await openSurfaceDemo(viewer)
  await viewer.waitForTimeout(DOWNLOAD_SETTLES_MS)
  expect.soft(await watch.sweep(viewer), 'requests that left the origin').toEqual([])
  expect.soft(await tileCacheOpened(viewer), 'the map-tile cache was opened').toBe(false)
  const links = new Set<string>()
  await collectOffOriginLinks(viewer, links)
  expect.soft(linksNotAllowed(links), 'links to another site').toEqual([])
})

test('opened by another page, a demo with a map source first and the host\'s model after: nothing is sent', async ({ page, context, baseURL }) => {
  const watch = await watchOutbound(context, baseURL!)
  await hostPage(context, baseURL!, '/__opener-host.html', '<p>host</p>')
  await page.goto('/__opener-host.html')
  await page.evaluate(() => {
    window.addEventListener('message', event => {
      if (event.data?.type === 'lochviewer:loaded') (window as unknown as { loaded: string }).loaded = event.data.name
    })
  })
  const [viewer] = await Promise.all([
    context.waitForEvent('page'),
    page.evaluate(address => { (window as unknown as { viewer: Window | null }).viewer = window.open(address, '_blank') }, MAP_SOURCE_ADDRESS),
  ])
  // A person opens a demo while the host is still fetching its own model...
  await openSurfaceDemo(viewer)
  await viewer.waitForTimeout(DOWNLOAD_SETTLES_MS)
  // ...which the host then hands over, as a host page does once it has fetched it.
  await page.evaluate(async model => {
    const data = await (await fetch(model)).arrayBuffer()
    ;(window as unknown as { viewer: Window }).viewer.postMessage({ type: 'lochviewer:open', name: 'host-model.lox', data }, '*', [data])
  }, SURFACE_MODEL)
  await expect.poll(() => page.evaluate(() => (window as unknown as { loaded?: string }).loaded), { timeout: 60_000 }).toBe('host-model.lox')
  await viewer.waitForTimeout(DOWNLOAD_SETTLES_MS)
  expect.soft(await watch.sweep(viewer), 'requests that left the origin').toEqual([])
  expect.soft(await watch.sweep(page), 'requests of the opening page that left the origin').toEqual([])
  expect.soft(await tileCacheOpened(viewer), 'the map-tile cache was opened').toBe(false)
})

test('standalone: the fonts come from the application, not from another site', async ({ page, context, baseURL }) => {
  const watch = await watchOutbound(context, baseURL!)
  await page.goto('/')
  await expect(page.locator('.btn-demo').first()).toBeVisible({ timeout: 60_000 })
  await page.locator('.btn-demo').first().click()
  await expect(page.locator('#main-cave-canvas canvas, #nextgen-cave-canvas canvas').first()).toBeVisible({ timeout: 60_000 })
  await page.evaluate(() => document.fonts.ready)
  // Every face the page asked for is loaded, the icon font among them.
  const faces = await page.evaluate(() => Array.from(document.fonts).filter(f => f.status === 'loaded').map(f => f.family.replace(/"/g, '')))
  expect(faces).toEqual(expect.arrayContaining(['LochViewer Inter', 'LochViewer Material Symbols']))
  const outbound = await watch.sweep(page)
  expect(outbound.filter(url => /font/i.test(url)), 'font requests that left the origin').toEqual([])
})
