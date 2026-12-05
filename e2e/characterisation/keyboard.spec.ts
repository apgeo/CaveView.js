import { test, expect, type Page } from '@playwright/test'
import { cameraState, openModel, openModelStandalone, pressViewerKey, twoClearStations, waitForCameraRest } from './viewer'

// Each keyboard shortcut of the viewer and what it visibly does: O, C, H, 1–4 and Escape.

test.use({ locale: 'en-US', timezoneId: 'UTC' })
test.skip(({ isMobile }) => isMobile, 'Keyboard shortcuts are a desktop feature.')

const categories = (page: Page) => page.getByRole('navigation', { name: 'Control categories' })

test('O toggles the camera between perspective and orthographic', async ({ page }) => {
  await openModel(page)
  const toggle = page.getByRole('button', { name: 'Orthographic / perspective projection' })
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')
  const before = (await cameraState(page))!
  expect(before.type).toBe('PerspectiveCamera')

  await pressViewerKey(page, 'o')
  await expect.poll(async () => (await cameraState(page))?.type).toBe('OrthographicCamera')
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  // The switch keeps the camera where it was.
  expect((await cameraState(page))!.position).toEqual(before.position)

  await pressViewerKey(page, 'O')
  await expect.poll(async () => (await cameraState(page))?.type).toBe('PerspectiveCamera')
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')
})

test('O after a preset: orthographic stays where the preset put it, perspective returns to the initial pose', async ({ page }) => {
  await openModel(page)
  const initial = (await cameraState(page))!
  await pressViewerKey(page, '1')
  await waitForCameraRest(page)
  const plan = (await cameraState(page))!
  expect(plan.type).toBe('OrthographicCamera')
  await pressViewerKey(page, 'o')
  await expect.poll(async () => (await cameraState(page))?.type).toBe('PerspectiveCamera')
  await waitForCameraRest(page)
  const back = (await cameraState(page))!
  for (let i = 0; i < 3; i++) expect(Math.abs(back.position[i] - initial.position[i])).toBeLessThan(0.05)
})

test('C toggles colouring the cave walls by height', async ({ page }) => {
  await openModel(page)
  const cave = page.getByRole('region', { name: 'Cave & Model' })
  const walls = cave.locator('section').filter({ has: page.getByRole('switch', { name: 'Show walls' }) })
  const byHeight = walls.getByRole('switch', { name: 'Color by height' })
  await expect(byHeight).toHaveAttribute('aria-checked', 'false')
  await pressViewerKey(page, 'c')
  await expect(byHeight).toHaveAttribute('aria-checked', 'true')
  await pressViewerKey(page, 'C')
  await expect(byHeight).toHaveAttribute('aria-checked', 'false')
})

test('H toggles the altitude reference between sea level and relative', async ({ page }) => {
  await openModel(page)
  await categories(page).getByRole('button', { name: 'View & camera' }).click()
  const view = page.getByRole('region', { name: 'View & camera' })
  await expect(view.getByRole('button', { name: 'Altitude reference: ASL' })).toBeVisible()
  await pressViewerKey(page, 'h')
  await expect(view.getByRole('button', { name: 'Altitude reference: REL' })).toBeVisible()
  await pressViewerKey(page, 'H')
  await expect(view.getByRole('button', { name: 'Altitude reference: ASL' })).toBeVisible()
})

test('1–4 select the plan, profile, section and isometric presets', async ({ page }) => {
  await openModel(page)
  const plan = page.getByRole('button', { name: /^Plan view/ })
  const elevation = page.getByRole('button', { name: /^Elevation view/ })
  const expectations: [string, string, string | null, string | null, string][] = [
    // key, plan label, plan pressed, elevation label/pressed, camera looking from
    ['1', 'Plan view: from above', 'true', 'Elevation view', 'above'],
    ['2', 'Plan view', 'false', 'Elevation view: from south', 'south'],
    ['3', 'Plan view', 'false', 'Elevation view: from west', 'west'],
    ['4', 'Plan view', 'false', 'Elevation view', 'iso'],
  ]
  const direction = async () => {
    const cam = (await cameraState(page))!
    const d = cam.position.map((v, i) => v - cam.target[i])
    const n = Math.hypot(...d)
    const r = d.map(v => Math.round(v / n * 100) / 100)
    if (r[1] === 1) return 'above'
    if (r[2] === 1) return 'south'
    if (r[0] === -1) return 'west'
    if (r[0] > 0.5 && r[1] > 0.4 && r[2] > 0.5) return 'iso'
    return JSON.stringify(r)
  }
  for (const [key, planLabel, planPressed, elevationLabel, from] of expectations) {
    await pressViewerKey(page, key)
    await expect(plan).toHaveAttribute('aria-label', planLabel)
    await expect(plan).toHaveAttribute('aria-pressed', planPressed!)
    await expect(elevation).toHaveAttribute('aria-label', elevationLabel!)
    await expect.poll(direction, { timeout: 10_000 }).toBe(from)
    await waitForCameraRest(page)
    expect((await cameraState(page))!.type).toBe('OrthographicCamera')
  }
})

