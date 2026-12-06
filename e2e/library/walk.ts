import { type BrowserContext, type Page } from '@playwright/test'

// What the checks of the built library share: a watch on everything that would leave the page's
// origin, and a walk that presses every control of a viewer mounted in a host page. Both follow
// e2e/outbound.spec.ts, which does the same for the application as the page; here the controls
// are looked for inside the mount element's shadow root.

// This server's map-forwarding routes pass a request on to a map service.
const FORWARDING_ROUTES = /\/(xyz|wms|wcs)-proxy\/|map-proxy\.php/

function sameOrigin(url: URL, origin: URL) {
  const scheme = url.protocol.replace(/^ws(s?):$/, 'http$1:')
  return scheme === origin.protocol && url.host === origin.host
}

/**
 * Records every request that would leave the page's origin, from now on, and stops it before it is
 * sent, so that a failing run tells nobody anything either. Call before the first page is opened.
 */
export async function watchOutbound(context: BrowserContext, baseURL: string) {
  const origin = new URL(baseURL)
  const outbound: string[] = []
  const requested: string[] = []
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
  context.on('request', request => { note(request.url()); requested.push(request.url()) })
  // A page lists only its first 250 loaded resources unless asked for more.
  await context.addInitScript(() => performance.setResourceTimingBufferSize(100_000))
  return {
    /** Every request the context made, to its own origin too: the paths, in order. */
    requested: () => requested.filter(raw => /^https?:/.test(raw)).map(raw => new URL(raw).pathname),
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

/** Every link and linked resource inside the viewer, and in the page around it, that points off the origin. */
export async function offOriginLinks(page: Page, hostId: string, into: Set<string>) {
  const found = await page.evaluate(id => {
    const out: string[] = []
    const own = location.origin
    const off = (href: string) => /^(https?|wss?):/i.test(href) && new URL(href).origin !== own
    for (const scope of [document, document.getElementById(id)!.shadowRoot!] as ParentNode[]) {
      for (const a of Array.from(scope.querySelectorAll<HTMLAnchorElement>('a[href], area[href]'))) if (off(a.href)) out.push(`a ${a.href}`)
      for (const link of Array.from(scope.querySelectorAll<HTMLLinkElement>('link[href]'))) if (off(link.href)) out.push(`link[${link.rel}] ${link.href}`)
      for (const el of Array.from(scope.querySelectorAll<HTMLElement>('img[src], script[src], iframe[src]'))) {
        const src = (el as HTMLImageElement).src
        if (off(src)) out.push(`${el.tagName.toLowerCase()} ${src}`)
      }
    }
    return out
  }, hostId)
  found.forEach(link => into.add(link))
}

// Links that may stay, each with why. A link is not a request until somebody follows it.
const ALLOWED_LINKS: { link: RegExp; why: string }[] = [
  {
    link: /^a https:\/\/loch\.sss\.sk\/?$/,
    why: "the help window's credit line, opened only by a person and without a referrer; it names the published application, nothing about the model",
  },
]

export function linksNotAllowed(links: Set<string>) {
  return [...links].filter(link => !ALLOWED_LINKS.some(allowed => allowed.link.test(link)))
}

// Controls the walk does not press: the ones that close the model or open another (a host may ask
// for them), take the whole screen, fold the sidebar away, record a video, or switch the language
// (a switch renames everything already pressed).
const NOT_PRESSED = [/close model/i, /open model/i, /fullscreen/i, /^(sk|en|de|fr)$/i, /record/i, /collapse to icons/i, /select \.tif/i]
// A window open on top of the viewer: its controls are walked first, then it is put away.
const WINDOWS = '[role="dialog"], [aria-modal="true"], .share-overlay, dialog[open]'
const LANGUAGE_GROUPS = '[aria-label="Language"], .viewer-language-bar'
// How long a press may wait for its control: a model with walls and a terrain surface, drawn in
// software, keeps a browser busy for seconds at a time.
const PRESS_TIMEOUT_MS = 5000
// Pressed last in each round, so that a window's own controls are pressed before it is closed.
const CLOSERS = /close|✕|×|cancel|exit|remove/i

/**
 * Presses every visible, enabled control of the viewer, round after round, until a round finds
 * none it has not pressed (panels opened by one round are walked by the next). A select is set to
 * each of its options in turn.
 */
async function pressRounds(page: Page, hostId: string, pressed: Set<string>, missed: Map<string, string>, links: Set<string>) {
  const attempts = new Map<string, number>()
  for (let round = 0; round < 40; round++) {
    await offOriginLinks(page, hostId, links)
    const { inWindow, controls } = await page.evaluate(({ id, skip, windows, languages }) => {
      const root = document.getElementById(id)!.shadowRoot!
      const patterns = skip.map(source => new RegExp(source, 'i'))
      const shown = (el: Element) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'
      const open = Array.from(root.querySelectorAll(windows)).filter(shown)
      const scope: ParentNode = open.length > 0 ? open[open.length - 1] : root
      const selector = 'button, [role="button"], [role="switch"], [role="tab"], [role="menuitem"], [role="radio"], input[type="checkbox"], input[type="radio"], select, summary'
      const counts = new Map<string, number>()
      const found: { id: string; label: string; tag: string; options: string[] }[] = []
      const host = document.getElementById(id)!
      let next = Number(host.dataset.walkNext || '0')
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
        if (!el.dataset.walkProbe) el.dataset.walkProbe = String(next++)
        const options = el instanceof HTMLSelectElement ? Array.from(el.options).map(o => o.value) : []
        found.push({ id: el.dataset.walkProbe, label: `${base}#${n}`, tag: el.tagName.toLowerCase(), options })
      }
      host.dataset.walkNext = String(next)
      return { inWindow: open.length > 0, controls: found }
    }, { id: hostId, skip: NOT_PRESSED.map(p => p.source), windows: WINDOWS, languages: LANGUAGE_GROUPS })
    const fresh = controls.filter(c => !pressed.has(c.label) && (attempts.get(c.label) || 0) < 3)
    if (fresh.length === 0) {
      if (!inWindow) return
      // Everything in the window is pressed: put it away, by Escape or else by its own button.
      await page.keyboard.press('Escape')
      const still = page.locator(`#${hostId}`).locator(WINDOWS).filter({ visible: true })
      if (await still.count()) await still.last().getByRole('button', { name: CLOSERS }).first().click({ timeout: PRESS_TIMEOUT_MS }).catch(() => {})
      if (await still.count()) {
        // A window of a mounted viewer is no modal one, and a panel opened before it may lie over its
        // buttons. The walk goes on to the controls behind it all the same: the window is closed
        // the way its own button closes it, and noted.
        const closed = await page.evaluate(id => {
          const open = Array.from(document.getElementById(id)!.shadowRoot!.querySelectorAll<HTMLDialogElement>('dialog[open]'))
          open.forEach(dialog => dialog.close())
          return open.length
        }, hostId)
        if (closed) missed.set(`window|closed by the walk, not by a press (${closed})`, 'its buttons were covered')
      }
      if (await still.count()) return
      continue
    }
    fresh.sort((a, b) => Number(CLOSERS.test(a.label)) - Number(CLOSERS.test(b.label)))
    for (const control of fresh) {
      attempts.set(control.label, (attempts.get(control.label) || 0) + 1)
      const element = page.locator(`#${hostId} [data-walk-probe="${control.id}"]`)
      try {
        if (control.tag === 'select') {
          for (const value of control.options) await element.selectOption(value, { timeout: PRESS_TIMEOUT_MS })
        } else {
          await element.click({ timeout: PRESS_TIMEOUT_MS })
        }
        pressed.add(control.label)
        missed.delete(control.label)
      } catch (error) {
        // Gone, covered or replaced since it was listed: the next round lists what is there then.
        const why = String(error).split('\n').find(line => /intercepts|not visible|not enabled|detached|outside/.test(line)) || String(error).split('\n')[0]
        missed.set(control.label, why.trim().slice(0, 160))
      }
    }
  }
}

/** Presses everything in the viewer, then every section of its sidebar with what it shows. */
export async function pressEverything(page: Page, hostId: string, links: Set<string>) {
  const pressed = new Set<string>()
  const missed = new Map<string, string>()
  const viewer = page.locator(`#${hostId}`)
  await pressRounds(page, hostId, pressed, missed, links)
  const categories = viewer.getByRole('navigation', { name: 'Control categories' }).getByRole('button')
  const count = await categories.count()
  for (let i = 0; i < count; i++) {
    const category = categories.nth(i)
    const name = await category.getAttribute('aria-label') || await category.innerText()
    try {
      await category.click({ timeout: PRESS_TIMEOUT_MS })
      pressed.add(`section|${name}`)
    } catch (error) {
      missed.set(`section|${name}`, String(error).split('\n')[0].slice(0, 120))
    }
    await pressRounds(page, hostId, pressed, missed, links)
  }
  return { pressed: [...pressed], missed: [...missed].map(([label, why]) => `${label}: ${why}`) }
}
