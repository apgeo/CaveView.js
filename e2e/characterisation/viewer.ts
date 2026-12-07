import { expect, type BrowserContext, type Page } from '@playwright/test'

// Helpers shared by the characterisation specs. They observe the application from outside: the
// camera is read from react-three-fiber's own store (its `_roots` registry, reached through the
// dev server's pre-bundled module), never from anything the application exposes for tests.
//
// Every lookup of the drawing canvas also searches open shadow roots, so the specs keep working
// when the application is mounted inside one.

export const SIMPLE_MODEL = '/test_simple.lox'
/**
 * A demo model with a terrain surface calibrated to S-JTSK, so a map source applies to it: with this
 * one a viewer that should not ask a map service for tiles would really have something to ask for.
 */
export const SURFACE_MODEL = '/test_model2.lox'

export type Vec3 = [number, number, number]
export interface CameraState {
  type: string
  position: Vec3
  up: Vec3
  target: Vec3
  zoom: number
}

/** Opens a model and waits until it is drawn and the camera has come to rest. */
export async function openModel(page: Page, query = `model=${SIMPLE_MODEL}`) {
  await page.goto(`/?${query}`)
  await expect(page.locator('#main-cave-canvas canvas, #nextgen-cave-canvas canvas').first()).toBeVisible({ timeout: 60_000 })
  await expect.poll(() => cameraState(page), { timeout: 60_000 }).not.toBeNull()
  await waitForCameraRest(page)
}

/**
 * Opens the simple model from the welcome screen, as a person using the standalone application
 * does. A model named in the address makes the viewer a hosted one, which remembers nothing and
 * leaves out every outside service.
 */
export async function openModelStandalone(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: /Simple/ }).click()
  await expect(page.locator('#main-cave-canvas canvas, #nextgen-cave-canvas canvas').first()).toBeVisible({ timeout: 60_000 })
  await expect.poll(() => cameraState(page), { timeout: 60_000 }).not.toBeNull()
  await waitForCameraRest(page)
}

/**
 * Opens the viewer in a window with nothing in its address and has the page that opened it send
 * a model's bytes (the simple one unless named) once the viewer says it is ready, as a host page
 * does. Returns the viewer's page, with the model drawn and the camera at rest.
 */
export async function openModelFromHost(opener: Page, context: BrowserContext, model = SIMPLE_MODEL): Promise<Page> {
  await opener.goto('/')
  await opener.evaluate((model) => {
    window.addEventListener('message', async event => {
      if (event.data?.type !== 'lochviewer:ready' || !event.source) return
      const data = await (await fetch(model)).arrayBuffer()
      ;(event.source as Window).postMessage({ type: 'lochviewer:open', name: model.split('/').pop(), data }, '*', [data])
    })
  }, model)
  const [viewer] = await Promise.all([
    context.waitForEvent('page'),
    opener.evaluate(() => { window.open('/', '_blank') }),
  ])
  await expect(viewer.locator('#main-cave-canvas canvas, #nextgen-cave-canvas canvas').first()).toBeVisible({ timeout: 60_000 })
  await expect.poll(() => cameraState(viewer), { timeout: 60_000 }).not.toBeNull()
  await waitForCameraRest(viewer)
  return viewer
}

/**
 * Presses a key the way a user at the keyboard would. The shortcuts listen on the whole window
 * today; this is the one place to change if they come to need the viewer to hold focus first.
 */
export async function pressViewerKey(page: Page, key: string) {
  await page.keyboard.press(key)
}

// Runs in the page: finds the viewer's canvas, searching open shadow roots as well.
const findCanvasSource = `
  (() => {
    const selector = '#main-cave-canvas canvas, #nextgen-cave-canvas canvas'
    const search = (root) => {
      const hit = root.querySelector(selector)
      if (hit) return hit
      for (const el of root.querySelectorAll('*')) {
        if (el.shadowRoot) {
          const inner = search(el.shadowRoot)
          if (inner) return inner
        }
      }
      return null
    }
    return search(document)
  })()
`

// Runs in the page: the react-three-fiber module the application itself loaded, so the registry
// read is the one the application wrote to.
const fiberModuleSource = `
  (async () => {
    const loaded = performance.getEntriesByType('resource').map(e => e.name)
      .find(name => name.includes('/.vite/deps/@react-three_fiber.js'))
    const path = loaded ? new URL(loaded).pathname + new URL(loaded).search : '/.vite/deps/@react-three_fiber.js'
    return import(/* @vite-ignore */ path)
  })()
`

