import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HostLink, hostSettings, type InstanceHandle, type LoadedReport } from '@shared/host/hostLink'
import type { ParsedCave } from '@shared/types'
import { stubInstance } from '@shared/host/__tests__/stubInstance'
import { API_VERSION, ControllerError, type ErrorInfo } from '../api'
import { createController, readChrome, readLanguage } from '../controller'

// The controller's rules, with the application replaced by a handle that records what it is asked.

const report = (name: string, format: string): LoadedReport => ({
  name, format, stations: 7, segments: 9, layers: ['legs', 'stations'],
  bounds: { min: { x: 1, y: 2, z: 3 }, max: { x: 4, y: 5, z: 6 } },
})

function setUp(options: { drawing?: boolean; attach?: boolean } = {}) {
  const link = new HostLink(hostSettings({ chrome: 'none', language: 'en', fileControls: false, preserveDrawingBuffer: false }))
  const element = document.createElement('div')
  const teardown = vi.fn()
  const opened: { openId: number; file: File }[] = []
  const handle: InstanceHandle = stubInstance({ open: (openId, file) => { opened.push({ openId, file }) } })
  const controller = createController({ link, element, drawing: options.drawing ?? true, version: '1.2.3', teardown })
  const errors: ErrorInfo[] = []
  controller.on('error', event => errors.push(event))
  if (options.attach !== false) link.attach(handle)
  return { link, controller, teardown, opened, handle, errors }
}

const lox = (name = 'cave.lox') => ({ name, bytes: new Uint8Array([1, 2, 3]) })
const code = (promise: Promise<unknown>) => promise.then(() => 'resolved', (error: ControllerError) => error.code)

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

describe('ready', () => {
  it('comes in a later task than the mount, with the build\'s capabilities, and answers whenReady', async () => {
    const { controller } = setUp()
    const heard = vi.fn()
    controller.on('ready', heard)
    expect(controller.getCapabilities()).toBeNull()
    await Promise.resolve()
    expect(heard).not.toHaveBeenCalled()
    vi.runAllTimers()
    expect(heard).toHaveBeenCalledTimes(1)
    const info = heard.mock.calls[0][0]
    expect(info).toMatchObject({ api: API_VERSION, viewer: 'dankez-caveview', version: '1.2.3' })
    expect(info.capabilities).toEqual([
      'open', 'chrome.full', 'chrome.none', 'language', 'stationPick',
      'chrome.compact', 'close', 'progress', 'drawn', 'options', 'theme', 'views', 'camera', 'fullscreen',
      'surveyTree', 'stationList', 'resolveRef', 'focus', 'mark', 'sections', 'legPick', 'entrancePick', 'fullInterface',
      'fullControls', 'build', 'slimToolbar',
    ])
    expect(info.build).toMatchObject({
      release: expect.stringMatching(/^v\d+\.\d+\.\d+-slx\.\d+$/),
      repository: 'github.com/apgeo/CaveView.js',
      upstream: { name: 'LochViewer', repository: 'github.com/dankez/CaveView.js', branch: 'main' },
      origin: { repository: 'github.com/aardgoose/CaveView.js' },
    })
    expect(() => { info.build.upstream.commit = '0' }).toThrow()
    expect(info.shadings).toEqual(['single', 'height', 'depth', 'survey', 'length', 'inclination'])
    expect(info.options).toEqual([
      'legs', 'splays', 'surfaceLegs', 'stations', 'stationLabels', 'entrances', 'walls', 'scraps', 'box', 'grid', 'hud',
      'shading', 'projection', 'autoRotate', 'autoRotateSpeed', 'stationLabelScale',
    ])
    expect(info.formats['.lox']).toEqual({ stations: true, stationRefs: true, surveyTree: true })
    expect(info.formats['.3d']).toEqual({ stations: true, stationRefs: true, surveyTree: true })
    expect(info.formats['.plt']).toEqual({ stations: true, stationRefs: false, surveyTree: false })
    expect(info.formats['.stl'].stations).toBe(false)
    expect(info.languages).toEqual(['sk', 'en', 'fr', 'de', 'ro'])
    expect(controller.getCapabilities()).toBe(info)
    await expect(controller.whenReady()).resolves.toBe(info)
    // One host cannot change what another is told.
    expect(() => { (info.capabilities as string[]).push('everything') }).toThrow()
    expect(() => { info.formats['.plt'].stationRefs = true }).toThrow()
    expect(() => { info.version = '0' }).toThrow()
  })

  it('is raised once, however often the instance attaches', () => {
    const { controller, link, handle } = setUp()
    const heard = vi.fn()
    controller.on('ready', heard)
    link.attach(handle)
    link.attach(handle)
    vi.runAllTimers()
    expect(heard).toHaveBeenCalledTimes(1)
  })

  it('fails with webgl_unavailable when no drawing context could be had, as an event and from whenReady', async () => {
    const { controller, errors } = setUp({ drawing: false, attach: false })
    const ready = code(controller.whenReady())
    expect(errors).toEqual([])
    vi.runAllTimers()
    expect(errors).toEqual([{ code: 'webgl_unavailable', detail: expect.any(String) }])
    expect(await ready).toBe('webgl_unavailable')
    expect(controller.getCapabilities()).toBeNull()
    // An open then is answered with the same code, by its own event too.
    expect(await code(controller.open(lox()))).toBe('webgl_unavailable')
    expect(errors[1]).toMatchObject({ code: 'webgl_unavailable', openId: 1 })
  })
})

