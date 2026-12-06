import { test, expect, type Page } from '@playwright/test'
import {
  box, call, canvas, destroyViewer, eventKinds, events, kept, later, leftBehind, mountViewer, NOTHING_LEFT, openControllerPage,
  openModel, shadowContent, showModel, waitForDrawing, waitForStillBox, whenReady, type Failure, type ReadyInfo,
} from './host/controllerHost'
import { twoClearStations, waitForCameraRest } from './characterisation/viewer'

// The library's public entry, driven the way a host page drives it: a check per call, per event
// and per option of what the controller does today. The host page (e2e/host/controller.html)
// imports `mount` and nothing else of the viewer.

test.use({ locale: 'en-US', timezoneId: 'UTC', viewport: { width: 1400, height: 900 } })
test.skip(({ isMobile }) => isMobile, 'The host page lays desktop-sized viewers out beside its own content.')

const SIMPLE = '/test_simple.lox'
// Thirty-five named stations in surveys nested two deep, two of them flagged as entrances.
const NESTED = '/zadiel.lox'
const CHROME = '.topbar, .sidebar-rail, .nav-rail, [aria-label="Control categories"], .viewer-quick-tools'

const failure = (outcome: unknown) => outcome as Failure

/** Fails the test if the page opens a message box of the browser, by any route. */
function refuseDialogs(page: Page) {
  const seen: string[] = []
  page.on('dialog', dialog => { seen.push(`${dialog.type()}: ${dialog.message()}`); void dialog.dismiss() })
  return seen
}

test.describe('mount', () => {
  test('answers at once with a controller, shows the 3D view alone by default, and says ready in a later task', async ({ page }) => {
    await openControllerPage(page)
    // Within one task of the page: mounted, nothing heard yet, nothing known yet.
    const atOnce = await page.evaluate(() => {
      const lv = (window as unknown as { __lv: { mount(id: string): { failed: boolean }; events(id: string): unknown[]; controller(id: string): { getCapabilities(): unknown } } }).__lv
      const made = lv.mount('box-a')
      return { failed: made.failed, events: lv.events('box-a').length, capabilities: lv.controller('box-a').getCapabilities() }
    })
    expect(atOnce).toEqual({ failed: false, events: 0, capabilities: null })

    const ready = await whenReady(page, 'box-a')
    expect(ready.failed).toBe(false)
    expect(await eventKinds(page, 'box-a')).toEqual(['ready'])
    // No model yet and no interface of its own: the element shows the viewer's plain background,
    // all over it.
    await expect(box(page, 'box-a').locator('.lv-root')).toBeVisible()
    const background = (await box(page, 'box-a').locator('.bg-canvas').boundingBox())!
    expect([background.width, background.height]).toEqual([900, 560])
    await expect(box(page, 'box-a').locator(`${CHROME}, .welcome, .dropzone, input[type="file"]`)).toHaveCount(0)
    await showModel(page, 'box-a', SIMPLE)
    await expect(box(page, 'box-a').locator(CHROME)).toHaveCount(0)
    await expect(box(page, 'box-a').locator('.station-detail-card, .loading-screen')).toHaveCount(0)
  })

  test('refuses what it cannot mount, with a code', async ({ page }) => {
    await openControllerPage(page)
    const codes = await page.evaluate(() => {
      const { library } = (window as unknown as { __lv: { library: { mount(el: unknown, options?: unknown): { destroy(): void } } } }).__lv
      const code = (run: () => unknown) => { try { run(); return 'mounted' } catch (error) { return (error as { name: string; code: string }).name + ':' + (error as { code: string }).code } }
      const element = document.getElementById('box-b')!
      const first = library.mount(element)
      const out = {
        nothing: code(() => library.mount(null)),
        text: code(() => library.mount('box-a')),
        twice: code(() => library.mount(element)),
        chrome: code(() => library.mount(document.getElementById('box-a'), { chrome: 'everything' })),
        compact: code(() => library.mount(document.getElementById('box-a'), { chrome: 'compact' })),
        language: code(() => library.mount(document.getElementById('box-a'), { language: 7 })),
        flag: code(() => library.mount(document.getElementById('box-a'), { fileControls: 'yes' })),
        elsewhere: code(() => library.mount(document.getElementById('box-a'), { assetBase: 'https://lochviewer-test.invalid/files/' })),
        noShadow: code(() => library.mount(document.createElement('img'))),
        afterDestroy: '',
      }
      // An element is free again once its viewer is destroyed.
      first.destroy()
      out.afterDestroy = code(() => library.mount(element).destroy())
      return out
    })
    expect(codes).toEqual({
      nothing: 'ControllerError:invalid_argument', text: 'ControllerError:invalid_argument', twice: 'ControllerError:invalid_argument',
      chrome: 'ControllerError:invalid_argument', compact: 'ControllerError:unsupported', language: 'ControllerError:invalid_argument',
      flag: 'ControllerError:invalid_argument', elsewhere: 'ControllerError:invalid_argument', noShadow: 'ControllerError:invalid_argument',
      afterDestroy: 'mounted',
    })
    // A refused mount leaves the element as it was: free, and with nothing put into it.
    expect(await mountViewer(page, 'box-a')).toBeNull()
  })
})

