import { test, expect, type Page } from '@playwright/test'
import { cameraState, describeMove, expectPose, openModel, pressViewerKey, recordCameraMove, waitForCameraRest, type Vec3 } from './viewer'

// The four view presets and the camera after each, on the simple demo model at the default
// 1280×720 desktop viewport. The end poses are what the application produces today; the movement
// to them is animated (about two thirds of a second, easing out), not a jump.

test.use({ locale: 'en-US', timezoneId: 'UTC' })

const iso = Math.hypot(0.707, 0.577, 0.707)
const presets: { key: string; button: RegExp; direction: Vec3; distance: number; up: Vec3 }[] = [
  { key: '1', button: /^📐 Plan \(Top\)/, direction: [0, 1, 0], distance: 36.04, up: [0, 0, -1] },
  { key: '2', button: /^↔️ Profile \(Front\)/, direction: [0, 0, 1], distance: 36.13, up: [0, 1, 0] },
  { key: '3', button: /^↕️ Section \(Side\)/, direction: [-1, 0, 0], distance: 23.14, up: [0, 1, 0] },
  { key: '4', button: /^🧊 Isometric \(3D\)/, direction: [0.707 / iso, 0.577 / iso, 0.707 / iso], distance: 45.74, up: [0, 1, 0] },
]

async function openViewsPanel(page: Page) {
  await page.getByRole('navigation', { name: 'Control categories' }).getByRole('button', { name: 'View & camera' }).click()
  await page.getByRole('button', { name: 'Projection & Views Details' }).click()
}

function expectAnimated(samples: Awaited<ReturnType<typeof recordCameraMove>>) {
  const move = describeMove(samples)
  const label = JSON.stringify(move)
  expect(move.total, label).toBeGreaterThan(1)
  // A jump has no frame between its start and its end. Software rendering can draw few frames in
  // the time (WebKit's first orthographic frame alone can take half a second), so one is enough.
  expect(move.intermediate, label).toBeGreaterThanOrEqual(1)
  expect(move.monotonic, label).toBe(true)
  // 0.65 s today. Slow frames under software rendering stretch it (WebKit has been seen at 1.3 s),
  // never shorten it.
  expect(move.duration, label).toBeGreaterThan(0.35)
  expect(move.duration, label).toBeLessThan(2.5)
  // Easing out: ahead of a steady movement in the middle of the time.
  if (!Number.isNaN(move.easeLead)) expect(move.easeLead, label).toBeGreaterThan(0.1)
}

test.describe('view presets', () => {
  test.skip(({ isMobile }) => isMobile, 'The camera presets do not depend on the viewport kind.')

  test('the initial camera is a perspective view from the north-east above, fitted to the model', async ({ page }) => {
    await openModel(page)
    const cam = (await cameraState(page))!
    expectPose(cam, { ...presets[3], type: 'PerspectiveCamera' })
    expect(cam.target).toEqual([0, 0, 0])
  })

  test('each sidebar preset animates the camera to its pose and marks itself active', async ({ page }) => {
    await openModel(page)
    await openViewsPanel(page)
    for (const preset of presets) {
      const button = page.getByRole('button', { name: preset.button })
      const samples = await recordCameraMove(page, () => button.click())
      expectAnimated(samples)
      const cam = (await cameraState(page))!
      // The plan, profile and section presets switch to an orthographic camera; the isometric one
      // keeps whatever projection is in use, here the orthographic one left by the previous presets.
      expectPose(cam, { ...preset, type: 'OrthographicCamera' })
      expect(cam.target).toEqual([0, 0, 0])
      await expect(button).toHaveClass(/\bactive\b/)
      for (const other of presets.filter(p => p !== preset)) {
        await expect(page.getByRole('button', { name: other.button })).not.toHaveClass(/\bactive\b/)
      }
    }
  })

  test('switching back to perspective after a preset returns the camera to the initial pose', async ({ page }) => {
    await openModel(page)
    await openViewsPanel(page)
    await page.getByRole('button', { name: presets[0].button }).click()
    await waitForCameraRest(page)
    expectPose((await cameraState(page))!, { ...presets[0], type: 'OrthographicCamera' })
    await page.getByRole('button', { name: 'Perspective', exact: true }).click()
    await expect.poll(async () => (await cameraState(page))?.type).toBe('PerspectiveCamera')
    await waitForCameraRest(page)
    // Back at the initial position, but still with the plan view's "up" (north at the top).
    expectPose((await cameraState(page))!, { ...presets[3], up: presets[0].up, type: 'PerspectiveCamera' })
    await expect(page.getByRole('button', { name: presets[0].button })).not.toHaveClass(/\bactive\b/)
  })

  test('the number keys reach the same poses as the sidebar presets, animated', async ({ page }) => {
    await openModel(page)
    for (const preset of presets) {
      const samples = await recordCameraMove(page, () => pressViewerKey(page, preset.key))
      expectAnimated(samples)
      expectPose((await cameraState(page))!, { ...preset, type: 'OrthographicCamera' })
    }
  })
})
