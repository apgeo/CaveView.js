import { describe, expect, it } from 'vitest'
import type { ViewerOptions } from '@shared/types'
import { ControllerError } from '../api'
import {
  changedOptions, fromViewOptions, HONOURED, readCompactControls, readDisplayOptions, readFullControls, readTheme, readViewOptions, themeColours, toViewOptions,
} from '../viewOptions'

const viewer = (change: Partial<ViewerOptions> = {}) => ({
  showCenterline: true, showSplay: false, showStations: true, showStationNames: false, showEntrances: true, enableSplayWalls: false,
  showScraps: true, showBoundingBox: false, showGrid: false, traverseAltitude: true, cameraProjection: 'perspective',
  autoRotate: false, autoRotateSpeed: 2, ...change,
} as ViewerOptions)
const code = (run: () => unknown) => { try { run(); return 'ok' } catch (e) { return (e as ControllerError).code } }

describe('the options as a host reads them', () => {
  it('are the viewer\'s own under a host\'s names, the slow turn\'s speed from -1 to 1', () => {
    expect(toViewOptions(viewer())).toMatchObject({
      legs: true, splays: false, surfaceLegs: false, stations: true, stationLabels: false, entrances: true, walls: false, scraps: true,
      box: false, grid: false, hud: true, shading: 'height', projection: 'perspective', autoRotate: false, autoRotateSpeed: 0.5, stationLabelScale: 1,
    })
    expect(toViewOptions(viewer({ traverseAltitude: false })).shading).toBe('single')
    expect(toViewOptions(viewer({ legShading: 'depth' })).shading).toBe('depth')
  })

  it('go back into the viewer\'s terms, and a colouring keeps the height switch saying whether it is by height', () => {
    expect(fromViewOptions({ legs: false, shading: 'survey', autoRotateSpeed: -0.25, walls: true, hud: false })).toEqual({
      showCenterline: false, legShading: 'survey', traverseAltitude: false, autoRotateSpeed: -1, enableSplayWalls: true, showHud: false,
    })
    expect(fromViewOptions({ shading: 'height' })).toEqual({ legShading: 'height', traverseAltitude: true })
    // Every honoured key comes back as it went in.
    const all = toViewOptions(viewer({ legShading: 'length', stationLabelScale: 1.5, showHud: false, showSurfaceLegs: true }))
    const round = toViewOptions({ ...viewer(), ...fromViewOptions(all) })
    for (const key of HONOURED) expect(round[key], key).toEqual(all[key])
  })

  it('name the keys that changed', () => {
    expect(changedOptions(toViewOptions(viewer()), toViewOptions(viewer({ showSplay: true, legShading: 'survey' })))).toEqual({ splays: true, shading: 'survey' })
  })
})

describe('a host\'s change', () => {
  it('keeps the honoured keys and names the others as ignored', () => {
    expect(readViewOptions({ splays: true, terrain: true, verticalScale: 2, nonsense: 1 })).toEqual({
      change: { splays: true }, ignored: ['terrain', 'verticalScale', 'nonsense'],
    })
  })

  it('is refused whole for a value of the wrong kind', () => {
    for (const bad of [null, 'x', [], { splays: 'yes' }, { shading: 'rainbow' }, { projection: 'fisheye' }, { autoRotateSpeed: 2 },
      { autoRotateSpeed: Number.NaN }, { stationLabelScale: 0 }, { stationLabelScale: 11 }]) {
      expect(code(() => readViewOptions(bad)), JSON.stringify(bad)).toBe('invalid_argument')
    }
  })
})

