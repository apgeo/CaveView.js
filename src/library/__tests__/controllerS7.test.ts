import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HostLink, hostSettings, type HostSettings, type LoadedReport, type ShownModel, type StationReport } from '@shared/host/hostLink'
import { stubInstance } from '@shared/host/__tests__/stubInstance'
import { MoveEnded, type CameraDriver, type ScenePose } from '@shared/components/HostCamera'
import type { ParsedCave, StationLabel, SurveyRecord, ViewerOptions } from '@shared/types'
import { ControllerError } from '../api'
import { createController, STARTING_OPTIONS } from '../controller'

// The calls, events and options of the rest of the first stage, with the application replaced by
// an instance that keeps a model, options and a camera of its own.

const surveys: SurveyRecord[] = [
  { path: [], parent: -1 }, { path: ['a'], parent: 0 }, { path: ['a', 'b'], parent: 1 }, { path: ['a', 'c'], parent: 1 },
  { path: ['e'], parent: 0 },
]
const label = (path: string[], survey: number, x: number): StationLabel => ({ pos: { x, y: 0, z: 0 }, name: path[path.length - 1], altitude: 0, path, survey })
// Survey `a` has a station of its own beside the two surveys inside it; `e` has nothing in it.
const cave = {
  segments: [], stations: [{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 2, y: 0, z: 0 }, { x: 3, y: 0, z: 0 }],
  stationLabels: [label(['a', 'b', '1'], 2, 0), label(['a', 'b', '2'], 2, 1), label(['a', 'c', '1'], 3, 2), label(['a', '0'], 1, 3)],
  surveys, scraps: [], surfaces: [],
  bounds: { min: { x: 0, y: 0, z: 0 }, max: { x: 2, y: 0, z: 0 }, center: { x: 0, y: 0, z: 0 }, size: { x: 2, y: 1, z: 1 } },
  centerOffset: { x: 100, y: 200, z: 300 },
} as unknown as ParsedCave
const report = (format = '.lox'): LoadedReport => ({ name: `m${format}`, format, stations: 4, segments: 0, layers: [], bounds: { min: { x: 0, y: 0, z: 0 }, max: { x: 0, y: 0, z: 0 } } })
const bytes = (name = 'm.lox') => ({ name, bytes: new Uint8Array([1]) })
const code = (promise: Promise<unknown>) => promise.then(() => 'resolved', (error: ControllerError) => error.code)
const flush = () => new Promise<void>(resolve => queueMicrotask(resolve))

function fakeCamera() {
  let pose: ScenePose = { azimuth: 0.5, polar: 1, zoom: 2, target: { x: 0, y: 0, z: 0 }, projection: 'perspective' }
  const moves: { kind: string; args: unknown[]; resolve(): void; reject(e: MoveEnded): void }[] = []
  const projections: (string | undefined)[] = []
  let stops = 0
  const move = (kind: string) => (...args: unknown[]) => new Promise<void>((resolve, reject) => {
    moves.at(-1)?.reject(new MoveEnded('superseded'))
    moves.push({ kind, args, resolve, reject })
  })
  const camera: CameraDriver = {
    getPose: () => pose,
    setPose: (change, projection) => { pose = { ...pose, ...change }; projections.push(projection); return true },
    stop: () => { stops++; moves.at(-1)?.reject(new MoveEnded('superseded')) },
    goToView: move('view'),
    focusPoint: move('focus'),
    frameBox: move('frame'),
  }
  return { camera, moves, pose: () => pose, projections, stops: () => stops }
}

