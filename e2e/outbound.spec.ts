import fs from 'node:fs'
import { test, expect, type BrowserContext, type Page } from '@playwright/test'
import { openModel, openModelFromHost, pressViewerKey, SIMPLE_MODEL, twoClearStations, waitForCameraRest } from './characterisation/viewer'

// A viewer hosted by another page — opened with `?embed=true`, or handed its model with `?model=` —
// sends nothing to any server but the one it was served from, whatever is pressed in it. A map tile,
// a terrain download, a request through a public proxy or a web font would each tell another site
// that this page is showing a cave, and the map requests say where it is.
//
// Every request of the browser context is recorded (the page's, its workers', and any page it
// opens), with every websocket and the page's own list of loaded resources at the end. A request to
// another origin fails the test, and so does one to this server's map-forwarding routes, which pass
// the request on to the map service.

test.use({ locale: 'en-US', timezoneId: 'UTC' })

const FORWARDING_ROUTES = /\/(xyz|wms|wcs)-proxy\/|map-proxy\.php/
const TILE_CACHE_DB = 'caveview-map-tile-cache'

function sameOrigin(url: URL, origin: URL) {
  const scheme = url.protocol.replace(/^ws(s?):$/, 'http$1:')
  return scheme === origin.protocol && url.host === origin.host
}

/** Records every request that leaves the page's origin, from now on. */
function watchOutbound(context: BrowserContext, baseURL: string) {
  const origin = new URL(baseURL)
  const outbound: string[] = []
  const note = (raw: string) => {
    if (/^(data|blob|about|chrome-extension):/.test(raw)) return
    const url = new URL(raw)
    if (!sameOrigin(url, origin) || FORWARDING_ROUTES.test(url.pathname)) outbound.push(raw)
  }
  context.on('request', request => note(request.url()))
  const watchPage = (page: Page) => page.on('websocket', socket => note(socket.url()))
  context.pages().forEach(watchPage)
  context.on('page', watchPage)
  return {
    outbound,
    /** Adds what the page itself lists as loaded, in case a request was not reported. */
    async sweep(page: Page) {
      const loaded = await page.evaluate(() => performance.getEntriesByType('resource').map(entry => entry.name))
      loaded.forEach(note)
      return [...new Set(outbound)]
    },
  }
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


// Pressed last in each round, so that a window's own controls are pressed before it is closed.
const CLOSERS = /close|✕|×|cancel|exit|remove/i

/**
 * Presses every visible, enabled control, round after round, until a round finds none it has not
 * pressed (panels and details opened by one round are walked by the next). A select is set to each
 * of its options in turn. Adds what it pressed to `pressed`, and a control it could not press, with
 * the reason, to `missed`.
 */
async function pressRounds(page: Page, pressed: Set<string>, missed: Map<string, string>) {
  const attempts = new Map<string, number>()
  for (let round = 0; round < 40; round++) {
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
          for (const value of control.options) await element.selectOption(value, { timeout: 1500 })
        } else {
          await element.click({ timeout: 1500 })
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
async function pressEverything(page: Page) {
  const pressed = new Set<string>()
  const missed = new Map<string, string>()
  // At phone width the controls sit in a drawer behind the menu button, which an embedded viewer's
  // slim bar lies over, so it is opened from the keyboard.
  const menu = page.getByRole('button', { name: 'Open menu' })
  if (await menu.isVisible()) await menu.press('Enter')
  await pressRounds(page, pressed, missed)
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
    await pressRounds(page, pressed, missed)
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

/** Presses everything a hosted viewer offers, then checks what it sent and kept. */
async function pressAllAndCheck(page: Page, watch: ReturnType<typeof watchOutbound>, isMobile: boolean) {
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

  const { pressed, missed } = await pressEverything(page)
  fs.writeFileSync(test.info().outputPath('controls-pressed.txt'), [...pressed, '', 'not pressed:', ...missed].join('\n') + '\n')
  expect(pressed.length, 'controls pressed').toBeGreaterThan(isMobile ? 10 : 40)

  // The language, by every switch that offers it. It is not remembered for the next visit.
  for (const lang of ['SK', 'DE', 'FR', 'EN']) {
    const buttons = page.getByRole('button', { name: lang, exact: true })
    for (let i = 0; i < await buttons.count(); i++) await buttons.nth(i).click({ timeout: 1500 }).catch(() => {})
  }
  expect.soft(await page.evaluate(() => localStorage.getItem('cv-language')), 'the language remembered').toBeNull()

  await page.waitForTimeout(3000)
  expect.soft(await watch.sweep(page), 'requests that left the origin').toEqual([])
  expect.soft(await tileCacheOpened(page), 'the map-tile cache was opened').toBe(false)
}

for (const [label, query] of [
  ['embedded, sidebar allowed', `model=${SIMPLE_MODEL}&embed=true&sidebar=1`],
  ['handed a model by address', `model=${SIMPLE_MODEL}`],
] as const) {
  test(`hosted (${label}): no request leaves the origin, whatever is pressed`, async ({ page, context, baseURL, isMobile }) => {
    test.setTimeout(30 * 60_000)
    const watch = watchOutbound(context, baseURL!)
    await openModel(page, query)
    await pressAllAndCheck(page, watch, isMobile)
  })
}

test('hosted (handed a model by message): no request leaves the origin, whatever is pressed', async ({ page, context, baseURL, isMobile }) => {
  test.setTimeout(30 * 60_000)
  const watch = watchOutbound(context, baseURL!)
  // The viewer, opened in a window with nothing in its address, is sent the model's bytes by the
  // page that opened it, as a host page does.
  const viewer = await openModelFromHost(page, context)
  await pressAllAndCheck(viewer, watch, isMobile)
  expect.soft(await watch.sweep(page), 'requests of the opening page that left the origin').toEqual([])
})

test('standalone: the fonts come from the application, not from another site', async ({ page, context, baseURL }) => {
  const watch = watchOutbound(context, baseURL!)
  await page.goto('/')
  await expect(page.locator('.btn-demo').first()).toBeVisible({ timeout: 60_000 })
  await page.locator('.btn-demo').first().click()
  await expect(page.locator('#main-cave-canvas canvas, #nextgen-cave-canvas canvas').first()).toBeVisible({ timeout: 60_000 })
  await page.evaluate(() => document.fonts.ready)
  // Every face the page asked for is loaded, the icon font among them.
  const faces = await page.evaluate(() => Array.from(document.fonts).filter(f => f.status === 'loaded').map(f => f.family.replace(/"/g, '')))
  expect(faces).toEqual(expect.arrayContaining(['Inter', 'Material Symbols Outlined']))
  const outbound = await watch.sweep(page)
  expect(outbound.filter(url => /font/i.test(url)), 'font requests that left the origin').toEqual([])
})