describe('open', () => {
  it('made before ready is held and started at ready', () => {
    const { controller, opened } = setUp()
    void controller.open(lox())
    expect(opened).toEqual([])
    vi.runAllTimers()
    expect(opened.map(o => [o.openId, o.file.name])).toEqual([[1, 'cave.lox']])
  })

  it('resolves with what the loaded event carries, the format\'s claims added', async () => {
    const { controller, link, opened } = setUp()
    vi.runAllTimers()
    const loaded = vi.fn()
    controller.on('loaded', loaded)
    const promise = controller.open(lox())
    expect(opened).toHaveLength(1)
    expect(await opened[0].file.arrayBuffer()).toEqual(new Uint8Array([1, 2, 3]).buffer)
    link.reports.loaded!(1, report('cave.lox', '.lox'))
    const info = await promise
    expect(info).toEqual({
      openId: 1, name: 'cave.lox', format: '.lox', stations: 7, segments: 9, stationRefs: true, surveyTree: true,
      layers: ['legs', 'stations'], bounds: { min: { x: 1, y: 2, z: 3 }, max: { x: 4, y: 5, z: 6 } },
    })
    expect(loaded).toHaveBeenCalledTimes(1)
    expect(loaded.mock.calls[0][0]).toBe(info)
  })

  it('claims no station names for a format whose reader gives none', async () => {
    const { controller, link } = setUp()
    vi.runAllTimers()
    const promise = controller.open(lox('cave.PLT'))
    link.reports.loaded!(1, report('cave.PLT', '.plt'))
    expect(await promise).toMatchObject({ stationRefs: false, surveyTree: false, stations: 7 })
  })

  it('is replaced by a newer one: the older rejects with superseded and no error event', async () => {
    const { controller, link, errors, opened } = setUp()
    vi.runAllTimers()
    const first = code(controller.open(lox('first.lox')))
    const second = controller.open(lox('second.lox'))
    expect(await first).toBe('superseded')
    expect(errors).toEqual([])
    expect(opened.map(o => o.openId)).toEqual([1, 2])
    // What the application still says about the first is not passed on.
    const loaded = vi.fn()
    controller.on('loaded', loaded)
    link.reports.loaded!(1, report('first.lox', '.lox'))
    await Promise.resolve()
    expect(loaded).not.toHaveBeenCalled()
    link.reports.loaded!(2, report('second.lox', '.lox'))
    expect((await second).openId).toBe(2)
    expect(loaded).toHaveBeenCalledTimes(1)
  })

  it('of a kind with no reader fails with unsupported_format, after the call returned, and leaves an open under way alone', async () => {
    const { controller, link, errors, opened } = setUp()
    vi.runAllTimers()
    const first = controller.open(lox('first.lox'))
    const second = code(controller.open(lox('notes.txt')))
    expect(errors).toEqual([])
    expect(await second).toBe('unsupported_format')
    expect(errors).toEqual([{ code: 'unsupported_format', openId: 2, detail: expect.any(String) }])
    expect(opened.map(o => o.openId)).toEqual([1])
    link.reports.loaded!(1, report('first.lox', '.lox'))
    expect((await first).openId).toBe(1)
    expect(await code(controller.open(lox('no-extension')))).toBe('unsupported_format')
    expect(await code(controller.open(lox('surface.tif')))).toBe('unsupported_format')
  })

  it.each(['unreadable', 'empty_model', 'worker_failed', 'internal'] as const)('that the application could not show fails with %s, by event and by promise', async failure => {
    const { controller, link, errors } = setUp()
    vi.runAllTimers()
    const promise = controller.open(lox())
    link.reports.failed!(1, failure, 'why')
    await expect(promise).rejects.toMatchObject({ name: 'ControllerError', code: failure, detail: 'why' })
    expect(errors).toEqual([{ code: failure, openId: 1, detail: 'why' }])
  })

  it('whose promise the host never looks at fails without an unhandled rejection: the event has said it', async () => {
    vi.useRealTimers()
    const unhandled = vi.fn()
    process.on('unhandledRejection', unhandled)
    try {
      const { controller, link, errors } = setUp()
      await new Promise(resolve => setTimeout(resolve, 5))
      void controller.open(lox('notes.txt'))
      void controller.open(lox('first.lox'))
      void controller.open(lox('second.lox'))
      link.reports.failed!(3, 'unreadable', 'cut short')
      // Long enough for the runtime to have reported a rejection nobody handled.
      await new Promise(resolve => setTimeout(resolve, 20))
      expect(errors.map(error => error.code).sort()).toEqual(['unreadable', 'unsupported_format'])
      expect(unhandled).not.toHaveBeenCalled()
    } finally {
      process.off('unhandledRejection', unhandled)
    }
  })

  it('rejects what is not a name and bytes with invalid_argument, and takes no number for it', async () => {
    const { controller, opened } = setUp()
    vi.runAllTimers()
    expect(await code(controller.open({ name: 'cave.lox', bytes: 'text' as unknown as ArrayBuffer }))).toBe('invalid_argument')
    expect(await code(controller.open(null as never))).toBe('invalid_argument')
    expect(await code(controller.open({ name: 7 as unknown as string, bytes: new ArrayBuffer(1) }))).toBe('invalid_argument')
    void controller.open({ name: 'cave.3d', bytes: new ArrayBuffer(4) })
    expect(opened.map(o => o.openId)).toEqual([1])
  })
})

