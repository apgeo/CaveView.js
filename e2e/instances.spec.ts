import { test, expect, type Page } from '@playwright/test'
import { HOST_PAGE, camera, focusViewer, near, openHostPage, waitForRest, waitForViewers, type ViewerId } from './host/host'

// The application mounted in shadow roots on a host page: two viewers on one page work on their
// own, the host page is left as it was, and the host page's stylesheet does not reach the viewers.

test.use({ locale: 'en-US', timezoneId: 'UTC', viewport: { width: 1400, height: 900 } })
test.skip(({ isMobile }) => isMobile, 'The host page lays two desktop-sized viewers side by side with its own text.')
test.setTimeout(600_000)

const viewer = (page: Page, id: ViewerId) => page.locator(`#${id}`)
const categories = (page: Page, id: ViewerId) => viewer(page, id).getByRole('navigation', { name: 'Control categories' })

test('two viewers on one page: keys, camera, a view preset and a window in one leave the other alone', async ({ page }) => {
  await openHostPage(page)
  const a0 = (await camera(page, 'viewer-a'))!
  const b0 = (await camera(page, 'viewer-b'))!
  expect(a0.type).toBe('PerspectiveCamera')

  // A key pressed while the first viewer has the focus moves the first viewer only.
  await focusViewer(page, 'viewer-a')
  await page.keyboard.press('1')
  // Under software rendering the movement can start a while after the key (WebKit: seconds).
  await expect.poll(async () => near((await camera(page, 'viewer-a'))!.position, a0.position), { message: 'the first viewer moves to the plan view', timeout: 60_000 }).toBe(false)
  await waitForRest(page, 'viewer-a')
  await waitForRest(page, 'viewer-b')
  const a1 = (await camera(page, 'viewer-a'))!
  expect(a1.type).toBe('OrthographicCamera')
  expect(await camera(page, 'viewer-b')).toEqual(b0)

  // And the second viewer, once it has the focus, answers its own keys.
  await focusViewer(page, 'viewer-b')
  await page.keyboard.press('2')
  await expect.poll(async () => near((await camera(page, 'viewer-b'))!.position, b0.position), { message: 'the second viewer moves to the profile view', timeout: 60_000 }).toBe(false)
  await waitForRest(page, 'viewer-b')
  await waitForRest(page, 'viewer-a')
  const b1 = (await camera(page, 'viewer-b'))!
  expect(b1.type).toBe('OrthographicCamera')
  expect(await camera(page, 'viewer-a')).toEqual(a1)

  // A key typed into the host page's own field reaches neither viewer.
  await page.locator('#host-input').click()
  await page.keyboard.press('3')
  await expect(page.locator('#host-input')).toHaveValue('3')
  await page.waitForTimeout(1500)
  expect(await camera(page, 'viewer-a')).toEqual(a1)
  expect(await camera(page, 'viewer-b')).toEqual(b1)

  // A view preset chosen in the first viewer's sidebar moves the first viewer only.
  await categories(page, 'viewer-a').getByRole('button', { name: 'View & camera' }).click()
  await viewer(page, 'viewer-a').getByRole('button', { name: 'Projection & Views Details' }).click()
  await viewer(page, 'viewer-a').getByRole('button', { name: /^↕️ Section \(Side\)/ }).click()
  await expect.poll(async () => near((await camera(page, 'viewer-a'))!.position, a1.position), { message: 'the first viewer moves to the section view', timeout: 60_000 }).toBe(false)
  await waitForRest(page, 'viewer-a')
  await waitForRest(page, 'viewer-b')
  expect(await camera(page, 'viewer-b')).toEqual(b1)

  // The help window opens in the viewer it was asked from, and leaves the other one usable.
  const help = (id: ViewerId) => viewer(page, id).getByRole('heading', { name: 'LochViewer — User Guide' })
  await categories(page, 'viewer-b').getByRole('button', { name: 'Settings & help' }).click()
  await viewer(page, 'viewer-b').getByRole('button', { name: 'Controls', exact: true }).click()
  await expect(help('viewer-b')).toBeVisible()
  await expect(help('viewer-a')).toHaveCount(0)
  await categories(page, 'viewer-a').getByRole('button', { name: 'Cave & Model' }).click()
  await expect(viewer(page, 'viewer-a').getByRole('region', { name: 'Cave & Model' })).toBeVisible()
  // Escape, pressed in the first viewer, does not close the second viewer's window.
  await focusViewer(page, 'viewer-a')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(500)
  await expect(help('viewer-b')).toBeVisible()
  await viewer(page, 'viewer-b').getByRole('button', { name: 'Close', exact: true }).click()
  await expect(help('viewer-b')).toHaveCount(0)
})

