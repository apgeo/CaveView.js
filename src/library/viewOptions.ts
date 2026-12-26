import { ALL_FULL_CONTROLS, type FullControlGroups, type HostTheme, type StripControl } from '@shared/host/hostLink'
import type { LegShading, ViewerOptions } from '@shared/types'
import { legShadingOf } from '@shared/utils/legShading'
export { themeColours } from '@shared/host/theme'
import { readColour } from './colour'
import { ControllerError, type CompactControl, type CompactToolbar, type MountOptions, type Shading, type Theme, type ViewOptions } from './api'

// The options a host reads and sets, put into the viewer's own terms and back. A host's names are
// the ones CaveView, ThIDE and the plugin already use; the viewer's are its application's.

/** The colourings this build draws, in the order a chooser offers them. */
export const SHADINGS: readonly Shading[] = ['single', 'height', 'depth', 'survey', 'length', 'inclination']

/** The option keys this build honours. */
export const HONOURED: readonly (keyof ViewOptions)[] = [
  'legs', 'splays', 'surfaceLegs', 'stations', 'stationLabels', 'entrances', 'walls', 'scraps', 'box', 'grid', 'hud',
  'shading', 'projection', 'autoRotate', 'autoRotateSpeed', 'stationLabelScale',
]

const FLAGS = ['legs', 'splays', 'surfaceLegs', 'stations', 'stationLabels', 'entrances', 'walls', 'scraps', 'box', 'grid', 'hud', 'autoRotate'] as const

// The slow turn's speed as a host gives it, -1 to 1, against the viewer's own: 0.5 is the speed
// the application turns at by itself.
const TURN = 4

/** What a viewer mounted by a host starts with that the application by itself does not. */
export const HOSTED_DEFAULTS: Partial<ViewerOptions> = {
  // One colour, with the other colourings a choice (a host's page sets its own look).
  legShading: 'single',
  traverseAltitude: false,
  // Only the entrances the file flags, the ones a host is told of.
  entrancesFromFile: true,
}

/** The options as a host reads them. Keys this build does not honour answer their neutral value. */
export function toViewOptions(o: ViewerOptions): ViewOptions {
  return {
    legs: o.showCenterline !== false,
    splays: o.showSplay,
    surfaceLegs: o.showSurfaceLegs === true,
    stations: o.showStations,
    stationLabels: o.showStationNames,
    entrances: o.showEntrances,
    walls: o.enableSplayWalls === true,
    scraps: o.showScraps,
    box: o.showBoundingBox,
    grid: o.showGrid,
    hud: o.showHud !== false,
    shading: legShadingOf(o),
    projection: o.cameraProjection ?? 'perspective',
    autoRotate: o.autoRotate,
    autoRotateSpeed: Math.max(-1, Math.min(1, o.autoRotateSpeed / TURN)),
    stationLabelScale: o.stationLabelScale ?? 1,
    verticalScale: 1,
    lineWidth: 1,
    terrain: false,
    liveMarkerLabels: true,
    liveMarkerLabelSize: null,
    liveMarkerLabelBacking: true,
    liveMarkerMoveTime: 0,
    liveMarkerClusterLabel: 'count',
  }
}

/** A host's change, in the viewer's terms. The values are checked already (`readViewOptions`). */
export function fromViewOptions(change: Partial<ViewOptions>): Partial<ViewerOptions> {
  const out: Partial<ViewerOptions> = {}
  if (change.legs !== undefined) out.showCenterline = change.legs
  if (change.splays !== undefined) out.showSplay = change.splays
  if (change.surfaceLegs !== undefined) out.showSurfaceLegs = change.surfaceLegs
  if (change.stations !== undefined) out.showStations = change.stations
  if (change.stationLabels !== undefined) out.showStationNames = change.stationLabels
  if (change.entrances !== undefined) out.showEntrances = change.entrances
  if (change.walls !== undefined) out.enableSplayWalls = change.walls
  if (change.scraps !== undefined) out.showScraps = change.scraps
  if (change.box !== undefined) out.showBoundingBox = change.box
  if (change.grid !== undefined) out.showGrid = change.grid
  if (change.hud !== undefined) out.showHud = change.hud
  if (change.shading !== undefined) {
    out.legShading = change.shading as LegShading
    // The application's own height switch keeps saying whether the legs are coloured by height.
    out.traverseAltitude = change.shading === 'height'
  }
  if (change.projection !== undefined) out.cameraProjection = change.projection
  if (change.autoRotate !== undefined) out.autoRotate = change.autoRotate
  if (change.autoRotateSpeed !== undefined) out.autoRotateSpeed = change.autoRotateSpeed * TURN
  if (change.stationLabelScale !== undefined) out.stationLabelScale = change.stationLabelScale
  return out
}

