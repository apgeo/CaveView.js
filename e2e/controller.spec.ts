import { test, expect, type Locator, type Page } from '@playwright/test'
import {
  box, call, canvas, destroyViewer, eventKinds, events, kept, later, leftBehind, mountViewer, NOTHING_LEFT, openControllerPage,
  openModel, shadowContent, showModel, waitForDrawing, waitForStillBox, whenReady, type Failure, type ReadyInfo,
} from './host/controllerHost'
import { namedPointsOnScreen, twoClearStations, waitForCameraRest } from './characterisation/viewer'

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
/** The events of the first cut, in order: the ones a check of the first cut's calls is about. */
const firstCut = (kinds: string[]) => kinds.filter(kind => ['ready', 'loaded', 'error', 'station'].includes(kind))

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
        cap: code(() => library.mount(document.getElementById('box-a'), { pixelRatioCap: 9 })),
        theme: code(() => library.mount(document.getElementById('box-a'), { theme: 'pink' })),
        view: code(() => library.mount(document.getElementById('box-a'), { view: { splays: 'yes' } })),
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
      chrome: 'ControllerError:invalid_argument', cap: 'ControllerError:invalid_argument', theme: 'ControllerError:invalid_argument',
      view: 'ControllerError:invalid_argument', language: 'ControllerError:invalid_argument',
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
    expect(info.capabilities).toEqual([
      'open', 'chrome.full', 'chrome.none', 'language', 'stationPick',
      'chrome.compact', 'close', 'progress', 'drawn', 'options', 'theme', 'views', 'camera', 'fullscreen',
      'surveyTree', 'stationList', 'resolveRef', 'focus', 'mark', 'sections', 'legPick', 'entrancePick', 'fullInterface',
      'fullControls', 'build',
    ])
    expect(info.build.release).toMatch(/^v\d+\.\d+\.\d+-slx\.\d+$/)
    expect(info.build.upstream).toMatchObject({ name: 'LochViewer', repository: 'github.com/dankez/CaveView.js' })
    expect(info.shadings).toEqual(['single', 'height', 'depth', 'survey', 'length', 'inclination'])
    expect(info.options).toEqual([
      'legs', 'splays', 'surfaceLegs', 'stations', 'stationLabels', 'entrances', 'walls', 'scraps', 'box', 'grid', 'hud',
      'shading', 'projection', 'autoRotate', 'autoRotateSpeed', 'stationLabelScale',
    ])
    expect(Object.keys(info.formats).sort()).toEqual(['.3d', '.lox', '.plt', '.ply', '.stl'])
    expect(info.formats['.lox']).toEqual({ stations: true, stationRefs: true, surveyTree: true })
    expect(info.formats['.plt']).toEqual({ stations: true, stationRefs: false, surveyTree: false })
    expect(info.languages).toEqual(['sk', 'en', 'fr', 'de', 'ro'])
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
    for (const name of ['getLiveMarkers', 'clearTrails', 'setStationMediaMarkers', 'getSectionBounds', 'beginCapture', 'isCapturing', 'getStationSplays', 'getScreenPosition']) {
      expect(failure(await call(page, 'box-a', name)).code, name).toBe('unsupported')
    }
    expect(failure(await later(page, 'box-a', 'openMany', [])).code).toBe('unsupported')
    // The members of the first stage answer without a model as the map says: empty, null, or no_model.
    expect(await call(page, 'box-a', 'getStations')).toEqual({ failed: false, value: [] })
    expect(await call(page, 'box-a', 'getSurveyTree')).toEqual({ failed: false, value: null })
    expect(await call(page, 'box-a', 'getCamera')).toEqual({ failed: false, value: null })
    expect(await call(page, 'box-a', 'markStation', 'a.1')).toEqual({ failed: false, value: false })
    for (const [name, ...args] of [['setView', 'plan'], ['resetView'], ['focusStation', 'a.1'], ['focusSurvey', 'a'], ['whenDrawn']]) {
      expect(failure(await later(page, 'box-a', name, ...args)).code, name).toBe('no_model')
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
    // Five named stations, one of them only on the surface: four are the model's, as CaveView lists them.
    expect(outcome.opened).toMatchObject({ failed: false, value: { openId: 1, name: 'test_simple.lox', stations: 4 } })
    expect(firstCut(await eventKinds(page, 'box-a'))).toEqual(['ready', 'loaded'])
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
    expect(outcomes[1]).toMatchObject({ failed: false, value: { openId: 2, name: 'second.lox', stations: 4 } })
    expect(firstCut(await eventKinds(page, 'box-a'))).toEqual(['ready', 'loaded'])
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
    expect(firstCut(await eventKinds(page, 'box-a'))).toEqual(['ready', 'loaded'])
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

    // The compact strip, on the same drawing surface too.
    expect(await call(page, 'box-a', 'setChrome', 'compact')).toMatchObject({ failed: false })
    await expect(viewer.locator(CHROME)).toHaveCount(0)
    await expect(viewer.getByRole('toolbar', { name: 'View controls' })).toBeVisible()
    expect(await sameCanvas()).toBe(true)
    expect((await kept(page)).contextsMade).toBe(contexts)
    expect(failure(await call(page, 'box-a', 'setChrome', 'most')).code).toBe('invalid_argument')
    await expect(viewer.getByRole('toolbar', { name: 'View controls' })).toBeVisible()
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
    await call(page, 'box-a', 'setLanguage', 'hu')
    await expect(a.locator('.lv-root')).toHaveAttribute('lang', 'en')
    await call(page, 'box-a', 'setLanguage', 'ro-RO')
    await expect(a.locator('.lv-root')).toHaveAttribute('lang', 'ro')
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
    expect(firstCut(await eventKinds(page, 'box-a'))).toEqual(['ready', 'loaded'])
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
    expect(firstCut(await eventKinds(page, 'box-a'))).toEqual(['ready', 'loaded'])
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

// ── The rest of the first stage ─────────────────────────────────────────────────────────────────

const SURVEX = '/e2e/fixtures/P8_Master.3d'
const SURFACE = '/test_model2.lox'

/** Reads a scene of a viewer: its model and its camera, from react-three-fiber's own registry. */
const sceneSource = `
  (async (id) => {
    const canvas = document.getElementById(id).shadowRoot.querySelector('#main-cave-canvas canvas')
    if (!canvas) return null
    const loaded = performance.getEntriesByType('resource').map(e => e.name).find(name => name.includes('/.vite/deps/@react-three_fiber.js'))
    const { _roots } = await import(loaded ? new URL(loaded).pathname + new URL(loaded).search : '/.vite/deps/@react-three_fiber.js')
    const root = _roots.get(canvas)
    if (!root) return null
    const find = f => !f ? null : f.type?.name === 'SurveyPointPicker' ? f.memoizedProps : (find(f.child) || find(f.sibling))
    const props = find(root.fiber.current)
    if (!props) return null
    const state = root.store.getState()
    const rect = canvas.getBoundingClientRect()
    const screen = p => {
      const v = state.camera.position.clone().set(p.x, p.z, -p.y).project(state.camera)
      return { x: rect.left + (v.x + 1) * rect.width / 2, y: rect.top + (1 - v.y) * rect.height / 2, front: v.z > -1 && v.z < 1 }
    }
    return { canvas, cave: props.cave, state, rect, screen }
  })
`

/** A passage leg drawn clear of every station, long enough on the screen to click its middle. */
async function clearLeg(page: Page, id: string) {
  return page.evaluate(async ({ id, sceneSource }) => {
    const scene = await (0, eval)(sceneSource)(id)
    if (!scene) return null
    const { cave, rect, screen, canvas } = scene
    const host = canvas.getRootNode()
    const stations = cave.stationLabels.filter((l: { name: string }) => l.name).map((l: { pos: unknown }) => screen(l.pos))
    let best = null
    for (const seg of cave.segments) {
      // A leg the reader drew as a passage leg that CaveView.js takes for another kind is never reported.
      if (seg.type !== 'cave' || seg.passage === false || seg.fromStation === undefined || seg.toStation === undefined) continue
      const a = screen(seg.from), b = screen(seg.to)
      const length = Math.hypot(a.x - b.x, a.y - b.y)
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      const inside = mid.x > rect.left + 100 && mid.x < rect.right - 160 && mid.y > rect.top + 100 && mid.y < rect.bottom - 120
      // The stations are not drawn, so none takes the click; their names would lie over the leg.
      const clear = stations.every((s: { x: number; y: number }) => Math.hypot(s.x - mid.x, s.y - mid.y) > 8)
      // No other leg passes near the middle either.
      const alone = cave.segments.every((other: { type: string; from: unknown; to: unknown }) => {
        if (other === seg || other.type !== 'cave') return true
        const p = screen(other.from), q = screen(other.to)
        const dx = q.x - p.x, dy = q.y - p.y, span = dx * dx + dy * dy
        const f = span === 0 ? 0 : Math.max(0, Math.min(1, ((mid.x - p.x) * dx + (mid.y - p.y) * dy) / span))
        return Math.hypot(p.x + f * dx - mid.x, p.y + f * dy - mid.y) > 9
      })
      if (a.front && b.front && inside && clear && alone && host.elementFromPoint(mid.x, mid.y) === canvas && (!best || length > best.length)) {
        best = { ...mid, length, from: cave.stationLabels[seg.fromStation].path, to: cave.stationLabels[seg.toStation].path, survey: cave.surveys[seg.survey].path }
      }
    }
    return best
  }, { id, sceneSource })
}

/**
 * Turns the camera to look down on the longest passage leg, near enough for it to cross a good part
 * of the view: a whole model framed draws its legs a few pixels long.
 */
async function closeOnLongestLeg(page: Page, id: string) {
  const leg = await page.evaluate(async ({ id, sceneSource }) => {
    const scene = await (0, eval)(sceneSource)(id)
    const { cave, screen } = scene
    let best = null
    for (const seg of cave.segments) {
      if (seg.type !== 'cave' || seg.fromStation === undefined || seg.toStation === undefined) continue
      const flat = Math.hypot(seg.to.x - seg.from.x, seg.to.y - seg.from.y)
      if (!best || flat > best.flat) best = { seg, flat }
    }
    const { seg } = best
    const a = screen(seg.from), b = screen(seg.to)
    const c = cave.centerOffset
    return {
      pixels: Math.hypot(a.x - b.x, a.y - b.y),
      mid: { x: (seg.from.x + seg.to.x) / 2 + c.x, y: (seg.from.y + seg.to.y) / 2 + c.y, z: (seg.from.z + seg.to.z) / 2 + c.z },
    }
  }, { id, sceneSource })
  const pose = value<Pose>(await call(page, id, 'getCamera'))
  expect(value(await call(page, id, 'setCamera', { target: leg.mid, polar: 0, azimuth: 0, zoom: pose.zoom * 260 / Math.max(leg.pixels, 1) }))).toBe(true)
}

/** The colour of the pixel under a place of a viewer's box, as red, green and blue. */
async function pixel(page: Page, id: string, fx: number, fy: number) {
  const shot = await box(page, id).screenshot({ animations: 'disabled' })
  return page.evaluate(async ({ data, fx, fy }) => {
    const image = new Image()
    image.src = `data:image/png;base64,${data}`
    await image.decode()
    const c = document.createElement('canvas')
    c.width = image.width; c.height = image.height
    const g = c.getContext('2d')!
    g.drawImage(image, 0, 0)
    return Array.from(g.getImageData(Math.floor(image.width * fx), Math.floor(image.height * fy), 1, 1).data.slice(0, 3))
  }, { data: shot.toString('base64'), fx, fy })
}

/** How much two pictures of the same size differ: the share of their pixels that changed. */
async function changed(page: Page, a: Buffer, b: Buffer) {
  return page.evaluate(async ({ a, b }) => {
    const read = async (data: string) => {
      const image = new Image()
      image.src = `data:image/png;base64,${data}`
      await image.decode()
      const c = document.createElement('canvas')
      c.width = image.width; c.height = image.height
      const g = c.getContext('2d')!
      g.drawImage(image, 0, 0)
      return g.getImageData(0, 0, image.width, image.height).data
    }
    const [x, y] = [await read(a), await read(b)]
    let differ = 0
    for (let i = 0; i < x.length; i += 4) if (Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]) > 30) differ++
    return differ / (x.length / 4)
  }, { a: a.toString('base64'), b: b.toString('base64') })
}