test.describe('whenReady, getCapabilities and the ready event', () => {
  test('say what this build can do, the same three ways', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a')
    const ready = (await whenReady(page, 'box-a')) as { value: ReadyInfo }
    const info = ready.value
    expect(info.api).toBe(1)
    expect(info.viewer).toBe('dankez-caveview')
    expect(info.version).toMatch(/^\d+\.\d+\.\d+/)
    expect(info.capabilities).toEqual(['open', 'chrome.full', 'chrome.none', 'language', 'stationPick'])
    expect(Object.keys(info.formats).sort()).toEqual(['.3d', '.lox', '.plt', '.ply', '.stl'])
    expect(info.formats['.lox']).toEqual({ stations: true, stationRefs: true, surveyTree: true })
    expect(info.formats['.plt']).toEqual({ stations: true, stationRefs: false, surveyTree: false })
    expect(info.languages).toEqual(['sk', 'en', 'fr', 'de'])
    expect(await events(page, 'box-a', 'ready')).toEqual([info])
    expect((await call(page, 'box-a', 'getCapabilities') as { value: ReadyInfo }).value).toEqual(info)
    // Asked again later, by a host that subscribed too late for the event.
    expect((await whenReady(page, 'box-a') as { value: ReadyInfo }).value).toEqual(info)
    // The page object's own identity: the same answer object each time, not a copy to compare.
    expect(await page.evaluate(async () => {
      const controller = (window as unknown as { __lv: { controller(id: string): { whenReady(): Promise<unknown>; getCapabilities(): unknown } } }).__lv.controller('box-a')
      return (await controller.whenReady()) === controller.getCapabilities()
    })).toBe(true)
  })

  test('every member of the interface is there, and one this build lacks fails with unsupported', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a')
    await whenReady(page, 'box-a')
    for (const name of ['close', 'getOptions', 'getCamera', 'getStations', 'getSurveyTree', 'clearMark', 'getLiveMarkers', 'isCapturing']) {
      expect(failure(await call(page, 'box-a', name)).code, name).toBe('unsupported')
    }
    for (const name of ['setView', 'resetView', 'focusStation', 'focusSurvey', 'setFullscreen', 'openMany']) {
      expect(failure(await later(page, 'box-a', name, 'plan')).code, name).toBe('unsupported')
    }
    expect(failure(await call(page, 'box-a', 'on', 'nothing', null)).code).toBe('invalid_argument')
  })
})

test.describe('open, and the loaded event', () => {
  test('shows the model and answers what it holds, by promise and by event', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a')
    await whenReady(page, 'box-a')
    const loaded = await showModel(page, 'box-a', NESTED)
    expect(loaded).toMatchObject({ openId: 1, name: 'zadiel.lox', format: '.lox', stations: 35, stationRefs: true, surveyTree: true })
    expect(loaded.segments).toBeGreaterThan(30)
    expect(loaded.layers).toEqual(expect.arrayContaining(['legs', 'stations', 'stationLabels', 'entrances', 'scraps', 'terrain']))
    for (const axis of ['x', 'y', 'z'] as const) {
      expect(Number.isFinite(loaded.bounds.min[axis])).toBe(true)
      expect(loaded.bounds.max[axis]).toBeGreaterThan(loaded.bounds.min[axis])
    }
    expect(await events(page, 'box-a', 'loaded')).toEqual([loaded])
    expect(await events(page, 'box-a', 'error')).toEqual([])
    // Something of the model is drawn: the picture is not one flat colour.
    const picture = await waitForStillBox(page, 'box-a')
    expect(picture.length).toBeGreaterThan(20_000)
  })

  test('made before ready is held, and started at ready', async ({ page }) => {
    await openControllerPage(page)
    const outcome = await page.evaluate(async address => {
      const lv = (window as unknown as { __lv: { mount(id: string): unknown; open(id: string, address: string): Promise<unknown>; controller(id: string): { getCapabilities(): unknown } } }).__lv
      lv.mount('box-a')
      const before = lv.controller('box-a').getCapabilities()
      const opened = await lv.open('box-a', address)
      return { before, opened }
    }, SIMPLE)
    expect(outcome.before).toBeNull()
    expect(outcome.opened).toMatchObject({ failed: false, value: { openId: 1, name: 'test_simple.lox', stations: 5 } })
    expect(await eventKinds(page, 'box-a')).toEqual(['ready', 'loaded'])
    await expect(canvas(page, 'box-a')).toBeVisible()
  })

  test('a newer open replaces an older one: superseded, without an error event, and the newer model is the one shown', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a', { chrome: 'full' })
    await whenReady(page, 'box-a')
    const outcomes = await page.evaluate(async ({ first, second }) => {
      const lv = (window as unknown as { __lv: { open(id: string, address: string): Promise<unknown>; bytes(address: string): Promise<ArrayBuffer>; later(id: string, name: string, ...args: unknown[]): Promise<unknown> } }).__lv
      const [a, b] = await Promise.all([lv.bytes(first), lv.bytes(second)])
      // Both in the same task: the first has only just begun when the second replaces it.
      const one = lv.later('box-a', 'open', { name: 'first.lox', bytes: a })
      const two = lv.later('box-a', 'open', { name: 'second.lox', bytes: b })
      return Promise.all([one, two])
    }, { first: NESTED, second: SIMPLE })
    // The first is the larger model and takes longer to read: left alone it would arrive last.
    expect(outcomes[0]).toMatchObject({ failed: true, code: 'superseded' })
    expect(outcomes[1]).toMatchObject({ failed: false, value: { openId: 2, name: 'second.lox', stations: 5 } })
    expect(await eventKinds(page, 'box-a')).toEqual(['ready', 'loaded'])
    // The reading of the first model ended when the second took its place: nothing is still at work on it.
    expect((await kept(page)).workers).toEqual([])
    await waitForDrawing(page, 'box-a')
    // The interface names the model on screen and counts what is in it: the second, and it stays the second.
    const viewer = box(page, 'box-a')
    await expect(viewer.locator('.topbar')).toContainText('second.lox')
    await viewer.getByRole('navigation', { name: 'Control categories' }).getByRole('button', { name: 'Files & projects' }).click()
    const counts = viewer.locator('.sidebar-dataset-banner')
    await expect(counts).toContainText('153')
    await page.waitForTimeout(6000)
    await expect(viewer.locator('.topbar')).toContainText('second.lox')
    await expect(counts).toContainText('153')
    expect(await eventKinds(page, 'box-a')).toEqual(['ready', 'loaded'])
  })

  test('a second model replaces the first', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a')
    await showModel(page, 'box-a', SIMPLE)
    const second = await showModel(page, 'box-a', NESTED)
    expect(second.openId).toBe(2)
    expect((await events(page, 'box-a', 'loaded')).map(event => event.name)).toEqual(['test_simple.lox', 'zadiel.lox'])
  })
})