function fail(detail: string): never {
  throw new ControllerError('invalid_argument', detail)
}

/**
 * Checks a host's change: the keys this build honours, with values of the right kind, and the rest
 * named as ignored. Throws `invalid_argument` for a value of the wrong kind, before anything is changed.
 */
export function readViewOptions(input: unknown): { change: Partial<ViewOptions>; ignored: string[] } {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) fail('the options are an object')
  const change: Record<string, unknown> = {}
  const ignored: string[] = []
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (!(HONOURED as readonly string[]).includes(key)) { ignored.push(key); continue }
    if (value === undefined) continue
    if ((FLAGS as readonly string[]).includes(key)) {
      if (typeof value !== 'boolean') fail(`${key} is true or false`)
    } else if (key === 'shading') {
      if (!(SHADINGS as readonly unknown[]).includes(value)) fail(`shading is one of ${SHADINGS.join(', ')}`)
    } else if (key === 'projection') {
      if (value !== 'perspective' && value !== 'orthographic') fail("projection is 'perspective' or 'orthographic'")
    } else if (key === 'autoRotateSpeed') {
      if (typeof value !== 'number' || !Number.isFinite(value) || value < -1 || value > 1) fail('autoRotateSpeed is a number from -1 to 1')
    } else if (key === 'stationLabelScale') {
      if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > 10) fail('stationLabelScale is a number above 0, up to 10')
    }
    change[key] = value
  }
  return { change: change as Partial<ViewOptions>, ignored }
}

/** The keys whose values differ between two readings. */
export function changedOptions(before: ViewOptions, after: ViewOptions): Partial<ViewOptions> {
  const changed: Record<string, unknown> = {}
  for (const key of HONOURED) if (before[key] !== after[key]) changed[key] = after[key]
  return changed as Partial<ViewOptions>
}

const THEME_KEYS = ['background', 'legs', 'splays', 'stations', 'stationLabels', 'scraps', 'box'] as const

/** A host's theme, checked: 'dark', 'light' or either with colours replaced. */
export function readTheme(theme: unknown): HostTheme {
  if (theme === 'dark' || theme === 'light') return { base: theme, colors: {} }
  if (theme === null || typeof theme !== 'object' || Array.isArray(theme)) fail("a theme is 'dark', 'light' or { base, colors }")
  const { base, colors } = theme as { base?: unknown; colors?: unknown }
  if (base !== 'dark' && base !== 'light') fail("a theme's base is 'dark' or 'light'")
  const out: HostTheme['colors'] = {}
  if (colors !== undefined) {
    if (colors === null || typeof colors !== 'object' || Array.isArray(colors)) fail("a theme's colours are an object")
    for (const [key, value] of Object.entries(colors as Record<string, unknown>)) {
      if (!(THEME_KEYS as readonly string[]).includes(key)) fail(`a theme has no colour '${key}'`)
      if (value === undefined) continue
      // Only the plain forms, passed on as #rrggbb: what reaches a stylesheet or the 3D drawing
      // can make neither fetch anything nor depend on the element it lands on.
      const colour = readColour(value)
      if (colour === null) fail(`the theme's ${key} is not a colour: #rgb, #rrggbb, rgb(), rgba(), hsl(), hsla() or a colour name`)
      out[key as typeof THEME_KEYS[number]] = colour
    }
  }
  return { base: base as 'dark' | 'light', colors: out }
}