function setUp(settings: Partial<HostSettings> = {}) {
  const link = new HostLink(hostSettings({ chrome: 'none', language: 'en', fileControls: false, preserveDrawingBuffer: false, ...settings }))
  let model: ShownModel | null = null
  let options = { showCenterline: true, showSplay: false, showStations: true, showStationNames: false, showEntrances: true, showScraps: true,
    showBoundingBox: false, showGrid: false, traverseAltitude: false, legShading: 'single', cameraProjection: 'perspective',
    autoRotate: false, autoRotateSpeed: 2 } as ViewerOptions
  const cam = fakeCamera()
  const marks: (number | null)[] = []
  const hides: number[][] = []
  const instance = stubInstance({
    model: () => model,
    options: () => options,
    setOptions: change => { options = { ...options, ...change } },
    camera: () => cam.camera,
    mark: station => { marks.push(station) },
    hide: surveys => { hides.push([...surveys].sort()) },
    fullscreen: on => Promise.resolve(on),
  })
  const controller = createController({ link, element: document.createElement('div'), drawing: true, version: '1', teardown: () => {} })
  const events: { type: string; event: unknown }[] = []
  for (const type of ['progress', 'closed', 'drawn', 'leg', 'entrance', 'view', 'options', 'fullscreen', 'fullInterface', 'compactToolbar', 'error', 'loaded'] as const) {
    controller.on(type, event => events.push({ type, event }))
  }
  /** Opens a model and has the instance show it. */
  const show = async (format = '.lox') => {
    const open = controller.open(bytes(`m${format}`))
    const openId = (await Promise.resolve(), (controller as unknown as { _: never }), events.filter(e => e.type === 'loaded').length + 1)
    model = { openId, name: `m${format}`, format, cave }
    link.reports.loaded?.(openId, report(format))
    await flush()
    await open
    return openId
  }
  return { link, controller, instance, events, show, cam, marks, hides, setOptionsDirect: (change: Partial<ViewerOptions>) => { options = { ...options, ...change }; link.reports.options?.(options) }, setModel: (m: ShownModel | null) => { model = m } }
}

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('options', () => {
  it('answer before the instance runs, and what is set then reaches it when it does', () => {
    const { link, controller, instance } = setUp()
    expect(controller.getOptions()).toEqual(STARTING_OPTIONS)
    expect(controller.setOptions({ splays: true, terrain: true })).toEqual({ ignored: ['terrain'] })
    expect(controller.getOptions().splays).toBe(true)
    link.attach(instance)
    expect(controller.getOptions().splays).toBe(true)
    expect(controller.getOptions().shading).toBe('single')
  })

  it('a host\'s change raises no options event, the reader\'s does, and one made while a model is read does not', async () => {
    const { link, controller, instance, events, setOptionsDirect } = setUp()
    link.attach(instance)
    link.reports.options?.(instance.options())
    controller.setOptions({ stationLabels: true })
    link.reports.options?.(instance.options())
    expect(events.filter(e => e.type === 'options')).toEqual([])
    setOptionsDirect({ showSplay: true, legShading: 'survey' })
    expect(events.filter(e => e.type === 'options').map(e => e.event)).toEqual([{ changed: { splays: true, shading: 'survey' } }])
    vi.runAllTimers()
    void controller.open(bytes())
    setOptionsDirect({ showStations: false })
    expect(events.filter(e => e.type === 'options')).toHaveLength(1)
  })

  it('what an open changed is told once it has ended, after loaded, without the host\'s own changes made meanwhile', async () => {
    const { link, controller, instance, events, setOptionsDirect, setModel } = setUp()
    link.attach(instance)
    link.reports.options?.(instance.options())
    vi.runAllTimers()
    const open = controller.open(bytes('m.lox'))
    setOptionsDirect({ showStations: false, showScraps: false })
    controller.setOptions({ splays: true })
    setOptionsDirect({ showSplay: true })
    expect(events.filter(e => e.type === 'options')).toEqual([])
    setModel({ openId: 1, name: 'm.lox', format: '.lox', cave })
    link.reports.loaded?.(1, report())
    await flush()
    await open
    expect(events.filter(e => e.type === 'loaded' || e.type === 'options').map(e => e.type)).toEqual(['loaded', 'options'])
    expect(events.filter(e => e.type === 'options').map(e => e.event)).toEqual([{ changed: { stations: false, scraps: false } }])
  })

  it('refuse a value of the wrong kind and change nothing', () => {
    const { link, controller, instance } = setUp()
    link.attach(instance)
    expect(() => controller.setOptions({ splays: true, shading: 'rainbow' as never })).toThrowError(expect.objectContaining({ code: 'invalid_argument' }))
    expect(controller.getOptions().splays).toBe(false)
  })
})

