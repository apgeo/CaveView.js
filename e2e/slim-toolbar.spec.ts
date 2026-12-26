import { test, expect as baseExpect, type Locator, type Page } from '@playwright/test'
import { box, call, canvas, destroyViewer, events, later, mountViewer, openControllerPage, showModel } from './host/controllerHost'

// The compact interface's two rows, driven the way a host page drives them: the small strip, whose
// last control switches to the slim toolbar, and the slim toolbar, whose last control switches back.
// The slim toolbar lays itself out by its width and the pointer, so it is looked at in a wide
// viewer, a side pane and a phone; on the phone project the pointer is a finger.

test.use({ locale: 'en-US', timezoneId: 'UTC' })
// A viewer drawn in software on a busy machine is slow to answer: every wait is long.
const expect = baseExpect.configure({ timeout: 30_000 })

// Thirty-five named stations in surveys nested two deep, two of them flagged as entrances.
const NESTED = '/zadiel.lox'
const TO_SLIM = 'Slim toolbar'
const TO_STRIP = 'Back to the small strip'

const value = <T>(outcome: unknown) => (outcome as { value: T }).value
const toolbar = (page: Page, id: string) => box(page, id).getByRole('toolbar', { name: 'View controls' })
const labels = (page: Page, id: string) => toolbar(page, id).getByRole('button').evaluateAll(b => b.map(x => x.getAttribute('aria-label')))
const size = (page: Page, id: string, width: number, height: number) =>
  page.evaluate(([id, width, height]) => { const el = document.getElementById(id as string)!; el.style.width = `${width}px`; el.style.height = `${height}px` }, [id, width, height] as const)

/** Every control of the row is inside the viewer, and none is scrolled out of sight. */
async function expectWholeRowInside(page: Page, id: string) {
  const area = (await box(page, id).boundingBox())!
  const bar = (await toolbar(page, id).boundingBox())!
  expect(bar.x).toBeGreaterThanOrEqual(area.x)
  expect(bar.x + bar.width).toBeLessThanOrEqual(area.x + area.width + 0.5)
  const scroll = await toolbar(page, id).evaluate(el => ({ scroll: el.scrollWidth, client: el.clientWidth }))
  expect(scroll.scroll).toBeLessThanOrEqual(scroll.client)
}

async function expectInside(page: Page, id: string, panel: Locator) {
  const area = (await box(page, id).boundingBox())!
  const shown = (await panel.boundingBox())!
  expect(shown.x).toBeGreaterThanOrEqual(area.x - 0.5)
  expect(shown.x + shown.width).toBeLessThanOrEqual(area.x + area.width + 0.5)
  expect(shown.y + shown.height).toBeLessThanOrEqual(area.y + area.height + 0.5)
}

