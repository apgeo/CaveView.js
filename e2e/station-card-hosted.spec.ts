import { test, expect, type Locator, type Page } from '@playwright/test'
import { cameraState, openModel, openModelFromHost, pressViewerKey, SIMPLE_MODEL, SURFACE_MODEL, twoClearStations, waitForCameraRest } from './characterisation/viewer'

// A station's card in a viewer hosted by another page shows the station's name, the file's own
// coordinates and the depth, and nothing that places it on the earth: no latitude or longitude, no
// link to a map, no terrain download. The links are not requests, so the check on outbound requests
// does not see them; this one looks at the card itself. Nor does it offer what only the standalone
// application does with a station: a caver figure stood or crawling there. The standalone
// application keeps them all.

test.use({ locale: 'en-US', timezoneId: 'UTC' })
test.skip(({ isMobile }) => isMobile, 'Precise picking on the model is a desktop check.')

/**
 * Opens the model by its address (`query`), by a message from the page that opened the viewer
 * (`'message:<model>'`), or, with neither, from the welcome screen's demo button (`'opened'`: it is
 * already open in `page`); then a station's card.
 */
async function openCard(page: Page, query?: string): Promise<Locator> {
  if (query?.startsWith('message:')) {
    return openCard(await openModelFromHost(page, page.context(), query.slice('message:'.length)), 'opened')
  }
  if (query && query !== 'opened') {
    await openModel(page, query)
  } else if (!query) {
    await page.goto('/')
    await page.getByRole('button', { name: /Simple/ }).click()
    await expect(page.locator('#main-cave-canvas canvas').first()).toBeVisible({ timeout: 60_000 })
    await expect.poll(() => cameraState(page), { timeout: 60_000 }).not.toBeNull()
    await waitForCameraRest(page)
  }
  await pressViewerKey(page, '1')
  await waitForCameraRest(page)
  const pair = await twoClearStations(page)
  expect(pair, 'a station clear of the others in the plan view').not.toBeNull()
  await page.mouse.click(pair!.a.x, pair!.a.y)
  const card = page.locator('.station-detail-card')
  await expect(card).toBeVisible()
  await expect(card).toContainText(pair!.a.name)
  return card
}

const CAVER = /Standing \(|Crawling \(|^REMOVE CAVER$/

for (const model of [SIMPLE_MODEL, SURFACE_MODEL]) {
  for (const [label, query] of [
    ['embedded', `model=${model}&embed=true`],
    ['handed a model by address', `model=${model}`],
    ['handed a model by message', `message:${model}`],
  ] as const) {
    test(`hosted (${label}, ${model}): the station card has no latitude, longitude, map links or terrain download`, async ({ page }) => {
      const card = await openCard(page, query)
      await expect(card).toContainText(/X -?\d+\.\d\d · Y -?\d+\.\d\d/)
      await expect(card).toContainText('Altitude')
      await expect(card).toContainText('Vertical depth')
      for (const text of ['GPS WGS84', 'Latitude', 'Longitude', 'UTM']) await expect(card).not.toContainText(text)
      await expect(card.locator('a')).toHaveCount(0)
      await expect(card.getByRole('button', { name: /^(Add|Edit)$/ })).toHaveCount(0)
      await expect(card.getByRole('button', { name: /DMR/ })).toHaveCount(0)
      await expect(card).not.toContainText(/\d+\.\d{6}°/)
      await expect(card.getByRole('button', { name: CAVER })).toHaveCount(0)
    })
  }
}

test('standalone: the station card shows where the station is on the earth, with its map links', async ({ page }) => {
  const card = await openCard(page)
  await expect(card).toContainText('GPS WGS84')
  await expect(card).toContainText('Latitude')
  await expect(card).toContainText('Longitude')
  await expect(card.getByRole('link', { name: /Google Maps/ })).toHaveAttribute('href', /^https:\/\/maps\.google\.com\/\?q=/)
  await expect(card.getByRole('link', { name: /ZBGIS/ })).toHaveCount(1)
  await expect(card.getByRole('button', { name: CAVER })).toHaveCount(3)
})