describe('a model the reader opens with the viewer\'s own controls', () => {
  it('is reported as loaded under the next number, and takes the place of an open of the host\'s under way', async () => {
    const { controller, link, errors } = setUp()
    vi.runAllTimers()
    const loaded = vi.fn()
    controller.on('loaded', loaded)
    const open = code(controller.open(lox('host.lox')))
    link.reports.overtaken!(1)
    expect(await open).toBe('superseded')
    expect(errors).toEqual([])
    link.reports.readerLoaded!(report('own.plt', '.plt'))
    await Promise.resolve()
    expect(loaded.mock.calls.map(call => [call[0].openId, call[0].name, call[0].stationRefs])).toEqual([[2, 'own.plt', false]])
    // The next open of the host's carries on from there.
    void controller.open(lox('next.lox'))
    link.reports.loaded!(3, report('next.lox', '.lox'))
    await Promise.resolve()
    expect(loaded.mock.calls.map(call => call[0].openId)).toEqual([2, 3])
  })

  it('and could not be read is reported as an error under the next number', () => {
    const { link, errors } = setUp()
    vi.runAllTimers()
    link.reports.readerFailed!('unreadable', 'cut short')
    expect(errors).toEqual([{ code: 'unreadable', openId: 1, detail: 'cut short' }])
  })
})