export async function cameraState(page: Page): Promise<CameraState | null> {
  return page.evaluate(async ({ findCanvasSource, fiberModuleSource }) => {
    const canvas = (0, eval)(findCanvasSource)
    if (!canvas) return null
    const { _roots } = await (0, eval)(fiberModuleSource)
    const state = _roots.get(canvas)?.store.getState()
    if (!state?.controls?.target) return null
    return {
      type: state.camera.type as string,
      position: state.camera.position.toArray(),
      up: state.camera.up.toArray(),
      target: state.controls.target.toArray(),
      zoom: state.camera.zoom as number,
    }
  }, { findCanvasSource, fiberModuleSource })
}

/** Waits until the camera pose has not changed for `windowMs`. */
export async function waitForCameraRest(page: Page, windowMs = 800, timeoutMs = 30_000) {
  const started = Date.now()
  let last = JSON.stringify(await cameraState(page))
  let stillSince = Date.now()
  while (Date.now() - stillSince < windowMs) {
    if (Date.now() - started > timeoutMs) throw new Error(`camera did not come to rest within ${timeoutMs} ms`)
    await page.waitForTimeout(100)
    const now = JSON.stringify(await cameraState(page))
    if (now !== last) { last = now; stillSince = Date.now() }
  }
}

export interface CameraSample { t: number; position: Vec3; type: string }

/**
 * Records the camera position on every animation frame while `trigger` runs and for `durationMs`
 * after it, so a spec can tell an animated movement from a jump.
 */
export async function recordCameraMove(page: Page, trigger: () => Promise<void>, durationMs = 3500): Promise<CameraSample[]> {
  await page.evaluate(async ({ findCanvasSource, fiberModuleSource, durationMs }) => {
    const canvas = (0, eval)(findCanvasSource)
    const { _roots } = await (0, eval)(fiberModuleSource)
    const store = _roots.get(canvas).store
    const samples: { t: number; position: number[]; type: string }[] = []
    const w = window as unknown as { __cameraSamples: typeof samples; __cameraSampling: Promise<void> }
    w.__cameraSamples = samples
    const t0 = performance.now()
    w.__cameraSampling = new Promise<void>(resolve => {
      const frame = () => {
        const { camera } = store.getState()
        samples.push({ t: performance.now() - t0, position: camera.position.toArray(), type: camera.type })
        if (performance.now() - t0 < durationMs) requestAnimationFrame(frame)
        else resolve()
      }
      frame()
    })
  }, { findCanvasSource, fiberModuleSource, durationMs })
  await trigger()
  return page.evaluate(async () => {
    const w = window as unknown as { __cameraSamples: CameraSample[]; __cameraSampling: Promise<void> }
    await w.__cameraSampling
    return w.__cameraSamples
  })
}