const near = (a: number, b: number, tolerance = 1e-3) => Math.abs(a - b) <= tolerance
interface Pose { azimuth: number; polar: number; zoom: number; target: { x: number; y: number; z: number }; projection: string }
interface Station { ref: string; path: string[]; name: string; x: number; y: number; z: number; entrance?: boolean; fixed?: boolean; comment?: string }
interface Node { name: string; ref: string; path: string[]; stations: number; children: Node[] }
const value = <T>(outcome: unknown) => (outcome as { value: T }).value
const flat = (node: Node): Node[] => [node, ...node.children.flatMap(flat)]

for (const [format, model] of [['.lox', NESTED], ['.3d', SURVEX]] as const) {
  test.describe(`stations and surveys of a ${format} model`, () => {
    test('the station list, one station, the survey tree and a looser reading of a name', async ({ page }) => {
      await openControllerPage(page)
      await mountViewer(page, 'box-a')
      const loaded = await showModel(page, 'box-a', model)
      const stations = value<Station[]>(await call(page, 'box-a', 'getStations'))
      expect(stations).toHaveLength(loaded.stations)
      expect(new Set(stations.map(s => s.ref)).size).toBe(stations.length)
      for (const s of stations) {
        expect(s.ref).toBe(s.path.join('.'))
        expect(s.name).toBe(s.path[s.path.length - 1])
        for (const axis of ['x', 'y', 'z'] as const) {
          expect(s[axis]).toBeGreaterThanOrEqual(loaded.bounds.min[axis] - 0.01)
          expect(s[axis]).toBeLessThanOrEqual(loaded.bounds.max[axis] + 0.01)
        }
      }
      const one = stations[Math.floor(stations.length / 2)]
      expect(value(await call(page, 'box-a', 'getStation', one.ref))).toEqual(one)
      expect(value(await call(page, 'box-a', 'getStation', one.path))).toEqual(one)
      expect(value(await call(page, 'box-a', 'getStation', one.ref.toUpperCase() + 'X'))).toBeNull()
      // The file's own entrance flag.
      expect(stations.filter(s => s.entrance).length).toBe(format === '.lox' ? 2 : 1)
      const tree = value<Node>(await call(page, 'box-a', 'getSurveyTree'))
      expect([tree.ref, tree.path, tree.stations, tree.name]).toEqual(['', [], stations.length, model.split('/').pop()])
      const surveys = flat(tree).slice(1)
      expect(surveys.length).toBeGreaterThan(1)
      // Every station lies in a survey of the tree, and each survey counts the stations in it and below it.
      for (const node of surveys) {
        expect(node.stations).toBe(stations.filter(s => s.ref.startsWith(`${node.ref}.`)).length)
      }
      // Names written loosely: the full path, Therion's spelling, and a path written against a survey outside.
      expect(value(await call(page, 'box-a', 'resolveRef', one.ref))).toEqual({ kind: 'station', ref: one.ref, path: one.path })
      const therion = `${one.name}@${one.path.slice(0, -1).reverse().join('.')}`
      expect(value(await call(page, 'box-a', 'resolveRef', therion))).toMatchObject({ kind: 'station', ref: one.ref })
      expect(value(await call(page, 'box-a', 'resolveRef', `outer.${one.ref}`))).toMatchObject({ ref: one.ref })
      expect(value(await call(page, 'box-a', 'resolveRef', surveys[surveys.length - 1].ref))).toMatchObject({ kind: 'survey' })
      expect(value(await call(page, 'box-a', 'resolveRef', 'no.such.station'))).toBeNull()
    })

    test('focusStation flies to a station and marks it, markStation and clearMark mark without moving, focusSurvey frames a survey', async ({ page }) => {
      await openControllerPage(page)
      await mountViewer(page, 'box-a')
      await showModel(page, 'box-a', model)
      await later(page, 'box-a', 'whenDrawn')
      const stations = value<Station[]>(await call(page, 'box-a', 'getStations'))
      const target = stations[stations.length - 1]
      const marks = box(page, 'box-a').locator('.lv-station-mark')
      await expect(marks).toHaveCount(0)
      const focused = await later(page, 'box-a', 'focusStation', target.ref, { closeUp: true })
      expect(focused).toEqual({ failed: false, value: target })
      const pose = value<Pose>(await call(page, 'box-a', 'getCamera'))
      for (const axis of ['x', 'y', 'z'] as const) expect(near(pose.target[axis], target[axis], 0.01), axis).toBe(true)
      await expect(marks).toHaveCount(1)
      const views = await events(page, 'box-a', 'view') as unknown as { reason: string; pose: Pose }[]
      expect(views.at(-1)?.reason).toBe('focus')
      // The mark is drawn over the station: in the middle of the view the camera turned to.
      const ring = (await marks.boundingBox())!
      const area = (await canvas(page, 'box-a').boundingBox())!
      expect(Math.abs(ring.x + ring.width / 2 - (area.x + area.width / 2))).toBeLessThan(3)
      expect(Math.abs(ring.y + ring.height / 2 - (area.y + area.height / 2))).toBeLessThan(3)
      expect(value(await call(page, 'box-a', 'clearMark'))).toBeUndefined()
      await expect(marks).toHaveCount(0)
      const before = value<Pose>(await call(page, 'box-a', 'getCamera'))
      expect(value(await call(page, 'box-a', 'markStation', stations[0].ref))).toBe(true)
      expect(value(await call(page, 'box-a', 'markStation', 'no.such.station'))).toBe(false)
      await expect(marks).toHaveCount(1)
      expect(value(await call(page, 'box-a', 'getCamera'))).toEqual(before)
      expect(failure(await later(page, 'box-a', 'focusStation', 'no.such.station')).code).toBe('not_found')
      expect(failure(await later(page, 'box-a', 'focusStation', target.ref, { span: 0 })).code).toBe('invalid_argument')
      // A survey is framed: the camera looks at the middle of what is in it.
      const tree = value<Node>(await call(page, 'box-a', 'getSurveyTree'))
      const survey = flat(tree).slice(1).sort((a, b) => b.stations - a.stations)[1] ?? flat(tree)[1]
      const framed = await later<Node>(page, 'box-a', 'focusSurvey', survey.ref)
      expect(value<Node>(framed).ref).toBe(survey.ref)
      const inside = stations.filter(s => s.ref.startsWith(`${survey.ref}.`))
      const look = value<Pose>(await call(page, 'box-a', 'getCamera')).target
      expect(look.x).toBeGreaterThanOrEqual(Math.min(...inside.map(s => s.x)) - 1)
      expect(look.x).toBeLessThanOrEqual(Math.max(...inside.map(s => s.x)) + 1)
      expect(failure(await later(page, 'box-a', 'focusSurvey', 'no.such.survey')).code).toBe('not_found')
    })

    test('setSectionVisible hides a survey with what is in it, showAllSections shows it again, getHiddenSections names it', async ({ page }) => {
      await openControllerPage(page)
      await mountViewer(page, 'box-a', { view: { stationLabels: true, scraps: false } })
      await showModel(page, 'box-a', model)
      await call(page, 'box-a', 'setView', 'plan')
      await later(page, 'box-a', 'setView', 'plan', { animate: false })
      const all = await waitForStillBox(page, 'box-a')
      const tree = value<Node>(await call(page, 'box-a', 'getSurveyTree'))
      const survey = flat(tree).slice(1).filter(n => n.stations > 0).sort((a, b) => b.stations - a.stations)[0]
      expect(value(await call(page, 'box-a', 'setSectionVisible', survey.ref, false))).toBe(true)
      expect(value(await call(page, 'box-a', 'getHiddenSections'))).toEqual([survey.path])
      const without = await waitForStillBox(page, 'box-a')
      expect(await changed(page, all, without)).toBeGreaterThan(0.001)
      expect(value(await call(page, 'box-a', 'setSectionVisible', 'no.such.survey', false))).toBe(false)
      expect(value(await call(page, 'box-a', 'setSectionVisible', `${survey.ref}.x`, false))).toBe(false)
      expect(value(await call(page, 'box-a', 'showAllSections'))).toBe(true)
      expect(value(await call(page, 'box-a', 'getHiddenSections'))).toEqual([])
      const again = await waitForStillBox(page, 'box-a')
      expect(await changed(page, all, again)).toBeLessThan(0.0005)
    })

    test('a click on a passage leg reports the stations at its two ends and its survey', async ({ page }) => {
      await openControllerPage(page)
      await mountViewer(page, 'box-a', { view: { stations: false } })
      await showModel(page, 'box-a', model)
      await later(page, 'box-a', 'setView', 'plan', { animate: false })
      await closeOnLongestLeg(page, 'box-a')
      await waitForStillBox(page, 'box-a')
      const leg = await clearLeg(page, 'box-a')
      expect(leg, 'a leg clear of every station').not.toBeNull()
      await page.mouse.click(leg!.x, leg!.y)
      await expect.poll(() => events(page, 'box-a', 'leg').then(list => list.length), { timeout: 30_000 }).toBe(1)
      const [event] = await events(page, 'box-a', 'leg') as unknown as Record<string, unknown>[]
      expect(event).toEqual({
        from: leg!.from.join('.'), to: leg!.to.join('.'), fromPath: leg!.from, toPath: leg!.to,
        survey: leg!.survey.join('.'), surveyPath: leg!.survey, pointer: 'mouse',
      })
      // A click on empty space reports no leg.
      const area = (await canvas(page, 'box-a').boundingBox())!
      await page.mouse.click(area.x + 30, area.y + area.height - 30)
      await page.waitForTimeout(500)
      expect(await events(page, 'box-a', 'leg')).toHaveLength(1)
    })

    test('a click on an entrance marker reports the station and what the marker says', async ({ page }) => {
      await openControllerPage(page)
      await mountViewer(page, 'box-a')
      await showModel(page, 'box-a', model)
      await waitForStillBox(page, 'box-a')
      const stations = value<Station[]>(await call(page, 'box-a', 'getStations'))
      const markers = box(page, 'box-a').locator('.lv-entrance-marker')
      await expect(markers).toHaveCount(stations.filter(s => s.entrance).length)
      const label = (await markers.first().textContent())!
      await markers.first().click()
      await expect.poll(() => events(page, 'box-a', 'entrance').then(list => list.length), { timeout: 30_000 }).toBe(1)
      const [event] = await events(page, 'box-a', 'entrance') as unknown as Station[]
      const station = stations.find(s => s.ref === event.ref)!
      expect(station.entrance).toBe(true)
      expect(event).toEqual({ ref: station.ref, path: station.path, label, x: station.x, y: station.y, z: station.z, pointer: 'mouse' })
    })
  })
}