describe('the station event', () => {
  const click = { name: '25c', path: ['p8', 'christmas_aven', '25c'], qualifiedName: '25c@christmas_aven.p8', x: 1, y: 2, z: 3, pointer: 'touch' as const }

  // The model on screen holds the station clicked: a station is reported only by a name the model lists.
  const cave = {
    segments: [], stations: [{ x: 0, y: 0, z: 0 }],
    stationLabels: [{ pos: { x: 0, y: 0, z: 0 }, name: '25c', altitude: 0, path: click.path, survey: 2 }],
    surveys: [{ path: [], parent: -1 }, { path: ['p8'], parent: 0 }, { path: ['p8', 'christmas_aven'], parent: 1 }],
    scraps: [], surfaces: [], centerOffset: { x: 0, y: 0, z: 0 },
  } as unknown as ParsedCave

  async function shown(format: string) {
    const made = setUp()
    made.handle.model = () => ({ openId: 1, name: `cave${format}`, format, cave })
    vi.runAllTimers()
    const promise = made.controller.open(lox(`cave${format}`))
    made.link.reports.loaded!(1, report(`cave${format}`, format))
    await promise
    const picks = vi.fn()
    made.controller.on('station', picks)
    return { ...made, picks }
  }

  it('carries the station\'s full path, joined and split, for a format with full names', async () => {
    const { link, picks } = await shown('.lox')
    link.reports.station!(click)
    expect(picks.mock.calls[0][0]).toEqual({
      ref: 'p8.christmas_aven.25c', path: ['p8', 'christmas_aven', '25c'], name: '25c',
      qualifiedName: '25c@christmas_aven.p8', x: 1, y: 2, z: 3, pointer: 'touch',
    })
    // A point whose name the model does not list is not reported as a station.
    link.reports.station!({ ...click, path: ['p8', 'christmas_aven', '26'], name: '26' })
    expect(picks).toHaveBeenCalledTimes(1)
  })

  it('carries no name to store for a format without them, but still reports the click', async () => {
    const { link, picks } = await shown('.plt')
    link.reports.station!({ ...click, path: null, qualifiedName: undefined, name: 'A1' })
    expect(picks.mock.calls[0][0]).toEqual({ ref: null, path: null, name: 'A1', x: 1, y: 2, z: 3, pointer: 'touch' })
    // Nor when such a reader were to hand over a path: the format's claim decides.
    link.reports.station!(click)
    expect(picks.mock.calls[1][0]).toMatchObject({ ref: null, path: null })
    expect(picks.mock.calls[1][0]).not.toHaveProperty('qualifiedName')
  })
})

describe('listeners', () => {
  it('stop hearing once unsubscribed, and one that throws stops neither the others nor the viewer', () => {
    const { controller, link } = setUp()
    vi.runAllTimers()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const first = vi.fn(() => { throw new Error('host bug') })
    const second = vi.fn()
    const off = controller.on('station', first)
    controller.on('station', second)
    const pick = { name: 'a', path: null, x: 0, y: 0, z: 0, pointer: 'mouse' as const }
    link.reports.station!(pick)
    expect(first).toHaveBeenCalledTimes(1)
    expect(second).toHaveBeenCalledTimes(1)
    off()
    off()
    link.reports.station!(pick)
    expect(first).toHaveBeenCalledTimes(1)
    expect(second).toHaveBeenCalledTimes(2)
  })

  it('are refused for an event that does not exist, and when not a function', () => {
    const { controller } = setUp()
    expect(() => controller.on('nothing' as never, () => {})).toThrowError(expect.objectContaining({ code: 'invalid_argument' }))
    expect(() => controller.on('loaded', 'x' as never)).toThrowError(expect.objectContaining({ code: 'invalid_argument' }))
    // An event this build does not raise yet may be listened for already; it simply never comes.
    expect(() => controller.on('view', () => {})).not.toThrow()
  })

  it('hear a problem outside a load as an error event without an open', async () => {
    const { link, errors } = setUp()
    link.reports.problem!('context_lost', 'gone')
    await Promise.resolve()
    expect(errors).toEqual([{ code: 'context_lost', detail: 'gone' }])
  })

  it('hear of a model shown only once the application has finished rendering, so that one may destroy the viewer in answer', async () => {
    const { controller, link, teardown } = setUp()
    vi.runAllTimers()
    const promise = controller.open(lox())
    const order: string[] = []
    controller.on('loaded', () => { order.push('heard'); controller.destroy() })
    link.reports.loaded!(1, report('cave.lox', '.lox'))
    // Still inside the application's rendering: nothing has been passed on.
    order.push('reported')
    expect(teardown).not.toHaveBeenCalled()
    await promise
    expect(order).toEqual(['reported', 'heard'])
    expect(teardown).toHaveBeenCalledTimes(1)
  })
})

