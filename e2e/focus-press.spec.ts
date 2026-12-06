import { test, expect, type Page } from '@playwright/test'
import { box, call, events, later, mountViewer, openControllerPage, showModel, type StationPick } from './host/controllerHost'

// A host focuses a station and then the reader clicks it. After `focusStation` the station is in the
// middle of the mount element, under the mark ring: a click there, or a few pixels off, is a click on
// that station and is reported as one. A click is not a move of the model either: a press and a
// release with no movement between them leave the camera where it was and raise no `view` event.

test.use({ locale: 'en-US', timezoneId: 'UTC', viewport: { width: 1000, height: 800 } })
test.skip(({ isMobile }) => isMobile, 'The host page lays desktop-sized viewers out beside its own content.')

const OFFSETS: [number, number][] = [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3], [6, 6], [-6, -6]]

interface Station { ref: string; name: string }

async function focusThenPress(page: Page, model: string, chrome: 'compact' | 'none') {
  await openControllerPage(page)
  // The mount element of the request: 800 by 600 pixels.
  await page.addStyleTag({ content: '#box-a { width: 800px; height: 600px } #box-b, #box-auto { display: none }' })
  expect(await mountViewer(page, 'box-a', { chrome })).toBeNull()
  await showModel(page, 'box-a', model)
  await later(page, 'box-a', 'whenDrawn')
  const stations = (await call<Station[]>(page, 'box-a', 'getStations') as { value: Station[] }).value
  const target = stations[Math.floor(stations.length / 2)]
  expect(await later(page, 'box-a', 'focusStation', target.ref, { span: 20, animate: false })).toMatchObject({ failed: false })
  await page.waitForTimeout(1500)
  const viewsBefore = (await events(page, 'box-a', 'view')).length
  const area = (await box(page, 'box-a').boundingBox())!
  const middle = { x: area.x + area.width / 2, y: area.y + area.height / 2 }
  let picked = 0
  for (const [dx, dy] of OFFSETS) {
    await page.mouse.click(middle.x + dx, middle.y + dy)
    // Each click is reported as a station: the focused one, under the middle and a few pixels off;
    // six pixels off, a station of the model drawn nearer to the click than that may be the one.
    await expect.poll(() => events(page, 'box-a', 'station').then(list => list.length), { message: `click at (${dx}, ${dy})`, timeout: 15_000 }).toBe(picked + 1)
    const pick = (await events(page, 'box-a', 'station')).at(-1) as StationPick
    if (Math.abs(dx) <= 3 && Math.abs(dy) <= 3) expect(pick.ref, `click at (${dx}, ${dy})`).toBe(target.ref)
    else expect(stations.map(s => s.ref), `click at (${dx}, ${dy})`).toContain(pick.ref)
    picked++
    await page.waitForTimeout(600)
  }
  // Long enough for a move's end to have been told, had there been one.
  await page.waitForTimeout(1500)
  expect((await events(page, 'box-a', 'view')).slice(viewsBefore).map(view => view.reason)).toEqual([])
}

for (const [model, chrome] of [['/test_simple.lox', 'compact'], ['/test_simple.lox', 'none'], ['/e2e/fixtures/P8_Master.3d', 'compact']] as const) {
  test(`after focusStation a click on the middle and a few pixels off reports that station, and no view (${model.split('/').pop()}, ${chrome})`, async ({ page }) => {
    await focusThenPress(page, model, chrome)
  })
}