test.describe('the camera', () => {
  test('setView turns to each named view, framing the model; resetView to the one a model opens in; each ends with a view event', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a')
    const loaded = await showModel(page, 'box-a', SURVEX)
    await later(page, 'box-a', 'whenDrawn')
    const opening = value<Pose>(await call(page, 'box-a', 'getCamera'))
    const centre = { x: (loaded.bounds.min.x + loaded.bounds.max.x) / 2, y: (loaded.bounds.min.y + loaded.bounds.max.y) / 2, z: (loaded.bounds.min.z + loaded.bounds.max.z) / 2 }
    // Named by the way the camera faces: looking north the camera stands to the south.
    const expected: Record<string, { azimuth?: number; polar: number }> = {
      plan: { azimuth: 0, polar: 0 }, north: { azimuth: 0, polar: Math.PI / 2 }, east: { azimuth: -Math.PI / 2, polar: Math.PI / 2 },
      south: { azimuth: Math.PI, polar: Math.PI / 2 }, west: { azimuth: Math.PI / 2, polar: Math.PI / 2 }, below: { polar: Math.PI },
    }
    // Drawn in software a frame can take a second, and a move is two thirds of a second of frames:
    // the first view moves there, the others are set at once.
    let animate = true
    for (const [name, want] of Object.entries(expected)) {
      expect(await later(page, 'box-a', 'setView', name, { animate }), name).toEqual({ failed: false })
      animate = false
      const pose = value<Pose>(await call(page, 'box-a', 'getCamera'))
      expect(near(pose.polar, want.polar, 0.01), `${name} polar ${pose.polar}`).toBe(true)
      if (want.azimuth !== undefined) expect(near(Math.abs(Math.sin((pose.azimuth - want.azimuth) / 2)), 0, 0.01), `${name} azimuth ${pose.azimuth}`).toBe(true)
      for (const axis of ['x', 'y', 'z'] as const) expect(near(pose.target[axis], centre[axis], 0.05), `${name} ${axis}`).toBe(true)
    }
    const plan = value<Pose>(await call(page, 'box-a', 'getCamera'))
    expect(await later(page, 'box-a', 'resetView', { animate: false })).toEqual({ failed: false })
    const reset = value<Pose>(await call(page, 'box-a', 'getCamera'))
    expect(near(reset.polar, opening.polar, 0.01) && near(reset.azimuth, opening.azimuth, 0.01) && near(reset.zoom, opening.zoom, 0.01)).toBe(true)
    expect(plan.polar).not.toBe(reset.polar)
    const views = (await events(page, 'box-a', 'view') as unknown as { reason: string }[]).map(v => v.reason)
    expect(views).toEqual(['view', 'view', 'view', 'view', 'view', 'view', 'view'])
    expect(failure(await later(page, 'box-a', 'setView', 'sideways')).code).toBe('invalid_argument')
  })

  test('setCamera sets a pose at once and raises no view event; a later view supersedes one in flight; a drag cancels it', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a')
    await showModel(page, 'box-a', SURVEX)
    await later(page, 'box-a', 'whenDrawn')
    const start = value<Pose>(await call(page, 'box-a', 'getCamera'))
    const pose = { azimuth: 0.8, polar: 1.1, zoom: 2.5, target: { x: start.target.x + 20, y: start.target.y - 10, z: start.target.z + 5 } }
    expect(value(await call(page, 'box-a', 'setCamera', pose))).toBe(true)
    const now = value<Pose>(await call(page, 'box-a', 'getCamera'))
    expect(near(now.azimuth, 0.8) && near(now.polar, 1.1) && near(now.zoom, 2.5, 1e-2)).toBe(true)
    for (const axis of ['x', 'y', 'z'] as const) expect(near(now.target[axis], pose.target[axis], 0.01)).toBe(true)
    expect(value(await call(page, 'box-a', 'setCamera', { projection: 'orthographic' }))).toBe(true)
    await expect.poll(async () => value<Pose>(await call(page, 'box-a', 'getCamera')).projection).toBe('orthographic')
    await page.waitForTimeout(600)
    expect(await events(page, 'box-a', 'view')).toEqual([])
    expect(await events(page, 'box-a', 'options')).toEqual([])
    expect(failure(await call(page, 'box-a', 'setCamera', { zoom: -1 })).code).toBe('invalid_argument')
    // Two views asked in the same task: the first is superseded.
    const both = await page.evaluate(async () => {
      const c = (window as unknown as { __lv: { controller(id: string): Record<string, (...a: unknown[]) => Promise<unknown>> } }).__lv.controller('box-a')
      const settle = (p: Promise<unknown>) => p.then(() => 'resolved', (e: { code: string }) => e.code)
      return Promise.all([settle(c.setView('east')), settle(c.setView('plan'))])
    })
    expect(both).toEqual(['superseded', 'resolved'])
    // The reader drags during a move: it is cancelled, and the drag's end is a view event of the reader's.
    const area = (await canvas(page, 'box-a').boundingBox())!
    const moving = later(page, 'box-a', 'setView', 'north')
    await page.mouse.move(area.x + area.width / 2, area.y + area.height / 2)
    await page.mouse.down()
    await page.mouse.move(area.x + area.width / 2 + 120, area.y + area.height / 2 + 40, { steps: 6 })
    await page.mouse.up()
    expect(failure(await moving).code).toBe('cancelled')
    await expect.poll(async () => (await events(page, 'box-a', 'view') as unknown as { reason: string }[]).map(v => v.reason).at(-1), { timeout: 60_000 }).toBe('user')
  })

  test('the slow turn raises no view event, and stops when the reader moves the model', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a', { view: { autoRotate: true, autoRotateSpeed: 1 } })
    await showModel(page, 'box-a', SIMPLE)
    await later(page, 'box-a', 'whenDrawn')
    const a = value<Pose>(await call(page, 'box-a', 'getCamera'))
    await page.waitForTimeout(1500)
    const b = value<Pose>(await call(page, 'box-a', 'getCamera'))
    expect(Math.abs(a.azimuth - b.azimuth)).toBeGreaterThan(0.01)
    expect(await events(page, 'box-a', 'view')).toEqual([])
    const area = (await canvas(page, 'box-a').boundingBox())!
    await page.mouse.move(area.x + 200, area.y + 200)
    await page.mouse.down()
    await page.mouse.move(area.x + 260, area.y + 230, { steps: 4 })
    await page.mouse.up()
    await expect.poll(() => events(page, 'box-a', 'options')).toEqual([{ changed: { autoRotate: false } }])
    expect(value<{ autoRotate: boolean }>(await call(page, 'box-a', 'getOptions')).autoRotate).toBe(false)
    await expect.poll(async () => (await events(page, 'box-a', 'view')).length, { timeout: 60_000 }).toBe(1)
  })
})

test.describe('options and theme', () => {
  test('getOptions and setOptions: what the viewer draws follows, the ignored keys are named, a wrong value changes nothing', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a')
    const before = value<Record<string, unknown>>(await call(page, 'box-a', 'getOptions'))
    expect(before).toMatchObject({ legs: true, splays: false, stations: true, stationLabels: false, shading: 'single', projection: 'perspective', hud: true })
    await showModel(page, 'box-a', SIMPLE)
    await later(page, 'box-a', 'setView', 'plan', { animate: false })
    const single = await waitForStillBox(page, 'box-a')
    expect(value(await call(page, 'box-a', 'setOptions', { shading: 'height', verticalScale: 3, nonsense: true }))).toEqual({ ignored: ['verticalScale', 'nonsense'] })
    const height = await waitForStillBox(page, 'box-a')
    expect(await changed(page, single, height)).toBeGreaterThan(0.0005)
    await call(page, 'box-a', 'setOptions', { splays: true })
    expect(await changed(page, height, await waitForStillBox(page, 'box-a'))).toBeGreaterThan(0.001)
    await call(page, 'box-a', 'setOptions', { stationLabels: true, stationLabelScale: 2 })
    const label = box(page, 'box-a').locator('span', { hasText: /^\d+$/ }).first()
    await expect(label).toBeVisible()
    expect(await label.evaluate(el => getComputedStyle(el).fontSize)).toBe('18px')
    await call(page, 'box-a', 'setOptions', { hud: false })
    await expect(box(page, 'box-a').getByText('100 m').or(box(page, 'box-a').getByText(/^\d+ (c)?m$/))).toHaveCount(0)
    expect(failure(await call(page, 'box-a', 'setOptions', { splays: 'no', box: true })).code).toBe('invalid_argument')
    expect(value(await call(page, 'box-a', 'getOptions'))).toMatchObject({ splays: true, box: false, shading: 'height', stationLabels: true, hud: false })
    // None of it was the reader's doing.
    expect(await events(page, 'box-a', 'options')).toEqual([])
  })

  test('the view option sets what the viewer starts with; the colourings each draw the legs differently', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a', { view: { box: true, projection: 'orthographic' } })
    // A hosted viewer starts in one colour.
    expect(value(await call(page, 'box-a', 'getOptions'))).toMatchObject({ shading: 'single', box: true, projection: 'orthographic' })
    await showModel(page, 'box-a', SURVEX)
    // The legs alone: nothing drawn over them.
    await call(page, 'box-a', 'setOptions', { stations: false, entrances: false, box: false, hud: false, projection: 'perspective' })
    await later(page, 'box-a', 'setView', 'plan', { animate: false })
    const pictures: Record<string, Buffer> = {}
    for (const shading of ['single', 'height', 'depth', 'survey', 'length', 'inclination']) {
      await call(page, 'box-a', 'setOptions', { shading })
      pictures[shading] = await waitForStillBox(page, 'box-a')
    }
    await call(page, 'box-a', 'setOptions', { legs: false })
    const none = await waitForStillBox(page, 'box-a')
    // The share of the picture the legs take, and of it how much each colouring draws otherwise.
    const legs = await changed(page, none, pictures.single)
    expect(legs).toBeGreaterThan(0.001)
    const names = Object.keys(pictures)
    for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
      expect(await changed(page, pictures[names[i]], pictures[names[j]]) / legs, `${names[i]} against ${names[j]}`).toBeGreaterThan(0.3)
    }
  })

  test('setTheme and the theme option: the light look, and colours of the host\'s own', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a', { theme: 'light' })
    await whenReady(page, 'box-a')
    // Before a model, the viewer's own box is in the light look too.
    await expect.poll(async () => Math.min(...await pixel(page, 'box-a', 0.5, 0.5))).toBeGreaterThan(200)
    await showModel(page, 'box-a', SIMPLE)
    await waitForStillBox(page, 'box-a')
    expect(Math.min(...await pixel(page, 'box-a', 0.97, 0.45))).toBeGreaterThan(180)
    await call(page, 'box-a', 'setTheme', 'dark')
    await waitForStillBox(page, 'box-a')
    expect(Math.max(...await pixel(page, 'box-a', 0.97, 0.45))).toBeLessThan(120)
    await call(page, 'box-a', 'setTheme', { base: 'dark', colors: { background: '#00ff00' } })
    await waitForStillBox(page, 'box-a')
    expect(await pixel(page, 'box-a', 0.97, 0.45)).toEqual([0, 255, 0])
    expect(failure(await call(page, 'box-a', 'setTheme', { base: 'pink' })).code).toBe('invalid_argument')
  })

  test('pixelRatioCap and powerPreference are what the drawing surface is made with', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a', { pixelRatioCap: 0.5, powerPreference: 'low-power' })
    await mountViewer(page, 'box-b')
    await showModel(page, 'box-a', SIMPLE)
    await showModel(page, 'box-b', SIMPLE)
    const surfaces = await page.evaluate(() => ['box-a', 'box-b'].map(id => {
      const c = document.getElementById(id)!.shadowRoot!.querySelector('#main-cave-canvas canvas') as HTMLCanvasElement
      const gl = c.getContext('webgl2')!
      return { ratio: c.width / c.clientWidth, power: gl.getContextAttributes()!.powerPreference }
    }))
    expect(surfaces[0]).toEqual({ ratio: 0.5, power: 'low-power' })
    // Left to itself, the viewer draws at 1.5 on a dense screen and at 1 on an ordinary one.
    expect(surfaces[1]).toEqual({ ratio: await page.evaluate(() => (devicePixelRatio > 1.5 ? 1.5 : 1)), power: 'default' })
  })
})

