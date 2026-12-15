import { test, expect, type BrowserContext, type Page } from '@playwright/test'
import { HOST_PAGE, camera, focusViewer, near, openHostPage, waitForRest, waitForViewers, type ViewerId } from './host/host'

// The application mounted in shadow roots on a host page: two viewers on one page work on their
// own, the host page is left as it was, and the host page's stylesheet does not reach the viewers.

test.use({ locale: 'en-US', timezoneId: 'UTC', viewport: { width: 1400, height: 900 } })
test.skip(({ isMobile }) => isMobile, 'The host page lays two desktop-sized viewers side by side with its own text.')
test.setTimeout(600_000)

const viewer = (page: Page, id: ViewerId) => page.locator(`#${id}`)
const categories = (page: Page, id: ViewerId) => viewer(page, id).getByRole('navigation', { name: 'Control categories' })
const quickTools = (page: Page, id: ViewerId) => viewer(page, id).getByRole('group', { name: 'Quick tools' })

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
  // The guide is drawn inside the viewer, not as a dialog of the page, and it holds the focus.
  await expect(viewer(page, 'viewer-b').getByRole('dialog', { name: 'LochViewer — User Guide' })).toBeVisible()
  expect(await page.evaluate(() => document.querySelectorAll('dialog, [role="dialog"]').length)).toBe(0)
  await expect(viewer(page, 'viewer-b').getByRole('button', { name: 'Close user guide' })).toBeFocused()
  // Escape closes it and gives the focus back to the control that opened it.
  await page.keyboard.press('Escape')
  await expect(help('viewer-b')).toHaveCount(0)
  await expect(viewer(page, 'viewer-b').getByRole('button', { name: 'Controls', exact: true })).toBeFocused()
  await viewer(page, 'viewer-b').getByRole('button', { name: 'Controls', exact: true }).click()
  await expect(help('viewer-b')).toBeVisible()
  await categories(page, 'viewer-a').getByRole('button', { name: 'Cave & Model' }).click()
  await expect(viewer(page, 'viewer-a').getByRole('region', { name: 'Cave & Model' })).toBeVisible()
  await viewer(page, 'viewer-b').getByRole('button', { name: 'Close user guide' }).click()
  await expect(help('viewer-b')).toHaveCount(0)

  // Escape closes the measurement panel of the viewer it is pressed in, and not the other's.
  const measurement = (id: ViewerId) => viewer(page, id).locator('.measurement-panel')
  for (const id of ['viewer-a', 'viewer-b'] as const) {
    await quickTools(page, id).getByRole('button', { name: 'Measurement: Off', exact: true }).click()
    await expect(measurement(id)).toBeVisible()
  }
  // Pressed first in the viewer whose panel opened last: a panel that heard keys page-wide would
  // see it before that viewer's own panel, which marks the key as used.
  await focusViewer(page, 'viewer-b')
  await page.keyboard.press('Escape')
  await expect(measurement('viewer-b')).toHaveCount(0)
  await page.waitForTimeout(500)
  await expect(measurement('viewer-a')).toBeVisible()
  await focusViewer(page, 'viewer-a')
  await page.keyboard.press('Escape')
  await expect(measurement('viewer-a')).toHaveCount(0)
})