test('shortcuts are ignored while typing in a text field', async ({ page }) => {
  // The share window's address field is the text field; sharing is offered by the standalone
  // application only.
  await openModelStandalone(page)
  await categories(page).getByRole('button', { name: 'Files & projects' }).click()
  await page.getByRole('button', { name: 'Sharing and available exports Details' }).click()
  await page.getByRole('button', { name: 'Share', exact: true }).click()
  const url = page.locator('.share-url-input')
  await url.click()
  await url.press('End')
  const before = (await cameraState(page))!
  await page.keyboard.type('1o')
  await expect(url).toHaveValue(/1o$/)
  await page.waitForTimeout(1000)
  const after = (await cameraState(page))!
  expect(after.type).toBe(before.type)
  expect(after.position).toEqual(before.position)
})

test('Escape ends a measurement', async ({ page }) => {
  await openModel(page)
  await page.getByRole('group', { name: 'Quick tools' }).getByRole('button', { name: 'Measurement: Off', exact: true }).click()
  const panel = page.locator('.measurement-panel')
  await expect(panel).toBeVisible()
  await pressViewerKey(page, 'Escape')
  await expect(panel).toBeHidden()
  await expect(page.getByRole('group', { name: 'Quick tools' }).getByRole('button', { name: 'Measurement: Off', exact: true })).toBeVisible()
})

test('Escape closes a section information window', async ({ page }) => {
  await openModel(page)
  await page.getByRole('button', { name: 'Info: Survey Network & Centerline' }).click()
  const info = page.getByRole('dialog', { name: 'Survey Network & Centerline' })
  await expect(info).toBeVisible()
  await pressViewerKey(page, 'Escape')
  await expect(info).toBeHidden()
})

test('Escape with a section information window over a measurement ends the measurement first', async ({ page }) => {
  await openModel(page)
  await page.getByRole('group', { name: 'Quick tools' }).getByRole('button', { name: 'Measurement: Off', exact: true }).click()
  const panel = page.locator('.measurement-panel')
  await expect(panel).toBeVisible()
  // Starting a measurement brings the sidebar's tools section forward, and the measurement panel
  // lies over the top of the sidebar: take the first info button the panel leaves uncovered.
  const infos = page.getByRole('region', { name: 'Tools & analysis' }).getByRole('button', { name: /^Info: / })
  let opened: string | null = null
  for (const button of await infos.all()) {
    const free = await button.evaluate(el => {
      const r = el.getBoundingClientRect()
      const top = (el.getRootNode() as Document | ShadowRoot).elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
      return Boolean(top && el.contains(top))
    })
    if (free) { opened = (await button.getAttribute('aria-label'))!.replace(/^Info: /, ''); await button.click(); break }
  }
  expect(opened, 'an info button not covered by the measurement panel').not.toBeNull()
  const info = page.getByRole('dialog', { name: opened! })
  await expect(info).toBeVisible()
  // The first Escape ends the measurement underneath and leaves the window open; the next one
  // closes the window.
  await pressViewerKey(page, 'Escape')
  await expect(panel).toBeHidden()
  await expect(info).toBeVisible()
  await pressViewerKey(page, 'Escape')
  await expect(info).toBeHidden()
})

test('Escape after a measured pair clears the measurement panel', async ({ page }) => {
  await openModel(page)
  await pressViewerKey(page, '1')
  await waitForCameraRest(page)
  await page.getByRole('group', { name: 'Quick tools' }).getByRole('button', { name: 'Measurement: Off', exact: true }).click()
  await expect(page.locator('.measurement-panel')).toBeVisible()
  const pair = await twoClearStations(page)
  expect(pair).not.toBeNull()
  await page.mouse.click(pair!.a.x, pair!.a.y)
  await page.mouse.click(pair!.b.x, pair!.b.y)
  const panel = page.locator('.measurement-panel')
  await expect(panel).toContainText(`${pair!.distance.toFixed(2)} m`)
  await pressViewerKey(page, 'Escape')
  await expect(panel).toBeHidden()
})