test.describe('the error event, and the codes an open fails with', () => {
  test('a kind with no reader, bytes no reader can read, and a file with nothing in it', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a')
    await whenReady(page, 'box-a')
    const outcomes = await page.evaluate(async address => {
      const lv = (window as unknown as { __lv: { bytes(address: string): Promise<ArrayBuffer>; later(id: string, name: string, ...args: unknown[]): Promise<unknown> } }).__lv
      const real = await lv.bytes(address)
      const text = new TextEncoder().encode('these are not the bytes of a survey')
      return {
        noReader: await lv.later('box-a', 'open', { name: 'notes.txt', bytes: text }),
        // The first third of a real file: it ends inside a record.
        cutShort: await lv.later('box-a', 'open', { name: 'cut.lox', bytes: real.slice(0, Math.floor(real.byteLength / 3)) }),
        notASurvey: await lv.later('box-a', 'open', { name: 'notes.3d', bytes: text }),
        // A Compass plot with no line in it.
        empty: await lv.later('box-a', 'open', { name: 'empty.plt', bytes: new Uint8Array(0) }),
        notBytes: await lv.later('box-a', 'open', { name: 'cave.lox', bytes: 'text' }),
      }
    }, SIMPLE)
    expect(outcomes.noReader).toMatchObject({ failed: true, name: 'ControllerError', code: 'unsupported_format' })
    expect(outcomes.cutShort).toMatchObject({ failed: true, name: 'ControllerError', code: 'unreadable' })
    expect(outcomes.notASurvey).toMatchObject({ failed: true, code: 'unreadable' })
    expect(outcomes.empty).toMatchObject({ failed: true, code: 'empty_model' })
    expect(outcomes.notBytes).toMatchObject({ failed: true, code: 'invalid_argument' })
    // Each failed open raised its own error event, carrying its number; a refused argument raised none.
    const errors = await events(page, 'box-a', 'error')
    expect(errors.map(error => [error.code, error.openId])).toEqual([['unsupported_format', 1], ['unreadable', 2], ['unreadable', 3], ['empty_model', 4]])
    for (const error of errors) expect(typeof error.detail).toBe('string')
    expect(errors[3].detail).toBe('the file holds no leg, station or point')
    expect(await events(page, 'box-a', 'loaded')).toEqual([])
    // The viewer shows no message of its own about it, and is still good for a model.
    await expect(box(page, 'box-a').locator('.err-msg, .welcome')).toHaveCount(0)
    const loaded = await showModel(page, 'box-a', SIMPLE)
    expect(loaded.openId).toBe(5)
  })
})

// The bytes of a small Survex .3d file (format v8), written in the page: four stations in two
// surveys of one cave, each labelled with its full path as the format does.
const SVX_STATIONS = [
  ['cave.upper.1', 0, 0, 0], ['cave.upper.2', 30, 0, 0], ['cave.lower.1', 30, 30, -5], ['cave.lower.2', 0, 30, -10],
] as const
function svxBytes(stations: readonly (readonly [string, number, number, number])[]): number[] {
  const bytes: number[] = []
  const text = (value: string) => { bytes.push(...new TextEncoder().encode(value)) }
  const xyz = (...metres: number[]) => {
    for (const metre of metres) {
      const four = new Uint8Array(4)
      new DataView(four.buffer).setInt32(0, Math.round(metre * 100), true)
      bytes.push(...four)
    }
  }
  // A label is given as a change to the one before: so many characters dropped, then these added.
  let label = ''
  const relabel = (next: string) => {
    let same = 0
    while (same < label.length && same < next.length && label[same] === next[same]) same++
    bytes.push(0x00, label.length - same, next.length - same)
    text(next.slice(same))
    label = next
  }
  text('Survex 3D Image File\nv8\ntest\0+proj=utm +zone=34 +datum=WGS84\0.\n@0\n')
  bytes.push(0x00)            // flags of the whole file
  bytes.push(0x00)            // style: normal
  bytes.push(0x0f); xyz(stations[0][1], stations[0][2], stations[0][3])   // move to the first station
  for (const [name, x, y, z] of stations.slice(1)) {
    bytes.push(0x40); relabel(name.slice(0, name.lastIndexOf('.'))); xyz(x, y, z)   // a leg, in its survey
  }
  for (const [name, x, y, z] of stations) {
    bytes.push(0x80 | 0x02); relabel(name); xyz(x, y, z)                  // an underground station
  }
  bytes.push(0x00)            // the end
  return bytes
}