describe('the model, its progress, its first frame and its end', () => {
  it('reports the parts of an open under way, and nothing for one that is not', async () => {
    const { link, controller, instance, events } = setUp()
    link.attach(instance)
    vi.runAllTimers()
    void controller.open(bytes())
    link.reports.progress?.(1, 'reading')
    link.reports.progress?.(1, 'parsing', 0.5)
    link.reports.progress?.(7, 'building')
    expect(events.filter(e => e.type === 'progress').map(e => e.event)).toEqual([{ openId: 1, phase: 'reading' }, { openId: 1, phase: 'parsing', fraction: 0.5 }])
  })

  it('a first frame drawn before the open was answered is told right after loaded, and answers whenDrawn', async () => {
    const { link, controller, instance, events, show } = setUp()
    link.attach(instance)
    vi.runAllTimers()
    const before = controller.whenDrawn()
    expect(await code(before)).toBe('no_model')
    const opening = show()
    const drawn = controller.whenDrawn()
    link.reports.drawn?.(1)
    await opening
    await flush()
    expect(events.filter(e => e.type === 'loaded' || e.type === 'drawn').map(e => e.type)).toEqual(['loaded', 'drawn'])
    expect(await drawn).toEqual({ openId: 1 })
    expect(await controller.whenDrawn()).toEqual({ openId: 1 })
  })

  it('close takes the model off with a closed event, and ends an open under way and its whenDrawn with cancelled', async () => {
    const { link, controller, instance, events, show, setModel } = setUp()
    link.attach(instance)
    vi.runAllTimers()
    await show()
    const open = controller.open(bytes())
    const drawn = controller.whenDrawn()
    controller.close()
    expect(instance.close).toHaveBeenCalled()
    setModel(null)
    link.reports.closed?.()
    expect(await code(open)).toBe('cancelled')
    expect(await code(drawn)).toBe('cancelled')
    expect(events.filter(e => e.type === 'closed')).toHaveLength(1)
    expect(events.filter(e => e.type === 'error')).toEqual([])
    expect(controller.getStations()).toEqual([])
  })
})