describe('chrome and language', () => {
  it('reach the application as settings, at once and before ready', () => {
    const { controller, link } = setUp({ attach: false })
    controller.setChrome('full')
    controller.setLanguage('de')
    expect(link.getSettings()).toMatchObject({ chrome: 'full', language: 'de' })
    controller.setChrome('none')
    expect(link.getSettings().chrome).toBe('none')
  })

  it('a language without a catalogue is English; a regional code is its language', () => {
    expect(readLanguage('hu')).toBe('en')
    expect(readLanguage('ro-RO')).toBe('ro')
    expect(readLanguage('SK')).toBe('sk')
    expect(readLanguage('fr-CA')).toBe('fr')
    expect(readLanguage('')).toBe('en')
    expect(() => readLanguage(5)).toThrowError(expect.objectContaining({ code: 'invalid_argument' }))
  })

  it('takes the compact interface, and anything else is no level at all', () => {
    const { controller, link } = setUp()
    expect(() => controller.setChrome('tiny' as never)).toThrowError(expect.objectContaining({ code: 'invalid_argument' }))
    expect(link.getSettings().chrome).toBe('none')
    controller.setChrome('compact')
    expect(link.getSettings().chrome).toBe('compact')
    expect(readChrome('full')).toBe('full')
  })

  it('opens the station card with the interface, unless the host named stationPopup itself', () => {
    const { controller, link } = setUp()
    expect(link.getSettings().stationPopup).toBe(false)
    controller.setChrome('compact')
    expect(link.getSettings().stationPopup).toBe(true)
    controller.setChrome('none')
    expect(link.getSettings().stationPopup).toBe(false)
  })
})

describe('resize', () => {
  it('is passed to the running instance, and does nothing before there is one', () => {
    const { controller, link, handle } = setUp({ attach: false })
    expect(() => controller.resize()).not.toThrow()
    link.attach(handle)
    controller.resize()
    expect(handle.resize).toHaveBeenCalledTimes(1)
  })
})

describe('members this build does not have yet', () => {
  const later = ['openMany'] as const
  const atOnce = [
    'addLiveMarker',
    'moveLiveMarker', 'removeLiveMarker', 'clearLiveMarkers', 'getLiveMarkers', 'setLiveMarkerClusterLabel', 'addTrail',
    'updateTrail', 'setTrailProgress', 'removeTrail', 'clearTrails', 'getTrails', 'setStationMedia', 'setStationMediaSource',
    'clearStationMedia', 'setStationMediaMarkers', 'getSectionBounds', 'getSectionColor', 'beginCapture', 'captureFrame',
    'endCapture', 'isCapturing', 'getStationSplays', 'getScreenPosition',
  ] as const

  it('all exist, and fail with unsupported: thrown by those that answer at once, rejected by the rest', async () => {
    const { controller } = setUp()
    const members = controller as unknown as Record<string, (...args: unknown[]) => unknown>
    for (const name of atOnce) expect(() => members[name](), name).toThrowError(expect.objectContaining({ code: 'unsupported' }))
    for (const name of later) expect(await code(members[name]() as Promise<unknown>), name).toBe('unsupported')
    // Nothing of the interface is left without an answer of one of the two kinds.
    const first = [
      'whenReady', 'getCapabilities', 'on', 'open', 'setChrome', 'setCompactToolbar', 'getCompactToolbar', 'setLanguage', 'resize', 'destroy',
      'whenDrawn', 'close', 'getOptions', 'setOptions', 'setTheme', 'setView', 'resetView', 'getCamera', 'setCamera', 'setFullscreen',
      'getSurveyTree', 'getStations', 'getStation', 'resolveRef', 'focusStation', 'focusSurvey', 'markStation', 'clearMark',
      'setSectionVisible', 'showAllSections', 'getHiddenSections',
    ]
    expect(Object.keys(controller).sort()).toEqual([...first, ...atOnce, ...later].sort())
  })
})