test.describe('the station event', () => {
  async function stationsInPlan(page: Page, id: string) {
    // The plan view spreads the stations out; a key reaches the viewer once it has the focus.
    const view = canvas(page, id)
    const area = (await view.boundingBox())!
    await page.mouse.click(area.x + area.width * 0.9, area.y + area.height * 0.5)
    await page.keyboard.press('1')
    await waitForCameraRest(page)
    const pair = await twoClearStations(page)
    expect(pair, 'two stations clear of the others').not.toBeNull()
    return pair!
  }

  test('a click on a station of a Therion model reports its full path, joined and split, with the file\'s own coordinates', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a')
    const loaded = await showModel(page, 'box-a', SIMPLE)
    const pair = await stationsInPlan(page, 'box-a')
    expect(await events(page, 'box-a', 'station')).toEqual([])
    await page.mouse.click(pair.a.x, pair.a.y)
    await expect.poll(() => events(page, 'box-a', 'station').then(list => list.length)).toBe(1)
    const [pick] = await events(page, 'box-a', 'station')
    // The helper names a station in Therion's spelling, `name@inner.outer`.
    expect(pick.qualifiedName).toBe(pair.a.name)
    const [name, surveys] = pair.a.name.split('@')
    expect(surveys).toBe('dvojzavrt')
    expect(pick.name).toBe(name)
    expect(pick.path).toEqual(['dvojzavrt', name])
    expect(pick.ref).toBe(`dvojzavrt.${name}`)
    expect(pick.pointer).toBe('mouse')
    for (const axis of ['x', 'y', 'z'] as const) {
      expect(pick[axis]).toBeGreaterThanOrEqual(loaded.bounds.min[axis] - 0.01)
      expect(pick[axis]).toBeLessThanOrEqual(loaded.bounds.max[axis] + 0.01)
    }
    // With the 3D view alone, the viewer shows no card of its own for it.
    await expect(box(page, 'box-a').locator('.station-detail-card')).toHaveCount(0)
    // Another station: another report, of that one.
    await page.mouse.click(pair.b.x, pair.b.y)
    await expect.poll(() => events(page, 'box-a', 'station').then(list => list.length)).toBe(2)
    expect((await events(page, 'box-a', 'station'))[1].qualifiedName).toBe(pair.b.name)
  })

  test('a click on a station of a Survex model reports its label as its path, where it stands in the file', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a')
    await whenReady(page, 'box-a')
    const outcome = await page.evaluate(bytes => (window as unknown as { __lv: { later(id: string, name: string, ...args: unknown[]): Promise<unknown> } }).__lv
      .later('box-a', 'open', { name: 'two-surveys.3d', bytes: new Uint8Array(bytes) }), svxBytes(SVX_STATIONS))
    expect(outcome).toMatchObject({ failed: false, value: { format: '.3d', stations: 4, segments: 3, stationRefs: true, surveyTree: true } })
    await waitForDrawing(page, 'box-a')
    const pair = await stationsInPlan(page, 'box-a')
    await page.mouse.click(pair.a.x, pair.a.y)
    await expect.poll(() => events(page, 'box-a', 'station').then(list => list.length)).toBe(1)
    const [pick] = await events(page, 'box-a', 'station')
    // The helper names this format's stations by their whole label.
    const station = SVX_STATIONS.find(([label]) => label === pair.a.name)!
    expect(station, pair.a.name).toBeDefined()
    expect(pick.ref).toBe(station[0])
    expect(pick.path).toEqual(station[0].split('.'))
    expect(pick.path).toHaveLength(3)
    expect(pick.name).toBe(station[0].split('.')[2])
    expect(pick).not.toHaveProperty('qualifiedName')
    expect([pick.x, pick.y, pick.z].map(value => Math.round(value * 100) / 100)).toEqual([station[1], station[2], station[3]])
  })

  test('nothing is reported for a press that turns the model, nor for a click on empty space', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a')
    await showModel(page, 'box-a', SIMPLE)
    const pair = await stationsInPlan(page, 'box-a')
    // Pressed on a station, dragged away and back, released where the press was made: the model
    // was turned there and back, so the station is under the pointer again, and still none is picked.
    await page.mouse.move(pair.a.x, pair.a.y)
    await page.mouse.down()
    await page.mouse.move(pair.a.x + 40, pair.a.y + 25, { steps: 6 })
    await page.mouse.move(pair.a.x, pair.a.y, { steps: 6 })
    await page.mouse.up()
    await page.waitForTimeout(600)
    const area = (await canvas(page, 'box-a').boundingBox())!
    await page.mouse.click(area.x + area.width * 0.93, area.y + area.height * 0.45)
    await page.waitForTimeout(600)
    expect(await events(page, 'box-a', 'station')).toEqual([])
    // The same station, clicked where it now is, is reported: the check above was not blind.
    await waitForCameraRest(page)
    const moved = await twoClearStations(page)
    if (moved) {
      await page.mouse.click(moved.a.x, moved.a.y)
      await expect.poll(() => events(page, 'box-a', 'station').then(list => list.length)).toBe(1)
    }
  })

  test('for a Compass plot the click is reported without a name to store', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a')
    await whenReady(page, 'box-a')
    const plot = ['M 0 0 0 SA1', 'D 300 0 0 SA2', 'D 300 300 20 SA3', 'D 0 300 40 SA4', ''].join('\r\n')
    const outcome = await page.evaluate(text => (window as unknown as { __lv: { later(id: string, name: string, ...args: unknown[]): Promise<unknown> } }).__lv
      .later('box-a', 'open', { name: 'square.plt', bytes: new TextEncoder().encode(text) }), plot)
    expect(outcome).toMatchObject({ failed: false, value: { format: '.plt', stationRefs: false, surveyTree: false, stations: 4 } })
    await waitForDrawing(page, 'box-a')
    const pair = await stationsInPlan(page, 'box-a')
    await page.mouse.click(pair.a.x, pair.a.y)
    await expect.poll(() => events(page, 'box-a', 'station').then(list => list.length)).toBe(1)
    const [pick] = await events(page, 'box-a', 'station')
    expect(pick).toMatchObject({ ref: null, path: null, name: pair.a.name, pointer: 'mouse' })
    expect(pick).not.toHaveProperty('qualifiedName')
  })

  test.describe('on a touch screen', () => {
    test.use({ hasTouch: true })
    test('a tap is reported as made by touch', async ({ page, browserName }) => {
      test.skip(browserName === 'webkit', 'The desktop WebKit build sends no touch events.')
      await openControllerPage(page)
      await mountViewer(page, 'box-a')
      await showModel(page, 'box-a', SIMPLE)
      const pair = await stationsInPlan(page, 'box-a')
      await page.touchscreen.tap(pair.a.x, pair.a.y)
      await expect.poll(() => events(page, 'box-a', 'station').then(list => list.length)).toBe(1)
      expect((await events(page, 'box-a', 'station'))[0]).toMatchObject({ qualifiedName: pair.a.name, pointer: 'touch' })
    })
  })
})

