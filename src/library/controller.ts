import { languages, type Language } from '@shared/i18n'
import type { HostLink, LoadedReport, StationReport } from '@shared/host/hostLink'
import {
  API_VERSION, ControllerError,
  type ChromeLevel, type Controller, type ControllerEvents, type ErrorCode, type ErrorInfo,
  type LoadedInfo, type ReadyInfo, type StationPick, type ViewOptions,
} from './api'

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
export const CAPABILITIES: readonly string[] = fixed(['open', 'chrome.full', 'chrome.none', 'language', 'stationPick'])

export const LANGUAGES: readonly Language[] = fixed(Object.keys(languages) as Language[])

const EVENTS: readonly (keyof ControllerEvents)[] = [
  'ready', 'loaded', 'error', 'station', 'progress', 'closed', 'leg', 'entrance', 'view', 'options',
  'fullscreen', 'liveMarker', 'mediaOpen',
]

/** The language a host's code stands for: its catalogue, or English where there is none. */
export function readLanguage(code: unknown): Language {
  if (typeof code !== 'string') throw new ControllerError('invalid_argument', 'a language is a two-letter code')
  const short = code.trim().toLowerCase().split(/[-_]/)[0]
  return (LANGUAGES as string[]).includes(short) ? short as Language : 'en'
}

/** The interface level a host asked for, where this build has it. */
export function readChrome(level: unknown): 'full' | 'none' {
  if (level === 'full' || level === 'none') return level
  if (level === 'compact') throw new ControllerError('unsupported', "this build has no 'compact' interface")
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
  let warnedOfHeight = false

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

  function becomeReady() {
    if (destroyed || ready || readyFailure) return
    ready = fixed<ReadyInfo>({
      api: API_VERSION,
      viewer: 'dankez-caveview',
      version: host.version,
      capabilities: CAPABILITIES,
      formats: FORMATS,
      languages: LANGUAGES,
      shadings: [],
      options: [],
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

  link.reports = {
    attached() {
      // `ready` never comes inside `mount()`, nor inside the task that started the instance.
      if (!ready) setTimeout(becomeReady, 0)
      else start()
    },
    loaded: (openId: number, report: LoadedReport) => afterRendering(() => {
      const open = pending
      if (!open || open.openId !== openId) return
      pending = null
      shownFormat = report.format
      const info = describe(openId, report)
      warnOfHeight()
      emit('loaded', info)
      open.resolve(info)
    }),
    failed(openId, code, detail) {
      const open = pending
      if (!open || open.openId !== openId) return
      pending = null
      open.reject(fail(code, detail, openId))
    },
    // The reader opened a model with the viewer's own controls (a host that asked for them): it
    // takes the place of an open of the host's that was under way, and is reported like one, under
    // the next number.
    overtaken(openId) {
      const open = pending
      if (!open || open.openId !== openId) return
      pending = null
      open.reject(new ControllerError('superseded'))
    },
    readerLoaded: report => afterRendering(() => {
      shownFormat = report.format
      emit('loaded', describe(++openIds, report))
    }),
    readerFailed(code, detail) {
      fail(code, detail, ++openIds)
    },
    station(report: StationReport) {
      // A name a host may store exists only where the format gives full station names.
      const named = shownFormat !== null && FORMATS[shownFormat]?.stationRefs === true && report.path !== null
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
      emit('station', pick)
    },
    problem: (code, detail) => afterRendering(() => { fail(code, detail) }),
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

  /** A member this build does not have yet, answering at once. */
  const unsupported = (name: string) => (): never => {
    alive()
    throw new ControllerError('unsupported', `${name} is not in this build`)
  }
  /** The same for a member that returns a promise. */
  const unsupportedLater = (name: string) => (): Promise<never> =>
    Promise.reject(new ControllerError(destroyed ? 'destroyed' : 'unsupported', destroyed ? undefined : `${name} is not in this build`))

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
      return quiet(new Promise<LoadedInfo>((resolve, reject) => {
        pending = { openId, file: new File([bytes as BlobPart], file.name), format, resolve, reject }
        start()
      }))
    },

    setChrome(level: ChromeLevel) {
      alive()
      link.update({ chrome: readChrome(level) })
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
      if (!ready && !readyFailure) rejectReady(new ControllerError('destroyed'))
      link.reports = {}
      listeners.clear()
      host.teardown()
    },

    close: unsupported('close'),
    getOptions: unsupported('getOptions'),
    setOptions: unsupported('setOptions'),
    setTheme: unsupported('setTheme'),
    setView: unsupportedLater('setView'),
    resetView: unsupportedLater('resetView'),
    getCamera: unsupported('getCamera'),
    setCamera: unsupported('setCamera'),
    setFullscreen: unsupportedLater('setFullscreen'),
    getSurveyTree: unsupported('getSurveyTree'),
    getStations: unsupported('getStations'),
    getStation: unsupported('getStation'),
    resolveRef: unsupported('resolveRef'),
    focusStation: unsupportedLater('focusStation'),
    focusSurvey: unsupportedLater('focusSurvey'),
    markStation: unsupported('markStation'),
    clearMark: unsupported('clearMark'),
    setSectionVisible: unsupported('setSectionVisible'),
    showAllSections: unsupported('showAllSections'),
    getHiddenSections: unsupported('getHiddenSections'),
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