test.describe('switching', () => {
  test.skip(({ isMobile }) => isMobile, 'The host page lays desktop-sized viewers out beside its own content.')
  test.use({ viewport: { width: 1400, height: 900 } })

  test('the strip\'s last control switches to the slim toolbar and back; the host hears each press, and its own call changes the row in silence', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a', { chrome: 'compact' })
    await showModel(page, 'box-a', NESTED)
    expect((await labels(page, 'box-a')).at(-1)).toBe(TO_SLIM)
    expect(value(await call(page, 'box-a', 'getCompactToolbar'))).toBe('strip')
    expect(value<{ capabilities: string[] }>(await call(page, 'box-a', 'getCapabilities')).capabilities).toContain('slimToolbar')

    await toolbar(page, 'box-a').getByRole('button', { name: TO_SLIM }).click()
    // A viewer 900 px wide: every group in a row of its own controls, with no window of the full interface offered.
    await expect.poll(() => labels(page, 'box-a')).toEqual([
      'Plan', 'Elevation looking north', 'Elevation looking east', 'Elevation looking south', 'Elevation looking west', '3D view', 'Fit the model',
      'Orthographic projection', 'Colouring',
      'Stations', 'Station names', 'Layers',
      'Measure between stations', 'Depth slice', 'More',
      'About this viewer', 'Fullscreen', TO_STRIP,
    ])
    await expect(toolbar(page, 'box-a').locator('.lv-strip-sep')).toHaveCount(4)
    await expectWholeRowInside(page, 'box-a')
    expect(await events(page, 'box-a', 'compactToolbar')).toEqual([{ toolbar: 'slim' }])
    expect(value(await call(page, 'box-a', 'getCompactToolbar'))).toBe('slim')

    // Kept while the full interface is shown, and there again when the strip comes back.
    await call(page, 'box-a', 'setChrome', 'full')
    await expect(toolbar(page, 'box-a')).toHaveCount(0)
    await call(page, 'box-a', 'setChrome', 'compact')
    await expect(toolbar(page, 'box-a').getByRole('button', { name: TO_STRIP })).toBeVisible()

    await toolbar(page, 'box-a').getByRole('button', { name: TO_STRIP }).click()
    await expect(toolbar(page, 'box-a').getByRole('button', { name: TO_SLIM })).toBeVisible()
    expect(await events(page, 'box-a', 'compactToolbar')).toEqual([{ toolbar: 'slim' }, { toolbar: 'strip' }])

    // The host's call: the row changes, and no event says so.
    await call(page, 'box-a', 'setCompactToolbar', 'slim')
    await expect(toolbar(page, 'box-a').getByRole('button', { name: TO_STRIP })).toBeVisible()
    expect(await events(page, 'box-a', 'compactToolbar')).toHaveLength(2)
    expect(await call(page, 'box-a', 'setCompactToolbar', 'wide')).toMatchObject({ failed: true, code: 'invalid_argument' })
  })

  test('compactToolbar at mount: the slim toolbar first; a host list without the switch offers no way between the two', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a', { chrome: 'compact', compactToolbar: 'slim' })
    await showModel(page, 'box-a', NESTED)
    await expect(toolbar(page, 'box-a').getByRole('button', { name: TO_STRIP })).toBeVisible()
    await mountViewer(page, 'box-b', { chrome: 'compact', compactControls: ['viewPlan', 'shading'] })
    await showModel(page, 'box-b', NESTED)
    expect(await labels(page, 'box-b')).toEqual(['Plan', 'Colouring'])
    await call(page, 'box-b', 'setCompactToolbar', 'slim')
    await expect(toolbar(page, 'box-b').getByRole('button', { name: 'More' })).toBeVisible()
    await expect(toolbar(page, 'box-b').getByRole('button', { name: TO_STRIP })).toHaveCount(0)
    await destroyViewer(page, 'box-b')
    await mountViewer(page, 'box-b', { chrome: 'compact', compactControls: ['viewPlan', 'slimToolbar'] })
    await showModel(page, 'box-b', NESTED)
    expect(await labels(page, 'box-b')).toEqual(['Plan', TO_SLIM])
    expect(await mountViewer(page, 'box-auto', { chrome: 'compact', compactToolbar: 'wide' })).toMatchObject({ code: 'invalid_argument' })
  })
})