test.describe('chrome and setChrome', () => {
  test('the full interface and the 3D view alone, switched while the model stays on its drawing surface', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a', { chrome: 'full' })
    await showModel(page, 'box-a', SIMPLE)
    const viewer = box(page, 'box-a')
    await expect(viewer.locator('.topbar')).toBeVisible()
    await expect(viewer.getByRole('navigation', { name: 'Control categories' })).toBeVisible()
    await expect(viewer.getByRole('group', { name: 'Quick tools' })).toBeVisible()
    const contexts = (await kept(page)).contextsMade
    await page.evaluate(() => { (window as unknown as { __canvas: Element | null }).__canvas = document.getElementById('box-a')!.shadowRoot!.querySelector('#main-cave-canvas canvas') })
    const sameCanvas = () => page.evaluate(() => (window as unknown as { __canvas: Element | null }).__canvas === document.getElementById('box-a')!.shadowRoot!.querySelector('#main-cave-canvas canvas'))
    const wide = (await canvas(page, 'box-a').boundingBox())!

    expect(await call(page, 'box-a', 'setChrome', 'none')).toMatchObject({ failed: false })
    await expect(viewer.locator(CHROME)).toHaveCount(0)
    // The 3D view takes the room the interface had.
    await expect.poll(async () => (await canvas(page, 'box-a').boundingBox())!.width).toBeGreaterThan(wide.width + 100)
    expect(await sameCanvas()).toBe(true)

    expect(await call(page, 'box-a', 'setChrome', 'full')).toMatchObject({ failed: false })
    await expect(viewer.locator('.topbar')).toBeVisible()
    await expect(viewer.getByRole('navigation', { name: 'Control categories' })).toBeVisible()
    expect(await sameCanvas()).toBe(true)
    expect((await kept(page)).contextsMade).toBe(contexts)

    expect(failure(await call(page, 'box-a', 'setChrome', 'compact')).code).toBe('unsupported')
    expect(failure(await call(page, 'box-a', 'setChrome', 'most')).code).toBe('invalid_argument')
    await expect(viewer.locator('.topbar')).toBeVisible()
  })

  test('a station card and an open panel go with the interface, and nothing is left over the 3D view', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a', { chrome: 'full' })
    await showModel(page, 'box-a', SIMPLE)
    const viewer = box(page, 'box-a')
    await viewer.getByRole('group', { name: 'Quick tools' }).getByRole('button', { name: 'Measurement: Off', exact: true }).click()
    await expect(viewer.locator('.measurement-panel, .measure-panel, [class*="measurement"]').first()).toBeVisible()
    await call(page, 'box-a', 'setChrome', 'none')
    await expect(viewer.locator(`${CHROME}, .station-detail-card`)).toHaveCount(0)
    await expect(viewer.getByRole('button', { name: /close|swap|clear/i })).toHaveCount(0)
  })
})

test.describe('language and setLanguage', () => {
  test('the host names the language; a remembered choice and the browser\'s language are not consulted, and nothing is remembered', async ({ page }) => {
    // A choice left behind by the standalone application on the same origin, and a Slovak browser.
    await page.addInitScript(() => { try { localStorage.setItem('cv-language', 'de') } catch { /* no storage */ } })
    await openControllerPage(page)
    await mountViewer(page, 'box-a', { chrome: 'full', language: 'sk' })
    await mountViewer(page, 'box-b', { chrome: 'full' })
    await showModel(page, 'box-a', SIMPLE)
    await showModel(page, 'box-b', SIMPLE)
    const a = box(page, 'box-a'), b = box(page, 'box-b')
    await expect(a.locator('.lv-root')).toHaveAttribute('lang', 'sk')
    await expect(a.getByRole('navigation', { name: 'Kategórie ovládania' })).toBeVisible()
    // No language named: English, whatever is stored. (This element is narrow: its sections are
    // behind the menu button.)
    await expect(b.locator('.lv-root')).toHaveAttribute('lang', 'en')
    await expect(b.getByRole('button', { name: 'Open menu' })).toBeVisible()

    expect(await call(page, 'box-a', 'setLanguage', 'fr')).toMatchObject({ failed: false })
    await expect(a.locator('.lv-root')).toHaveAttribute('lang', 'fr')
    await expect(b.locator('.lv-root')).toHaveAttribute('lang', 'en')
    // A language with no catalogue falls back to English; a regional code is its language.
    await call(page, 'box-a', 'setLanguage', 'ro')
    await expect(a.locator('.lv-root')).toHaveAttribute('lang', 'en')
    await call(page, 'box-a', 'setLanguage', 'de-AT')
    await expect(a.locator('.lv-root')).toHaveAttribute('lang', 'de')
    expect(failure(await call(page, 'box-a', 'setLanguage', 7)).code).toBe('invalid_argument')
    // The reader's own switch in the interface changes that viewer, and is not remembered either.
    await b.getByRole('button', { name: 'SK', exact: true }).click()
    await expect(b.locator('.lv-root')).toHaveAttribute('lang', 'sk')
    expect(await page.evaluate(() => ({ stored: localStorage.getItem('cv-language'), keys: localStorage.length, page: document.documentElement.lang }))).toEqual({ stored: 'de', keys: 1, page: 'ro' })
  })

  test.describe('in a Slovak browser', () => {
    test.use({ locale: 'sk-SK', timezoneId: 'Europe/Bratislava' })
    test('a viewer given no language is English all the same', async ({ page }) => {
      await openControllerPage(page)
      await mountViewer(page, 'box-a', { chrome: 'full' })
      await showModel(page, 'box-a', SIMPLE)
      await expect(box(page, 'box-a').locator('.lv-root')).toHaveAttribute('lang', 'en')
    })
  })
})

