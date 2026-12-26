import type { Language } from '@shared/i18n'
import type { ParsedCave, ViewerOptions } from '@shared/types'
import type { CameraDriver, ScenePose, ViewReason } from '@shared/components/HostCamera'

// What passes between an instance of the application and the code that mounted it into a host
// page. The mounting code decides how the instance looks and hands it models; the instance reports
// how each model fared and which station was clicked. Everything that crosses is plain data, so
// that neither side holds the other's objects.

/** How much of the application's own interface an instance shows. */
export type HostChrome = 'full' | 'compact' | 'none'

/** The controls the compact strip can hold. */
export type StripControl =
  | 'stations' | 'stationLabels' | 'splays' | 'walls' | 'scraps' | 'entrances'
  | 'viewPlan' | 'viewNorth' | 'viewEast' | 'viewSouth' | 'viewWest'
  | 'projection' | 'shading' | 'fullscreen' | 'fullInterface' | 'about' | 'slimToolbar'

/** The two rows the compact interface can show: the small strip, or the slim toolbar grown from it. */
export type CompactToolbar = 'strip' | 'slim'

/** The look an instance is drawn in: the dark or the light one, with colours of the host's own. */
export interface HostTheme {
  base: 'dark' | 'light'
  colors: Partial<Record<'background' | 'legs' | 'splays' | 'stations' | 'stationLabels' | 'scraps' | 'box', string>>
}

export interface HostSettings {
  chrome: HostChrome
  /** The interface language; the browser's language and any remembered choice are not consulted. */
  language: Language
  /** Whether the instance offers its own ways of opening a model: a file chooser, a drop, the samples. */
  fileControls: boolean
  /** Whether the drawing surface keeps its pixels after a frame, for a host that reads it back. */
  preserveDrawingBuffer: boolean
  /** The controls of the compact strip, in order; null lets the instance choose by its width. */
  compactControls: readonly StripControl[] | null
  toolbarPlacement: 'top' | 'bottom'
  /** Which row the compact interface shows; the reader switches it with the `slimToolbar` control. */
  compactToolbar: CompactToolbar
  /** What the fullscreen controls do: the instance's element fills the screen, the host is asked, or nothing. */
  fullscreen: 'self' | 'host' | 'off'
  /** Whether the compact strip offers to open the whole interface elsewhere: 'host' asks the host to, 'off' offers nothing. */
  fullInterface: 'host' | 'off'
  /** Which groups of the full interface's controls are offered; one that is false is left out wherever it appears. */
  fullControls: FullControlGroups
  /** Whether a click on a station also opens the instance's own station card. */
  stationPopup: boolean
  /** Read once, when a drawing surface is made. */
  pixelRatioCap: number
  powerPreference: WebGLPowerPreference
  theme: HostTheme
  /** What the instance's options start from: read once, when it starts. */
  initialOptions: Partial<ViewerOptions>
}

/** The groups of the full interface's controls a host may leave out. */
export interface FullControlGroups {
  /** What saves a file through a download. */
  export: boolean
  /** What opens a file chooser to add an image or a terrain file to the surface. */
  surfaceImage: boolean
  /** The buttons that change the interface language. */
  languages: boolean
}

export const ALL_FULL_CONTROLS: FullControlGroups = Object.freeze({ export: true, surfaceImage: true, languages: true })

/** The settings of an instance a host mounts, where it says nothing else. */
export function hostSettings(given: Pick<HostSettings, 'chrome' | 'language' | 'fileControls' | 'preserveDrawingBuffer'> & Partial<HostSettings>): HostSettings {
  return {
    compactControls: null,
    toolbarPlacement: 'top',
    compactToolbar: 'strip',
    fullscreen: 'self',
    fullInterface: 'off',
    fullControls: ALL_FULL_CONTROLS,
    stationPopup: given.chrome !== 'none',
    pixelRatioCap: 1.5,
    powerPreference: 'default',
    theme: { base: 'dark', colors: {} },
    initialOptions: {},
    ...given,
  }
}

/** Why a model could not be shown. */
export type LoadFailureCode = 'unreadable' | 'empty_model' | 'worker_failed' | 'internal'

/**
 * A failure to load a model, carrying its kind beside the sentence the application shows.
 * `detail` says the same in English for a log, where the sentence is in another language.
 */
export class LoadFailure extends Error {
  readonly detail: string

  constructor(readonly code: LoadFailureCode, message: string, detail?: string) {
    super(message)
    this.name = 'LoadFailure'
    this.detail = detail ?? message
  }
}

export interface ModelBounds { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } }

/** What a model that was read holds, as the instance reports it. */
export interface LoadedReport {
  name: string
  /** The extension that picked the reader, with its dot. */
  format: string
  /** Stations that have a name. */
  stations: number
  /** Legs of every kind, splays included. */
  segments: number
  /** The kinds of thing the model has something of: see `modelLayers`. */
  layers: string[]
  /** In the file's own coordinates. */
  bounds: ModelBounds
}