test.describe('the slim toolbar\'s controls', () => {
  test.skip(({ isMobile }) => isMobile, 'The host page lays desktop-sized viewers out beside its own content.')
  // Many presses, each waiting for a software-drawn viewer to answer.
  test.slow()
  test.use({ viewport: { width: 1400, height: 900 } })

  test('the layers menu, the More panel and the depth slice change the viewer\'s options, and the host hears of them', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a', { chrome: 'compact', compactToolbar: 'slim' })
    await showModel(page, 'box-a', NESTED)
    const row = toolbar(page, 'box-a')
    const changed = async () => Object.assign({}, ...(await events(page, 'box-a', 'options')).map(e => e.changed))

    await row.getByRole('button', { name: 'Layers' }).click()
    const layers = box(page, 'box-a').getByRole('menu', { name: 'Layers' })
    expect(await layers.getByRole('menuitemcheckbox').evaluateAll(b => b.map(x => x.getAttribute('aria-label')))).toEqual([
      // The nested model has no splays.
      'Passage walls from the survey', 'Drawn walls', 'Entrances', 'Centreline', 'Fixed stations', 'Bounding box', 'Grid',
    ])
    await layers.getByRole('menuitemcheckbox', { name: 'Bounding box' }).click()
    await layers.getByRole('menuitemcheckbox', { name: 'Grid' }).click()
    await expect(layers.getByRole('menuitemcheckbox', { name: 'Grid' })).toHaveAttribute('aria-checked', 'true')
    await expect.poll(changed).toMatchObject({ box: true, grid: true })
    await page.keyboard.press('Escape')

    await row.getByRole('button', { name: 'More' }).click()
    const more = box(page, 'box-a').getByRole('dialog', { name: 'More' })
    await expect(more).toBeVisible()
    await expectInside(page, 'box-a', more)
    // A turning model is drawn every frame, which under a software renderer leaves the page slow to
    // answer: the waits are long, and the turn is stopped again at once.
    await more.getByRole('checkbox', { name: 'Rotate by itself' }).check()
    await expect.poll(changed).toMatchObject({ autoRotate: true })
    await more.getByRole('checkbox', { name: 'Rotate by itself' }).uncheck()
    await expect.poll(changed).toMatchObject({ autoRotate: false })
    await more.getByRole('slider', { name: /Label size/ }).focus()
    await page.keyboard.press('ArrowRight')
    await expect.poll(async () => value<{ stationLabelScale: number }>(await call(page, 'box-a', 'getOptions')).stationLabelScale).toBeCloseTo(1.1, 5)
    await more.getByRole('radio', { name: 'Altitudes' }).click()
    await expect(more.getByRole('radio', { name: 'Altitudes' })).toHaveAttribute('aria-checked', 'true')
    expect(value<{ stationLabels: boolean }>(await call(page, 'box-a', 'getOptions')).stationLabels).toBe(true)
    await page.keyboard.press('Escape')
    await expect(more).toHaveCount(0)

    await row.getByRole('button', { name: 'Depth slice' }).click()
    await expect(row.getByRole('button', { name: 'Depth slice' })).toHaveAttribute('aria-pressed', 'true')
    await expect(box(page, 'box-a').getByText('Z-Plane Slice')).toBeVisible()
    await row.getByRole('button', { name: 'Depth slice' }).click()
    await expect(box(page, 'box-a').getByText('Z-Plane Slice')).toHaveCount(0)

    // The views: the plan looks straight down, the 3D view at a slant. (Whether the host hears of a
    // view is the controller's own matter, proved where its events are.)
    const polar = async () => value<{ polar: number }>(await call(page, 'box-a', 'getCamera')).polar
    // The camera eases there frame by frame, which a software renderer under load takes a minute over.
    await row.getByRole('button', { name: 'Plan' }).click()
    await expect.poll(polar, { timeout: 120_000 }).toBeLessThan(0.01)
    await row.getByRole('button', { name: '3D view' }).click()
    await expect.poll(polar, { timeout: 120_000 }).toBeGreaterThan(0.3)
    await row.getByRole('button', { name: 'Fit the model' }).click()
  })

  test('measure: two stations pressed give their distance, and the control ends the measurement', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a', { chrome: 'compact', compactToolbar: 'slim' })
    await showModel(page, 'box-a', NESTED)
    const row = toolbar(page, 'box-a')
    await row.getByRole('button', { name: 'Measure between stations' }).click()
    await expect(row.getByRole('button', { name: 'Measure between stations' })).toHaveAttribute('aria-pressed', 'true')
    await expect(box(page, 'box-a').getByText('Click 1st point in 3D scene')).toBeVisible()
    await later(page, 'box-a', 'setView', 'plan', { animate: false })
    const stations = value<{ ref: string }[]>(await call(page, 'box-a', 'getStations'))
    // A station flown to lies in the middle of the view; one that another hides there takes no point,
    // so stations are tried until two are taken.
    const distance = box(page, 'box-a').getByText('3D Distance')
    for (const station of stations.filter((_, index) => index % 4 === 2).slice(0, 8)) {
      await later(page, 'box-a', 'focusStation', station.ref, { mark: false, animate: false })
      // Moved at once; the measurement panel's prompt moves while it waits, so the picture is never still.
      await page.waitForTimeout(3000)
      const area = (await canvas(page, 'box-a').boundingBox())!
      await page.mouse.click(area.x + area.width / 2, area.y + area.height / 2)
      await page.waitForTimeout(1000)
      if (await distance.count() > 0) break
    }
    await expect(box(page, 'box-a').getByText('3D Distance')).toBeVisible({ timeout: 30_000 })
    // The toolbar's menus open over the measurement panel, which sits at the same corner.
    await row.getByRole('button', { name: 'Colouring' }).click()
    const colouring = box(page, 'box-a').getByRole('menu', { name: 'Colouring' })
    await colouring.getByRole('menuitemradio', { name: 'By survey' }).click({ timeout: 60_000 })
    await expect(colouring).toHaveCount(0)
    await expect.poll(async () => value<{ shading: string }>(await call(page, 'box-a', 'getOptions')).shading).toBe('survey')
    await row.getByRole('button', { name: 'Measure between stations' }).click()
    await expect(box(page, 'box-a').getByText('3D Distance')).toHaveCount(0)
    await expect(row.getByRole('button', { name: 'Measure between stations' })).toHaveAttribute('aria-pressed', 'false')
  })
})