test.describe('resize', () => {
  test('sizes the drawing surface to its element within the call, before a frame has passed', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a')
    await showModel(page, 'box-a', SIMPLE)
    await waitForStillBox(page, 'box-a')
    const sizes = await page.evaluate(() => {
      const element = document.getElementById('box-a')!
      const surface = element.shadowRoot!.querySelector<HTMLCanvasElement>('#main-cave-canvas canvas')!
      const controller = (window as unknown as { __lv: { controller(id: string): { resize(): void } } }).__lv.controller('box-a')
      const before = [surface.width, surface.height]
      element.style.width = '500px'
      element.style.height = '300px'
      // Nothing has been laid out or drawn since the restyle; the viewer's own watch has not run.
      const untouched = [surface.width, surface.height]
      controller.resize()
      return { before, untouched, after: [surface.width, surface.height] }
    })
    // The viewer draws at the screen's pixel ratio up to a limit of its own (1.5).
    const ratio = sizes.before[0] / 900
    expect([1, 1.5]).toContain(ratio)
    expect(sizes.untouched).toEqual(sizes.before)
    expect(sizes.before).toEqual([900 * ratio, 560 * ratio])
    expect(sizes.after).toEqual([500 * ratio, 300 * ratio])
    // And it stays so: the viewer's own watch of its element agrees with what the call did.
    await page.waitForTimeout(1000)
    expect(await page.evaluate(() => {
      const surface = document.getElementById('box-a')!.shadowRoot!.querySelector<HTMLCanvasElement>('#main-cave-canvas canvas')!
      return [surface.width, surface.height]
    })).toEqual(sizes.after)
  })

  test('the viewer follows its element by itself as well', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a')
    await showModel(page, 'box-a', SIMPLE)
    const surfaceSize = () => page.evaluate(() => {
      const surface = document.getElementById('box-a')!.shadowRoot!.querySelector<HTMLCanvasElement>('#main-cave-canvas canvas')!
      return [surface.width, surface.height]
    })
    // The viewer draws at the screen's pixel ratio up to a limit of its own.
    const ratio = (await surfaceSize())[0] / 900
    await page.evaluate(() => { const element = document.getElementById('box-a')!; element.style.width = '640px'; element.style.height = '360px' })
    await expect.poll(surfaceSize, { timeout: 15_000 }).toEqual([640 * ratio, 360 * ratio])
  })
})

test.describe('fileControls', () => {
  test('by default the full interface offers no way of its own to open a model or close the one on screen', async ({ page }) => {
    const dialogs = refuseDialogs(page)
    await openControllerPage(page)
    await mountViewer(page, 'box-a', { chrome: 'full' })
    await whenReady(page, 'box-a')
    const viewer = box(page, 'box-a')
    // Before a model: no screen to choose one on.
    await expect(viewer.locator('.welcome, .dropzone, .btn-demo, input[type="file"]')).toHaveCount(0)
    await showModel(page, 'box-a', SIMPLE)
    await expect(viewer.getByRole('group', { name: 'Quick tools' })).toBeVisible()
    await expect(viewer.getByRole('button', { name: 'Open model' })).toHaveCount(0)
    await viewer.getByRole('navigation', { name: 'Control categories' }).getByRole('button', { name: 'Files & projects' }).click()
    const details = viewer.locator('.nav-panel').getByRole('button', { name: /Details/ })
    for (let i = 0; i < await details.count(); i++) await details.nth(i).click()
    await expect(viewer.getByRole('button', { name: 'Export PNG screenshot' }).last()).toBeVisible()
    await expect(viewer.getByRole('button', { name: 'Close model' })).toHaveCount(0)
    await expect(viewer.getByLabel('Open model')).toHaveCount(0)
    await expect(viewer.locator('button', { hasText: /LOX · Simple|Model 2|Vetrná diera/ })).toHaveCount(0)
    await expect(viewer.locator('input[type="file"][accept*=".lox"]')).toHaveCount(0)
    // A file dropped on the viewer is not taken as a model.
    await viewer.locator('.lv-root').dispatchEvent('drop', { dataTransfer: await page.evaluateHandle(() => { const data = new DataTransfer(); data.items.add(new File(['x'], 'dropped.plt')); return data }) })
    await page.waitForTimeout(800)
    await expect(viewer.locator('.topbar')).toContainText('test_simple.lox')
    expect(await eventKinds(page, 'box-a')).toEqual(['ready', 'loaded'])
    expect(dialogs).toEqual([])
    expect((await kept(page)).dialogs).toEqual([])
  })

  test('a host that asks for them gets the file chooser, the drop zone and the close button, but no sample models', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a', { chrome: 'full', fileControls: true })
    await whenReady(page, 'box-a')
    const viewer = box(page, 'box-a')
    await expect(viewer.locator('.dropzone')).toBeVisible()
    await expect(viewer.locator('.btn-demo')).toHaveCount(0)
    await showModel(page, 'box-a', SIMPLE)
    await expect(viewer.getByRole('button', { name: 'Open model' })).toBeVisible()
    await viewer.getByRole('navigation', { name: 'Control categories' }).getByRole('button', { name: 'Files & projects' }).click()
    await expect(viewer.getByRole('button', { name: 'Close model' })).toBeVisible()
    await expect(viewer.getByLabel('Open model')).toHaveCount(2)
    // A model the reader opens there is reported to the host like one the host opened, under the next number.
    const plot = ['M 0 0 0 SA1', 'D 300 0 0 SA2', 'D 300 300 20 SA3', ''].join('\r\n')
    await viewer.locator('input[type="file"][accept*=".lox"]').first().setInputFiles({ name: 'own.plt', mimeType: 'text/plain', buffer: Buffer.from(plot) })
    await expect.poll(() => events(page, 'box-a', 'loaded').then(list => list.map(event => [event.openId, event.name, event.stationRefs])))
      .toEqual([[1, 'test_simple.lox', true], [2, 'own.plt', false]])
    await expect(viewer.locator('.topbar')).toContainText('own.plt')
    // And one that cannot be read, as an error.
    await viewer.locator('input[type="file"][accept*=".lox"]').first().setInputFiles({ name: 'broken.lox', mimeType: 'application/octet-stream', buffer: Buffer.from('not a survey') })
    await expect.poll(() => events(page, 'box-a', 'error').then(list => list.map(event => [event.openId, event.code]))).toEqual([[3, 'unreadable']])
    await showModel(page, 'box-a', SIMPLE)
    // Not offered at all, whether or not their list would be folded away.
    await expect(viewer.locator('button', { hasText: /LOX · Simple|Model 2|Vetrná diera/ })).toHaveCount(0)
    // With the 3D view alone there is nothing to choose a file with, whatever the option says.
    await call(page, 'box-a', 'setChrome', 'none')
    await expect(viewer.locator('.dropzone, input[type="file"]')).toHaveCount(0)
  })
})