test('the host page is left as it was: its language, focus, scroll, styles, and no inert or listener behind', async ({ page }) => {
  await page.goto(`${HOST_PAGE}?load=/test_simple.lox&defer=1&size=narrow`)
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
      fonts: Array.from(document.fonts).map(face => face.family.replace(/"/g, '')).filter(family => family.startsWith('LochViewer')).sort(),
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
  // Besides the host's own two, the document has no stylesheet: the viewers' rules are in their
  // shadow roots, and their font faces are added to the document as objects.
  expect(mounted.headStyles.filter(name => !['hostile-sheet', 'host-layout'].includes(name))).toEqual([])
  expect(mounted.fonts).toEqual(['LochViewer Inter', 'LochViewer JetBrains Mono', 'LochViewer Material Symbols'])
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
  // The font faces left with the last viewer.
  expect(before.fonts).toEqual([])
  expect(gone.fonts).toEqual([])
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

// The record of a viewer once it has stopped changing: its compass turns to the camera's heading a
// while after the camera itself has come to rest, and a record taken while it turns differs from the
// next one by the turn alone.
async function recordSettledViewer(page: Page, id: ViewerId) {
  let last = await recordViewer(page, id)
  for (let attempt = 0; attempt < 30; attempt++) {
    await page.waitForTimeout(700)
    const now = await recordViewer(page, id)
    if (JSON.stringify(now) === JSON.stringify(last)) return now
    last = now
  }
  return last
}

test('the host page\'s stylesheet does not reach the viewers', async ({ page }) => {
  await openHostPage(page, 'hostile=0')
  await page.evaluate(() => document.fonts.ready)
  const plain = await recordSettledViewer(page, 'viewer-a')
  const canvasPlain = await viewer(page, 'viewer-a').locator('#main-cave-canvas canvas').boundingBox()

  await openHostPage(page)
  await page.evaluate(() => document.fonts.ready)
  const hostile = await recordSettledViewer(page, 'viewer-a')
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
  // The host's stylesheet declares faces named after the fonts the viewer once used ('Inter',
  // 'Material Symbols Outlined') from serif fonts. A viewer that drew with them would set its text
  // in a serif face with the hostile sheet on and in its own without it, and the boxes compared
  // above would differ.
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

  // Nor is typing into an element of the host page that a person edits without it being a field.
  await page.evaluate(() => {
    const editor = document.createElement('div')
    editor.id = 'host-editor'
    editor.contentEditable = 'true'
    editor.textContent = 'x'
    document.getElementById('host-header')!.appendChild(editor)
  })
  await page.locator('#host-editor').click()
  await page.keyboard.type('2')
  await expect(page.locator('#host-editor')).toContainText('2')
  await page.waitForTimeout(1500)
  expect(await camera(page, 'viewer-a')).toEqual(a1)

  // Nor is a key pressed in one of the viewer's own fields, which the page sees as pressed on the
  // viewer's host element.
  await categories(page, 'viewer-a').getByRole('button', { name: 'Cave & Model' }).click()
  const details = viewer(page, 'viewer-a').locator('.nav-panel').getByRole('button', { name: /Details/ })
  for (let i = 0; i < await details.count(); i++) await details.nth(i).click()
  const field = viewer(page, 'viewer-a').locator('.nav-panel input[type="range"]:visible').first()
  await field.focus()
  await expect(field).toBeFocused()
  await page.keyboard.press('2')
  await page.waitForTimeout(1500)
  expect(await camera(page, 'viewer-a')).toEqual(a1)
})

test('page-wide keys with the phone drawer open: Tab and Escape pressed in the host page stay the host\'s', async ({ page }) => {
  await openHostPage(page, 'instances=1&keyboard=page&size=narrow', ['viewer-a'])
  // What reaches the host page's own listener, after the viewer has had its say.
  await page.evaluate(() => {
    const seen: { key: string; prevented: boolean }[] = []
    ;(window as unknown as { __keys: typeof seen }).__keys = seen
    window.addEventListener('keydown', event => { seen.push({ key: event.key, prevented: event.defaultPrevented }) })
  })
  const keys = () => page.evaluate(() => (window as unknown as { __keys: { key: string; prevented: boolean }[] }).__keys.splice(0))
  await viewer(page, 'viewer-a').getByRole('button', { name: 'Open menu' }).click()
  const drawer = viewer(page, 'viewer-a').getByRole('dialog')
  await expect(drawer).toBeVisible()
  await keys()

  await page.evaluate(() => document.getElementById('host-input')!.focus({ preventScroll: true }))
  await page.keyboard.press('Tab')
  expect(await keys()).toEqual([{ key: 'Tab', prevented: false }])
  await page.evaluate(() => document.getElementById('host-input')!.focus({ preventScroll: true }))
  await page.keyboard.press('Escape')
  expect(await keys()).toEqual([{ key: 'Escape', prevented: false }])
  await page.waitForTimeout(500)
  await expect(drawer).toBeVisible()

  // Pressed in the drawer, Escape is the drawer's.
  await drawer.getByRole('button', { name: 'Close menu' }).focus()
  await page.keyboard.press('Escape')
  await expect(drawer).toBeHidden()
})

test('with keys heard only in the focused viewer, a control that takes itself away leaves them working', async ({ page }) => {
  await openHostPage(page, 'instances=1', ['viewer-a'])
  const a0 = (await camera(page, 'viewer-a'))!
  await quickTools(page, 'viewer-a').getByRole('button', { name: 'Measurement: Off', exact: true }).click()
  const panel = viewer(page, 'viewer-a').locator('.measurement-panel')
  await expect(panel).toBeVisible()
  await panel.getByRole('button', { name: 'Exit measurement (Escape)' }).click()
  await expect(panel).toHaveCount(0)
  await page.keyboard.press('1')
  await expect.poll(async () => near((await camera(page, 'viewer-a'))!.position, a0.position), { message: 'the viewer moves to the plan view', timeout: 60_000 }).toBe(false)
})


test('full screen of a viewer whose element the host page keeps inside a shadow root of its own: on and off again', async ({ page }) => {
  await page.goto(`${HOST_PAGE}?load=/test_simple.lox&instances=1&defer=1`)
  await page.evaluate(() => {
    const element = document.getElementById('viewer-a')!
    const outer = document.createElement('div')
    outer.id = 'outer'
    element.before(outer)
    const shadow = outer.attachShadow({ mode: 'open' })
    const style = document.createElement('style')
    style.textContent = '#viewer-a { display: block; width: 1000px; height: 600px; }'
    shadow.append(style, element)
    ;(window as unknown as { __host: { mountAll(): void } }).__host.mountAll()
  })
  await waitForViewers(page, ['viewer-a'])
  const shown = () => page.evaluate(() => [document.fullscreenElement?.id ?? null, document.getElementById('outer')!.shadowRoot!.fullscreenElement?.id ?? null])
  await viewer(page, 'viewer-a').getByRole('button', { name: 'Fullscreen', exact: true }).click()
  await expect.poll(shown).toEqual(['outer', 'viewer-a'])
  await viewer(page, 'viewer-a').getByRole('button', { name: 'Fullscreen', exact: true }).click()
  await expect.poll(shown).toEqual([null, null])
})

test('full screen shows the viewer\'s own element, not the host page', async ({ page }) => {
  await openHostPage(page, 'instances=1', ['viewer-a'])
  await viewer(page, 'viewer-a').getByRole('button', { name: 'Fullscreen', exact: true }).click()
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.id ?? null)).toBe('viewer-a')
  await viewer(page, 'viewer-a').getByRole('button', { name: 'Fullscreen', exact: true }).click()
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.id ?? null)).toBeNull()
})