export function sameTheme(a: HostTheme, b: HostTheme): boolean {
  return a.base === b.base && THEME_KEYS.every(key => a.colors[key] === b.colors[key])
}

export const COMPACT_CONTROLS: readonly CompactControl[] = [
  'stations', 'stationLabels', 'splays', 'walls', 'scraps', 'entrances',
  'viewPlan', 'viewNorth', 'viewEast', 'viewSouth', 'viewWest', 'projection', 'shading', 'fullscreen', 'fullInterface', 'about', 'slimToolbar',
]

export function readCompactControls(list: unknown): readonly StripControl[] | null {
  if (list === undefined) return null
  if (!Array.isArray(list)) fail('compactControls is a list')
  const seen = new Set<string>()
  for (const item of list as unknown[]) {
    if (!(COMPACT_CONTROLS as readonly unknown[]).includes(item)) fail(`there is no compact control '${String(item)}'`)
    if (seen.has(item as string)) fail(`compact control '${String(item)}' is named twice`)
    seen.add(item as string)
  }
  return Object.freeze([...(list as StripControl[])])
}

export function readCompactToolbar(value: unknown, what = 'a compact toolbar'): CompactToolbar {
  if (value === undefined && what === 'compactToolbar') return 'strip'
  if (value !== 'strip' && value !== 'slim') fail(`${what} is 'strip' or 'slim'`)
  return value as CompactToolbar
}

const FULL_CONTROL_GROUPS = ['export', 'surfaceImage', 'languages'] as const

/** The groups of the full interface's controls a host offers: each left out or true is offered. */
export function readFullControls(given: unknown): FullControlGroups {
  if (given === undefined) return ALL_FULL_CONTROLS
  if (given === null || typeof given !== 'object' || Array.isArray(given)) fail('fullControls is an object of true or false values')
  const out = { ...ALL_FULL_CONTROLS }
  for (const [key, value] of Object.entries(given as Record<string, unknown>)) {
    if (!(FULL_CONTROL_GROUPS as readonly string[]).includes(key)) fail(`fullControls has no group '${key}'`)
    if (value === undefined) continue
    if (typeof value !== 'boolean') fail(`fullControls.${key} is true or false`)
    out[key as typeof FULL_CONTROL_GROUPS[number]] = value
  }
  return Object.freeze(out)
}

/** The display options of `mount`, checked; what is left out takes its default. */
export function readDisplayOptions(options: MountOptions) {
  const oneOf = <T extends string>(key: string, value: unknown, allowed: readonly T[], fallback: T): T => {
    if (value === undefined) return fallback
    if (!(allowed as readonly unknown[]).includes(value)) fail(`${key} is one of ${allowed.join(', ')}`)
    return value as T
  }
  const cap = options.pixelRatioCap
  if (cap !== undefined && (typeof cap !== 'number' || !Number.isFinite(cap) || cap < 0.5 || cap > 4)) fail('pixelRatioCap is a number from 0.5 to 4')
  if (options.stationPopup !== undefined && typeof options.stationPopup !== 'boolean') fail('stationPopup is true or false')
  return {
    pixelRatioCap: cap ?? 1.5,
    powerPreference: oneOf('powerPreference', options.powerPreference, ['default', 'high-performance', 'low-power'] as const, 'default'),
    toolbarPlacement: oneOf('toolbarPlacement', options.toolbarPlacement, ['top', 'bottom'] as const, 'top'),
    compactToolbar: readCompactToolbar(options.compactToolbar, 'compactToolbar'),
    fullscreen: oneOf('fullscreen', options.fullscreen, ['self', 'host', 'off'] as const, 'self'),
    fullInterface: oneOf('fullInterface', options.fullInterface, ['host', 'off'] as const, 'off'),
    stationPopup: options.stationPopup,
    compactControls: readCompactControls(options.compactControls),
    fullControls: readFullControls(options.fullControls),
    theme: readTheme(options.theme ?? 'dark'),
  }
}

export type { Theme }