describe('a theme', () => {
  it('is dark, light, or either with colours replaced', () => {
    expect(readTheme('light')).toEqual({ base: 'light', colors: {} })
    expect(readTheme({ base: 'dark', colors: { legs: '#ff0000', background: '#fff' } })).toEqual({ base: 'dark', colors: { legs: '#ff0000', background: '#ffffff' } })
    for (const bad of ['blue', null, { base: 'grey' }, { base: 'dark', colors: { legs: 'not a colour' } }, { base: 'dark', colors: { sky: '#fff' } }]) {
      expect(code(() => readTheme(bad)), JSON.stringify(bad)).toBe('invalid_argument')
    }
  })

  it('puts its colours into the viewer\'s terms, a background as one colour', () => {
    expect(themeColours({ base: 'dark', colors: { background: '#ffffff', legs: '#123456', box: '#000' } })).toEqual({
      colorBackground: '#ffffff', colorBackground2: undefined, colorTraverse: '#123456', colorTraverseTube: '#123456', colorBoundingBox: '#000',
    })
  })
})

describe('the display options of mount', () => {
  it('take their defaults, and refuse what is not one of their values', () => {
    expect(readDisplayOptions({})).toEqual({
      pixelRatioCap: 1.5, powerPreference: 'default', toolbarPlacement: 'top', compactToolbar: 'strip', fullscreen: 'self', fullInterface: 'off', stationPopup: undefined,
      compactControls: null, fullControls: { export: true, surfaceImage: true, languages: true }, theme: { base: 'dark', colors: {} },
    })
    for (const bad of [{ pixelRatioCap: 0.2 }, { pixelRatioCap: '2' }, { powerPreference: 'max' }, { toolbarPlacement: 'left' },
      { fullscreen: 'yes' }, { fullInterface: 'self' }, { fullInterface: true }, { stationPopup: 1 }, { compactControls: ['viewPlan', 'viewPlan'] }, { compactControls: ['zoom'] }, { compactControls: 'viewPlan' }, { compactToolbar: 'wide' }, { compactToolbar: true }]) {
      expect(code(() => readDisplayOptions(bad as never)), JSON.stringify(bad)).toBe('invalid_argument')
    }
    expect(readCompactControls(['viewPlan', 'shading'])).toEqual(['viewPlan', 'shading'])
    expect(readDisplayOptions({ fullInterface: 'host' }).fullInterface).toBe('host')
    expect(readCompactControls(['fullInterface', 'fullscreen'])).toEqual(['fullInterface', 'fullscreen'])
    expect(readDisplayOptions({ compactToolbar: 'slim' }).compactToolbar).toBe('slim')
    expect(readCompactControls(['stations', 'slimToolbar'])).toEqual(['stations', 'slimToolbar'])
  })
})

describe('the full interface\'s controls a host leaves out', () => {
  it('are all offered when the host says nothing, and each one it names false is left out', () => {
    const all = { export: true, surfaceImage: true, languages: true }
    expect(readFullControls(undefined)).toEqual(all)
    expect(readFullControls({})).toEqual(all)
    expect(readFullControls({ export: false })).toEqual({ ...all, export: false })
    expect(readFullControls({ surfaceImage: false, languages: false })).toEqual({ export: true, surfaceImage: false, languages: false })
    expect(readFullControls({ export: true, surfaceImage: undefined })).toEqual(all)
    expect(readDisplayOptions({ fullControls: { languages: false } }).fullControls).toEqual({ ...all, languages: false })
  })

  it('refuse a key that is no group and a value that is not true or false', () => {
    for (const bad of [null, true, 'export', ['export'], { exports: false }, { recording: false }, { export: 'no' }, { languages: 0 },
      { surfaceImage: null }]) {
      expect(code(() => readFullControls(bad)), JSON.stringify(bad)).toBe('invalid_argument')
      expect(code(() => readDisplayOptions({ fullControls: bad } as never)), JSON.stringify(bad)).toBe('invalid_argument')
    }
  })

  it('are a copy the host cannot change afterwards', () => {
    const given = { export: false }
    const read = readFullControls(given)
    given.export = true
    expect(read.export).toBe(false)
    expect(Object.isFrozen(read)).toBe(true)
  })
})