describe('stations and surveys', () => {
  it('need a model, and a format that names its stations', async () => {
    const { link, controller, instance, show } = setUp()
    link.attach(instance)
    vi.runAllTimers()
    expect(await code(controller.focusStation('a.b.1'))).toBe('no_model')
    expect(controller.getSurveyTree()).toBeNull()
    expect(controller.markStation('a.b.1')).toBe(false)
    await show('.plt')
    expect(controller.getStations()).toEqual([])
    expect(await code(controller.focusStation('a.b.1'))).toBe('unsupported')
    expect(controller.setSectionVisible('a.b', false)).toBe(false)
  })

  it('a focus marks the station, moves the camera from where it looks, and answers the station; a later move supersedes it', async () => {
    const { link, controller, instance, show, cam, marks } = setUp()
    link.attach(instance)
    vi.runAllTimers()
    await show()
    expect(await code(controller.focusStation('a.b.9'))).toBe('not_found')
    expect(await code(controller.focusStation('a.b.1', { span: -1 }))).toBe('invalid_argument')
    const first = controller.focusStation(['a', 'b', '2'], { closeUp: true })
    await flush()
    expect(marks).toEqual([1])
    expect(cam.moves[0]).toMatchObject({ kind: 'focus', args: [{ x: 1, y: 0, z: -0 }, 15, true] })
    const second = controller.focusStation('a.c.1', { mark: false, span: 40, animate: false })
    await flush()
    expect(await code(first)).toBe('superseded')
    expect(cam.moves[1].args).toEqual([{ x: 2, y: 0, z: -0 }, 40, false])
    cam.moves[1].resolve()
    expect(await second).toMatchObject({ ref: 'a.c.1', x: 102, y: 200, z: 300 })
    expect(marks).toEqual([1])
    const third = controller.setView('plan')
    await flush()
    cam.moves[2].reject(new MoveEnded('cancelled'))
    expect(await code(third)).toBe('cancelled')
    expect(await code(controller.setView('sideways' as never))).toBe('invalid_argument')
  })

  it('hiding a survey hides what is in it; showing one inside a hidden survey shows it alone; each hidden survey is named once', async () => {
    const { link, controller, instance, show, hides } = setUp()
    link.attach(instance)
    vi.runAllTimers()
    await show()
    expect(controller.setSectionVisible('a.b', false)).toBe(true)
    expect(controller.getHiddenSections()).toEqual([['a', 'b']])
    expect(controller.setSectionVisible('a', false)).toBe(true)
    expect(controller.getHiddenSections()).toEqual([['a']])
    expect(hides.at(-1)).toEqual([1, 2, 3])
    // a.c alone comes back: a's own station and a.b stay hidden.
    expect(controller.setSectionVisible('a.c', true)).toBe(true)
    expect(controller.getHiddenSections()).toEqual([['a', 'b']])
    expect(hides.at(-1)).toEqual([1, 2])
    // a.b comes back too: a's own station still stays hidden, until a itself is shown.
    expect(controller.setSectionVisible('a.b', true)).toBe(true)
    expect(controller.getHiddenSections()).toEqual([])
    expect(hides.at(-1)).toEqual([1])
    expect(controller.setSectionVisible('a', true)).toBe(true)
    expect(hides.at(-1)).toEqual([])
    expect(controller.setSectionVisible('a', false)).toBe(true)
    expect(controller.setSectionVisible('a.c', true)).toBe(true)
    expect(controller.setSectionVisible('a.b.1', false)).toBe(false)
    expect(controller.showAllSections()).toBe(true)
    expect(controller.getHiddenSections()).toEqual([])
    expect(hides.at(-1)).toEqual([])
  })

  it('the section calls work held apart from the controller', async () => {
    const { link, controller, instance, show, hides } = setUp()
    link.attach(instance)
    vi.runAllTimers()
    await show()
    const { setSectionVisible, showAllSections } = controller
    expect(setSectionVisible('a', false)).toBe(true)
    expect(showAllSections('a')).toBe(true)
    expect(hides.at(-1)).toEqual([])
  })

  it('a listener of loaded already has the model: its stations, its sections, its first frame and a focus', async () => {
    const { link, controller, instance, show, marks, cam } = setUp()
    link.attach(instance)
    vi.runAllTimers()
    const inside: Record<string, unknown> = {}
    const settled: Promise<unknown>[] = []
    controller.on('loaded', () => {
      inside.stations = controller.getStations().length
      inside.mark = controller.markStation('a.b.1')
      inside.hide = controller.setSectionVisible('a.c', false)
      settled.push(code(controller.whenDrawn()).then(c => { inside.drawn = c }))
      settled.push(code(controller.focusStation('a.b.2', { animate: false })).then(c => { inside.focus = c }))
    })
    const opening = show()
    link.reports.drawn?.(1)
    await opening
    await flush()
    await flush()
    cam.moves.at(-1)?.resolve()
    await Promise.all(settled)
    expect(inside).toEqual({ stations: 4, mark: true, hide: true, drawn: 'resolved', focus: 'resolved' })
    expect(marks).toEqual([0, 1])
    // What the listener hid is still hidden after loaded.
    expect(controller.getHiddenSections()).toEqual([['a', 'c']])
  })

  it('a focus on an empty survey answers at once and takes the place of a move in flight', async () => {
    const { link, controller, instance, show, cam } = setUp()
    link.attach(instance)
    vi.runAllTimers()
    await show()
    const moving = controller.setView('plan')
    await flush()
    expect(await controller.focusSurvey('e')).toMatchObject({ ref: 'e', stations: 0 })
    expect(cam.stops()).toBe(1)
    expect(await code(moving)).toBe('superseded')
  })

  it('the camera pose is read and set in the file\'s own coordinates, and a projection set with it raises no options event', async () => {
    const { link, controller, instance, show, cam, events } = setUp()
    link.attach(instance)
    link.reports.options?.(instance.options())
    vi.runAllTimers()
    expect(controller.getCamera()).toBeNull()
    await show()
    expect(controller.getCamera()).toEqual({ azimuth: 0.5, polar: 1, zoom: 2, target: { x: 100, y: 200, z: 300 }, projection: 'perspective' })
    expect(controller.setCamera({ target: { x: 101, y: 205, z: 290 }, projection: 'orthographic' })).toBe(true)
    expect(cam.pose().target).toEqual({ x: 1, y: -10, z: -5 })
    link.reports.options?.(instance.options())
    expect(controller.getOptions().projection).toBe('orthographic')
    expect(events.filter(e => e.type === 'options')).toEqual([])
    expect(() => controller.setCamera({ zoom: 0 })).toThrowError(expect.objectContaining({ code: 'invalid_argument' }))
  })

  it('a pose given with a projection goes to the camera with that projection, to be set on the camera that takes over', async () => {
    const { link, controller, instance, show, cam } = setUp()
    link.attach(instance)
    vi.runAllTimers()
    await show()
    controller.setCamera({ azimuth: 1 })
    controller.setCamera({ projection: 'orthographic', azimuth: 1, polar: 0.5, zoom: 2 })
    expect(cam.projections).toEqual([undefined, 'orthographic'])
  })

  it('a pose of no usable shape is refused, and a zoom or span far out of reason is brought within it', async () => {
    const { link, controller, instance, show, cam } = setUp()
    link.attach(instance)
    vi.runAllTimers()
    await show()
    for (const bad of [[], [1, 2], { target: [1, 2, 3] }, { azimuth: Infinity }, { zoom: NaN }, { polar: -1 }]) {
      expect(() => controller.setCamera(bad as never), JSON.stringify(bad)).toThrowError(expect.objectContaining({ code: 'invalid_argument' }))
    }
    expect(controller.setCamera({ zoom: 5e-324 })).toBe(true)
    expect(cam.pose().zoom).toBe(1e-3)
    expect(controller.setCamera({ zoom: 1e300 })).toBe(true)
    expect(cam.pose().zoom).toBe(1e5)
    for (const bad of [[], { span: Infinity }, { span: 0 }]) {
      expect(await code(controller.focusStation('a.b.1', bad as never)), JSON.stringify(bad)).toBe('invalid_argument')
    }
    void controller.focusStation('a.b.1', { span: 5e-324 })
    await flush()
    expect(cam.moves.at(-1)?.args[1]).toBe(0.01)
    expect(await code(controller.setView('plan', [] as never))).toBe('invalid_argument')
  })
})