test.describe('at three widths', () => {
  test('a wide viewer, a side pane and a phone: the whole row stays inside the viewer, and More opens inside it', async ({ page, isMobile }) => {
    await openControllerPage(page)
    const viewport = page.viewportSize()!
    // On the phone project the viewer is the phone's whole width, under a finger-sized pointer.
    const widths = isMobile ? [viewport.width - 40] : [1300, 600, 360]
    for (const [index, width] of widths.entries()) {
      const id = ['box-a', 'box-b', 'box-auto'][index]
      await size(page, id, width, isMobile ? Math.min(640, viewport.height - 120) : 560)
      await mountViewer(page, id, { chrome: 'compact', fullInterface: 'host' })
      await showModel(page, id, NESTED)
      await expectWholeRowInside(page, id)
      await toolbar(page, id).getByRole('button', { name: TO_SLIM }).click()
      await expect(toolbar(page, id).getByRole('button', { name: TO_STRIP })).toBeVisible()
      await expectWholeRowInside(page, id)
      const shown = await labels(page, id)
      for (const control of ['Colouring', 'Layers', 'More', 'Fullscreen', 'Open the full viewer', TO_STRIP]) expect(shown, `${width}px`).toContain(control)
      await toolbar(page, id).getByRole('button', { name: 'More' }).click()
      const more = box(page, id).getByRole('dialog', { name: 'More' })
      await expect(more).toBeVisible()
      await expectInside(page, id, more)
      const narrow = width <= 400
      // On a phone the two tools move into More; a finger-sized row also puts the projection there.
      expect(shown.includes('Measure between stations'), `${width}px`).toBe(!narrow)
      if (narrow) {
        await expect(more.getByRole('checkbox', { name: 'Measure between stations' })).toBeVisible()
        await expect(more.getByRole('checkbox', { name: 'Depth slice' })).toBeVisible()
      }
      if (isMobile) await expect(more.getByRole('checkbox', { name: 'Orthographic projection' })).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(more).toHaveCount(0)
      if (width >= 1000) expect(shown).toContain('Elevation looking north')
      else expect(shown).toContain('Views')
    }
  })
})
