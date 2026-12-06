import { expect, type Page } from '@playwright/test'

// Helpers for the host test page (e2e/host/instances.html), which mounts the application in the
// shadow roots of two elements of a page written to break it.

export const HOST_PAGE = '/e2e/host/instances.html'
export const VIEWERS = ['viewer-a', 'viewer-b'] as const
export type ViewerId = typeof VIEWERS[number]

export interface Camera { type: string; position: number[]; target: number[]; zoom: number }

export async function camera(page: Page, viewer: ViewerId): Promise<Camera | null> {
  const index = VIEWERS.indexOf(viewer)
  return page.evaluate(i => (window as unknown as { __host: { camera(i: number): Camera | null } }).__host.camera(i), index)
}

/**
 * Waits until a viewer's camera pose has not changed for `windowMs`. The window is long: drawn in
 * software, two viewers can take WebKit more than a second for one frame, and a movement that
 * stood still for that long between two frames is not over.
 */
export async function waitForRest(page: Page, viewer: ViewerId, windowMs = 2500, timeoutMs = 90_000) {
  const started = Date.now()
  let last = JSON.stringify(await camera(page, viewer))
  let stillSince = Date.now()
  while (Date.now() - stillSince < windowMs) {
    if (Date.now() - started > timeoutMs) throw new Error(`${viewer}: camera did not come to rest within ${timeoutMs} ms`)
    await page.waitForTimeout(100)
    const now = JSON.stringify(await camera(page, viewer))
    if (now !== last) { last = now; stillSince = Date.now() }
  }
}

/** Waits until each mounted viewer has drawn its model and its camera has come to rest. */
export async function waitForViewers(page: Page, viewers: readonly ViewerId[] = VIEWERS) {
  for (const viewer of viewers) {
    await expect(page.locator(`#${viewer} #main-cave-canvas canvas`)).toBeVisible({ timeout: 90_000 })
    await expect.poll(() => camera(page, viewer), { timeout: 90_000 }).not.toBeNull()
  }
  for (const viewer of viewers) await waitForRest(page, viewer)
}

/** Opens the host page, which hands the simple demo model to every viewer. */
export async function openHostPage(page: Page, query = '', viewers: readonly ViewerId[] = VIEWERS) {
  await page.goto(`${HOST_PAGE}?load=/test_simple.lox${query ? `&${query}` : ''}`)
  await waitForViewers(page, viewers)
}

/**
 * Gives a viewer the focus the way a person does: a press on its 3D view, away from the model in
 * the middle and from the overlays in the corners.
 */
export async function focusViewer(page: Page, viewer: ViewerId) {
  const canvas = page.locator(`#${viewer} #main-cave-canvas canvas`)
  await canvas.scrollIntoViewIfNeeded()
  const box = (await canvas.boundingBox())!
  await page.mouse.click(box.x + box.width * 0.88, box.y + box.height * 0.55)
}

export const near = (a: number[], b: number[], tolerance = 1e-3) => a.every((v, i) => Math.abs(v - b[i]) <= tolerance)
