import { languages, type Language } from '@shared/i18n'
import type { HostLink, LoadedReport, ShownModel, StationReport } from '@shared/host/hostLink'
import type { ParsedCave, ViewerOptions, ViewPreset } from '@shared/types'
import { MoveEnded, type CameraDriver, type ScenePose } from '@shared/components/HostCamera'
import { inFullscreen } from '@shared/utils/instanceRoot'
import {
  API_VERSION, ControllerError,
  type CameraPose, type ChromeLevel, type Controller, type ControllerEvents, type ErrorCode, type ErrorInfo,
  type LoadedInfo, type ReadyInfo, type StationInfo, type StationPick, type StationRef, type SurveyNode, type ViewName, type ViewOptions,
} from './api'
import { indexModel, type ModelIndex } from './modelIndex'
import { BUILD_INFO } from '@shared/version'
import {
  changedOptions, fromViewOptions, HONOURED, readCompactToolbar, readTheme, readViewOptions, sameTheme, SHADINGS, toViewOptions,
} from './viewOptions'

// The controller a host page holds: the calls it makes and the events it hears, kept apart from the
// page and from the application so that its rules can be read, and tested, on their own. The
// application is reached only through the link.

// What every controller of the page answers with is one set of objects: none of it can be changed
// by a host, for itself or for another host on the page.
function fixed<T extends object>(value: T): T {
  for (const part of Object.values(value)) if (part !== null && typeof part === 'object') fixed(part)
  return Object.freeze(value)
}

/** What this build can say about a file of each kind before one is loaded, by extension. */
export const FORMATS: ReadyInfo['formats'] = fixed({
  '.lox': { stations: true, stationRefs: true, surveyTree: true },
  '.3d': { stations: true, stationRefs: true, surveyTree: true },
  // A Compass file's stations are shown, but the reader does not give them the full names another
  // viewer would know them by: such a model is for viewing only.
  '.plt': { stations: true, stationRefs: false, surveyTree: false },
  '.ply': { stations: false, stationRefs: false, surveyTree: false },
  '.stl': { stations: false, stationRefs: false, surveyTree: false },
})

/** The groups of calls and events that work in this build. */
export const CAPABILITIES: readonly string[] = fixed([
  'open', 'chrome.full', 'chrome.none', 'language', 'stationPick',
  'chrome.compact', 'close', 'progress', 'drawn', 'options', 'theme', 'views', 'camera', 'fullscreen',
  'surveyTree', 'stationList', 'resolveRef', 'focus', 'mark', 'sections', 'legPick', 'entrancePick', 'fullInterface',
  'fullControls', 'build', 'slimToolbar',
])

export const LANGUAGES: readonly Language[] = fixed(Object.keys(languages) as Language[])

const EVENTS: readonly (keyof ControllerEvents)[] = [
  'ready', 'loaded', 'error', 'station', 'progress', 'closed', 'drawn', 'leg', 'entrance', 'view', 'options',
  'fullscreen', 'fullInterface', 'compactToolbar', 'liveMarker', 'mediaOpen',
]

/** What a viewer's options are before its instance runs: the application's own, as a host reads them. */
export const STARTING_OPTIONS: ViewOptions = fixed({
  legs: true, splays: false, surfaceLegs: false, stations: true, stationLabels: false, entrances: true,
  walls: false, scraps: true, box: false, grid: false, hud: true, shading: 'single', projection: 'perspective',
  autoRotate: false, autoRotateSpeed: 0.5, stationLabelScale: 1,
  verticalScale: 1, lineWidth: 1, terrain: false,
  liveMarkerLabels: true, liveMarkerLabelSize: null, liveMarkerLabelBacking: true, liveMarkerMoveTime: 0, liveMarkerClusterLabel: 'count',
})

/** The level views by the way the camera faces, as the viewer's own presets name them. */
const VIEWS: Record<ViewName, ViewPreset> = {
  plan: 'top', north: 'front', east: 'side', south: 'back', west: 'east', below: 'bottom', iso: 'iso',
}

// How much a close-up takes in, in metres.
const CLOSE_UP_SPAN = 15
// The zoom a pose may have (1 is the whole plan in view) and the span a focus may take in, in
// metres: beyond these the camera's distance stops being a number that can be drawn with.
const ZOOM_RANGE: [number, number] = [1e-3, 1e5]
const SPAN_RANGE: [number, number] = [0.01, 1e7]
const clamp = (value: number, [low, high]: [number, number]) => Math.min(high, Math.max(low, value))
// How long a request for the whole screen waits for the host's answer before it may be made again.
const FULLSCREEN_ANSWER_MS = 1000

/** The language a host's code stands for: its catalogue, or English where there is none. */
export function readLanguage(code: unknown): Language {
  if (typeof code !== 'string') throw new ControllerError('invalid_argument', 'a language is a two-letter code')
  const short = code.trim().toLowerCase().split(/[-_]/)[0]
  return (LANGUAGES as string[]).includes(short) ? short as Language : 'en'
}