test.describe('preserveDrawingBuffer', () => {
  test('is off unless the host asks, and the viewer\'s own screenshot still shows the model', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a', { chrome: 'full' })
    await mountViewer(page, 'box-b', { preserveDrawingBuffer: true })
    await showModel(page, 'box-a', SIMPLE)
    await showModel(page, 'box-b', SIMPLE)
    const keepsPixels = (id: string) => page.evaluate(id => {
      const surface = document.getElementById(id)!.shadowRoot!.querySelector<HTMLCanvasElement>('#main-cave-canvas canvas')!
      return (surface.getContext('webgl2') as WebGL2RenderingContext).getContextAttributes()!.preserveDrawingBuffer
    }, id)
    expect(await keepsPixels('box-a')).toBe(false)
    expect(await keepsPixels('box-b')).toBe(true)

    await waitForStillBox(page, 'box-a')
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      box(page, 'box-a').getByRole('group', { name: 'Quick tools' }).getByRole('button', { name: 'Screenshot' }).click(),
    ])
    const file = await download.path()
    // A blank picture of this size compresses to a few kilobytes; one with the model in it does not.
    const colours = await page.evaluate(async bytes => {
      const image = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: 'image/png' }))
      const sheet = new OffscreenCanvas(image.width, image.height)
      const pen = sheet.getContext('2d')!
      pen.drawImage(image, 0, 0)
      const data = pen.getImageData(0, 0, image.width, image.height).data
      const seen = new Set<number>()
      for (let i = 0; i < data.length; i += 4 * 97) seen.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2])
      return { width: image.width, height: image.height, colours: seen.size }
    }, Array.from(await (await import('node:fs/promises')).readFile(file)))
    expect(colours.width).toBeGreaterThan(300)
    expect(colours.colours, 'different colours in the screenshot').toBeGreaterThan(20)
  })
})

test.describe('destroy', () => {
  test('gives back the drawing context at once and everything else it took, is safe to call twice, and ends the controller', async ({ page }) => {
    await openControllerPage(page)
    const before = await kept(page)
    await mountViewer(page, 'box-a', { chrome: 'full' })
    await showModel(page, 'box-a', NESTED)
    await waitForStillBox(page, 'box-a')
    const running = await kept(page)
    expect(running.contexts).toBe(1)
    expect(running.fonts).toEqual(['LochViewer Inter', 'LochViewer JetBrains Mono', 'LochViewer Material Symbols'])
    expect(running.listeners.length).toBeGreaterThan(before.listeners.length)
    expect(running.observers.length).toBeGreaterThan(before.observers.length)

    // Within the call: no drawing context is left, before any timer of the viewer's could run.
    const atOnce = await page.evaluate(() => {
      const w = window as unknown as { __lv: { controller(id: string): { destroy(): void } }; __kept: { contexts(): number } }
      const controller = w.__lv.controller('box-a')
      controller.destroy()
      const contexts = w.__kept.contexts()
      controller.destroy()
      return contexts
    })
    expect(atOnce).toBe(0)
    const after = await kept(page)
    expect(leftBehind(before, after)).toEqual(NOTHING_LEFT)
    expect(await shadowContent(page, 'box-a')).toEqual({ nodes: 0, sheets: 0 })

    for (const name of ['getCapabilities', 'resize', 'close']) expect(failure(await call(page, 'box-a', name)).code, name).toBe('destroyed')
    expect(failure(await call(page, 'box-a', 'setChrome', 'full')).code).toBe('destroyed')
    expect(failure(await call(page, 'box-a', 'on', 'loaded', null)).code).toBe('destroyed')
    expect(failure(await whenReady(page, 'box-a')).code).toBe('destroyed')
    expect(failure(await openModel(page, 'box-a', SIMPLE)).code).toBe('destroyed')
    // Nothing more is heard from it, and nothing of it comes back after its own clean-up has run.
    await page.waitForTimeout(1500)
    expect(await eventKinds(page, 'box-a')).toEqual(['ready', 'loaded'])
    expect(await kept(page)).toEqual(after)
    expect(await shadowContent(page, 'box-a')).toEqual({ nodes: 0, sheets: 0 })
  })

  test('during an open ends it with cancelled, and before ready ends whenReady with destroyed', async ({ page }) => {
    await openControllerPage(page)
    const outcomes = await page.evaluate(async address => {
      const lv = (window as unknown as { __lv: { mount(id: string): unknown; bytes(address: string): Promise<ArrayBuffer>; later(id: string, name: string, ...args: unknown[]): Promise<unknown>; controller(id: string): { destroy(): void } } }).__lv
      const bytes = await lv.bytes(address)
      lv.mount('box-a')
      const ready = lv.later('box-a', 'whenReady')
      const open = lv.later('box-a', 'open', { name: 'cave.lox', bytes })
      lv.controller('box-a').destroy()
      return Promise.all([ready, open])
    }, SIMPLE)
    expect(outcomes[0]).toMatchObject({ failed: true, code: 'destroyed' })
    expect(outcomes[1]).toMatchObject({ failed: true, code: 'cancelled' })
    await page.waitForTimeout(1000)
    expect(await eventKinds(page, 'box-a')).toEqual([])
    expect((await kept(page)).contexts).toBe(0)
  })

  test('the moment its model is loaded, before the drawing surface exists, leaves nothing behind either', async ({ page }) => {
    await openControllerPage(page)
    const before = await kept(page)
    for (const chrome of ['none', 'full']) {
      await mountViewer(page, 'box-a', { chrome })
      const made = await page.evaluate(async address => {
        const w = window as unknown as { __lv: { open(id: string, address: string): Promise<{ failed: boolean }>; destroy(id: string): void }; __kept: { contextsMade(): number } }
        const before = w.__kept.contextsMade()
        const opened = await w.__lv.open('box-a', address)
        // The same task the answer arrived in: the application has only just put its 3D view in the page.
        w.__lv.destroy('box-a')
        return { failed: opened.failed, drawingSurfaces: w.__kept.contextsMade() - before }
      }, NESTED)
      expect(made).toEqual({ failed: false, drawingSurfaces: 0 })
    }
    // Nothing of the viewers starts up afterwards.
    await page.waitForTimeout(2000)
    expect(leftBehind(before, await kept(page))).toEqual(NOTHING_LEFT)
    expect(await shadowContent(page, 'box-a')).toEqual({ nodes: 0, sheets: 0 })
  })

  test('mounted, shown a model and destroyed twenty times, one page is left with what it started with', async ({ page }) => {
    test.setTimeout(900_000)
    await openControllerPage(page)
    const before = await kept(page)
    const live: number[] = []
    for (let round = 0; round < 20; round++) {
      // The full interface on even rounds, the 3D view alone on odd ones; two models in turn.
      await mountViewer(page, 'box-a', { chrome: round % 2 ? 'none' : 'full' })
      await showModel(page, 'box-a', round % 3 ? SIMPLE : NESTED)
      live.push(await page.evaluate(() => {
        const w = window as unknown as { __lv: { destroy(id: string): void }; __kept: { contexts(): number } }
        w.__lv.destroy('box-a')
        return w.__kept.contexts()
      }))
    }
    expect(live, 'drawing contexts left right after each destroy').toEqual(new Array(20).fill(0))
    const after = await kept(page)
    // One context per mount to ask whether the browser draws at all, one per model shown.
    expect(after.contextsMade - before.contextsMade).toBe(40)
    expect(leftBehind(before, after)).toEqual(NOTHING_LEFT)
    expect(await shadowContent(page, 'box-a')).toEqual({ nodes: 0, sheets: 0 })
    // The element is as good as new: a twenty-first viewer draws in it.
    await mountViewer(page, 'box-a')
    await showModel(page, 'box-a', SIMPLE)
    expect((await waitForStillBox(page, 'box-a')).length).toBeGreaterThan(10_000)
  })
})