const distance = (a: Vec3 | number[], b: Vec3 | number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

/**
 * Describes a recorded movement: how long it took from the last frame before it to the first frame
 * at its end pose, how many frames fell strictly between, whether it only ever moved forwards, and
 * whether it eases out.
 */
export function describeMove(samples: CameraSample[]) {
  const start = samples[0].position
  const end = samples[samples.length - 1].position
  const total = distance(start, end)
  const progress = samples.map(s => {
    const towardsEnd = total === 0 ? 1 : 1 - distance(s.position, end) / total
    return { t: s.t, p: towardsEnd }
  })
  const settled = progress.findIndex(s => s.p >= 1 - 1e-3)
  const firstMoved = progress.findIndex(s => s.p > 1e-4)
  const startIndex = Math.max(firstMoved - 1, 0)
  const startTime = progress[startIndex].t
  const duration = settled >= 0 ? progress[settled].t - startTime : Infinity
  // When a preset also switches the projection, the camera that replaces the old one is drawn at the
  // old pose for a frame or two before the movement carries on where it was. Those frames are
  // reported, and left out of the other measures.
  const moving = progress.slice(startIndex + 1).filter(s => s.p > 1e-4)
  const restarted = moving.length < progress.length - startIndex - 1
  const intermediate = moving.filter(s => s.p > 0.02 && s.p < 0.98).length
  let monotonic = true
  for (let i = 1; i < moving.length; i++) if (moving[i].p < moving[i - 1].p - 1e-3) monotonic = false
  // How far ahead of a steady movement the camera is in the middle of the time: an ease-out is ahead
  // (by 0.375 at half-time for today's cubic one), a linear movement is not. Only a frame in the
  // middle half of the time says anything; slow frames may leave none.
  const middle = moving
    .map(s => ({ ...s, f: (s.t - startTime) / duration }))
    .filter(s => s.f >= 0.25 && s.f <= 0.75)
    .sort((a, b) => Math.abs(a.f - 0.5) - Math.abs(b.f - 0.5))[0]
  // A long frame stalls the animation clock (it skips ahead by a bounded step, not the whole gap), so
  // the shape is only read from a movement drawn without one.
  const span = [progress[startIndex], ...moving].filter(s => s.t <= startTime + duration)
  let longestFrame = 0
  for (let i = 1; i < span.length; i++) longestFrame = Math.max(longestFrame, span[i].t - span[i - 1].t)
  const easeLead = middle && longestFrame <= 120 ? middle.p - middle.f : NaN
  const series = progress.map(s => `${Math.round(s.t)}:${s.p.toFixed(3)}`).join(' ')
  return { total, duration: duration / 1000, intermediate, monotonic, restarted, longestFrame, easeLead, series }
}

/** Asserts the camera has a pose: a direction from the target, a distance, an up vector, a projection. */
export function expectPose(cam: CameraState, want: { direction: Vec3; distance: number; up: Vec3; type: string }) {
  const d = distance(cam.position, cam.target)
  const dir = [0, 1, 2].map(i => (cam.position[i] - cam.target[i]) / d)
  const label = JSON.stringify({ cam, want })
  expect(cam.type, label).toBe(want.type)
  for (let i = 0; i < 3; i++) {
    expect(Math.abs(dir[i] - want.direction[i]), label).toBeLessThan(2e-3)
    expect(Math.abs(cam.up[i] - want.up[i]), label).toBeLessThan(1e-3)
  }
  expect(Math.abs(d - want.distance) / want.distance, label).toBeLessThan(0.02)
}

/**
 * Waits for the page to be at rest: a run of identical screenshots spanning at least `windowMs`.
 * Under software rendering two equal consecutive pictures can still be mid-change, so one pair is
 * not enough.
 */
export async function waitForStillPicture(page: Page, windowMs = 1500, timeoutMs = 60_000) {
  const started = Date.now()
  let last = await page.screenshot({ animations: 'disabled', caret: 'hide' })
  let stillSince = Date.now()
  while (Date.now() - stillSince < windowMs) {
    if (Date.now() - started > timeoutMs) throw new Error(`page did not come to rest within ${timeoutMs} ms`)
    await page.waitForTimeout(300)
    const now = await page.screenshot({ animations: 'disabled', caret: 'hide' })
    if (!now.equals(last)) { last = now; stillSince = Date.now() }
  }
}

export interface StationTarget { name: string; x: number; y: number }

/**
 * Picks two named survey stations whose screen positions are clear of every other one (the snap
 * radius is 10 px) and of the overlays, and returns their names, screen positions and the straight distance between them.
 */
export async function twoClearStations(page: Page) {
  return page.evaluate(async ({ findCanvasSource, fiberModuleSource }) => {
    const canvas = (0, eval)(findCanvasSource) as HTMLCanvasElement | null
    if (!canvas) return null
    const { _roots } = await (0, eval)(fiberModuleSource)
    const root = _roots.get(canvas)
    if (!root) return null
    type P = { x: number; y: number; z: number }
    type Label = { name: string; qualifiedName?: string; pos: P; listed?: boolean }
    type Fiber = { type?: { name?: string }; memoizedProps: { cave: { stationLabels: Label[] }; options: { caveCalibrationOffset: P } }; child: Fiber | null; sibling: Fiber | null }
    const find = (f: Fiber | null): Fiber['memoizedProps'] | null => {
      if (!f) return null
      if (f.type?.name === 'SurveyPointPicker') return f.memoizedProps
      return find(f.child) || find(f.sibling)
    }
    const props = find(root.fiber.current)
    if (!props) return null
    const { camera } = root.store.getState()
    const rect = canvas.getBoundingClientRect()
    const offset = props.options.caveCalibrationOffset
    // Anonymous stations (no name, or Therion's '.' and '-': the far ends of splay shots) are not
    // drawn as stations and cannot be picked as one.
    const named = props.cave.stationLabels.filter(s => s.name && !/^[.-]$/.test(s.name))
    const projected = named.map(s => {
      const v = camera.position.clone().set(s.pos.x + offset.x, s.pos.z + offset.z, -s.pos.y - offset.y).project(camera)
      return { name: s.qualifiedName || s.name, pos: s.pos, listed: s.listed !== false, x: rect.left + (v.x + 1) * rect.width / 2, y: rect.top + (1 - v.y) * rect.height / 2 }
    })
    // Keep away from the canvas edges, where the compass, the scale bar and the axis gizmo sit.
    const inside = (p: { x: number; y: number }) =>
      p.x > rect.left + 100 && p.x < rect.right - 160 && p.y > rect.top + 100 && p.y < rect.bottom - 120
    // Nothing else may sit on top of the station: a panel or a label would take the click.
    const host = canvas.getRootNode() as Document | ShadowRoot
    const onCanvas = (p: { x: number; y: number }) => host.elementFromPoint(p.x, p.y) === canvas
    // A station the reader does not list is no station to a hosted viewer, so it is never the one chosen.
    const clear = projected.filter(p => p.listed && inside(p) && onCanvas(p) && projected.every(q => q === p || Math.hypot(q.x - p.x, q.y - p.y) > 12))
    if (clear.length < 2) return null
    let best: [typeof clear[number], typeof clear[number]] | null = null
    for (const a of clear) for (const b of clear) {
      if (a === b) continue
      if (!best || Math.hypot(a.x - b.x, a.y - b.y) > Math.hypot(best[0].x - best[1].x, best[0].y - best[1].y)) best = [a, b]
    }
    const [a, b] = best!
    return {
      a: { name: a.name, x: a.x, y: a.y },
      b: { name: b.name, x: b.x, y: b.y },
      distance: Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y, a.pos.z - b.pos.z),
    }
  }, { findCanvasSource, fiberModuleSource })
}