/** The interface level a host asked for. */
export function readChrome(level: unknown): ChromeLevel {
  if (level === 'full' || level === 'compact' || level === 'none') return level
  throw new ControllerError('invalid_argument', "chrome is 'full', 'compact' or 'none'")
}

export function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot < 0 ? '' : name.slice(dot).toLowerCase()
}

export interface ControllerHost {
  link: HostLink
  /** The element the viewer was mounted in. */
  element: HTMLElement
  /** False when no drawing context could be had, in which case no instance was started. */
  drawing: boolean
  /** For a log line. */
  version: string
  /** Takes the instance out of the page and gives back everything it held. */
  teardown(): void
  /** The options as a host gave them at mount, for the moment before the instance runs. */
  startingOptions?: ViewOptions
  /** Whether the host named `stationPopup` itself; else it follows the interface level. */
  stationPopupGiven?: boolean
}

interface PendingOpen {
  openId: number
  /** The model, until the instance has been handed it. */
  file: File | null
  format: string
  resolve(info: LoadedInfo): void
  reject(error: ControllerError): void
}

export function createController(host: ControllerHost): Controller {
  const { link } = host
  const listeners = new Map<keyof ControllerEvents, Set<(event: never) => void>>()
  let destroyed = false
  let ready: ReadyInfo | null = null
  let readyFailure: ControllerError | null = null
  let resolveReady!: (info: ReadyInfo) => void
  let rejectReady!: (error: ControllerError) => void
  const readyPromise = new Promise<ReadyInfo>((resolve, reject) => { resolveReady = resolve; rejectReady = reject })
  // A host that never asks `whenReady` must not see an unhandled rejection for it.
  readyPromise.catch(() => {})
  let openIds = 0
  let pending: PendingOpen | null = null
  /** The format of the model on screen, for what a click on it may report. */
  let shownFormat: string | null = null
  /** The open the model on screen came from, and whether its first frame has been drawn. */
  let shownOpenId: number | null = null
  let shownDrawn = false
  /** A first frame reported before the open it belongs to was answered: passed on right after. */
  let drawnEarly: number | null = null
  /** Hosts waiting for the first frame of a model: the open it came, or comes, from. */
  const drawnWaiters: { openId: number; resolve(info: { openId: number }): void; reject(error: ControllerError): void }[] = []
  let warnedOfHeight = false
  /** The options as a host last read them, for telling it what the reader changed. */
  let knownOptions: ViewOptions | null = null
  /** The options as they were when the host's open under way started, the host's own changes since included. */
  let optionsBeforeOpen: ViewOptions | null = null
  /** A fullscreen request of the host's own calls not yet answered by a change, and when it was made. */
  let fullscreenAsked: { on: boolean; at: number } | null = null
  /** Options set before the instance ran, handed to it when it does. */
  let earlyOptions: Partial<ViewerOptions> = {}
  let startingOptions: ViewOptions = host.startingOptions ?? STARTING_OPTIONS
  /** The surveys a host hid with everything inside them, each named once (never one inside another). */
  const hidden = new Set<number>()
  /** Surveys whose own legs and stations stay hidden while a survey inside them was shown again. */
  const ownHidden = new Set<number>()
  /** The station the host marked, on the model it was marked on: a new model starts with none. */
  let marked: { cave: ParsedCave; ref: string } | null = null
  let indexedFor: ParsedCave | null = null
  /** Which camera move is the latest: an earlier one still waiting for the camera is superseded. */
  let moves = 0
  const indexes = new WeakMap<ParsedCave, ModelIndex>()

  const alive = () => { if (destroyed) throw new ControllerError('destroyed') }

  function emit<K extends keyof ControllerEvents>(type: K, event: ControllerEvents[K]) {
    for (const listener of Array.from(listeners.get(type) ?? [])) {
      try {
        (listener as (event: ControllerEvents[K]) => void)(event)
      } catch (error) {
        // A host's listener that throws stops neither the viewer nor the other listeners.
        console.error(error)
      }
    }
  }

  function fail(code: ErrorCode, detail?: string, openId?: number): ControllerError {
    const info: ErrorInfo = { code }
    if (openId !== undefined) info.openId = openId
    if (detail !== undefined) info.detail = detail
    emit('error', info)
    return new ControllerError(code, detail)
  }

  // A mount element that is displayed but has no height shows nothing, and nothing else says why.
  function warnOfHeight() {
    const element = host.element
    if (warnedOfHeight || element.getClientRects().length === 0 || element.clientWidth === 0 || element.clientHeight > 0) return
    warnedOfHeight = true
    console.warn('The viewer\'s mount element has no height, so nothing of the viewer can be seen: give the element a height.')
  }

  // What reading a model changed of the options (a point cloud shows no stations) is not the
  // reader's doing, and is not told while the open runs: it is told once the open has ended.
  function tellWhatTheOpenChanged() {
    const before = optionsBeforeOpen
    optionsBeforeOpen = null
    if (!before || !knownOptions || destroyed) return
    const changed = changedOptions(before, knownOptions)
    if (Object.keys(changed).length > 0) emit('options', { changed })
  }

  function becomeReady() {
    if (destroyed || ready || readyFailure) return
    ready = fixed<ReadyInfo>({
      api: API_VERSION,
      viewer: 'dankez-caveview',
      version: host.version,
      build: BUILD_INFO,
      capabilities: CAPABILITIES,
      formats: FORMATS,
      languages: LANGUAGES,
      shadings: SHADINGS,
      options: HONOURED,
    })
    warnOfHeight()
    emit('ready', ready)
    resolveReady(ready)
    start()
  }

  /** What a host is told of a model that is shown: the application's report, with the format's claims. */
  function describe(openId: number, report: LoadedReport): LoadedInfo {
    const format = FORMATS[report.format]
    return {
      openId,
      name: report.name,
      format: report.format,
      stations: format?.stations ? report.stations : 0,
      segments: report.segments,
      stationRefs: format?.stationRefs ?? false,
      surveyTree: format?.surveyTree ?? false,
      layers: report.layers as (keyof ViewOptions)[],
      bounds: report.bounds,
    }
  }

  // The application reports a model shown, and a drawing failure, from inside its own rendering. A
  // host's listener may answer by destroying the viewer or opening another model, which must not
  // happen in the middle of that: such a report is passed on once the rendering has finished.
  const afterRendering = (pass: () => void) => queueMicrotask(() => { if (!destroyed) pass() })

  /** Hands the model that is waiting to the instance, once there is one to hand it to. */
  function start() {
    const open = pending
    const instance = link.instance()
    if (!open || !open.file || !ready || !instance) return
    const file = open.file
    open.file = null
    instance.open(open.openId, file)
  }

  // ── the model on screen ────────────────────────────────────────────────────────

  /** The model on screen with its index, or null. The host's hidden surveys and mark start afresh with each model. */
  function shown(): { model: ShownModel; index: ModelIndex } | null {
    const model = link.instance()?.model() ?? null
    if (!model) return null
    let index = indexes.get(model.cave)
    if (!index) {
      const format = FORMATS[model.format]
      index = indexModel(model.cave, model.name, format?.stationRefs === true, format?.surveyTree === true)
      indexes.set(model.cave, index)
    }
    if (indexedFor !== model.cave) {
      indexedFor = model.cave
      hidden.clear()
      ownHidden.clear()
    }
    return { model, index }
  }

  function needModel() {
    const now = shown()
    if (!now) throw new ControllerError('no_model')
    return now
  }

  /** A station a host named, on the model on screen. */
  function stationOf(ref: StationRef) {
    const now = shown()
    if (!now) return null
    return now.index.station(ref)
  }

  function sceneToFile(cave: ParsedCave, p: { x: number; y: number; z: number }) {
    const c = cave.centerOffset
    return { x: p.x + c.x, y: -p.z + c.y, z: p.y + c.z }
  }

  function poseOf(cave: ParsedCave, pose: ScenePose): CameraPose {
    return { azimuth: pose.azimuth, polar: pose.polar, zoom: pose.zoom, target: sceneToFile(cave, pose.target), projection: pose.projection }
  }

  function settleDrawn(openId: number) {
    shownDrawn = true
    emit('drawn', { openId })
    for (const waiter of drawnWaiters.filter(w => w.openId === openId)) {
      drawnWaiters.splice(drawnWaiters.indexOf(waiter), 1)
      waiter.resolve({ openId })
    }
  }

  /** Ends the waits for a first frame: those for one open, or every one. */
  function endDrawnWaiters(code: ErrorCode, openId?: number) {
    for (const waiter of drawnWaiters.filter(w => openId === undefined || w.openId === openId)) {
      drawnWaiters.splice(drawnWaiters.indexOf(waiter), 1)
      waiter.reject(new ControllerError(code))
    }
  }

  /** The model of an open is on screen: set before `loaded` is told, so that a host's listener can use it. */
  function modelShown(openId: number, format: string) {
    shownFormat = format
    shownOpenId = openId
    shownDrawn = false
    hidden.clear()
    ownHidden.clear()
  }

  /** A first frame that came before `loaded` was told, passed on after it, if that model is still the one shown. */
  function drawnAfterLoaded(openId: number) {
    if (drawnEarly !== openId) return
    drawnEarly = null
    if (shownOpenId === openId && !shownDrawn && !destroyed) settleDrawn(openId)
  }

  /** Hands the instance the surveys to hide: each hidden one with every survey inside it. */
  function applyHidden(index: ModelIndex) {
    const all = new Set<number>(ownHidden)
    for (const survey of hidden) for (const inner of index.inside(survey)) all.add(inner)
    link.instance()?.hide(all)
  }

  /** Waits until the camera of the model on screen is there to be moved: it comes a moment after `loaded`. */
  function cameraFor(cave: ParsedCave, seq: number): Promise<CameraDriver> {
    return new Promise((resolve, reject) => {
      const look = () => {
        if (destroyed) { reject(new ControllerError('destroyed')); return }
        if (seq !== moves) { reject(new ControllerError('superseded')); return }
        const instance = link.instance()
        if (instance?.model()?.cave !== cave) { reject(new ControllerError('cancelled')); return }
        const camera = instance.camera()
        if (camera) resolve(camera)
        else setTimeout(look, 50)
      }
      look()
    })
  }

  /** Runs a camera move, answering its end in the controller's codes. */
  async function moveCamera<T>(cave: ParsedCave, run: (camera: CameraDriver) => Promise<void>, answer: () => T): Promise<T> {
    const seq = ++moves
    const camera = await cameraFor(cave, seq)
    try {
      await run(camera)
    } catch (error) {
      if (error instanceof MoveEnded) throw new ControllerError(destroyed ? 'destroyed' : error.code)
      throw new ControllerError('internal', error instanceof Error ? error.message : String(error))
    }
    return answer()
  }

  // ── what the instance reports ──────────────────────────────────────────────────

  link.reports = {
    attached() {
      const instance = link.instance()
      if (instance && Object.keys(earlyOptions).length > 0) {
        instance.setOptions(earlyOptions)
        earlyOptions = {}
      }
      // `ready` never comes inside `mount()`, nor inside the task that started the instance.
      if (!ready) setTimeout(becomeReady, 0)
      else start()
    },
    loaded: (openId: number, report: LoadedReport) => afterRendering(() => {
      const open = pending
      if (!open || open.openId !== openId) return
      pending = null
      const info = describe(openId, report)
      warnOfHeight()
      modelShown(openId, report.format)
      emit('loaded', info)
      open.resolve(info)
      tellWhatTheOpenChanged()
      drawnAfterLoaded(openId)
    }),
    failed(openId, code, detail) {
      const open = pending
      if (!open || open.openId !== openId) return
      pending = null
      endDrawnWaiters(code, openId)
      open.reject(fail(code, detail, openId))
      tellWhatTheOpenChanged()
    },
    // The reader opened a model with the viewer's own controls (a host that asked for them): it
    // takes the place of an open of the host's that was under way, and is reported like one, under
    // the next number.
    overtaken(openId) {
      const open = pending
      if (!open || open.openId !== openId) return
      pending = null
      endDrawnWaiters('superseded', openId)
      open.reject(new ControllerError('superseded'))
      optionsBeforeOpen = null
    },
    readerLoaded: report => afterRendering(() => {
      const openId = ++openIds
      modelShown(openId, report.format)
      emit('loaded', describe(openId, report))
    }),
    readerFailed(code, detail) {
      fail(code, detail, ++openIds)
    },
    station(report: StationReport) {
      // A point that is not one of the model's stations is not reported as one.
      if (refsShown() && !listed(report)) return
      emit('station', pickOf(report))
    },
    problem: (code, detail) => afterRendering(() => { fail(code, detail) }),
    progress(openId, phase, fraction) {
      if (pending?.openId !== openId) return
      emit('progress', fraction === undefined ? { openId, phase } : { openId, phase, fraction })
    },
    closed() {
      const wasShown = shownOpenId !== null
      shownFormat = null
      shownOpenId = null
      shownDrawn = false
      drawnEarly = null
      hidden.clear()
      ownHidden.clear()
      if (wasShown) emit('closed', {})
    },
    drawn(openId) {
      const id = openId ?? shownOpenId
      if (id === null) return
      afterRendering(() => {
        if (pending?.openId === id) { drawnEarly = id; return }
        if (id === shownOpenId && !shownDrawn) settleDrawn(id)
      })
    },
    leg(report) {
      if (!refsShown() || !listed(report.from) || !listed(report.to)) return
      const survey = report.survey ?? []
      emit('leg', {
        from: report.from.path.join('.'), to: report.to.path.join('.'),
        fromPath: [...report.from.path], toPath: [...report.to.path],
        survey: survey.join('.'), surveyPath: [...survey],
        pointer: report.pointer,
      })
    },
    entrance(report, label) {
      if (!refsShown() || !listed(report)) return
      emit('entrance', {
        ref: report.path.join('.'), path: [...report.path], label,
        x: report.x, y: report.y, z: report.z, pointer: report.pointer,
      })
    },
    view(pose, reason) {
      const now = shown()
      if (now) emit('view', { pose: poseOf(now.model.cave, pose), reason })
    },
    options(options) {
      const now = toViewOptions(options)
      const before = knownOptions
      knownOptions = now
      // What changes as a model is read (a mesh shows no stations) is not the reader's doing.
      if (!before || pending) return
      const changed = changedOptions(before, now)
      if (Object.keys(changed).length > 0) emit('options', { changed })
    },
    fullscreen(on, requested) {
      // A change of the screen answers whatever was asked before it.
      if (!requested) fullscreenAsked = null
      emit('fullscreen', requested ? { on, requested: true } : { on })
    },
    fullInterface() {
      // Where the reader is, read now, as the calls a host resumes with take it.
      const now = shown()
      const pose = now ? link.instance()?.camera()?.getPose() : null
      const instance = link.instance()
      const options = instance ? toViewOptions(instance.options()) : { ...startingOptions }
      emit('fullInterface', {
        camera: now && pose ? poseOf(now.model.cave, pose) : null,
        mark: now && marked?.cave === now.model.cave ? marked.ref : null,
        options,
        shading: options.shading,
      })
    },
    compactToolbar(toolbar) {
      emit('compactToolbar', { toolbar })
    },
  }

  const refsShown = () => shownFormat !== null && FORMATS[shownFormat]?.stationRefs === true
  /** Whether a reported station is one `getStations()` lists: the only names a host is handed. */
  const listed = (report: StationReport | null): report is StationReport & { path: string[] } =>
    report?.path != null && stationOf(report.path) !== null

  function pickOf(report: StationReport): StationPick {
    // A name a host may store exists only where the format gives full station names.
    const named = refsShown() && report.path !== null
    const pick: StationPick = {
      ref: named ? report.path!.join('.') : null,
      path: named ? [...report.path!] : null,
      name: report.name,
      x: report.x,
      y: report.y,
      z: report.z,
      pointer: report.pointer,
    }
    if (named && report.qualifiedName !== undefined) pick.qualifiedName = report.qualifiedName
    return pick
  }

  if (!host.drawing) {
    setTimeout(() => {
      if (destroyed) return
      readyFailure = fail('webgl_unavailable', 'no WebGL 2 drawing context could be made')
      rejectReady(readyFailure)
    }, 0)
  }

  // A host that follows the events and never looks at the promise an open returns must not find
  // an unhandled rejection in its console for every model that could not be shown.
  const quiet = <T>(promise: Promise<T>): Promise<T> => {
    promise.catch(() => {})
    return promise
  }

  /** A promise call: what it throws at once becomes its rejection. */
  const later = <T>(run: () => Promise<T>): Promise<T> => {
    if (destroyed) return Promise.reject(new ControllerError('destroyed'))
    try {
      return run()
    } catch (error) {
      return Promise.reject(error)
    }
  }

  /** A member this build does not have yet, answering at once. */
  const unsupported = (name: string) => (): never => {
    alive()
    throw new ControllerError('unsupported', `${name} is not in this build`)
  }
  /** The same for a member that returns a promise. */
  const unsupportedLater = (name: string) => (): Promise<never> =>
    Promise.reject(new ControllerError(destroyed ? 'destroyed' : 'unsupported', destroyed ? undefined : `${name} is not in this build`))

  const readAnimate = (options: unknown): boolean => {
    if (options === undefined) return true
    if (options === null || typeof options !== 'object' || Array.isArray(options)) throw new ControllerError('invalid_argument', 'the options are an object')
    const animate = (options as { animate?: unknown }).animate
    if (animate !== undefined && typeof animate !== 'boolean') throw new ControllerError('invalid_argument', 'animate is true or false')
    return animate !== false
  }

  /** The model on screen, for a call about its stations: one with no names a host may store cannot be asked. */
  function namedModel() {
    const now = needModel()
    if (!refsShown()) throw new ControllerError('unsupported', 'this file gives its stations no names a host may store')
    return now
  }

  const cloneNode = (node: SurveyNode): SurveyNode => ({ ...node, path: [...node.path], children: node.children.map(cloneNode) })

  const readRefArgument = (ref: unknown): StationRef => {
    if (typeof ref === 'string' || (Array.isArray(ref) && ref.every(part => typeof part === 'string'))) return ref as StationRef
    throw new ControllerError('invalid_argument', 'a station or survey is named by its path: a text, or a list of texts')
  }

  /** Shows or hides a survey; a host may hold the call apart from the controller. */
  function sectionVisible(ref: StationRef, visible: boolean): boolean {
    alive()
    const r = readRefArgument(ref)
    if (typeof visible !== 'boolean') throw new ControllerError('invalid_argument', 'visible is true or false')
    const now = shown()
    const survey = now && refsShown() ? now.index.survey(r) : null
    if (!now || survey === null) return false
    const { index } = now
    const ancestors: number[] = []
    for (let s = index.parentOf(survey); s >= 0; s = index.parentOf(s)) ancestors.unshift(s)
    if (visible) {
      // The surveys inside it are shown with it.
      for (const inner of index.inside(survey)) { hidden.delete(inner); ownHidden.delete(inner) }
      // A survey above it that is hidden stays hidden but for the way down to this one: the
      // surveys on the way keep their own legs and stations hidden, and every other survey
      // inside them stays hidden whole.
      const hiddenAbove = ancestors.findIndex(s => hidden.has(s))
      if (hiddenAbove >= 0) {
        const way = [...ancestors.slice(hiddenAbove), survey]
        for (let i = 0; i < way.length - 1; i++) {
          hidden.delete(way[i])
          ownHidden.add(way[i])
          for (const child of index.surveyNode(way[i]).children) {
            const childIndex = index.survey(child.path)!
            if (childIndex !== way[i + 1]) hidden.add(childIndex)
          }
        }
      }
    } else if (!ancestors.some(s => hidden.has(s))) {
      for (const inner of index.inside(survey)) { hidden.delete(inner); ownHidden.delete(inner) }
      hidden.add(survey)
    }
    applyHidden(index)
    return true
  }

  return {
    whenReady() {
      if (destroyed) return Promise.reject(new ControllerError('destroyed'))
      return readyPromise
    },

    getCapabilities() {
      alive()
      return ready
    },

    on(type, listener) {
      alive()
      if (!EVENTS.includes(type)) throw new ControllerError('invalid_argument', `there is no '${String(type)}' event`)
      if (typeof listener !== 'function') throw new ControllerError('invalid_argument', 'a listener is a function')
      let set = listeners.get(type)
      if (!set) listeners.set(type, set = new Set())
      const entry = listener as (event: never) => void
      set.add(entry)
      return () => { set.delete(entry) }
    },

    open(file) {
      if (destroyed) return Promise.reject(new ControllerError('destroyed'))
      const bytes = file?.bytes
      if (!file || typeof file.name !== 'string' || !(bytes instanceof ArrayBuffer || bytes instanceof Uint8Array)) {
        return Promise.reject(new ControllerError('invalid_argument', 'open takes { name, bytes }, bytes being an ArrayBuffer or a Uint8Array'))
      }
      const openId = ++openIds
      const format = extensionOf(file.name)
      // An open that cannot even start is answered after this call has returned, like every other
      // outcome of an open, and leaves an earlier one that is still under way alone.
      const refuse = (code: ErrorCode, detail?: string) => quiet(new Promise<never>((_, reject) => queueMicrotask(() => {
        reject(destroyed ? new ControllerError('cancelled') : fail(code, detail, openId))
      })))
      if (!Object.prototype.hasOwnProperty.call(FORMATS, format)) return refuse('unsupported_format', `no reader for '${format || file.name}'`)
      if (readyFailure) return refuse(readyFailure.code, readyFailure.detail)

      // A newer open replaces the one before it. Nothing went wrong, so no `error` event says so.
      const replaced = pending
      pending = null
      replaced?.reject(new ControllerError('superseded'))
      if (!replaced) optionsBeforeOpen = knownOptions
      // A first frame waited for, of the model on screen or of an open replaced, will not come.
      endDrawnWaiters('superseded')
      return quiet(new Promise<LoadedInfo>((resolve, reject) => {
        pending = { openId, file: new File([bytes as BlobPart], file.name), format, resolve, reject }
        start()
      }))
    },

    whenDrawn() {
      return later(() => {
        if (!pending && shownOpenId !== null && shownDrawn) return Promise.resolve({ openId: shownOpenId })
        const openId = pending ? pending.openId : shownOpenId
        if (openId === null) return Promise.reject(new ControllerError('no_model'))
        return quiet(new Promise<{ openId: number }>((resolve, reject) => { drawnWaiters.push({ openId, resolve, reject }) }))
      })
    },

    setChrome(level: ChromeLevel) {
      alive()
      const chrome = readChrome(level)
      link.update(host.stationPopupGiven ? { chrome } : { chrome, stationPopup: chrome !== 'none' })
    },

    setCompactToolbar(toolbar) {
      alive()
      link.update({ compactToolbar: readCompactToolbar(toolbar) })
    },

    getCompactToolbar() {
      alive()
      return link.getSettings().compactToolbar
    },

    setLanguage(code: string) {
      alive()
      link.update({ language: readLanguage(code) })
    },

    resize() {
      alive()
      link.instance()?.resize()
    },

    destroy() {
      if (destroyed) return
      destroyed = true
      const open = pending
      pending = null
      open?.reject(new ControllerError('cancelled'))
      endDrawnWaiters('cancelled')
      if (!ready && !readyFailure) rejectReady(new ControllerError('destroyed'))
      link.reports = {}
      listeners.clear()
      host.teardown()
    },

    // ── the model ──────────────────────────────────────────────────────────────

    close() {
      alive()
      const open = pending
      pending = null
      open?.reject(new ControllerError('cancelled'))
      endDrawnWaiters('cancelled')
      link.instance()?.close()
      if (open) tellWhatTheOpenChanged()
    },

    getOptions() {
      alive()
      const instance = link.instance()
      if (instance) return toViewOptions(instance.options())
      return { ...startingOptions }
    },

    setOptions(options) {
      alive()
      const { change, ignored } = readViewOptions(options)
      const patch = fromViewOptions(change)
      const instance = link.instance()
      if (instance) {
        knownOptions = toViewOptions({ ...instance.options(), ...patch })
        if (optionsBeforeOpen) optionsBeforeOpen = { ...optionsBeforeOpen, ...change }
        instance.setOptions(patch)
      } else {
        earlyOptions = { ...earlyOptions, ...patch }
        startingOptions = { ...startingOptions, ...change }
      }
      return { ignored }
    },

    setTheme(theme) {
      alive()
      const next = readTheme(theme)
      if (!sameTheme(next, link.getSettings().theme)) link.update({ theme: next })
    },

    // ── the camera ─────────────────────────────────────────────────────────────

    setView(name, options) {
      return later(() => {
        const animate = readAnimate(options)
        if (typeof name !== 'string' || !Object.prototype.hasOwnProperty.call(VIEWS, name)) {
          throw new ControllerError('invalid_argument', `a view is one of ${Object.keys(VIEWS).join(', ')}`)
        }
        const { model } = needModel()
        return quiet(moveCamera(model.cave, camera => camera.goToView(VIEWS[name], animate), () => undefined))
      })
    },

    resetView(options) {
      return later(() => {
        const animate = readAnimate(options)
        const { model } = needModel()
        return quiet(moveCamera(model.cave, camera => camera.goToView('reset', animate), () => undefined))
      })
    },

    getCamera() {
      alive()
      const now = shown()
      const pose = now ? link.instance()?.camera()?.getPose() : null
      return now && pose ? poseOf(now.model.cave, pose) : null
    },

    setCamera(pose) {
      alive()
      if (pose === null || typeof pose !== 'object' || Array.isArray(pose)) throw new ControllerError('invalid_argument', 'a camera pose is an object')
      const number = (key: string, value: unknown, check: (n: number) => boolean = () => true) => {
        if (value !== undefined && (typeof value !== 'number' || !Number.isFinite(value) || !check(value))) {
          throw new ControllerError('invalid_argument', `the pose's ${key} is not a usable number`)
        }
      }
      number('azimuth', pose.azimuth)
      number('polar', pose.polar, n => n >= 0 && n <= Math.PI)
      number('zoom', pose.zoom, n => n > 0)
      if (pose.target !== undefined) {
        if (pose.target === null || typeof pose.target !== 'object' || Array.isArray(pose.target)) throw new ControllerError('invalid_argument', "the pose's target is { x, y, z }")
        for (const axis of ['x', 'y', 'z'] as const) number(`target.${axis}`, pose.target[axis])
        if ([pose.target.x, pose.target.y, pose.target.z].some(v => v === undefined)) throw new ControllerError('invalid_argument', "the pose's target is { x, y, z }")
      }
      if (pose.projection !== undefined && pose.projection !== 'perspective' && pose.projection !== 'orthographic') {
        throw new ControllerError('invalid_argument', "the pose's projection is 'perspective' or 'orthographic'")
      }
      const now = shown()
      const instance = link.instance()
      const camera = instance?.camera()
      if (!now || !instance || !camera || !camera.getPose()) return false
      moves++
      if (pose.projection !== undefined) {
        const patch = { cameraProjection: pose.projection }
        knownOptions = toViewOptions({ ...instance.options(), ...patch })
        if (optionsBeforeOpen) optionsBeforeOpen = { ...optionsBeforeOpen, projection: pose.projection }
        instance.setOptions(patch)
      }
      const c = now.model.cave.centerOffset
      const target = pose.target && { x: pose.target.x - c.x, y: pose.target.z - c.z, z: -(pose.target.y - c.y) }
      // A pose given with a projection is set on the camera of that projection, once it is there.
      return camera.setPose({
        ...(pose.azimuth !== undefined ? { azimuth: pose.azimuth } : {}),
        ...(pose.polar !== undefined ? { polar: pose.polar } : {}),
        ...(pose.zoom !== undefined ? { zoom: clamp(pose.zoom, ZOOM_RANGE) } : {}),
        ...(target ? { target } : {}),
      }, pose.projection)
    },

    setFullscreen(on) {
      return later(() => {
        if (typeof on !== 'boolean') throw new ControllerError('invalid_argument', 'setFullscreen takes true or false')
        const mode = link.getSettings().fullscreen
        if (mode === 'off') return Promise.resolve(false)
        if (mode === 'host') {
          // Asked only when the screen is not already so, and not asked twice in a row: the host
          // answers a request with a change, which a request made a moment ago may still be waiting for.
          const now = performance.now()
          const asked = fullscreenAsked !== null && now - fullscreenAsked.at < FULLSCREEN_ANSWER_MS ? fullscreenAsked.on : null
          if (on !== inFullscreen(host.element) && on !== asked) {
            fullscreenAsked = { on, at: now }
            emit('fullscreen', { on, requested: true })
          }
          return Promise.resolve(false)
        }
        const instance = link.instance()
        return instance ? instance.fullscreen(on) : Promise.resolve(false)
      })
    },

    // ── stations and surveys ───────────────────────────────────────────────────

    getSurveyTree() {
      alive()
      const now = shown()
      return now?.index.tree ? cloneNode(now.index.tree) : null
    },

    getStations() {
      alive()
      return shown()?.index.stations ?? []
    },

    getStation(ref) {
      alive()
      return stationOf(readRefArgument(ref))?.info ?? null
    },

    resolveRef(text) {
      alive()
      if (typeof text !== 'string') throw new ControllerError('invalid_argument', 'resolveRef takes a text')
      return shown()?.index.resolve(text) ?? null
    },

    focusStation(ref, options) {
      return later(() => {
        const r = readRefArgument(ref)
        if (options !== undefined && (options === null || typeof options !== 'object')) throw new ControllerError('invalid_argument', 'the options are an object')
        if (Array.isArray(options)) throw new ControllerError('invalid_argument', 'the options are an object')
        const { mark, closeUp, span, animate } = options ?? {}
        if (span !== undefined && !(typeof span === 'number' && Number.isFinite(span) && span > 0)) {
          throw new ControllerError('invalid_argument', 'span is a number of metres above 0')
        }
        for (const [key, value] of [['mark', mark], ['closeUp', closeUp], ['animate', animate]] as const) {
          if (value !== undefined && typeof value !== 'boolean') throw new ControllerError('invalid_argument', `${key} is true or false`)
        }
        const { model } = namedModel()
        const found = stationOf(r)
        if (!found) throw new ControllerError('not_found')
        const instance = link.instance()!
        if (mark !== false) {
          instance.mark(found.index)
          marked = { cave: model.cave, ref: found.info.ref }
        }
        const label = model.cave.stationLabels[found.index]
        const point = { x: label.pos.x, y: label.pos.z, z: -label.pos.y }
        const reach = span !== undefined ? clamp(span, SPAN_RANGE) : (closeUp ? CLOSE_UP_SPAN : null)
        return quiet(moveCamera(model.cave, camera => camera.focusPoint(point, reach, animate !== false), () => found.info))
      })
    },

    focusSurvey(ref, options) {
      return later(() => {
        const r = readRefArgument(ref)
        const animate = readAnimate(options)
        const { model, index } = namedModel()
        const survey = index.survey(r)
        if (survey === null) throw new ControllerError('not_found')
        const node = cloneNode(index.surveyNode(survey))
        const box = index.sceneBounds(survey)
        if (!box) {
          // Nothing to frame: the call still takes the place of a move in flight.
          moves++
          link.instance()?.camera()?.stop()
          return Promise.resolve(node)
        }
        return quiet(moveCamera(model.cave, camera => camera.frameBox(box.min, box.max, animate), () => node))
      })
    },

    markStation(ref) {
      alive()
      const found = stationOf(readRefArgument(ref))
      const now = shown()
      if (!found || !refsShown() || !now) return false
      link.instance()?.mark(found.index)
      marked = { cave: now.model.cave, ref: found.info.ref }
      return true
    },

    clearMark() {
      alive()
      marked = null
      link.instance()?.mark(null)
    },

    setSectionVisible: (ref, visible) => sectionVisible(ref, visible),

    showAllSections(ref) {
      alive()
      const now = shown()
      if (ref === undefined) {
        hidden.clear()
        ownHidden.clear()
        if (now) applyHidden(now.index)
        return true
      }
      return sectionVisible(ref, true)
    },

    getHiddenSections() {
      alive()
      const now = shown()
      if (!now) return []
      return Array.from(hidden).sort((a, b) => a - b).map(s => now.index.surveyPath(s))
    },

    addLiveMarker: unsupported('addLiveMarker'),
    moveLiveMarker: unsupported('moveLiveMarker'),
    removeLiveMarker: unsupported('removeLiveMarker'),
    clearLiveMarkers: unsupported('clearLiveMarkers'),
    getLiveMarkers: unsupported('getLiveMarkers'),
    setLiveMarkerClusterLabel: unsupported('setLiveMarkerClusterLabel'),
    addTrail: unsupported('addTrail'),
    updateTrail: unsupported('updateTrail'),
    setTrailProgress: unsupported('setTrailProgress'),
    removeTrail: unsupported('removeTrail'),
    clearTrails: unsupported('clearTrails'),
    getTrails: unsupported('getTrails'),
    setStationMedia: unsupported('setStationMedia'),
    setStationMediaSource: unsupported('setStationMediaSource'),
    clearStationMedia: unsupported('clearStationMedia'),
    setStationMediaMarkers: unsupported('setStationMediaMarkers'),
    openMany: unsupportedLater('openMany'),
    getSectionBounds: unsupported('getSectionBounds'),
    getSectionColor: unsupported('getSectionColor'),
    beginCapture: unsupported('beginCapture'),
    captureFrame: unsupported('captureFrame'),
    endCapture: unsupported('endCapture'),
    isCapturing: unsupported('isCapturing'),
    getStationSplays: unsupported('getStationSplays'),
    getScreenPosition: unsupported('getScreenPosition'),
  }
}

export type { StationInfo }