test.describe('the model\'s lifecycle events', () => {
  test('progress names the parts of an open in order, then loaded, then drawn; whenDrawn answers the same', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a')
    await whenReady(page, 'box-a')
    const outcome = await page.evaluate(async address => {
      const lv = (window as unknown as { __lv: { bytes(a: string): Promise<ArrayBuffer>; controller(id: string): Record<string, (...a: unknown[]) => Promise<unknown>> } }).__lv
      const c = lv.controller('box-a')
      const bytes = await lv.bytes(address)
      const opened = c.open({ name: 'zadiel.lox', bytes })
      const drawn = c.whenDrawn()
      await opened
      return drawn
    }, NESTED)
    expect(outcome).toEqual({ openId: 1 })
    const kinds = await eventKinds(page, 'box-a')
    expect(kinds.filter(k => k !== 'progress')).toEqual(['ready', 'loaded', 'drawn'])
    const phases = (await events(page, 'box-a', 'progress') as unknown as { openId: number; phase: string; fraction?: number }[])
    const order = phases.map(p => p.phase).filter((p, i, all) => all.indexOf(p) === i)
    expect(order).toEqual(['reading', 'parsing', 'building'])
    expect(phases.every(p => p.openId === 1)).toBe(true)
    // The reader of a large file says how far through it it is, never going back. (This file holds
    // nearly all of its bytes in one terrain record at its end, so it says so once it is there.)
    const fractions = phases.filter(p => p.fraction !== undefined).map(p => p.fraction!)
    expect(fractions.length).toBeGreaterThan(0)
    expect(fractions.every((f, i) => f > 0 && f <= 1 && (i === 0 || f >= fractions[i - 1]))).toBe(true)
    expect(phases.filter(p => p.fraction !== undefined).every(p => p.phase === 'parsing')).toBe(true)
    expect(kinds.lastIndexOf('progress')).toBeLessThan(kinds.indexOf('loaded'))
    await waitForDrawing(page, 'box-a')
  })

  test('close takes the model off with a closed event; a new model replacing one raises closed too', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a')
    await showModel(page, 'box-a', SIMPLE)
    await showModel(page, 'box-a', SURVEX)
    expect((await eventKinds(page, 'box-a')).filter(k => ['loaded', 'closed'].includes(k))).toEqual(['loaded', 'closed', 'loaded'])
    expect(value(await call(page, 'box-a', 'close'))).toBeUndefined()
    await expect(canvas(page, 'box-a')).toHaveCount(0)
    expect((await eventKinds(page, 'box-a')).filter(k => k === 'closed')).toHaveLength(2)
    expect(value(await call(page, 'box-a', 'getStations'))).toEqual([])
    expect(value(await call(page, 'box-a', 'getCamera'))).toBeNull()
    // close during an open ends it with cancelled, and no error.
    const pending = page.evaluate(async address => {
      const lv = (window as unknown as { __lv: { bytes(a: string): Promise<ArrayBuffer>; controller(id: string): Record<string, (...a: unknown[]) => unknown> } }).__lv
      const c = lv.controller('box-a')
      const opened = (c.open({ name: 'zadiel.lox', bytes: await lv.bytes(address) }) as Promise<unknown>).then(() => 'resolved', (e: { code: string }) => e.code)
      c.close()
      return opened
    }, NESTED)
    expect(await pending).toBe('cancelled')
    await page.waitForTimeout(2000)
    expect(await events(page, 'box-a', 'error')).toEqual([])
    await expect(canvas(page, 'box-a')).toHaveCount(0)
    await showModel(page, 'box-a', SIMPLE)
  })
})

test.describe('fullscreen', () => {
  test('self: the mount element fills the screen when asked during a press, and the events follow it', async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', 'The headless WebKit here grants no fullscreen.')
    await openControllerPage(page)
    await mountViewer(page, 'box-a')
    await showModel(page, 'box-a', SIMPLE)
    // A browser grants the whole screen only during a press by the reader: the host page's button.
    await page.evaluate(() => {
      document.getElementById('host-title')!.addEventListener('click', () => {
        const c = (window as unknown as { __lv: { controller(id: string): { setFullscreen(on: boolean): Promise<boolean> } } }).__lv.controller('box-a')
        void c.setFullscreen(true).then(on => { document.body.dataset.fullscreen = String(on) })
      }, { once: true })
    })
    await page.locator('#host-title').click()
    await expect(page.locator('body')).toHaveAttribute('data-fullscreen', 'true')
    expect(await page.evaluate(() => document.fullscreenElement?.id)).toBe('box-a')
    expect(await later(page, 'box-a', 'setFullscreen', false)).toEqual({ failed: false, value: true })
    await expect.poll(() => events(page, 'box-a', 'fullscreen')).toEqual([{ on: true }, { on: false }])
  })

  test('host: the control and the call only ask the host; off: no control, and the call does nothing', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a', { chrome: 'compact', fullscreen: 'host' })
    await mountViewer(page, 'box-b', { chrome: 'compact', fullscreen: 'off' })
    await showModel(page, 'box-a', SIMPLE)
    await showModel(page, 'box-b', SIMPLE)
    await box(page, 'box-a').getByRole('button', { name: 'Fullscreen' }).click()
    // The host has not answered: the screen is not full, so there is nothing to ask to leave.
    expect(await later(page, 'box-a', 'setFullscreen', false)).toEqual({ failed: false, value: false })
    expect(await events(page, 'box-a', 'fullscreen')).toEqual([{ on: true, requested: true }])
    expect(await page.evaluate(() => document.fullscreenElement)).toBeNull()
    await expect(box(page, 'box-b').getByRole('toolbar')).toBeVisible()
    await expect(box(page, 'box-b').getByRole('button', { name: 'Fullscreen' })).toHaveCount(0)
    expect(await later(page, 'box-b', 'setFullscreen', true)).toEqual({ failed: false, value: false })
    expect(await events(page, 'box-b', 'fullscreen')).toEqual([])
  })
})

test.describe('the compact interface', () => {
  test('one strip over the 3D view: the layers the model has, the plan and four elevations, projection, colouring, fullscreen', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a', { chrome: 'compact' })
    await showModel(page, 'box-a', SIMPLE)
    const strip = box(page, 'box-a').getByRole('toolbar', { name: 'View controls' })
    await expect(strip).toBeVisible()
    const labels = await strip.getByRole('button').evaluateAll(buttons => buttons.map(b => b.getAttribute('aria-label')))
    // The simple model has stations, splays and scraps, but no entrance the file flags.
    expect(labels).toEqual([
      'Stations', 'Station names', 'Splays', 'Passage walls from the survey', 'Drawn walls',
      'Plan', 'Elevation looking north', 'Elevation looking east', 'Elevation looking south', 'Elevation looking west',
      'Orthographic projection', 'Colouring', 'About this viewer', 'Fullscreen', 'Slim toolbar',
    ])
    // Pictures with names as tooltips, no words on the strip itself.
    expect((await strip.innerText()).trim()).toBe('')
    await expect(box(page, 'box-a').locator('.topbar, .sidebar-rail, .nav-rail')).toHaveCount(0)
    // A layer pressed is told to the host as the reader's change.
    await strip.getByRole('button', { name: 'Splays' }).click()
    await expect(strip.getByRole('button', { name: 'Splays' })).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(() => events(page, 'box-a', 'options')).toEqual([{ changed: { splays: true } }])
    // A view: the camera turns, and the host hears of it.
    await strip.getByRole('button', { name: 'Plan' }).click()
    await expect.poll(async () => (await events(page, 'box-a', 'view') as unknown as { reason: string }[]).map(v => v.reason)).toEqual(['view'])
    expect(near(value<Pose>(await call(page, 'box-a', 'getCamera')).polar, 0, 0.01)).toBe(true)
    // The colouring, chosen in its menu.
    await strip.getByRole('button', { name: 'Colouring' }).click()
    await box(page, 'box-a').getByRole('menuitemradio', { name: 'By height' }).click()
    await expect(box(page, 'box-a').getByRole('menu')).toHaveCount(0)
    await expect.poll(async () => (await events(page, 'box-a', 'options')).at(-1)).toEqual({ changed: { shading: 'height' } })
    await strip.getByRole('button', { name: 'Orthographic projection' }).click()
    await expect.poll(async () => value<Pose>(await call(page, 'box-a', 'getCamera')).projection).toBe('orthographic')
    // Switched to the 3D view alone and back, the model staying where it is.
    await call(page, 'box-a', 'setChrome', 'none')
    await expect(strip).toHaveCount(0)
    await call(page, 'box-a', 'setChrome', 'compact')
    await expect(strip).toBeVisible()
  })

  test('compactControls and toolbarPlacement: the host\'s controls, in its order, at the bottom', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a', { chrome: 'compact', compactControls: ['shading', 'viewPlan', 'entrances', 'projection'], toolbarPlacement: 'bottom' })
    await showModel(page, 'box-a', SIMPLE)
    const strip = box(page, 'box-a').getByRole('toolbar', { name: 'View controls' })
    // The entrances are left out: the model has none the file flags.
    expect(await strip.getByRole('button').evaluateAll(b => b.map(x => x.getAttribute('aria-label')))).toEqual(['Colouring', 'Plan', 'Orthographic projection'])
    const area = (await box(page, 'box-a').boundingBox())!
    const bar = (await strip.boundingBox())!
    expect(area.y + area.height - (bar.y + bar.height)).toBeLessThan(16)
  })

  test('in a narrow viewer the views, then the layers, fold into menus, and the strip stays inside the viewer', async ({ page }) => {
    await openControllerPage(page)
    await page.evaluate(() => { document.getElementById('box-a')!.style.width = '440px'; document.getElementById('box-a')!.style.height = '640px' })
    await mountViewer(page, 'box-a', { chrome: 'compact' })
    await showModel(page, 'box-a', SIMPLE)
    // A little wider than a phone, for a mouse, the views go into a menu and the layers stay single buttons.
    expect(await box(page, 'box-a').getByRole('toolbar').getByRole('button').evaluateAll(b => b.map(x => x.getAttribute('aria-label')))).toEqual([
      'Stations', 'Station names', 'Splays', 'Passage walls from the survey', 'Drawn walls', 'Views', 'Orthographic projection', 'Colouring',
      'About this viewer', 'Fullscreen', 'Slim toolbar',
    ])
    await page.evaluate(() => { document.getElementById('box-b')!.style.width = '300px'; document.getElementById('box-b')!.style.height = '640px' })
    await mountViewer(page, 'box-b', { chrome: 'compact' })
    await showModel(page, 'box-b', SIMPLE)
    const strip = box(page, 'box-b').getByRole('toolbar', { name: 'View controls' })
    expect(await strip.getByRole('button').evaluateAll(b => b.map(x => x.getAttribute('aria-label')))).toEqual(['Layers', 'Views', 'Orthographic projection', 'Colouring', 'About this viewer', 'Fullscreen', 'Slim toolbar'])
    const area = (await box(page, 'box-b').boundingBox())!
    const bar = (await strip.boundingBox())!
    expect(bar.x).toBeGreaterThanOrEqual(area.x)
    expect(bar.x + bar.width).toBeLessThanOrEqual(area.x + area.width)
    await strip.getByRole('button', { name: 'Views' }).click()
    const menu = box(page, 'box-b').getByRole('menu', { name: 'Views' })
    await expect(menu.getByRole('menuitem')).toHaveCount(5)
    await menu.getByRole('menuitem', { name: 'Elevation looking east' }).click()
    await expect(menu).toHaveCount(0)
    await expect.poll(async () => near(value<Pose>(await call(page, 'box-b', 'getCamera')).azimuth, -Math.PI / 2, 0.01)).toBe(true)
    await strip.getByRole('button', { name: 'Layers' }).click()
    await box(page, 'box-b').getByRole('menuitemcheckbox', { name: 'Stations' }).click()
    await expect(box(page, 'box-b').getByRole('menuitemcheckbox', { name: 'Stations' })).toHaveAttribute('aria-checked', 'false')
    await page.keyboard.press('Escape')
    await expect(box(page, 'box-b').getByRole('menu')).toHaveCount(0)
  })

  test('stationPopup: the station card opens with compact by default, and not when the host says no', async ({ page }) => {
    await openControllerPage(page)
    for (const [id, options, card] of [['box-a', { chrome: 'compact' }, 1], ['box-b', { chrome: 'compact', stationPopup: false }, 0]] as const) {
      await mountViewer(page, id, options)
      await showModel(page, id, SIMPLE)
      await later(page, id, 'setView', 'plan', { animate: false })
      await waitForStillBox(page, id)
      const stations = value<Station[]>(await call(page, id, 'getStations'))
      await later(page, id, 'focusStation', stations[2].ref, { mark: false, animate: false })
      await waitForStillBox(page, id)
      const area = (await canvas(page, id).boundingBox())!
      await page.mouse.click(area.x + area.width / 2, area.y + area.height / 2)
      await expect.poll(() => events(page, id, 'station').then(list => list.length)).toBe(1)
      await expect(box(page, id).locator('.station-detail-card')).toHaveCount(card)
    }
  })
})