test('the host page is left as it was: its language, focus, scroll, styles, and no inert or listener behind', async ({ page }) => {
  await page.goto(`${HOST_PAGE}?model=/test_simple.lox&defer=1&size=narrow`)
  // A first press by the test runner installs the runner's own listeners before anything is counted.
  await page.locator('#host-title').click()
  await page.locator('#host-input').focus()
  await page.evaluate(() => { window.scrollTo(0, 60); document.getElementById('host-text')!.scrollTop = 140 })

  const read = () => page.evaluate(() => {
    const ids = ['host-header', 'host-title', 'host-status', 'host-input', 'host-text', 'host-para-a', 'viewer-a', 'host-para-b',
      'viewer-b', 'host-footer', 'probe-app', 'probe-welcome', 'probe-sidebar', 'host-file', 'host-range', 'host-button',
      'host-icon', 'host-para-c']
    const styled = ['probe-app', 'probe-welcome', 'probe-sidebar', 'host-input', 'host-file', 'host-range', 'host-button',
      'host-icon', 'host-title', 'host-para-c', 'host-text']
    const style = (el: Element) => {
      const cs = getComputedStyle(el)
      const out: Record<string, string> = {}
      for (let i = 0; i < cs.length; i++) out[cs[i]] = cs.getPropertyValue(cs[i])
      return out
    }
    const rects: Record<string, number[]> = {}
    for (const id of ids) {
      const r = document.getElementById(id)!.getBoundingClientRect()
      rects[id] = [r.left + window.scrollX, r.top + window.scrollY, r.width, r.height].map(v => Math.round(v * 100) / 100)
    }
    const styles: Record<string, Record<string, string>> = { html: style(document.documentElement), body: style(document.body) }
    for (const id of styled) styles[id] = style(document.getElementById(id)!)
    return {
      rects, styles,
      lang: document.documentElement.lang,
      focus: document.activeElement?.id ?? null,
      scroll: [window.scrollX, window.scrollY, document.getElementById('host-text')!.scrollTop],
      inert: document.querySelectorAll('[inert]').length,
      modal: document.querySelectorAll(':modal').length,
      // The development server puts each imported stylesheet in the head; only the font faces
      // (which work nowhere else) may come from the viewer.
      headStyles: Array.from(document.head.querySelectorAll('style, link[rel=stylesheet]'))
        .map(s => (s.getAttribute('data-vite-dev-id') || s.id || s.getAttribute('href') || '').split('/').pop()),
      bodyChildren: document.body.children.length,
    }
  })
  const listeners = () => page.evaluate(() => (window as unknown as { __listeners(): string[] }).__listeners().sort())

  const before = await read()
  const listenersBefore = await listeners()
  await page.evaluate(() => (window as unknown as { __host: { mountAll(): void } }).__host.mountAll())
  await waitForViewers(page)
  // The viewers do listen on the window or the document while mounted, so the count after
  // unmounting them below has something to find.
  expect((await listeners()).length).toBeGreaterThan(listenersBefore.length)
  const mounted = await read()
  expect(mounted.lang).toBe('ro')
  expect(mounted.focus).toBe('host-input')
  expect(mounted.scroll).toEqual(before.scroll)
  expect(mounted.inert).toBe(0)
  expect(mounted.rects).toEqual(before.rects)
  expect(mounted.styles).toEqual(before.styles)
  // Besides the host's own two, the only stylesheet in the document is the viewer's font faces.
  expect(mounted.headStyles.filter(name => !['hostile-sheet', 'host-layout'].includes(name))).toEqual(['fonts.css'])
  expect(mounted.bodyChildren).toBe(before.bodyChildren)

  // The language switch of one viewer changes that viewer, not the page's language.
  await viewer(page, 'viewer-a').getByRole('button', { name: 'SK', exact: true }).click()
  await expect(viewer(page, 'viewer-a').getByRole('button', { name: 'SK', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(viewer(page, 'viewer-a').locator('.lv-root')).toHaveAttribute('lang', 'sk')
  expect(await page.evaluate(() => document.documentElement.lang)).toBe('ro')
  await expect(viewer(page, 'viewer-b').locator('.lv-root')).toHaveAttribute('lang', 'en')

  await viewer(page, 'viewer-a').getByRole('button', { name: 'Otvoriť menu' }).click()
  const drawer = viewer(page, 'viewer-a').getByRole('dialog')
  await expect(drawer).toBeVisible()
  // The open drawer makes the rest of its own viewer inert, and nothing outside it.
  const opened = await read()
  expect(opened.inert).toBe(0)
  expect(opened.modal).toBe(0)
  expect(await viewer(page, 'viewer-a').locator('.topbar').evaluate(el => Boolean(el.closest('[inert]')))).toBe(true)
  expect(await viewer(page, 'viewer-b').locator('[inert]').count()).toBe(0)
  // Escape pressed on the host page belongs to the host page: the drawer stays open.
  await page.evaluate(() => document.getElementById('host-input')!.focus({ preventScroll: true }))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(500)
  await expect(drawer).toBeVisible()
  // Pressed in the drawer, it closes the drawer; the page's scroll has not moved through all of it.
  await drawer.getByRole('button', { name: 'Zavrieť menu' }).focus()
  await page.keyboard.press('Escape')
  await expect(drawer).toBeHidden()
  const after = await read()
  expect(after.scroll[1]).toBe(before.scroll[1])
  expect(after.inert).toBe(0)

  // Unmounted, the viewers leave no listener on the window or the document.
  await page.evaluate(() => (window as unknown as { __host: { unmountAll(): void } }).__host.unmountAll())
  await page.waitForTimeout(500)
  // React listens for text selection changes on the document once, for every root it will ever
  // render there, and keeps that one listener for the life of the page: it belongs to the page's
  // copy of React, not to a viewer, and two viewers do not add a second.
  const left = [...await listeners()]
  for (const id of listenersBefore) {
    const at = left.indexOf(id)
    if (at >= 0) left.splice(at, 1)
  }
  expect(left.filter(id => id !== 'document|selectionchange|false')).toEqual([])
  expect(left.filter(id => id === 'document|selectionchange|false').length).toBeLessThanOrEqual(1)
  const gone = await read()
  expect(gone.rects).toEqual(before.rects)
  expect(gone.lang).toBe('ro')
})

// Computed styles that tell how an element is drawn, and its box against the viewer's root.
async function recordViewer(page: Page, id: ViewerId) {
  return viewer(page, id).evaluate(host => {
    const props = ['display', 'visibility', 'position', 'box-sizing', 'font-family', 'font-size', 'font-weight', 'line-height',
      'letter-spacing', 'text-transform', 'color', 'background-color', 'background-image', 'margin-top', 'margin-left',
      'padding-top', 'padding-left', 'border-top-width', 'border-left-width', 'outline-style', 'z-index', 'opacity']
    const root = host.shadowRoot!.querySelector('.lv-root')!
    const origin = root.getBoundingClientRect()
    return Array.from(root.querySelectorAll('*'))
      // Labels drawn over the 3D view follow the camera; their place is the camera's, not styling.
      .filter(el => !el.closest('#main-cave-canvas'))
      .map(el => {
        const cs = getComputedStyle(el)
        const r = el.getBoundingClientRect()
        return {
          // React's generated ids (":r1b:") count every component of the page, both viewers'.
          el: `${el.tagName.toLowerCase()}${el.id ? '#' + el.id.replace(/:r[0-9a-z]+:/g, ':r:') : ''}.${String((el as HTMLElement).className?.toString() ?? '').split(' ').slice(0, 2).join('.')}`,
          box: [r.left - origin.left, r.top - origin.top, r.width, r.height].map(v => Math.round(v)),
          style: Object.fromEntries(props.map(p => [p, cs.getPropertyValue(p)])),
        }
      })
  })
}

test('the host page\'s stylesheet does not reach the viewers', async ({ page }) => {
  await openHostPage(page, 'hostile=0')
  await page.evaluate(() => document.fonts.ready)
  const plain = await recordViewer(page, 'viewer-a')
  const canvasPlain = await viewer(page, 'viewer-a').locator('#main-cave-canvas canvas').boundingBox()

  await openHostPage(page)
  await page.evaluate(() => document.fonts.ready)
  const hostile = await recordViewer(page, 'viewer-a')
  const canvasHostile = await viewer(page, 'viewer-a').locator('#main-cave-canvas canvas').boundingBox()

  expect(hostile.length).toBeGreaterThan(100)
  expect(hostile.map(e => e.el)).toEqual(plain.map(e => e.el))
  const differences = hostile.flatMap((e, i) => {
    const p = plain[i]
    const out: string[] = []
    // An element that is not drawn has an empty box wherever the page around it happens to be.
    const drawn = e.box[2] > 0 || e.box[3] > 0 || p.box[2] > 0 || p.box[3] > 0
    if (drawn && JSON.stringify(e.box) !== JSON.stringify(p.box)) out.push(`${e.el} box ${e.box} vs ${p.box}`)
    for (const [k, v] of Object.entries(e.style)) if (p.style[k] !== v) out.push(`${e.el} ${k}: ${v} vs ${p.style[k]}`)
    return out
  })
  expect(differences.slice(0, 20)).toEqual([])
  expect(canvasHostile!.width).toBeGreaterThan(300)
  expect([canvasHostile!.width, canvasHostile!.height]).toEqual([canvasPlain!.width, canvasPlain!.height])
  // The viewer's own fonts are the ones drawn, not the host's faces that took their names.
  expect(await viewer(page, 'viewer-a').locator('.lv-root').evaluate(el => getComputedStyle(el).fontFamily)).not.toMatch(/^serif/)
})

test('a page-wide keyboard is available to a host that asks for it', async ({ page }) => {
  await openHostPage(page, 'instances=1&keyboard=page', ['viewer-a'])
  const a0 = (await camera(page, 'viewer-a'))!
  await page.locator('#host-title').click()
  await page.keyboard.press('1')
  await expect.poll(async () => near((await camera(page, 'viewer-a'))!.position, a0.position), { timeout: 60_000 }).toBe(false)
  await waitForRest(page, 'viewer-a')
  expect((await camera(page, 'viewer-a'))!.type).toBe('OrthographicCamera')
  // Typing into the host page's own field still is not a shortcut.
  const a1 = await camera(page, 'viewer-a')
  await page.locator('#host-input').click()
  await page.keyboard.press('2')
  await page.waitForTimeout(1500)
  expect(await camera(page, 'viewer-a')).toEqual(a1)
})


test('full screen shows the viewer\'s own element, not the host page', async ({ page }) => {
  await openHostPage(page, 'instances=1', ['viewer-a'])
  await viewer(page, 'viewer-a').getByRole('button', { name: 'Fullscreen', exact: true }).click()
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.id ?? null)).toBe('viewer-a')
  await viewer(page, 'viewer-a').getByRole('button', { name: 'Fullscreen', exact: true }).click()
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.id ?? null)).toBeNull()
})