test.describe('several viewers on one page', () => {
  test('each has its own controller, its own model and its own events', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a', { chrome: 'full', language: 'en' })
    await mountViewer(page, 'box-b', { language: 'sk' })
    const a = await showModel(page, 'box-a', NESTED)
    const b = await showModel(page, 'box-b', SIMPLE)
    // Numbered per controller.
    expect([a.openId, b.openId]).toEqual([1, 1])
    expect((await events(page, 'box-a', 'loaded')).map(event => event.name)).toEqual(['zadiel.lox'])
    expect((await events(page, 'box-b', 'loaded')).map(event => event.name)).toEqual(['test_simple.lox'])
    await call(page, 'box-b', 'setChrome', 'full')
    await call(page, 'box-a', 'setChrome', 'none')
    await expect(box(page, 'box-b').locator('.topbar')).toBeVisible()
    await expect(box(page, 'box-a').locator('.topbar')).toHaveCount(0)
    await destroyViewer(page, 'box-a')
    await expect(canvas(page, 'box-b')).toBeVisible()
    expect((await kept(page)).contexts).toBe(1)
    expect((await call(page, 'box-b', 'getCapabilities') as { failed: boolean }).failed).toBe(false)
  })
})

test.describe('a mount element without a height', () => {
  test('shows nothing, says so once in the console, and shows the viewer as soon as it is given one', async ({ page }) => {
    const warnings: string[] = []
    page.on('console', message => { if (message.type() === 'warning' && /mount element has no height/.test(message.text())) warnings.push(message.text()) })
    await openControllerPage(page)
    await mountViewer(page, 'box-auto')
    const ready = await whenReady(page, 'box-auto')
    expect(ready.failed).toBe(false)
    await openModel(page, 'box-auto', SIMPLE)
    expect(await page.evaluate(() => document.getElementById('box-auto')!.clientHeight)).toBe(0)
    expect(warnings).toHaveLength(1)
    expect(await events(page, 'box-auto', 'error')).toEqual([])
    await page.evaluate(() => { document.getElementById('box-auto')!.style.height = '400px' })
    await waitForDrawing(page, 'box-auto')
    await expect.poll(async () => (await canvas(page, 'box-auto').boundingBox())?.height).toBe(400)
  })
})

test.describe('nothing of the browser\'s is used behind the host\'s back', () => {
  test('a notice the application would put in a message box is shown in the viewer\'s own status line', async ({ page }) => {
    const dialogs = refuseDialogs(page)
    await openControllerPage(page)
    await mountViewer(page, 'box-a', { chrome: 'full' })
    await showModel(page, 'box-a', '/test_model2.lox')
    const viewer = box(page, 'box-a')
    await viewer.getByRole('navigation', { name: 'Control categories' }).getByRole('button', { name: 'Surface & Terrain' }).click()
    // Choosing a lone .tfw file is answered with advice; as the page that is a message box.
    const chooser = viewer.locator('input[type="file"][accept=".tfw"]')
    await expect(chooser).toHaveCount(1)
    await chooser.setInputFiles({ name: 'terrain.tfw', mimeType: 'text/plain', buffer: Buffer.from('1\n0\n0\n-1\n0\n0\n') })
    await expect(viewer.locator('.status-bar')).toContainText('drag and drop both tif and tfw together')
    expect(dialogs).toEqual([])
    expect((await kept(page)).dialogs).toEqual([])
    // Nor did the viewer write to the page's storage.
    expect(await page.evaluate(async () => ({ local: localStorage.length, session: sessionStorage.length, databases: (await indexedDB.databases?.())?.length ?? 0 }))).toEqual({ local: 0, session: 0, databases: 0 })
  })
})