test.describe('the full viewer in a window of the host\'s', () => {
  const OPEN_FULL = 'Open the full viewer'
  const labels = (page: Page, id: string) => box(page, id).getByRole('toolbar').getByRole('button').evaluateAll(b => b.map(x => x.getAttribute('aria-label')))

  test('fullInterface host: the compact strip offers it after fullscreen; off by default, never in the full interface, and where a host\'s list puts it', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a', { chrome: 'compact', fullInterface: 'host' })
    await mountViewer(page, 'box-b', { chrome: 'compact' })
    await showModel(page, 'box-a', SIMPLE)
    await showModel(page, 'box-b', SIMPLE)
    expect((await labels(page, 'box-a')).slice(-3)).toEqual(['Fullscreen', OPEN_FULL, 'Slim toolbar'])
    await expect(box(page, 'box-b').getByRole('toolbar')).toBeVisible()
    await expect(box(page, 'box-b').getByRole('button', { name: OPEN_FULL })).toHaveCount(0)
    expect(value<{ capabilities: string[] }>(await call(page, 'box-a', 'getCapabilities')).capabilities).toContain('fullInterface')
    // The full interface is what the control opens: it never offers it itself, nor does the 3D view alone.
    await call(page, 'box-a', 'setChrome', 'full')
    await expect(box(page, 'box-a').locator('.topbar')).toBeVisible()
    await expect(box(page, 'box-a').getByRole('button', { name: OPEN_FULL })).toHaveCount(0)
    await call(page, 'box-a', 'setChrome', 'none')
    await expect(box(page, 'box-a').getByRole('button', { name: OPEN_FULL })).toHaveCount(0)
    await call(page, 'box-a', 'setChrome', 'compact')
    await expect(box(page, 'box-a').getByRole('button', { name: OPEN_FULL })).toBeVisible()
    await destroyViewer(page, 'box-b')
    await mountViewer(page, 'box-b', { chrome: 'compact', fullInterface: 'host', compactControls: ['fullInterface', 'viewPlan'] })
    await showModel(page, 'box-b', SIMPLE)
    expect(await labels(page, 'box-b')).toEqual([OPEN_FULL, 'Plan'])
    // Named in a list under 'off', there is still nothing to offer.
    await destroyViewer(page, 'box-b')
    await mountViewer(page, 'box-b', { chrome: 'compact', compactControls: ['fullInterface', 'viewPlan'] })
    await showModel(page, 'box-b', SIMPLE)
    expect(await labels(page, 'box-b')).toEqual(['Plan'])
    expect(await mountViewer(page, 'box-auto', { chrome: 'compact', fullInterface: 'self' })).toMatchObject({ code: 'invalid_argument' })
  })

  test('a press raises one fullInterface event with the camera, the mark and the options, and no view', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a', { chrome: 'compact', fullInterface: 'host' })
    await showModel(page, 'box-a', NESTED)
    const stations = value<Station[]>(await call(page, 'box-a', 'getStations'))
    await call(page, 'box-a', 'setOptions', { splays: true, stationLabels: true, shading: 'depth' })
    expect(value(await call(page, 'box-a', 'markStation', stations[7].ref))).toBe(true)
    await later(page, 'box-a', 'setView', 'north', { animate: false })
    await waitForStillBox(page, 'box-a')
    const kindsBefore = (await eventKinds(page, 'box-a')).length
    await box(page, 'box-a').getByRole('button', { name: OPEN_FULL }).click()
    await expect.poll(() => events(page, 'box-a', 'fullInterface').then(list => list.length)).toBe(1)
    // Long enough for a view event to have come, had the press moved anything.
    await page.waitForTimeout(1500)
    expect((await eventKinds(page, 'box-a')).slice(kindsBefore)).toEqual(['fullInterface'])
    const [sent] = await events(page, 'box-a', 'fullInterface')
    expect(sent.camera).toEqual(value(await call(page, 'box-a', 'getCamera')))
    expect(sent.mark).toBe(stations[7].ref)
    expect(sent.options).toEqual(value(await call(page, 'box-a', 'getOptions')))
    expect(sent.options).toMatchObject({ splays: true, stationLabels: true, shading: 'depth' })
    expect(sent.shading).toBe('depth')
    // Plain data: what a host passes to another window as it is.
    expect(JSON.parse(JSON.stringify(sent))).toEqual(sent)
  })

  for (const projection of ['perspective', 'orthographic'] as const) {
    test(`a full mount given what the event carried lands at the same view (${projection}) and stays there`, async ({ page }, testInfo) => {
      await openControllerPage(page)
      // Both viewers the same size, so that their pictures can be laid side by side.
      await page.evaluate(() => { const b = document.getElementById('box-b')!; b.style.width = '900px'; b.style.height = '560px' })
      await mountViewer(page, 'box-a', { chrome: 'compact', fullInterface: 'host' })
      await showModel(page, 'box-a', NESTED)
      const stations = value<Station[]>(await call(page, 'box-a', 'getStations'))
      const station = stations[12]
      await call(page, 'box-a', 'setOptions', { splays: true, shading: 'height', projection })
      await call(page, 'box-a', 'markStation', station.ref)
      await waitForStillBox(page, 'box-a')
      expect(value(await call(page, 'box-a', 'setCamera', { azimuth: 2.1, polar: 0.75, zoom: 2.5, target: { x: station.x, y: station.y, z: station.z } }))).toBe(true)
      await waitForStillBox(page, 'box-a')
      await box(page, 'box-a').getByRole('button', { name: OPEN_FULL }).click()
      await expect.poll(() => events(page, 'box-a', 'fullInterface').then(list => list.length)).toBe(1)
      const [sent] = await events(page, 'box-a', 'fullInterface')
      await box(page, 'box-a').screenshot({ path: testInfo.outputPath(`compact-${projection}.png`) })

      // What a host does in its new window: the full interface, the same bytes, then the reader's place.
      await mountViewer(page, 'box-b', { chrome: 'full' })
      const resumed = await page.evaluate(async ({ address, sent }) => {
        const lv = (window as unknown as { __lv: { controller(id: string): any; bytes(a: string): Promise<ArrayBuffer> } }).__lv
        const viewer = lv.controller('box-b')
        viewer.on('loaded', () => {
          viewer.setOptions(sent.options)
          if (sent.mark) viewer.markStation(sent.mark)
        })
        await viewer.open({ name: address.split('/').pop(), bytes: await lv.bytes(address) })
        await viewer.whenDrawn()
        return viewer.setCamera(sent.camera)
      }, { address: NESTED, sent })
      expect(resumed).toBe(true)
      await waitForStillBox(page, 'box-b', 2500)
      // Given time for anything the full interface does after its first frame.
      await page.waitForTimeout(3000)
      const pose = value<Pose>(await call(page, 'box-b', 'getCamera'))
      const want = sent.camera!
      expect(pose.projection).toBe(projection)
      expect(near(pose.azimuth, want.azimuth, 1e-3), `azimuth ${pose.azimuth} for ${want.azimuth}`).toBe(true)
      expect(near(pose.polar, want.polar, 1e-3), `polar ${pose.polar} for ${want.polar}`).toBe(true)
      expect(near(pose.zoom / want.zoom, 1, 0.01), `zoom ${pose.zoom} for ${want.zoom}`).toBe(true)
      for (const axis of ['x', 'y', 'z'] as const) expect(near(pose.target[axis], want.target[axis], 0.01), `target.${axis}`).toBe(true)
      const options = value<Record<string, unknown>>(await call(page, 'box-b', 'getOptions'))
      for (const key of ['splays', 'shading', 'projection', 'stations', 'stationLabels']) expect(options[key], key).toEqual(sent.options[key])
      await box(page, 'box-b').screenshot({ path: testInfo.outputPath(`full-${projection}.png`) })
      // The reader's place holds while the window is resized, as a new window settles.
      await page.evaluate(() => { const b = document.getElementById('box-b')!; b.style.width = '860px'; b.style.height = '540px' })
      await waitForStillBox(page, 'box-b', 2500)
      const after = value<Pose>(await call(page, 'box-b', 'getCamera'))
      expect(near(after.azimuth, want.azimuth, 1e-3) && near(after.polar, want.polar, 1e-3), 'the turn kept after a resize').toBe(true)
      for (const axis of ['x', 'y', 'z'] as const) expect(near(after.target[axis], want.target[axis], 0.01), `target.${axis} kept after a resize`).toBe(true)
    })
  }

  test('in a narrow viewer the control stays in view at the strip\'s end, and works', async ({ page }) => {
    await openControllerPage(page)
    await page.evaluate(() => { const b = document.getElementById('box-b')!; b.style.width = '200px'; b.style.height = '420px' })
    await mountViewer(page, 'box-b', { chrome: 'compact', fullInterface: 'host' })
    await showModel(page, 'box-b', SIMPLE)
    // Too narrow even for both menus: the About control gives way, the whole interface still says it, and
    // the projection, which the slim toolbar still offers.
    expect(await labels(page, 'box-b')).toEqual(['Layers', 'Views', 'Colouring', 'Fullscreen', OPEN_FULL, 'Slim toolbar'])
    // Seen without scrolling: inside the strip's visible part, and the strip inside the viewer.
    const seen = await box(page, 'box-b').getByRole('button', { name: OPEN_FULL }).evaluate(button => {
      const strip = button.closest('[role="toolbar"]')!.getBoundingClientRect()
      const own = button.getBoundingClientRect()
      return own.left >= strip.left - 0.5 && own.right <= strip.right + 0.5
    })
    expect(seen).toBe(true)
    const area = (await box(page, 'box-b').boundingBox())!
    const bar = (await box(page, 'box-b').getByRole('toolbar').boundingBox())!
    expect(bar.x).toBeGreaterThanOrEqual(area.x)
    expect(bar.x + bar.width).toBeLessThanOrEqual(area.x + area.width)
    await box(page, 'box-b').getByRole('button', { name: OPEN_FULL }).click()
    await expect.poll(() => events(page, 'box-b', 'fullInterface').then(list => list.length)).toBe(1)
  })

  test('the control is named in the reader\'s language', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a', { chrome: 'compact', fullInterface: 'host', language: 'ro' })
    await showModel(page, 'box-a', SIMPLE)
    await expect(box(page, 'box-a').getByRole('button', { name: 'Deschide vizualizatorul complet' })).toBeVisible()
    await call(page, 'box-a', 'setLanguage', 'en')
    await expect(box(page, 'box-a').getByRole('button', { name: OPEN_FULL })).toBeVisible()
  })
})