export interface PointOnScreen { name: string; listed: boolean; x: number; y: number; onCanvas: boolean }

/**
 * Every named point of the model where it is on the screen: its name, whether the reader lists it
 * as a station (a hosted viewer takes the others for splay ends), and whether the canvas is what
 * lies under it there.
 */
export async function namedPointsOnScreen(page: Page): Promise<PointOnScreen[] | null> {
  return page.evaluate(async ({ findCanvasSource, fiberModuleSource }) => {
    const canvas = (0, eval)(findCanvasSource) as HTMLCanvasElement | null
    if (!canvas) return null
    const { _roots } = await (0, eval)(fiberModuleSource)
    const root = _roots.get(canvas)
    if (!root) return null
    type P = { x: number; y: number; z: number }
    type Label = { name: string; qualifiedName?: string; pos: P; listed?: boolean }
    type Fiber = { type?: { name?: string }; memoizedProps: { cave: { stationLabels: Label[] }; options: { caveCalibrationOffset: P } }; child: Fiber | null; sibling: Fiber | null }
    const find = (f: Fiber | null): Fiber['memoizedProps'] | null => {
      if (!f) return null
      if (f.type?.name === 'SurveyPointPicker') return f.memoizedProps
      return find(f.child) || find(f.sibling)
    }
    const props = find(root.fiber.current)
    if (!props) return null
    const { camera } = root.store.getState()
    camera.updateMatrixWorld()
    const rect = canvas.getBoundingClientRect()
    const offset = props.options.caveCalibrationOffset
    const host = canvas.getRootNode() as Document | ShadowRoot
    return props.cave.stationLabels.filter(s => s.name).map(s => {
      const v = camera.position.clone().set(s.pos.x + offset.x, s.pos.z + offset.z, -s.pos.y - offset.y).project(camera)
      const x = rect.left + (v.x + 1) * rect.width / 2, y = rect.top + (1 - v.y) * rect.height / 2
      return { name: s.qualifiedName || s.name, listed: s.listed !== false, x, y, onCanvas: host.elementFromPoint(x, y) === canvas }
    })
  }, { findCanvasSource, fiberModuleSource })
}