/** Records, and stops before it is sent, every request of the context that would leave the page's origin. */
async function stopOutbound(context: BrowserContext, baseURL: string) {
  const origin = new URL(baseURL).origin
  const outbound: string[] = []
  const leaves = (raw: string) => !/^(data|blob|about):/.test(raw) && new URL(raw).origin !== origin
  await context.route(url => leaves(url.href), route => { outbound.push(route.request().url()); return route.abort('blockedbyclient') })
  await context.routeWebSocket(url => leaves(url.href.replace(/^ws/, 'http')), socket => { outbound.push(socket.url()); return socket.close() })
  context.on('request', request => { if (leaves(request.url())) outbound.push(request.url()) })
  return {
    async sweep(page: Page) {
      for (const frame of page.frames()) {
        const loaded = await frame.evaluate(() => performance.getEntriesByType('resource').map(entry => entry.name)).catch(() => [] as string[])
        for (const url of loaded) if (leaves(url)) outbound.push(url)
      }
      return [...new Set(outbound)]
    },
  }
}

test('a mounted viewer takes nothing from the host page\'s address, and answers no window that framed the page', async ({ page, context, baseURL }) => {
  const watch = await stopOutbound(context, baseURL!)
  // Everything the standalone application would take from its address: a model on another site,
  // the embedded layout, view settings (an orthographic camera) and a map source.
  const address = `${HOST_PAGE}?load=/test_simple.lox&instances=1&model=${encodeURIComponent('https://lochviewer-test.invalid/cave.lox')}`
    + '&embed=true&sidebar=1&scraps=1&proj=ortho&terrain=texture&tsrc=wms-orto-freemap'
  // The host page is framed by a page that would hand the viewer a model by message, and records
  // what the viewer tells it.
  await context.route(new URL('/__host-frame.html', baseURL).href, route => route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><html><body style="margin:0"><iframe id="host" src="${address}" style="border:0;width:1400px;height:900px"></iframe>
      <script>
        window.__messages = []
        window.addEventListener('message', async event => {
          window.__messages.push(event.data && event.data.type)
          if (event.data && event.data.type === 'lochviewer:ready') {
            const data = await (await fetch('/test_model2.lox')).arrayBuffer()
            event.source.postMessage({ type: 'lochviewer:open', name: 'test_model2.lox', data }, '*', [data])
          }
        })
      </script></body></html>`,
  }))
  await page.goto('/__host-frame.html')
  const frame = page.frameLocator('#host')
  await expect(frame.locator('#viewer-a #main-cave-canvas canvas')).toBeVisible({ timeout: 90_000 })
  const hostFrame = page.frames().find(f => f.url().includes('/e2e/host/instances.html'))!
  const cameraOf = () => hostFrame.evaluate(() => (window as unknown as { __host: { camera(i: number): { type: string; position: number[] } | null } }).__host.camera(0))
  await expect.poll(cameraOf, { timeout: 90_000 }).not.toBeNull()
  // A model sent by message would have arrived and been drawn by now.
  await page.waitForTimeout(5000)
  const drawn = (await cameraOf())!
  expect(drawn.type).toBe('PerspectiveCamera')
  expect(await page.evaluate(() => (window as unknown as { __messages: string[] }).__messages)).toEqual([])
  const mounted = frame.locator('#viewer-a')
  await expect(mounted.locator('.embed-topbar')).toHaveCount(0)
  await expect(mounted.getByRole('navigation', { name: 'Control categories' })).toBeVisible()
  // Nor does it link to a privacy page of its own: the host page has its own.
  await expect(mounted.getByRole('link', { name: 'Privacy Policy' })).toHaveCount(0)
  expect(await watch.sweep(page), 'requests that left the origin').toEqual([])
})

test('mounted on a page with a bare address, a viewer is hosted: no map source, no share link, no remembered language, nothing sent', async ({ page, context, baseURL }) => {
  const watch = await stopOutbound(context, baseURL!)
  // The host page's settings come in before it loads, so that its address carries nothing that
  // would make the viewer hosted by itself; the model has a terrain surface that map sources apply to.
  await page.addInitScript(() => { (window as unknown as { __hostOptions: Record<string, string> }).__hostOptions = { instances: '1', load: '/test_model2.lox' } })
  await page.goto(HOST_PAGE)
  expect(new URL(page.url()).search).toBe('')
  await waitForViewers(page, ['viewer-a'])
  const mounted = viewer(page, 'viewer-a')

  await categories(page, 'viewer-a').getByRole('button', { name: 'Files & projects' }).click()
  const fileDetails = mounted.locator('.nav-panel').getByRole('button', { name: /Details/ })
  for (let i = 0; i < await fileDetails.count(); i++) await fileDetails.nth(i).click()
  await expect(mounted.getByRole('button', { name: 'Close model' })).toBeVisible()
  await expect(mounted.getByRole('button', { name: 'Share', exact: true })).toHaveCount(0)

  await categories(page, 'viewer-a').getByRole('button', { name: 'Surface & Terrain' }).click()
  await mounted.getByRole('button', { name: 'Terrain (Surface) Details' }).click()
  const sourceSelect = mounted.locator('select').filter({ has: page.locator('option[value="custom"]') })
  await expect(sourceSelect.first(), 'the texture source is offered').toBeVisible()
  const offered = await sourceSelect.first().evaluate(el => Array.from((el as HTMLSelectElement).options).map(o => o.value))
  expect(offered, 'texture sources offered').toEqual(['custom', 'none'])
  for (const value of offered) {
    await sourceSelect.first().selectOption(value)
    await page.waitForTimeout(1500)
  }

  await mounted.getByRole('button', { name: 'SK', exact: true }).click()
  await expect(mounted.getByRole('button', { name: 'SK', exact: true })).toHaveAttribute('aria-pressed', 'true')
  expect(await page.evaluate(() => localStorage.getItem('cv-language'))).toBeNull()
  await page.waitForTimeout(3000)
  expect(await watch.sweep(page), 'requests that left the origin').toEqual([])
})

test('the host page\'s element: hidden stays hidden, and its own adopted stylesheets stay through mounting and unmounting', async ({ page }) => {
  await page.goto(`${HOST_PAGE}?load=/test_simple.lox&defer=1&hostile=0`)
  await page.evaluate(() => {
    document.getElementById('viewer-b')!.hidden = true
    const shadow = document.getElementById('viewer-a')!.attachShadow({ mode: 'open' })
    const own = new CSSStyleSheet()
    own.replaceSync(':host { outline: 7px solid rgb(0, 0, 255); }')
    shadow.adoptedStyleSheets = [own]
    ;(window as unknown as { __hostSheet: CSSStyleSheet }).__hostSheet = own
    ;(window as unknown as { __host: { mountAll(): void } }).__host.mountAll()
  })
  await waitForViewers(page, ['viewer-a'])
  const state = () => page.evaluate(() => {
    const a = document.getElementById('viewer-a')!
    const own = (window as unknown as { __hostSheet: CSSStyleSheet }).__hostSheet
    return {
      hiddenDisplay: getComputedStyle(document.getElementById('viewer-b')!).display,
      sheets: a.shadowRoot!.adoptedStyleSheets.length,
      ownFirst: a.shadowRoot!.adoptedStyleSheets[0] === own,
      outline: getComputedStyle(a).outlineWidth,
    }
  })
  expect(await state()).toEqual({ hiddenDisplay: 'none', sheets: 2, ownFirst: true, outline: '7px' })
  await page.evaluate(() => (window as unknown as { __host: { unmountAll(): void } }).__host.unmountAll())
  expect(await state()).toEqual({ hiddenDisplay: 'none', sheets: 1, ownFirst: true, outline: '7px' })
})

test('the phone layout starts at the width the stylesheet uses, to the fraction of a pixel', async ({ page }) => {
  await page.goto(`${HOST_PAGE}?load=/test_simple.lox&instances=1&defer=1&hostile=0`)
  const setWidth = (width: string) => page.evaluate(w => { document.getElementById('viewer-a')!.style.width = w }, width)
  await setWidth('768.4px')
  await page.evaluate(() => (window as unknown as { __host: { mountAll(): void } }).__host.mountAll())
  await waitForViewers(page, ['viewer-a'])
  const width = await viewer(page, 'viewer-a').locator('.lv-root').evaluate(el => el.getBoundingClientRect().width)
  expect(width).toBeGreaterThan(768)
  expect(width).toBeLessThan(768.5)
  const rail = categories(page, 'viewer-a')
  const launcher = viewer(page, 'viewer-a').getByRole('button', { name: 'Open menu' })
  // Wider than 768 pixels: the desktop layout, its category column shown.
  await expect(rail).toBeVisible()
  await expect(launcher).toBeHidden()
  await setWidth('768px')
  await expect(launcher).toBeVisible()
  await expect(rail).toBeHidden()
  await setWidth('768.4px')
  await expect(rail).toBeVisible()
  await expect(launcher).toBeHidden()
})