test.describe('the full interface in a host', () => {
  test('the surface image window lies above the measurement panel, and its buttons can be pressed', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a', { chrome: 'full' })
    await showModel(page, 'box-a', SURFACE)
    const viewer = box(page, 'box-a')
    const tools = viewer.getByRole('group', { name: 'Quick tools' })
    await tools.getByRole('button', { name: /^Measurement/ }).click()
    await expect(viewer.locator('.measurement-panel')).toBeVisible()
    await tools.getByRole('button', { name: 'Add image to surface' }).click()
    const menu = viewer.locator('dialog.viewer-surface-menu[open]')
    await expect(menu).toBeVisible()
    const reachable = await menu.locator('button').evaluateAll(buttons => buttons.map(b => {
      const r = b.getBoundingClientRect()
      const hit = (b.getRootNode() as ShadowRoot).elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      return hit === b || b.contains(hit)
    }))
    expect(reachable.length).toBeGreaterThan(1)
    expect(reachable.every(Boolean)).toBe(true)
    await menu.getByRole('button', { name: 'Close' }).click()
    await expect(menu).toHaveCount(0)
  })
})

test.describe('theme colours', () => {
  test('a colour is a plain one: a form that would fetch, or that needs an element to mean anything, is refused, and a themed viewer fetches nothing off the page', async ({ page, baseURL }) => {
    const origin = new URL(baseURL!).origin
    const offPage: string[] = []
    await page.context().route(url => !/^(data|blob|about):/.test(url.href) && url.origin !== origin, route => {
      offPage.push(route.request().url())
      return route.abort('blockedbyclient')
    })
    await openControllerPage(page)
    const refused = (options: Record<string, unknown>) => mountViewer(page, 'box-a', options).then(failure => failure?.code ?? 'mounted')
    const theme = (colors: Record<string, string>) => ({ chrome: 'full', theme: { base: 'dark', colors } })
    expect(await refused(theme({ background: 'var(--zz, url(https://lochviewer-test.invalid/mount-background.png))' }))).toBe('invalid_argument')
    expect(await refused(theme({ legs: 'var(--zz, url(https://lochviewer-test.invalid/legs.png))' }))).toBe('invalid_argument')
    for (const colour of ['currentColor', 'color-mix(in srgb, red, blue)', 'oklch(0.7 0.1 200)', 'transparent']) {
      expect(await refused(theme({ stations: colour })), colour).toBe('invalid_argument')
    }
    // Every plain form, each passed on as the colour it names.
    expect(await mountViewer(page, 'box-a', theme({
      background: 'rgb(10 20 30)', legs: 'tomato', splays: '#0F0', stations: 'hsl(200, 80%, 50%)', stationLabels: '#ABCDEF', scraps: 'rgba(1,2,3,0.5)', box: '#123',
    }))).toBeNull()
    await showModel(page, 'box-a', SIMPLE)
    expect(failure(await call(page, 'box-a', 'setTheme', { base: 'light', colors: { background: 'var(--zz, url(https://lochviewer-test.invalid/set.png))' } })).code).toBe('invalid_argument')
    await waitForStillBox(page, 'box-a')
    const drawn = await page.evaluate(() => {
      const shadow = document.getElementById('box-a')!.shadowRoot!
      const background = shadow.querySelector('.bg-canvas') as HTMLElement
      const swatches = Array.from(shadow.querySelectorAll<HTMLElement>('.dot')).map(dot => dot.getAttribute('style') ?? '')
      return { colour: background.style.backgroundColor, image: background.style.backgroundImage, swatches }
    })
    expect(drawn.colour).toBe('rgb(10, 20, 30)')
    expect(drawn.image).toBe('')
    expect(drawn.swatches.join(' ')).toContain('background-color: rgb(255, 99, 71)')
    expect(drawn.swatches.some(style => /url\(|var\(/.test(style))).toBe(false)
    await page.waitForTimeout(1000)
    const loaded = await page.evaluate(() => performance.getEntriesByType('resource').map(entry => entry.name))
    expect([...offPage, ...loaded.filter(name => !name.startsWith(origin) && !/^(data|blob):/.test(name))]).toEqual([])
  })

  test('a theme changes colours only: entrances turned off stay off through the mount, an open and setTheme, and no options event is raised', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a', { view: { entrances: false }, theme: 'light' })
    await whenReady(page, 'box-a')
    await page.waitForTimeout(300)
    expect(value<{ entrances: boolean }>(await call(page, 'box-a', 'getOptions')).entrances).toBe(false)
    await showModel(page, 'box-a', NESTED)
    expect(value<{ entrances: boolean }>(await call(page, 'box-a', 'getOptions')).entrances).toBe(false)
    await call(page, 'box-a', 'setTheme', 'dark')
    await call(page, 'box-a', 'setTheme', { base: 'light', colors: { legs: '#ff0000' } })
    await page.waitForTimeout(500)
    expect(value<{ entrances: boolean }>(await call(page, 'box-a', 'getOptions')).entrances).toBe(false)
    expect(await events(page, 'box-a', 'options')).toEqual([])
  })
})

test.describe('the model in a listener of loaded', () => {
  test('is already there: a focus, a mark, its first frame and its sections can be asked for from inside the listener', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a')
    await whenReady(page, 'box-a')
    const inside = await page.evaluate(async address => {
      const lv = (window as unknown as { __lv: { bytes(a: string): Promise<ArrayBuffer>; controller(id: string): Record<string, (...a: unknown[]) => unknown> } }).__lv
      const c = lv.controller('box-a')
      const out: Record<string, unknown> = {}
      const settled: Promise<unknown>[] = []
      const answer = (p: unknown) => (p as Promise<unknown>).then(() => 'resolved', (e: { code: string }) => e.code)
      ;(c.on as (type: string, listener: () => void) => void)('loaded', () => {
        const first = (c.getStations() as { ref: string }[])[0]
        out.mark = c.markStation(first.ref)
        const tree = c.getSurveyTree() as { children: { ref: string }[] }
        out.hide = c.setSectionVisible(tree.children[0].ref, false)
        settled.push(answer(c.whenDrawn()).then(v => { out.drawn = v }))
        settled.push(answer(c.focusStation(first.ref, { animate: false })).then(v => { out.focus = v }))
      })
      await c.open({ name: 'zadiel.lox', bytes: await lv.bytes(address) })
      await Promise.all(settled)
      out.hiddenAfter = (c.getHiddenSections() as string[][]).length
      return out
    }, NESTED)
    expect(inside).toEqual({ mark: true, hide: true, drawn: 'resolved', focus: 'resolved', hiddenAfter: 1 })
  })
})

test.describe('the camera, further', () => {
  test('a pose set with a projection is the pose the new camera has: getCamera then setCamera is a round trip across the switch', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a')
    await showModel(page, 'box-a', SURVEX)
    await later(page, 'box-a', 'whenDrawn')
    const same = (a: Pose, b: Pose) => near(a.azimuth, b.azimuth, 1e-3) && near(a.polar, b.polar, 1e-3) && near(a.zoom / b.zoom, 1, 1e-3)
      && (['x', 'y', 'z'] as const).every(axis => near(a.target[axis], b.target[axis], 0.01))
    const start = value<Pose>(await call(page, 'box-a', 'getCamera'))
    const wanted = { azimuth: 1, polar: 0.5, zoom: start.zoom * 2, target: start.target, projection: 'orthographic' }
    expect(value(await call(page, 'box-a', 'setCamera', wanted))).toBe(true)
    await expect.poll(async () => value<Pose>(await call(page, 'box-a', 'getCamera')).projection).toBe('orthographic')
    await page.waitForTimeout(500)
    const ortho = value<Pose>(await call(page, 'box-a', 'getCamera'))
    expect(same(ortho, wanted as Pose), JSON.stringify(ortho)).toBe(true)
    // Back to perspective with the pose it was read as.
    expect(value(await call(page, 'box-a', 'setCamera', { ...ortho, projection: 'perspective' }))).toBe(true)
    await expect.poll(async () => value<Pose>(await call(page, 'box-a', 'getCamera')).projection).toBe('perspective')
    await page.waitForTimeout(500)
    const back = value<Pose>(await call(page, 'box-a', 'getCamera'))
    expect(same(back, ortho), JSON.stringify(back)).toBe(true)
    expect(await events(page, 'box-a', 'view')).toEqual([])
  })

  test('a drag held still in the middle is not its end: its end is told once, after the release, at the pose the camera stops at', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a')
    await showModel(page, 'box-a', SIMPLE)
    await later(page, 'box-a', 'whenDrawn')
    await waitForStillBox(page, 'box-a')
    const area = (await canvas(page, 'box-a').boundingBox())!
    const x = area.x + area.width / 2, y = area.y + area.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 40, y + 10, { steps: 4 })
    // Held still until the camera's slowing down has ended, and a moment longer.
    let before = JSON.stringify(value<Pose>(await call(page, 'box-a', 'getCamera')))
    for (let still = 0; still < 2;) {
      await page.waitForTimeout(400)
      const now = JSON.stringify(value<Pose>(await call(page, 'box-a', 'getCamera')))
      still = now === before ? still + 1 : 0
      before = now
    }
    await page.waitForTimeout(600)
    expect(await events(page, 'box-a', 'view')).toEqual([])
    await page.mouse.move(x + 140, y + 50, { steps: 6 })
    await page.mouse.up()
    await expect.poll(async () => (await events(page, 'box-a', 'view')).length, { timeout: 60_000 }).toBeGreaterThan(0)
    await waitForStillBox(page, 'box-a')
    await page.waitForTimeout(500)
    const views = await events(page, 'box-a', 'view') as unknown as { pose: Pose; reason: string }[]
    const now = value<Pose>(await call(page, 'box-a', 'getCamera'))
    const last = views.at(-1)!
    expect(last.reason).toBe('user')
    expect(near(last.pose.azimuth, now.azimuth, 1e-3) && near(last.pose.polar, now.polar, 1e-3) && near(last.pose.zoom / now.zoom, 1, 1e-3), JSON.stringify({ last: last.pose, now })).toBe(true)
  })

  test('on a slow device, a view preset of the full interface is told at the pose it ends at', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a', { chrome: 'full' })
    await showModel(page, 'box-a', SIMPLE)
    await later(page, 'box-a', 'whenDrawn')
    await waitForStillBox(page, 'box-a')
    // Frames a third of a second apart: longer than any pause the end of a move could be told by.
    await page.evaluate(() => {
      const frame = window.requestAnimationFrame.bind(window)
      window.requestAnimationFrame = callback => window.setTimeout(() => frame(callback), 300)
    })
    await box(page, 'box-a').getByRole('group', { name: 'Quick tools' }).getByRole('button', { name: /^Plan view/ }).click()
    await expect.poll(async () => (await events(page, 'box-a', 'view')).length, { timeout: 60_000 }).toBeGreaterThan(0)
    await page.waitForTimeout(3000)
    const views = await events(page, 'box-a', 'view') as unknown as { pose: Pose; reason: string }[]
    const now = value<Pose>(await call(page, 'box-a', 'getCamera'))
    expect(views.map(v => v.reason)).toEqual(['view'])
    expect(near(views[0].pose.polar, now.polar, 1e-3) && near(views[0].pose.zoom / now.zoom, 1, 1e-3), JSON.stringify({ told: views[0].pose, now })).toBe(true)
    expect(near(now.polar, 0, 0.01)).toBe(true)
  })
})

