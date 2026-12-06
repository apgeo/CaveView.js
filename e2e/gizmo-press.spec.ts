import { test, expect, type Page } from '@playwright/test'
import { box, mountViewer, openControllerPage, openModel, waitForDrawing, whenReady } from './host/controllerHost'

// A press that arrives while a viewer is still putting its scene up must not throw. The orientation
// gizmo in the corner answers a press on one of its axes by turning the camera, and that turn reads
// the camera controls of the scene; in the first frames of a scene the controls are not registered
// yet, and the gizmo's own pieces have not been placed, so they all sit in the middle of the view.
// A press in the middle - or on the corner - in those frames turned the camera without controls and
// threw "Cannot use 'in' operator to search for 'getTarget' in null" and, when the turn ended, the
// same for 'minPolarAngle'.
//
// The window lasts from the moment the scene is first drawn to its controls being in place, a few
// hundred milliseconds here, and `loaded` is answered before it opens. So the check presses the
// middle and the gizmo's corner every few tens of milliseconds from `loaded` until the viewer has
// been drawing for a while, on a fresh viewer each attempt, and fails on any error the page did not
// catch.

test.use({ locale: 'en-US', viewport: { width: 412, height: 780 }, hasTouch: true })

const ATTEMPTS = 4

async function pressThroughStart(page: Page, errors: string[]) {
  await openControllerPage(page)
  // The viewer fills the page, as a phone application's page holds it.
  await page.addStyleTag({ content: '#host-stage { padding: 0 } #box-a { position: fixed; inset: 0; width: auto; height: auto; border: 0 } #box-b, #box-auto { display: none }' })
  expect(await mountViewer(page, 'box-a', { chrome: 'none', language: 'en', fileControls: false })).toBeNull()
  await whenReady(page, 'box-a')
  const area = (await box(page, 'box-a').boundingBox())!
  const middle = { x: area.x + area.width / 2, y: area.y + area.height / 2 }
  // The gizmo is drawn 60 px in from the bottom right corner, its axis heads 40 px around that.
  const corner = { x: area.x + area.width - 60, y: area.y + area.height - 60 }
  const spots = [middle, corner, { x: corner.x + 40, y: corner.y }, { x: corner.x, y: corner.y - 40 }, { x: middle.x + 20, y: middle.y }, { x: corner.x - 40, y: corner.y }]

  expect(await openModel(page, 'box-a', '/test_simple.lox')).toMatchObject({ failed: false })
  let drawnAt = 0
  const drawn = waitForDrawing(page, 'box-a').then(() => { drawnAt = Date.now() })
  // A short pause between presses: presses without any let the page re-render for each one and never
  // finish putting the scene up.
  for (let i = 0; !drawnAt || Date.now() - drawnAt < 2_000; i++) {
    const spot = spots[i % spots.length]
    await page.mouse.click(spot.x, spot.y)
    if (errors.length) break
    await page.waitForTimeout(40)
  }
  await drawn
}

test('a press while the scene is being put up raises no error', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  for (let attempt = 0; attempt < ATTEMPTS && errors.length === 0; attempt++) {
    await pressThroughStart(page, errors)
  }
  expect(errors).toEqual([])
})