/** A clicked station, as the instance reports it. */
export interface StationReport {
  /** The station's own short name. */
  name: string
  /** The names of the surveys it lies in, from the outermost, then its own; null where the format keeps none. */
  path: string[] | null
  /** Therion's spelling, `name@inner.outer`, where the format keeps the surveys. */
  qualifiedName?: string
  /** The file's own coordinates, metres: east, north, up. */
  x: number
  y: number
  z: number
  pointer: 'mouse' | 'touch' | 'pen'
}

/** The model an instance shows, as the mounting code may read it. */
export interface ShownModel {
  openId: number | undefined
  name: string
  format: string
  cave: ParsedCave
}

/** What the mounting code may ask of a running instance. */
export interface InstanceHandle {
  /** Opens a model. `openId` comes back with the report of how it fared. */
  open(openId: number, file: File): void
  /** Sizes the drawing surface to its element as it is now, and draws. */
  resize(): void
  /** Takes the model off, and ends a load under way. */
  close(): void
  /** The model shown, or null while there is none (a load under way included). */
  model(): ShownModel | null
  /** The options as they are now, a change just asked for included. */
  options(): ViewerOptions
  setOptions(change: Partial<ViewerOptions>): void
  /** The camera, while a model is drawn. */
  camera(): CameraDriver | null
  /** Marks one station, by its place in the model's lists, or none. */
  mark(station: number | null): void
  /** The surveys whose legs, stations and scraps are not drawn, by their place in the model's list. */
  hide(surveys: ReadonlySet<number>): void
  /** Puts the instance's element into the screen's whole area, or takes it out. */
  fullscreen(on: boolean): Promise<boolean>
}

/** A clicked passage leg, as the instance reports it: the stations at its ends and its survey. */
export interface LegReport {
  from: StationReport | null
  to: StationReport | null
  /** The path of the survey it was measured in, where the format keeps one. */
  survey: string[] | null
  pointer: 'mouse' | 'touch' | 'pen'
}

/** What an instance tells the code that mounted it. */
export interface HostReports {
  /** The instance is running and may be handed a model. */
  attached(): void
  loaded(openId: number, report: LoadedReport): void
  failed(openId: number, code: LoadFailureCode, detail: string): void
  /** A load the driving code asked for was overtaken by one the reader started with the instance's own controls. */
  overtaken(openId: number): void
  /** A model the reader opened with the instance's own controls is shown, or could not be. */
  readerLoaded(report: LoadedReport): void
  readerFailed(code: LoadFailureCode, detail: string): void
  station(report: StationReport): void
  /** Something went wrong outside a load: the drawing context was lost, or drawing failed. */
  problem(code: 'context_lost' | 'internal', detail: string): void
  /** Which part of a load the driving code asked for is under way; `fraction` where it is known. */
  progress(openId: number, phase: 'reading' | 'parsing' | 'building', fraction?: number): void
  /** The model on screen was taken off. */
  closed(): void
  /** The first frame of a model has been drawn. */
  drawn(openId: number | undefined): void
  leg(report: LegReport): void
  /** An entrance marker was clicked; `label` is what it says. */
  entrance(report: StationReport, label: string): void
  /** The camera has come to rest after a move; the pose in the scene's terms. */
  view(pose: ScenePose, reason: ViewReason): void
  /** The options changed, by whatever way. */
  options(options: ViewerOptions): void
  /** The instance's element went into the whole screen or came out, or (`requested`) its control asked the host to. */
  fullscreen(on: boolean, requested?: boolean): void
  /** The reader asked, with the compact strip's control, for the whole interface in a window of the host's. */
  fullInterface(): void
  /** The reader switched the compact interface between the small strip and the slim toolbar. */
  compactToolbar(toolbar: CompactToolbar): void
}

/**
 * One instance's link to the code that mounted it. The mounting code keeps the settings current
 * (`update`) and listens (`reports`); the instance reads the settings, registers what may be asked
 * of it (`attach`) and reports.
 */
export class HostLink {
  private settings: HostSettings
  private readonly listeners = new Set<() => void>()
  private handle: InstanceHandle | null = null
  reports: Partial<HostReports> = {}

  constructor(settings: HostSettings) {
    this.settings = settings
  }

  /** The current settings; the same object until one of them changes. */
  getSettings = (): HostSettings => this.settings

  /** Calls `listener` whenever a setting changes; the answer stops it. */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  update(change: Partial<HostSettings>) {
    const next = { ...this.settings, ...change }
    const keys = Object.keys(next) as (keyof HostSettings)[]
    if (keys.every(key => next[key] === this.settings[key])) return
    this.settings = next
    for (const listener of Array.from(this.listeners)) listener()
  }

  /** Called by the instance once it runs; the answer withdraws the handle again. */
  attach(handle: InstanceHandle): () => void {
    this.handle = handle
    this.reports.attached?.()
    return () => { if (this.handle === handle) this.handle = null }
  }

  /** The running instance, or null before it has started and after it has gone. */
  instance(): InstanceHandle | null {
    return this.handle
  }
}