test.describe('what a load and the reader\'s own controls change', () => {
  test('a point cloud turns stations off and says so after loaded; the next survey model has them back, and says so too', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a')
    await showModel(page, 'box-a', '/vetrna_dira.ply')
    await expect.poll(() => events(page, 'box-a', 'options'), { timeout: 30_000 }).toEqual([expect.objectContaining({ changed: expect.objectContaining({ stations: false }) })])
    const kinds = (await eventKinds(page, 'box-a')).filter(k => k === 'loaded' || k === 'options')
    expect(kinds).toEqual(['loaded', 'options'])
    expect(value<{ stations: boolean }>(await call(page, 'box-a', 'getOptions')).stations).toBe(false)
    await showModel(page, 'box-a', SIMPLE)
    await expect.poll(async () => (await events(page, 'box-a', 'options')).length, { timeout: 30_000 }).toBe(2)
    expect((await events(page, 'box-a', 'options'))[1]).toEqual({ changed: expect.objectContaining({ stations: true }) })
    expect(value<{ stations: boolean }>(await call(page, 'box-a', 'getOptions')).stations).toBe(true)
  })

  test('the reader\'s own Close model is the same close as the host\'s: closed is told, and no first frame is waited for', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a', { chrome: 'full', fileControls: true })
    await showModel(page, 'box-a', SIMPLE)
    await later(page, 'box-a', 'whenDrawn')
    const viewer = box(page, 'box-a')
    await viewer.getByRole('navigation', { name: 'Control categories' }).getByRole('button', { name: 'Files & projects' }).click()
    await viewer.getByRole('button', { name: 'Close model' }).click()
    await expect.poll(() => events(page, 'box-a', 'closed')).toEqual([{}])
    expect(failure(await later(page, 'box-a', 'whenDrawn')).code).toBe('no_model')
    expect(value(await call(page, 'box-a', 'getStations'))).toEqual([])
  })

  test('under fullscreen off, the full interface offers no fullscreen control; under self, it does', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a', { chrome: 'full', fullscreen: 'off' })
    await mountViewer(page, 'box-b', { chrome: 'full' })
    await showModel(page, 'box-a', SIMPLE)
    await showModel(page, 'box-b', SIMPLE)
    await expect(box(page, 'box-b').getByRole('group', { name: 'Quick tools' }).getByRole('button', { name: 'Fullscreen' })).toHaveCount(1)
    await expect(box(page, 'box-a').getByRole('group', { name: 'Quick tools' })).toBeVisible()
    await expect(box(page, 'box-a').getByRole('button', { name: 'Fullscreen' })).toHaveCount(0)
  })
})

test.describe('fullscreen under host, answered by the host', () => {
  test('the state is the screen\'s: two calls in a row ask once, a call for the state the screen is in asks nothing, and an element of the host\'s around the viewer counts', async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', 'The headless WebKit here grants no fullscreen.')
    await openControllerPage(page)
    await mountViewer(page, 'box-a', { chrome: 'compact', fullscreen: 'host' })
    await showModel(page, 'box-a', SIMPLE)
    // The host answers a request by putting its own stage, which holds the viewer, in the whole screen.
    await page.evaluate(() => {
      const c = (window as unknown as { __lv: { controller(id: string): { on(t: string, l: (e: { on: boolean; requested?: boolean }) => void): void; setFullscreen(on: boolean): Promise<boolean> } } }).__lv.controller('box-a')
      c.on('fullscreen', event => {
        if (!event.requested) return
        if (event.on) void document.getElementById('host-stage')!.requestFullscreen()
        else void document.exitFullscreen()
      })
      document.getElementById('host-title')!.addEventListener('click', () => { void c.setFullscreen(true); void c.setFullscreen(true) }, { once: true })
    })
    await page.locator('#host-title').click()
    await expect.poll(() => events(page, 'box-a', 'fullscreen')).toEqual([{ on: true, requested: true }, { on: true }])
    expect(await page.evaluate(() => document.fullscreenElement?.id)).toBe('host-stage')
    await expect(box(page, 'box-a').getByRole('button', { name: 'Fullscreen' })).toHaveAttribute('aria-pressed', 'true')
    expect(await later(page, 'box-a', 'setFullscreen', true)).toEqual({ failed: false, value: false })
    expect(await events(page, 'box-a', 'fullscreen')).toHaveLength(2)
    expect(await later(page, 'box-a', 'setFullscreen', false)).toEqual({ failed: false, value: false })
    await expect.poll(() => events(page, 'box-a', 'fullscreen')).toEqual([{ on: true, requested: true }, { on: true }, { on: false, requested: true }, { on: false }])
  })
})

test.describe('the station event with the station squares hidden', () => {
  // A host turns the station squares off to show the legs alone. A click on a station still means
  // that station, as in CaveView.js, whose stations layer only draws: the squares are not what is
  // picked. What else a click means stays as it was.
  const clearOf = (points: { x: number; y: number }[], x: number, y: number, by: number) =>
    points.every(q => Math.hypot(q.x - x, q.y - y) > by)

  test('a click on a focused station reports it and moves nothing; a click beside every station reports none', async ({ page }) => {
    await openControllerPage(page)
    expect(await mountViewer(page, 'box-a', { chrome: 'none' })).toBeNull()
    await showModel(page, 'box-a', SIMPLE)
    await later(page, 'box-a', 'whenDrawn')
    const stations = value<Station[]>(await call(page, 'box-a', 'getStations'))
    const target = stations[Math.floor(stations.length / 2)]
    expect(await later(page, 'box-a', 'focusStation', target.ref, { closeUp: true, animate: false })).toMatchObject({ failed: false })
    expect(await call(page, 'box-a', 'setOptions', { stations: false })).toMatchObject({ failed: false })
    expect(value<{ stations: boolean }>(await call(page, 'box-a', 'getOptions')).stations).toBe(false)
    await page.waitForTimeout(1500)
    const viewsBefore = (await events(page, 'box-a', 'view')).length
    // After the focus the station is in the middle of the mount element, under the mark.
    const area = (await box(page, 'box-a').boundingBox())!
    const middle = { x: area.x + area.width / 2, y: area.y + area.height / 2 }
    await page.mouse.click(middle.x, middle.y)
    await expect.poll(() => events(page, 'box-a', 'station').then(list => list.length), { timeout: 15_000 }).toBe(1)
    expect((await events(page, 'box-a', 'station'))[0]).toMatchObject({ ref: target.ref, pointer: 'mouse' })
    // The viewer decides that a press moved nothing only once the camera has been still for a few
    // frames; a second press before then is taken for the reader's move. A reader's next click
    // comes later than that, and so does this one.
    await page.waitForTimeout(1500)
    // Somewhere well clear of every named point of the model: no station there to report.
    const points = (await namedPointsOnScreen(page))!
    expect(points.length).toBeGreaterThan(1)
    const beside = ([[60, 0], [0, 60], [-60, 0], [0, -60], [90, 90], [-90, -90], [90, -90], [-90, 90]] as const)
      .map(([dx, dy]) => ({ x: middle.x + dx, y: middle.y + dy }))
      .find(spot => clearOf(points, spot.x, spot.y, 30))
    expect(beside, 'a place clear of every station').toBeDefined()
    await page.mouse.click(beside!.x, beside!.y)
    // Long enough for a station, or a move's end, to have been told had there been one.
    await page.waitForTimeout(1500)
    expect(await events(page, 'box-a', 'station')).toHaveLength(1)
    expect((await events(page, 'box-a', 'view')).slice(viewsBefore).map(view => view.reason)).toEqual([])
    // The squares stay off: the click changed no option.
    expect(value<{ stations: boolean }>(await call(page, 'box-a', 'getOptions')).stations).toBe(false)
  })

  test('a named point the reader does not list reports nothing, with the splays drawn or not; a listed one beside it does', async ({ page }) => {
    await openControllerPage(page)
    expect(await mountViewer(page, 'box-a', { chrome: 'none' })).toBeNull()
    await showModel(page, 'box-a', SIMPLE)
    await later(page, 'box-a', 'whenDrawn')
    expect(await call(page, 'box-a', 'setOptions', { stations: false, splays: false })).toMatchObject({ failed: false })
    // The sample's one point only on the surface: a name in the file, and no station of CaveView's
    // list. The first named view that shows it clear of the others is the one clicked in.
    let points: Awaited<ReturnType<typeof namedPointsOnScreen>> = null
    let point: NonNullable<typeof points>[number] | undefined
    for (const view of ['plan', 'north', 'east', 'iso']) {
      expect(await later(page, 'box-a', 'setView', view, { animate: false })).toMatchObject({ failed: false })
      await waitForCameraRest(page)
      points = (await namedPointsOnScreen(page))!
      const unlisted = points.filter(p => !p.listed)
      expect(unlisted).toHaveLength(1)
      const candidate = unlisted[0]
      if (candidate.onCanvas && clearOf(points.filter(q => q !== candidate), candidate.x, candidate.y, 12)) { point = candidate; break }
    }
    expect(point, 'a view with the point on the drawing surface, clear of the others').toBeDefined()
    if (!points || !point) return
    await page.mouse.click(point.x, point.y)
    await page.waitForTimeout(1500)
    expect(await events(page, 'box-a', 'station')).toEqual([])
    const viewsAfterClick = (await events(page, 'box-a', 'view')).length
    // Drawn with the splays, it is picked as a splay end is, and still not reported as a station.
    expect(await call(page, 'box-a', 'setOptions', { splays: true })).toMatchObject({ failed: false })
    await page.waitForTimeout(1000)
    await page.mouse.click(point.x, point.y)
    await page.waitForTimeout(1500)
    expect(await events(page, 'box-a', 'station')).toEqual([])
    // The check is not blind: a listed station, clicked the same way with the squares still off, is reported.
    const all = points
    const other = all.find(p => p.listed && p.onCanvas && clearOf(all.filter(q => q !== p), p.x, p.y, 12))
    expect(other, 'a listed station clear of the others').toBeDefined()
    await page.mouse.click(other!.x, other!.y)
    await expect.poll(() => events(page, 'box-a', 'station').then(list => list.length), { timeout: 15_000 }).toBe(1)
    const [pick] = await events(page, 'box-a', 'station')
    expect(pick.qualifiedName ?? pick.name).toBe(other!.name)
    // None of the clicks moved the model.
    expect((await events(page, 'box-a', 'view')).length).toBe(viewsAfterClick)
  })
})

