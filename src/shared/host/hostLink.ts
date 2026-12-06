import type { Language } from '@shared/i18n'

// What passes between an instance of the application and the code that mounted it into a host
// page. The mounting code decides how the instance looks and hands it models; the instance reports
// how each model fared and which station was clicked. Everything that crosses is plain data, so
// that neither side holds the other's objects.

/** How much of the application's own interface an instance shows. */
export type HostChrome = 'full' | 'none'

export interface HostSettings {
  chrome: HostChrome
  /** The interface language; the browser's language and any remembered choice are not consulted. */
  language: Language
  /** Whether the instance offers its own ways of opening a model: a file chooser, a drop, the samples. */
  fileControls: boolean
  /** Whether the drawing surface keeps its pixels after a frame, for a host that reads it back. */
  preserveDrawingBuffer: boolean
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

/** What the mounting code may ask of a running instance. */
export interface InstanceHandle {
  /** Opens a model. `openId` comes back with the report of how it fared. */
  open(openId: number, file: File): void
  /** Sizes the drawing surface to its element as it is now, and draws. */
  resize(): void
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
