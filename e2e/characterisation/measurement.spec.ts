import { test, expect } from '@playwright/test'
import { openModel, pressViewerKey, twoClearStations, waitForCameraRest } from './viewer'

// A measurement between two survey stations, picked on the model in the plan view.

test.use({ locale: 'en-US', timezoneId: 'UTC' })
test.skip(({ isMobile }) => isMobile, 'Precise picking on the model is a desktop check.')

test('measuring between two stations shows both names and their straight distance', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await openModel(page)
  await pressViewerKey(page, '1')
  await waitForCameraRest(page)
  const toggle = page.getByRole('group', { name: 'Quick tools' }).getByRole('button', { name: 'Measurement: Off', exact: true })
  await toggle.click()
  const panel = page.locator('.measurement-panel')
  await expect(panel).toBeVisible()
  await expect(page.getByRole('group', { name: 'Quick tools' }).getByRole('button', { name: /^Measurement: (?!Off)/ })).toHaveAttribute('aria-pressed', 'true')

  const pair = await twoClearStations(page)
  expect(pair, 'two stations clear of each other and of the panel in the plan view').not.toBeNull()
  const { a, b, distance } = pair!

  await page.mouse.click(a.x, a.y)
  await expect(panel).toContainText(a.name)
  await page.mouse.click(b.x, b.y)
  await expect(panel).toContainText(b.name)
  await expect(panel).toContainText(`${distance.toFixed(2)} m`)

  // The A and B markers sit on the picked stations.
  for (const [label, point] of [['A', a], ['B', b]] as const) {
    const marker = page.locator('#main-cave-canvas span').filter({ hasText: new RegExp(`^${label}$`) })
    const box = await marker.boundingBox()
    expect(box, `marker ${label}`).not.toBeNull()
    expect(Math.abs(box!.x + box!.width / 2 - point.x)).toBeLessThan(4)
    expect(Math.abs(box!.y + box!.height / 2 - point.y)).toBeLessThan(4)
  }

  // Swapping keeps the distance; removing the last point drops B.
  await page.getByRole('button', { name: 'Swap A / B' }).click()
  await expect(panel).toContainText(`${distance.toFixed(2)} m`)
  await page.getByRole('button', { name: 'Remove last point' }).click()
  await expect(panel).not.toContainText(`${distance.toFixed(2)} m`)

  await page.getByRole('button', { name: 'Exit measurement (Escape)' }).click()
  await expect(panel).toBeHidden()
  expect(errors).toEqual([])
})