test.describe('the full interface\'s controls a host leaves out', () => {
  // A host on a page that hands a download or a file chooser to no one (a phone's web view) leaves
  // out the controls that need one, and a host that sets the language leaves out the buttons that
  // change it. Each group is found wherever the full interface shows it: the quick tools, their
  // menu, and the side panel's sections.
  const EVERYTHING = { export: [true, true, true], surfaceImage: [true, true, true, true], languages: [true, true] }

  async function shown(page: Page, id: string) {
    const viewer = box(page, id)
    const tools = viewer.getByRole('group', { name: 'Quick tools' })
    await expect(tools).toBeVisible()
    const rail = viewer.getByRole('navigation', { name: 'Control categories' })
    // Opens a category of the side panel; what lies in its folded parts is counted too.
    const section = async (name: string) => {
      await rail.getByRole('button', { name }).click()
      const region = viewer.getByRole('region', { name })
      await expect(region).toBeVisible()
      return region
    }
    const has = async (locator: Locator) => (await locator.count()) > 0
    const hidden = { includeHidden: true, exact: true }
    const quick = {
      screenshot: await has(tools.getByRole('button', { name: 'Export PNG screenshot', exact: true })),
      image: await has(tools.getByRole('button', { name: 'Add image to surface', exact: true })),
      imageMenu: await has(tools.getByRole('button', { name: 'Image from file', ...hidden })),
      languages: await has(tools.getByRole('button', { name: 'RO', exact: true })),
    }
    const project = await section('Files & projects')
    const projectShown = {
      screenshot: await has(project.getByRole('button', { name: 'Export PNG screenshot', ...hidden })),
      recording: await has(project.getByRole('button', { name: 'Record Presentation', ...hidden })),
    }
    const surface = await section('Surface & Terrain')
    const surfaceShown = {
      tiff: await has(surface.getByRole('button', { name: 'Select .tif', ...hidden })),
      // The host gives no file controls of the model's own, so every file chooser is the surface's.
      chooser: await has(viewer.locator('input[type="file"]')),
    }
    const system = await section('Settings & help')
    const languages = await has(system.getByRole('group', { name: 'Language', ...hidden }))
    return {
      export: [quick.screenshot, projectShown.screenshot, projectShown.recording],
      surfaceImage: [quick.image, quick.imageMenu, surfaceShown.tiff, surfaceShown.chooser],
      languages: [quick.languages, languages],
    }
  }

  test('each control is there by default, and each group a host sets false is gone from the whole interface', async ({ page }) => {
    test.setTimeout(600_000)
    await openControllerPage(page)
    // One element wide enough for the side panel's rail (a narrower one folds it into a menu).
    const cases: [Record<string, boolean> | undefined, typeof EVERYTHING][] = [
      [undefined, EVERYTHING],
      // Every group named true is the same as saying nothing.
      [{ export: true, surfaceImage: true, languages: true }, EVERYTHING],
      ...(['export', 'surfaceImage', 'languages'] as const).map(group =>
        [{ [group]: false }, { ...EVERYTHING, [group]: EVERYTHING[group].map(() => false) }] as [Record<string, boolean>, typeof EVERYTHING]),
    ]
    for (const [fullControls, expected] of cases) {
      expect(await mountViewer(page, 'box-a', fullControls ? { chrome: 'full', fullControls } : { chrome: 'full' })).toBeNull()
      await showModel(page, 'box-a', SIMPLE)
      expect(await shown(page, 'box-a'), JSON.stringify(fullControls)).toEqual(expected)
      await destroyViewer(page, 'box-a')
    }
  })

  test('the option is taken at every level and holds when the host switches to the full interface later', async ({ page }) => {
    test.setTimeout(300_000)
    await openControllerPage(page)
    expect(await mountViewer(page, 'box-a', { chrome: 'compact', fullControls: { export: false, languages: false } })).toBeNull()
    expect(await mountViewer(page, 'box-b', { chrome: 'none', fullControls: { surfaceImage: false } })).toBeNull()
    await showModel(page, 'box-a', SIMPLE)
    expect(await call(page, 'box-a', 'setChrome', 'full')).toMatchObject({ failed: false })
    expect(await shown(page, 'box-a')).toEqual({ ...EVERYTHING, export: [false, false, false], languages: [false, false] })
  })

  test('a key that is no group, or a value that is not true or false, refuses the mount; a viewer says it takes the option', async ({ page }) => {
    await openControllerPage(page)
    expect(await mountViewer(page, 'box-a', { chrome: 'full' })).toBeNull()
    expect((await whenReady(page, 'box-a')).failed).toBe(false)
    expect(value<{ capabilities: string[] }>(await call(page, 'box-a', 'getCapabilities')).capabilities).toContain('fullControls')
    for (const fullControls of [{ export: 'no' }, { languages: 0 }, { surfaceImage: null }, { recording: false }, true, null, ['export']]) {
      expect(await mountViewer(page, 'box-auto', { chrome: 'full', fullControls }), JSON.stringify(fullControls)).toMatchObject({ code: 'invalid_argument' })
    }
  })
})

test.describe('what the viewer says about itself', () => {
  test('the compact strip\'s About panel: name, version and release, and the build\'s story on a press', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a', { chrome: 'compact' })
    await showModel(page, 'box-a', SIMPLE)
    const build = value<ReadyInfo & { build: { release: string; version: string; commit: string | null; upstream: { commit: string; date: string } } }>(
      await call(page, 'box-a', 'getCapabilities')).build
    const strip = box(page, 'box-a').getByRole('toolbar', { name: 'View controls' })
    const about = strip.getByRole('button', { name: 'About this viewer' })
    await expect(about).toHaveAttribute('aria-expanded', 'false')
    await about.click()
    const panel = box(page, 'box-a').getByRole('dialog', { name: 'About this viewer' })
    await expect(panel).toBeVisible()
    await expect(panel.getByTestId('lv-about-summary')).toHaveText(`LochViewer ${build.version} · release ${build.release.replace(/^.*-/, '')}`)
    await expect(panel.getByTestId('lv-about-details')).toHaveCount(0)
    await panel.getByRole('button', { name: 'Version details' }).click()
    const details = panel.getByTestId('lv-about-details')
    await expect(details).toContainText(build.release)
    await expect(details).toContainText(`commit ${build.upstream.commit} of ${build.upstream.date}`)
    if (build.commit) await expect(details).toContainText(`commit ${build.commit}`)
    // The panel lies inside the viewer, and goes on a press outside it and on Escape.
    const area = (await box(page, 'box-a').boundingBox())!
    const shown = (await panel.boundingBox())!
    expect(shown.x).toBeGreaterThanOrEqual(area.x)
    expect(shown.x + shown.width).toBeLessThanOrEqual(area.x + area.width + 0.5)
    await page.keyboard.press('Escape')
    await expect(panel).toHaveCount(0)
    await about.click()
    await expect(panel).toBeVisible()
    await page.mouse.click(area.x + area.width / 2, area.y + area.height - 40)
    await expect(panel).toHaveCount(0)
    // A host that lists its own controls leaves it out by not naming it.
    expect(await mountViewer(page, 'box-b', { chrome: 'compact', compactControls: ['about', 'projection'] })).toBeNull()
    await showModel(page, 'box-b', SIMPLE)
    expect(await box(page, 'box-b').getByRole('toolbar').getByRole('button').evaluateAll(b => b.map(x => x.getAttribute('aria-label'))))
      .toEqual(['About this viewer', 'Orthographic projection'])
  })

  test('the full interface\'s Settings & help opens the same in a window of its own, in the viewer\'s language', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a', { chrome: 'full' })
    await showModel(page, 'box-a', SIMPLE)
    const viewer = box(page, 'box-a')
    await viewer.getByRole('navigation', { name: 'Control categories' }).getByRole('button', { name: 'Settings & help' }).click()
    await viewer.getByRole('region', { name: 'Settings & help' }).getByRole('button', { name: 'About this viewer' }).click()
    const dialog = viewer.getByRole('dialog', { name: 'About this viewer' })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByTestId('lv-about-summary')).toContainText('LochViewer')
    await dialog.getByRole('button', { name: 'Version details' }).click()
    await expect(dialog.getByTestId('lv-about-details')).toContainText('github.com/dankez/CaveView.js')
    await expect(dialog.getByRole('link')).toHaveCount(0)
    await dialog.getByRole('button', { name: 'Close' }).click()
    await expect(dialog).toHaveCount(0)
    await call(page, 'box-a', 'setLanguage', 'ro')
    await viewer.getByRole('region').getByRole('button', { name: 'Despre acest vizualizator' }).click()
    await expect(viewer.getByRole('dialog', { name: 'Despre acest vizualizator' }).getByTestId('lv-about-summary')).toContainText('versiunea')
  })
})

test.describe('the colouring in the full interface', () => {
  test('offers the same six colourings as the compact strip, and keeps the one chosen there across a switch', async ({ page }) => {
    await openControllerPage(page)
    await mountViewer(page, 'box-a', { chrome: 'compact' })
    await showModel(page, 'box-a', SIMPLE)
    const strip = box(page, 'box-a').getByRole('toolbar', { name: 'View controls' })
    await strip.getByRole('button', { name: 'Colouring' }).click()
    await box(page, 'box-a').getByRole('menuitemradio', { name: 'By leg length' }).click()
    await expect.poll(async () => (await events(page, 'box-a', 'options')).at(-1)).toEqual({ changed: { shading: 'length' } })
    expect(await call(page, 'box-a', 'setChrome', 'full')).toMatchObject({ failed: false })
    const viewer = box(page, 'box-a')
    await viewer.getByRole('navigation', { name: 'Control categories' }).getByRole('button', { name: 'Cave & Model' }).click()
    const choices = viewer.getByRole('radiogroup', { name: 'Colouring' })
    await expect(choices.getByRole('radio')).toHaveText([
      'One colour', 'By height', 'By depth below the surface', 'By survey', 'By leg length', 'By inclination',
    ])
    await expect(choices.getByRole('radio', { name: 'By leg length' })).toHaveAttribute('aria-checked', 'true')
    await choices.getByRole('radio', { name: 'By survey' }).click()
    await expect(choices.getByRole('radio', { name: 'By survey' })).toHaveAttribute('aria-checked', 'true')
    await expect.poll(async () => value<{ shading: string }>(await call(page, 'box-a', 'getOptions')).shading).toBe('survey')
    await expect.poll(async () => (await events(page, 'box-a', 'options')).at(-1)).toEqual({ changed: { shading: 'survey' } })
    // And back: the strip's menu shows the colouring chosen in the full interface.
    expect(await call(page, 'box-a', 'setChrome', 'compact')).toMatchObject({ failed: false })
    await strip.getByRole('button', { name: 'Colouring' }).click()
    await expect(box(page, 'box-a').getByRole('menuitemradio', { name: 'By survey' })).toHaveAttribute('aria-checked', 'true')
  })
})