describe('picks', () => {
  const end = (path: string[] | null): StationReport => ({ name: 'x', path, x: 1, y: 2, z: 3, pointer: 'touch' })

  it('a leg is told with both ends named and its survey, for a format that names its stations', async () => {
    const { link, controller, instance, show, events } = setUp()
    link.attach(instance)
    vi.runAllTimers()
    await show()
    link.reports.leg?.({ from: end(['a', 'b', '1']), to: end(['a', 'b', '2']), survey: ['a', 'b'], pointer: 'touch' })
    link.reports.leg?.({ from: end(['a', 'b', '1']), to: null, survey: ['a', 'b'], pointer: 'mouse' })
    link.reports.entrance?.(end(['a', 'b', '1']), 'Main entrance')
    expect(events.filter(e => e.type === 'leg' || e.type === 'entrance').map(e => e.event)).toEqual([
      { from: 'a.b.1', to: 'a.b.2', fromPath: ['a', 'b', '1'], toPath: ['a', 'b', '2'], survey: 'a.b', surveyPath: ['a', 'b'], pointer: 'touch' },
      { ref: 'a.b.1', path: ['a', 'b', '1'], label: 'Main entrance', x: 1, y: 2, z: 3, pointer: 'touch' },
    ])
    void controller
  })

  it('nothing is told of a point that is not one of the listed stations', async () => {
    const { link, controller, instance, show, events } = setUp()
    controller.on('station', event => events.push({ type: 'station', event }))
    link.attach(instance)
    vi.runAllTimers()
    await show()
    // A name the model's station list does not hold: the reader did not list the point it was given.
    const unlisted = end(['a', 'b', '9'])
    link.reports.station?.(unlisted)
    link.reports.leg?.({ from: end(['a', 'b', '1']), to: unlisted, survey: ['a', 'b'], pointer: 'mouse' })
    link.reports.leg?.({ from: unlisted, to: end(['a', 'b', '2']), survey: ['a', 'b'], pointer: 'mouse' })
    link.reports.entrance?.(unlisted, 'A shaft')
    link.reports.station?.(end(['a', 'b', '2']))
    expect(events.filter(e => ['station', 'leg', 'entrance'].includes(e.type)).map(e => [e.type, (e.event as { ref: string }).ref]))
      .toEqual([['station', 'a.b.2']])
  })
})

