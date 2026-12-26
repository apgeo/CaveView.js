import { test, expect, type Page, type TestInfo } from '@playwright/test'
import { writeArrayBuffer } from 'geotiff'
import { sk } from '../src/shared/i18n/sk'
import { en } from '../src/shared/i18n/en'
import { fr } from '../src/shared/i18n/fr'
import { de } from '../src/shared/i18n/de'
import { ro } from '../src/shared/i18n/ro'
import { LANGUAGE_NAMES } from '../src/shared/i18n'
import { pressViewerKey, twoClearStations, waitForCameraRest } from './characterisation/viewer'
import { box, call, destroyViewer, mountViewer, openControllerPage, showModel, whenReady } from './host/controllerHost'

// The whole interface in Romanian: the application walked control by control, the compact strip
// and its menus, the measurement panel and the station card. After every step every visible text
// and every name a control carries (aria-label, title, placeholder, alt) is read, and the step
// fails on any that is another language's text for a key whose Romanian text differs, or that
// holds a Slovak word the Romanian catalogue never uses.

type Tree = { [key: string]: string | Tree }
function flatten(tree: Tree, prefix = '', out = new Map<string, string>()) {
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (typeof value === 'string') out.set(path, value)
    else flatten(value, path, out)
  }
  return out
}

const romanian = flatten(ro as unknown as Tree)
const romanianValues = new Set([...romanian.values()].map(v => v.trim()))
const romanianText = [...romanian.values()].join('\n')
/** Text of another language that must not show in a Romanian interface → whose text it is. */
const foreign = new Map<string, string>()
for (const [code, catalogue] of Object.entries({ sk, en, fr, de })) {
  for (const [key, text] of flatten(catalogue as unknown as Tree)) {
    const value = text.trim()
    // A text that is the same in Romanian (a name, a unit, "Plan") says nothing about the language.
    if (value === romanian.get(key)?.trim() || romanianValues.has(value)) continue
    // A text with placeholders shows filled in; its fixed part before the first one is what is looked for.
    const fixed = value.split(/\{\d+\}/)[0].trim()
    const romanianFixed = (romanian.get(key) ?? '').split(/\{\d+\}/)[0].trim()
    if (fixed.length < 3 || !/\p{L}{2}/u.test(fixed) || fixed === romanianFixed || romanianValues.has(fixed)) continue
    // A format or system name in capitals ("PLY", "DMR") is the same word in every language.
    if (/^[A-Z0-9 .\/-]{2,6}$/.test(fixed)) continue
    foreign.set(fixed, `${code} text of ${key}`)
  }
}
// Letters Slovak writes and Romanian does not.
const NATIVE_NAMES = new Set(Object.values(LANGUAGE_NAMES))
const SLOVAK_LETTERS = /[ľĺŕôäčďňšťžýĽĹŔÔÄČĎŇŠŤŽÝ]/

interface Seen { text: string; where: string }

/** Every visible text and control name in the page, its open shadow roots included. */
function visibleTexts(page: Page): Promise<Seen[]> {
  return page.evaluate(() => {
    const out: { text: string; where: string }[] = []
    const shown = (el: Element) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'
    const describe = (el: Element) => `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''}`
    const visit = (root: Document | ShadowRoot) => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const parent = node.parentElement
        const text = node.textContent?.replace(/\s+/g, ' ').trim()
        if (!parent || !text || ['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(parent.tagName)) continue
        // Pictures drawn from a font of icons are named by words that are never shown as words.
        if (parent.closest('.material-symbols-outlined')) continue
        if (!shown(parent)) continue
        out.push({ text, where: describe(parent) })
      }
      for (const el of Array.from(root.querySelectorAll('*'))) {
        for (const name of ['aria-label', 'title', 'placeholder', 'alt', 'aria-description']) {
          const value = el.getAttribute(name)?.replace(/\s+/g, ' ').trim()
          if (value && shown(el)) out.push({ text: value, where: `${describe(el)}[${name}]` })
        }
        if (el.shadowRoot) visit(el.shadowRoot)
      }
    }
    visit(document)
    return out
  })
}

/** What is wrong with the texts: each foreign one, with why. */
function offenders(seen: Seen[]): string[] {
  const out = new Set<string>()
  for (const { text, where } of seen) {
    // The language switch names each language in that language, whatever the interface is in.
    if (NATIVE_NAMES.has(text)) continue
    // Labels are often joined to values ("Azimut: 120°", "Măsurare: Oprit"): each part is checked too.
    const parts = [text, ...text.split(/\s*(?::\s|·|•|—|\||\n)\s*/)]
      .map(p => p.replace(/[:…]+$/, '').trim()).filter(p => p.length >= 3)
    for (const part of parts) {
      const whose = foreign.get(part) ?? foreign.get(part + ':')
      if (whose) out.add(`${where}: "${text}" is the ${whose}`)
    }
    for (const word of text.split(/[^\p{L}]+/u)) {
      if (SLOVAK_LETTERS.test(word) && !romanianText.includes(word)) out.add(`${where}: "${text}" has the Slovak word "${word}"`)
    }
  }
  return [...out]
}