describe('destroy', () => {
  it('takes the instance down once, however often it is called', () => {
    const { controller, teardown } = setUp()
    controller.destroy()
    controller.destroy()
    expect(teardown).toHaveBeenCalledTimes(1)
  })

  it('ends an open under way with cancelled and no event, and a ready not yet reached with destroyed', async () => {
    const { controller, errors } = setUp()
    const ready = code(controller.whenReady())
    const open = code(controller.open(lox()))
    const heard = vi.fn()
    controller.on('ready', heard)
    controller.destroy()
    expect(await open).toBe('cancelled')
    expect(await ready).toBe('destroyed')
    vi.runAllTimers()
    expect(heard).not.toHaveBeenCalled()
    expect(errors).toEqual([])
  })

  it('leaves every other call failing with destroyed, and tells its listeners nothing more', async () => {
    const { controller, link } = setUp()
    vi.runAllTimers()
    const picks = vi.fn()
    controller.on('station', picks)
    const reports = link.reports
    controller.destroy()
    const members = controller as unknown as Record<string, (...args: unknown[]) => unknown>
    for (const name of ['getCapabilities', 'setChrome', 'setLanguage', 'resize', 'close', 'getStations', 'isCapturing']) {
      expect(() => members[name]('full'), name).toThrowError(expect.objectContaining({ code: 'destroyed' }))
    }
    expect(() => controller.on('loaded', () => {})).toThrowError(expect.objectContaining({ code: 'destroyed' }))
    for (const name of ['whenReady', 'setView', 'focusStation', 'openMany']) expect(await code(members[name]() as Promise<unknown>), name).toBe('destroyed')
    expect(await code(controller.open(lox()))).toBe('destroyed')
    reports.station?.({ name: 'a', path: null, x: 0, y: 0, z: 0, pointer: 'mouse' })
    expect(picks).not.toHaveBeenCalled()
    expect(link.reports).toEqual({})
  })
})

describe('a mount element without a height', () => {
  it('is warned of once, when the element is displayed and has a width', async () => {
    const link = new HostLink(hostSettings({ chrome: 'none', language: 'en', fileControls: false, preserveDrawingBuffer: false }))
    const element = document.createElement('div')
    Object.defineProperty(element, 'clientWidth', { get: () => 400 })
    Object.defineProperty(element, 'clientHeight', { get: () => 0 })
    element.getClientRects = () => [{}] as unknown as DOMRectList
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const controller = createController({ link, element, drawing: true, version: '1', teardown: () => {} })
    link.attach(stubInstance())
    vi.runAllTimers()
    expect(warn).toHaveBeenCalledTimes(1)
    const open = controller.open(lox())
    link.reports.loaded?.(1, report('a.lox', '.lox'))
    await open
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('is not warned of while the element is not displayed, or has a height', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    for (const [rects, height] of [[0, 0], [1, 300]] as const) {
      const link = new HostLink(hostSettings({ chrome: 'none', language: 'en', fileControls: false, preserveDrawingBuffer: false }))
      const element = document.createElement('div')
      Object.defineProperty(element, 'clientWidth', { get: () => 400 })
      Object.defineProperty(element, 'clientHeight', { get: () => height })
      element.getClientRects = () => Array.from({ length: rects }, () => ({})) as unknown as DOMRectList
      createController({ link, element, drawing: true, version: '1', teardown: () => {} })
      link.attach(stubInstance())
      vi.runAllTimers()
    }
    expect(warn).not.toHaveBeenCalled()
  })
})