describe('fullscreen', () => {
  it('goes to the instance under self, only asks under host, and does nothing under off', async () => {
    for (const [mode, answer, asked] of [['self', true, 0], ['host', false, 1], ['off', false, 0]] as const) {
      const { link, controller, instance, events } = setUp({ fullscreen: mode })
      link.attach(instance)
      expect(await controller.setFullscreen(true)).toBe(answer)
      expect(events.filter(e => e.type === 'fullscreen' && (e.event as { requested?: boolean }).requested)).toHaveLength(asked)
    }
  })

  it('under host asks once for two calls in a row, and again once the screen has changed or the host has had time to answer', async () => {
    const { link, controller, instance, events } = setUp({ fullscreen: 'host' })
    link.attach(instance)
    const asked = () => events.filter(e => e.type === 'fullscreen').map(e => e.event)
    await controller.setFullscreen(true)
    await controller.setFullscreen(true)
    expect(asked()).toEqual([{ on: true, requested: true }])
    // The screen not full, there is nothing to ask to leave.
    await controller.setFullscreen(false)
    expect(asked()).toHaveLength(1)
    // The host did not answer: after a while the same request may be made again.
    vi.advanceTimersByTime(1500)
    await controller.setFullscreen(true)
    expect(asked()).toHaveLength(2)
    // A change of the screen answers the request.
    link.reports.fullscreen?.(false)
    await controller.setFullscreen(true)
    expect(asked()).toEqual([{ on: true, requested: true }, { on: true, requested: true }, { on: false }, { on: true, requested: true }])
  })
})

describe('fullInterface', () => {
  const asked = (events: { type: string; event: unknown }[]) => events.filter(e => e.type === 'fullInterface').map(e => e.event)

  it('the strip\'s control raises one event with the pose, the mark and the options, and no view', async () => {
    const { link, controller, instance, events, show, setModel } = setUp({ chrome: 'compact', fullInterface: 'host' })
    link.attach(instance)
    vi.runAllTimers()
    await show()
    controller.setOptions({ splays: true, shading: 'height' })
    expect(controller.markStation('a.b.2')).toBe(true)
    const before = events.length
    link.reports.fullInterface?.()
    const sent = asked(events)
    expect(sent).toEqual([{
      // The scene's pose in the file's coordinates, as getCamera answers it.
      camera: controller.getCamera(),
      mark: 'a.b.2',
      options: controller.getOptions(),
      shading: 'height',
    }])
    expect((sent[0] as { camera: { target: unknown } }).camera.target).toEqual({ x: 100, y: 200, z: 300 })
    expect(events.slice(before).map(e => e.type)).toEqual(['fullInterface'])
    // A focus marks too; clearMark and a new model take the mark away.
    await Promise.race([controller.focusStation('a.c.1', { animate: false }).catch(() => {}), flush()])
    link.reports.fullInterface?.()
    expect((asked(events)[1] as { mark: string }).mark).toBe('a.c.1')
    controller.clearMark()
    link.reports.fullInterface?.()
    expect((asked(events)[2] as { mark: string | null }).mark).toBeNull()
    controller.markStation('a.0')
    setModel({ openId: 9, name: 'n.lox', format: '.lox', cave: { ...cave } as ParsedCave })
    link.reports.fullInterface?.()
    expect((asked(events)[3] as { mark: string | null }).mark).toBeNull()
  })

  it('with no model says so with no camera and no mark, and keeps the options', () => {
    const { link, controller, instance, events } = setUp({ chrome: 'compact', fullInterface: 'host' })
    link.attach(instance)
    link.reports.fullInterface?.()
    expect(asked(events)).toEqual([{ camera: null, mark: null, options: controller.getOptions(), shading: 'single' }])
  })
})

describe('compactToolbar', () => {
  const switched = (events: { type: string; event: unknown }[]) => events.filter(e => e.type === 'compactToolbar').map(e => e.event)

  it('starts as the mount says, and is changed by the host with no event', () => {
    const { link, controller, events } = setUp({ chrome: 'compact' })
    expect(controller.getCompactToolbar()).toBe('strip')
    controller.setCompactToolbar('slim')
    expect(link.getSettings().compactToolbar).toBe('slim')
    expect(controller.getCompactToolbar()).toBe('slim')
    expect(switched(events)).toEqual([])
    expect(() => controller.setCompactToolbar('wide' as never)).toThrowError(expect.objectContaining({ code: 'invalid_argument' }))
    expect(controller.getCompactToolbar()).toBe('slim')
    expect(setUp({ chrome: 'compact', compactToolbar: 'slim' }).controller.getCompactToolbar()).toBe('slim')
  })

  it('tells the host of the reader\'s switch, and keeps it across another chrome level', () => {
    const { link, controller, events } = setUp({ chrome: 'compact' })
    link.update({ compactToolbar: 'slim' })
    link.reports.compactToolbar?.('slim')
    expect(switched(events)).toEqual([{ toolbar: 'slim' }])
    controller.setChrome('full')
    controller.setChrome('compact')
    expect(controller.getCompactToolbar()).toBe('slim')
  })
})