async function expectRomanian(page: Page, step: string) {
  const found = offenders(await visibleTexts(page))
  expect(found, `texts not in Romanian after: ${step}`).toEqual([])
}

// The walk does not press what closes or opens a model (a demo model too), takes the whole screen, records, folds the
// sidebar away, opens another window or the Google sign-in, picks a file, or switches the language
// (a switch would rename everything and prove nothing about Romanian).
const NOT_PRESSED = [/închide modelul/i, /deschide un model/i, /ecran complet/i, /înregistr/i, /strânge la pictograme/i,
  /alege \.tif|alege fișierul/i, /fereastră nouă/i, /generează linkul/i, /^Măsurare: /, /^(LOX|PLY) · /, /^(🇸🇰 |🇬🇧 |🇷🇴 )?(sk|en|de|fr|ro)$/i]
const WINDOWS = '[role="dialog"], [aria-modal="true"], .share-overlay, dialog[open]'
const CLOSERS = /închide|am înțeles|anulează|✕|×/i
const PRESS_TIMEOUT_MS = 5000

/** Presses every visible control, round after round, checking the texts after each round. */
async function walk(page: Page, step: string, pressed: Set<string>, info: TestInfo) {
  const attempts = new Map<string, number>()
  for (let round = 0; round < 40; round++) {
    await expectRomanian(page, `${step}, round ${round}`)
    const { inWindow, controls } = await page.evaluate(({ skip, windows, categories }) => {
      const patterns = skip.map(source => new RegExp(source, 'i'))
      const shown = (el: Element) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'
      const open = Array.from(document.querySelectorAll(windows)).filter(shown)
      const scope: ParentNode = open.length > 0 ? open[open.length - 1] : document
      const selector = 'button, [role="button"], [role="switch"], [role="tab"], [role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], input[type="checkbox"], input[type="radio"], select, summary'
      const counts = new Map<string, number>()
      const found: { id: string; label: string; tag: string; options: string[] }[] = []
      let next = Number(document.body.dataset.walkNext || '0')
      for (const el of Array.from(scope.querySelectorAll<HTMLElement>(selector))) {
        if (el.closest('a[href]') || (el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') continue
        if (!shown(el) || el.closest('.viewer-language-bar, .nav-language')) continue
        // The section switches are walked one by one, each with what it shows.
        if (el.closest(`[aria-label="${categories}"]`)) continue
        const labelledBy = (el.getAttribute('aria-labelledby') || '').split(/\s+/).map(id => id && document.getElementById(id)?.textContent).filter(Boolean).join(' ')
        const label = (el.getAttribute('aria-label') || labelledBy || el.getAttribute('title') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80)
        if (patterns.some(p => p.test(label))) continue
        // A card's own title tells its "Details" button from the next card's.
        const card = el.closest('.cad-card')?.querySelector('.cad-card-title')?.textContent?.trim() || ''
        const region = `${el.closest('[aria-label]')?.getAttribute('aria-label') || ''}|${card}`
        const base = `${el.tagName}|${el.getAttribute('role') || ''}|${region}|${label}`
        const n = (counts.get(base) || 0) + 1
        counts.set(base, n)
        if (!el.dataset.walkProbe) el.dataset.walkProbe = String(next++)
        const options = el instanceof HTMLSelectElement ? Array.from(el.options).map(o => o.value) : []
        found.push({ id: el.dataset.walkProbe, label: `${base}#${n}`, tag: el.tagName.toLowerCase(), options })
      }
      document.body.dataset.walkNext = String(next)
      return { inWindow: open.length > 0, controls: found }
    }, { skip: NOT_PRESSED.map(p => p.source), windows: WINDOWS, categories: ro.navigation.categories })
    // Pictures to look at for text that overflows: Romanian runs longer than English.
    if (inWindow || round === 0) await page.screenshot({ path: info.outputPath(`${step.replace(/[^\p{L}\d]+/gu, '-')}-${round}.png`) })
    const fresh = controls.filter(c => !pressed.has(c.label) && (attempts.get(c.label) || 0) < 2)
    if (fresh.length === 0) {
      if (!inWindow) {
        await page.screenshot({ path: info.outputPath(`${step.replace(/[^\p{L}\d]+/gu, '-')}-end.png`) })
        return
      }
      await page.keyboard.press('Escape')
      const still = page.locator(WINDOWS).filter({ visible: true })
      if (await still.count()) await still.last().getByRole('button', { name: CLOSERS }).first().click({ timeout: PRESS_TIMEOUT_MS }).catch(() => {})
      if (await still.count()) await page.evaluate(() => document.querySelectorAll<HTMLDialogElement>('dialog[open]').forEach(d => d.close()))
      if (await still.count()) return
      continue
    }
    fresh.sort((a, b) => Number(CLOSERS.test(a.label)) - Number(CLOSERS.test(b.label)))
    for (const control of fresh) {
      attempts.set(control.label, (attempts.get(control.label) || 0) + 1)
      const element = page.locator(`[data-walk-probe="${control.id}"]`)
      try {
        if (control.tag === 'select') {
          for (const value of control.options) await element.selectOption(value, { timeout: PRESS_TIMEOUT_MS })
        } else {
          await element.click({ timeout: PRESS_TIMEOUT_MS })
        }
        pressed.add(control.label)
      } catch {
        // Gone, covered or replaced since it was listed: the next round lists what is there then.
      }
    }
  }
}

test.describe('the interface in Romanian', () => {
  test.skip(({ isMobile }) => isMobile, 'The walk is a desktop check; the phone layout shows the same catalogue.')

  test('the application, walked control by control, the measurement panel and the station card', async ({ page, context, baseURL }, info) => {
    test.setTimeout(45 * 60_000)
    // Nothing leaves the page's origin: the walk presses map and terrain downloads too.
    const origin = new URL(baseURL!).origin
    await context.route(url => url.origin !== origin && /^https?:/.test(url.protocol), route => route.abort('blockedbyclient'))
    // The terrain comes from a map service through the server's own address: a made one is answered here, so
    // that what the walk reaches with a surface shown does not depend on that service being up.
    const ground = Buffer.from(writeArrayBuffer(Float64Array.from({ length: 100 * 100 }, (_, i) => 810 + (i % 100) * 0.5),
      { width: 100, height: 100, BitsPerSample: [64], SampleFormat: [3] }))
    await context.route(/GetCoverage/i, route => route.fulfill({ contentType: 'image/tiff', body: ground }))
    await context.addInitScript(() => { try { localStorage.setItem('cv-language', 'ro') } catch { /* no storage */ } })

    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('lang', 'ro')
    await expectRomanian(page, 'the welcome screen')
    await page.screenshot({ path: info.outputPath('welcome.png') })
    await page.getByRole('button', { name: /Simple/ }).click()
    await expect(page.locator('#main-cave-canvas canvas').first()).toBeVisible({ timeout: 60_000 })
    await waitForCameraRest(page)
    await expectRomanian(page, 'a model opened')

    // The measurement panel, with two stations picked in the plan view.
    await pressViewerKey(page, '1')
    await waitForCameraRest(page)
    const tools = page.getByRole('group', { name: ro.toolbar.title })
    await tools.getByRole('button', { name: `${ro.navigation.measurement}: ${ro.navigation.off}`, exact: true }).click()
    const panel = page.locator('.measurement-panel')
    await expect(panel).toBeVisible()
    await expectRomanian(page, 'the measurement panel, empty')
    const pair = await twoClearStations(page)
    expect(pair, 'two stations clear of each other and of the panel in the plan view').not.toBeNull()
    await page.mouse.click(pair!.a.x, pair!.a.y)
    await expect(panel).toContainText(pair!.a.name)
    await page.mouse.click(pair!.b.x, pair!.b.y)
    await expect(panel).toContainText(`${pair!.distance.toFixed(2)} m`)
    await expectRomanian(page, 'a distance measured')
    await page.screenshot({ path: info.outputPath('measurement.png') })
    await page.getByRole('button', { name: ro.toolbar.exitMeasurement }).click()
    await expect(panel).toBeHidden()

    // The station card, outside a measurement.
    await page.mouse.click(pair!.a.x, pair!.a.y)
    await expect(page.locator('.station-detail-card')).toBeVisible()
    await expectRomanian(page, 'the station card')
    await page.screenshot({ path: info.outputPath('station-card.png') })
    await page.keyboard.press('Escape')

    // Everything else: every control, then every section of the sidebar with what it shows.
    const pressed = new Set<string>()
    await walk(page, 'the first view', pressed, info)
    const categories = page.getByRole('navigation', { name: ro.navigation.categories }).getByRole('button')
    const count = await categories.count()
    expect(count, 'the sidebar categories').toBeGreaterThan(5)
    for (let i = 0; i < count; i++) {
      const category = categories.nth(i)
      const name = await category.getAttribute('aria-label') || await category.innerText()
      // A measurement left on by the last section puts its panel over the sidebar: Escape ends it.
      await page.keyboard.press('Escape')
      await page.keyboard.press('Escape')
      await category.click({ timeout: PRESS_TIMEOUT_MS }).catch(() => {})
      await walk(page, `the section ${name}`, pressed, info)
    }
    // The walk did reach the windows and the panels it is meant to cover.
    const reached = [...pressed].join('\n')
    for (const expected of [ro.ui.help, ro.navigation.details, ro.help.tabTerrain, ro.project.share, ro.toolbar.image]) {
      expect(reached, `the walk pressed "${expected}"`).toContain(expected)
    }
  })

  test('the compact strip and its menus, and the language set by mount and by setLanguage', async ({ page }, info) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a', { chrome: 'compact', language: 'ro' })
    const ready = await whenReady(page, 'box-a')
    expect(ready.failed ? null : ready.value.languages).toContain('ro')
    await showModel(page, 'box-a', '/test_simple.lox')
    await expect(box(page, 'box-a').locator('.lv-root')).toHaveAttribute('lang', 'ro')
    const strip = box(page, 'box-a').getByRole('toolbar', { name: ro.compact.title })
    await expect(strip).toBeVisible()
    await expectRomanian(page, 'the compact strip')
    await strip.getByRole('button', { name: ro.compact.shading }).click()
    const menu = box(page, 'box-a').getByRole('menu')
    await expect(menu.getByRole('menuitemradio')).toHaveCount(6)
    for (const shading of ['single', 'height', 'depth', 'survey', 'length', 'inclination'] as const) {
      await expect(menu.getByRole('menuitemradio', { name: ro.compact[`shading_${shading}`] })).toBeVisible()
    }
    await expectRomanian(page, 'the colouring menu')
    await page.screenshot({ path: info.outputPath('compact-colouring.png') })
    await page.keyboard.press('Escape')

    // The slim toolbar, its layers menu and its More panel.
    await strip.getByRole('button', { name: ro.compact.slimOn }).click()
    await strip.getByRole('button', { name: ro.compact.layers, exact: true }).click()
    await expect(box(page, 'box-a').getByRole('menu', { name: ro.compact.layers })).toBeVisible()
    await expectRomanian(page, 'the slim toolbar\'s layers menu')
    await page.keyboard.press('Escape')
    await strip.getByRole('button', { name: ro.compact.more }).click()
    await expect(box(page, 'box-a').getByRole('dialog', { name: ro.compact.more })).toBeVisible()
    await expectRomanian(page, 'the slim toolbar\'s More panel')
    await page.screenshot({ path: info.outputPath('compact-slim-more.png') })
    await page.keyboard.press('Escape')
    await strip.getByRole('button', { name: ro.compact.slimOff }).click()
    await expect(strip.getByRole('button', { name: ro.compact.slimOn })).toBeVisible()

    // A narrow viewer folds the views and the layers into menus.
    await page.evaluate(() => { const b = document.getElementById('box-b')!; b.style.width = '300px'; b.style.height = '640px' })
    await mountViewer(page, 'box-b', { chrome: 'compact', language: 'en' })
    await showModel(page, 'box-b', '/test_simple.lox')
    await call(page, 'box-b', 'setLanguage', 'ro')
    await expect(box(page, 'box-b').locator('.lv-root')).toHaveAttribute('lang', 'ro')
    const narrow = box(page, 'box-b').getByRole('toolbar', { name: ro.compact.title })
    for (const name of [ro.compact.views, ro.compact.layers]) {
      await narrow.getByRole('button', { name, exact: true }).click()
      await expect(box(page, 'box-b').getByRole('menu', { name })).toBeVisible()
      await expectRomanian(page, `the ${name} menu`)
      await page.screenshot({ path: info.outputPath(`compact-${name}.png`) })
      await page.keyboard.press('Escape')
    }

    // The full interface mounted in Romanian.
    await destroyViewer(page, 'box-a')
    await mountViewer(page, 'box-a', { chrome: 'full', language: 'ro' })
    await showModel(page, 'box-a', '/test_simple.lox')
    await expect(box(page, 'box-a').getByRole('group', { name: ro.toolbar.title })).toBeVisible()
    await expectRomanian(page, 'the full interface in a host')
    await page.screenshot({ path: info.outputPath('hosted-full.png') })
  })
})

