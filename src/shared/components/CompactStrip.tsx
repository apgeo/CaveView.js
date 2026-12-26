import { memo, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  Box, Check, CircleDot, DoorOpen, ExternalLink, Eye, Info, Layers, Map, Maximize, Minimize, MoveDown, MoveLeft, MoveRight, MoveUp,
  Palette, Radio, Shapes, Tags, Cylinder,
  Axis3d, BoxSelect, Ellipsis, Grid3x3, PanelTopClose, PanelTopOpen, Pin, RotateCw, Ruler, Scan, SlidersVertical, Spline,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { CompactToolbar, StripControl } from '@shared/host/hostLink'
import type { ViewerOptions, ViewPreset } from '@shared/types'
import { LEG_SHADINGS as SHADINGS, legShadingOf } from '@shared/utils/legShading'
import { AboutViewer } from './AboutViewer'

// The compact interface: the 3D view with one row of controls, in either of two forms.
//
// The small strip holds the layers, the plan and the four elevations, the projection, the colouring,
// the whole screen and, where the host offers it, the whole interface in a window of the host's, and
// what the viewer is. Its last control switches to the slim toolbar: the strip grown into a toolbar
// with every view, more layers, measuring between stations, a depth slice and a "More" panel of the
// settings readers change most; its last control switches back. The controls carry pictures, and
// their names only as tooltips and for assistive technology, so that a row reads the same whatever
// language the page around it is in.

type LayerControl = 'stations' | 'stationLabels' | 'splays' | 'walls' | 'scraps' | 'entrances'
type ViewControl = 'viewPlan' | 'viewNorth' | 'viewEast' | 'viewSouth' | 'viewWest'

const LAYERS: readonly LayerControl[] = ['stations', 'stationLabels', 'splays', 'walls', 'scraps', 'entrances']
const VIEWS: readonly ViewControl[] = ['viewPlan', 'viewNorth', 'viewEast', 'viewSouth', 'viewWest']

/** Each layer control, with the option it switches and the kind of thing a model must have for it. */
const LAYER_OPTION: Record<LayerControl, { key: keyof ViewerOptions; has: string; icon: LucideIcon }> = {
  stations: { key: 'showStations', has: 'stations', icon: CircleDot },
  stationLabels: { key: 'showStationNames', has: 'stationLabels', icon: Tags },
  splays: { key: 'showSplay', has: 'splays', icon: Radio },
  walls: { key: 'enableSplayWalls', has: 'walls', icon: Cylinder },
  scraps: { key: 'showScraps', has: 'scraps', icon: Shapes },
  entrances: { key: 'showEntrances', has: 'entrances', icon: DoorOpen },
}

/** The level views by the way the camera faces, as the viewer's own presets name them. */
const VIEW_PRESET: Record<ViewControl, { preset: ViewPreset; icon: LucideIcon }> = {
  viewPlan: { preset: 'top', icon: Map },
  viewNorth: { preset: 'front', icon: MoveUp },
  viewEast: { preset: 'side', icon: MoveRight },
  viewSouth: { preset: 'back', icon: MoveDown },
  viewWest: { preset: 'east', icon: MoveLeft },
}

// Sizes of a control, in pixels: for a mouse, and finger-sized for a coarse pointer.
const FINE = 32
const COARSE = 44
const GAP = 2
const MARGIN = 8
// The slim toolbar's thin line between groups, with its margins; and the row's own padding and border.
const SEPARATOR = 7
const FRAME = 6

export interface CompactStripProps {
  t: (key: string) => string
  opts: ViewerOptions
  setOpts: (change: (prev: ViewerOptions) => ViewerOptions) => void
  /** The kinds of thing the model has something of: a layer control with nothing behind it is left out. */
  layers: readonly string[]
  /** The host's choice of controls, in order; null lets the strip choose by its width. */
  controls: readonly StripControl[] | null
  placement: 'top' | 'bottom'
  fullscreen: 'self' | 'host' | 'off'
  fullscreenOn: boolean
  onFullscreen: () => void
  /** Whether the strip offers the whole interface in a window of the host's. */
  fullInterface: 'host' | 'off'
  onFullInterface: () => void
  onView: (preset: ViewPreset) => void
  /** Which row is shown, and the press that switches to the other. */
  toolbar: CompactToolbar
  onToolbar: (toolbar: CompactToolbar) => void
  /** Moves the camera to frame the whole model. */
  onFit: () => void
  /** Whether a measurement between stations is going on, and the press that starts or ends one. */
  measuring: boolean
  onMeasure: () => void
}

// What only the slim toolbar has: more views and layers, two tools, and the settings of its "More" panel.
type ExtraLayer = 'centreline' | 'fixedStations' | 'box' | 'grid'
type SlimLayer = LayerControl | ExtraLayer
export type SlimControl =
  | ViewControl | 'viewIso' | 'fit' | 'projection' | 'shading' | SlimLayer | 'measure' | 'depthSlice'
  | 'autoRotate' | 'labelSize' | 'labelMode' | 'gizmo' | 'about' | 'fullscreen' | 'fullInterface' | 'slimToolbar'

const SLIM_MENU_LAYERS: readonly SlimLayer[] = ['splays', 'walls', 'scraps', 'entrances', 'centreline', 'fixedStations', 'box', 'grid']
const EXTRA_LAYER: Record<ExtraLayer, { key: keyof ViewerOptions; has: string | null; icon: LucideIcon; onByDefault?: boolean }> = {
  centreline: { key: 'showCenterline', has: 'legs', icon: Spline, onByDefault: true },
  fixedStations: { key: 'showFixedStations', has: 'stations', icon: Pin },
  box: { key: 'showBoundingBox', has: null, icon: BoxSelect },
  grid: { key: 'showGrid', has: null, icon: Grid3x3 },
}
const LABEL_MODES = ['short', 'full', 'altitude'] as const

export type SlimItem =
  | { kind: 'control'; control: SlimControl }
  | { kind: 'menu'; menu: 'views' | 'layers'; controls: SlimControl[] }
  | { kind: 'more'; controls: SlimControl[] }
  | { kind: 'separator' }

/**
 * What the slim toolbar shows, folded as far as its width needs: first every control in its group,
 * the groups divided by a thin line; then the views in a menu; then (as on a phone) without the
 * lines and the About control, the two tools in the "More" panel; and narrowest, the station layers
 * in the layers menu and the projection in the "More" panel too. Where even that does not fit, the
 * row scrolls and shows its end.
 */
export function slimItems(available: (control: SlimControl) => boolean, width: number, size: number): SlimItem[] {
  const pick = (list: readonly SlimControl[]) => list.filter(available)
  const views = pick([...VIEWS, 'viewIso', 'fit'])
  const rowLayers = pick(['stations', 'stationLabels'])
  const menuLayers = pick(SLIM_MENU_LAYERS)
  const tools = pick(['measure', 'depthSlice'])
  const settings = pick(['autoRotate', 'labelSize', 'labelMode', 'gizmo'])
  const ends = pick(['about', 'fullscreen', 'fullInterface', 'slimToolbar'])
  const single = (list: readonly SlimControl[]): SlimItem[] => list.map(control => ({ kind: 'control', control }))
  const separator: SlimItem = { kind: 'separator' }

  const layout = (level: number): SlimItem[] => {
    const foldViews = level >= 1
    const narrow = level >= 2
    const narrowest = level >= 3
    const groups: SlimItem[][] = [
      foldViews ? (views.length > 0 ? [{ kind: 'menu', menu: 'views', controls: views }] : []) : single(views),
      single(pick(narrowest ? ['shading'] : ['projection', 'shading'])),
      [
        ...(narrowest ? [] : single(rowLayers)),
        ...((narrowest ? [...rowLayers, ...menuLayers] : menuLayers).length > 0
          ? [{ kind: 'menu' as const, menu: 'layers' as const, controls: narrowest ? [...rowLayers, ...menuLayers] : menuLayers }] : []),
      ],
      [
        ...(narrow ? [] : single(tools)),
        { kind: 'more', controls: [...(narrow ? tools : []), ...(narrowest ? pick(['projection']) : []), ...settings] },
      ],
      single(narrow ? ends.filter(control => control !== 'about') : ends),
    ]
    const kept = groups.filter(group => group.length > 0)
    return narrow ? kept.flat() : kept.flatMap((group, index) => (index === 0 ? group : [separator, ...group]))
  }
  const widthOf = (items: SlimItem[]) =>
    items.reduce((sum, item) => sum + (item.kind === 'separator' ? SEPARATOR : size), 0) + Math.max(0, items.length - 1) * GAP + 2 * MARGIN + FRAME
  for (let level = 0; level < 3; level++) {
    const items = layout(level)
    if (widthOf(items) <= width) return items
  }
  return layout(3)
}

type Item =
  | { kind: 'control'; control: StripControl }
  | { kind: 'menu'; menu: 'layers' | 'views'; controls: StripControl[] }

function coarsePointer(): boolean {
  try {
    return typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
  } catch {
    return false
  }
}

/**
 * What the strip shows: the host's controls one by one; or, chosen by the strip, every control as a
 * button of its own where the row fits, else the views in one menu, else the layers in another too, and
 * where even that does not fit, without the About control, then without the projection. The switch to
 * the slim toolbar comes last.
 */
export function stripItems(controls: readonly StripControl[] | null, available: (control: StripControl) => boolean, width: number, size: number): Item[] {
  if (controls) return controls.filter(available).map(control => ({ kind: 'control' as const, control }))
  const layers = LAYERS.filter(available)
  const views = VIEWS.filter(available)
  const rest = (['projection', 'shading', 'about', 'fullscreen', 'fullInterface', 'slimToolbar'] as const).filter(available)
  const fits = (count: number) => count * size + Math.max(0, count - 1) * GAP + 2 * MARGIN <= width
  const single = (list: readonly StripControl[]) => list.map(control => ({ kind: 'control' as const, control }))
  const viewMenu: Item[] = views.length > 0 ? [{ kind: 'menu', menu: 'views', controls: [...views] }] : []
  const layerMenu: Item[] = layers.length > 0 ? [{ kind: 'menu', menu: 'layers', controls: [...layers] }] : []
  if (fits(layers.length + views.length + rest.length)) return [...single(layers), ...single(views), ...single(rest)]
  if (fits(layers.length + viewMenu.length + rest.length)) return [...single(layers), ...viewMenu, ...single(rest)]
  if (fits(layerMenu.length + viewMenu.length + rest.length)) return [...layerMenu, ...viewMenu, ...single(rest)]
  // Narrower still, as a phone's model window is: what the viewer is gives way before anything that
  // works the model, since the whole interface says it too; and then the projection, which the slim
  // toolbar still offers in its "More" panel. A row that overflows its viewer puts the first control
  // out of reach.
  const withoutAbout = rest.filter(control => control !== 'about')
  if (fits(layerMenu.length + viewMenu.length + withoutAbout.length) || !withoutAbout.includes('slimToolbar')) {
    return [...layerMenu, ...viewMenu, ...single(withoutAbout)]
  }
  return [...layerMenu, ...viewMenu, ...single(withoutAbout.filter(control => control !== 'projection'))]
}

function Button({ label, icon: Icon, pressed, onPress, size, haspopup, expanded, role, checked }: {
  label: string; icon: LucideIcon; pressed?: boolean; onPress: () => void; size: number
  haspopup?: boolean; expanded?: boolean; role?: string; checked?: boolean
}) {
  return (
    <button type="button" className="lv-strip-button" title={label} aria-label={label}
      aria-pressed={pressed} aria-haspopup={haspopup ? 'menu' : undefined} aria-expanded={haspopup ? expanded : undefined}
      role={role} aria-checked={checked}
      data-size={size === COARSE ? 'coarse' : 'fine'} onClick={onPress}>
      <Icon size={size === COARSE ? 22 : 18} strokeWidth={1.7} aria-hidden="true" />
    </button>
  )
}

export const CompactStrip = memo(function CompactStrip(props: CompactStripProps) {
  const { t, opts, setOpts, layers, controls, placement, fullscreen, fullscreenOn, onFullscreen, fullInterface, onFullInterface, onView, toolbar, onToolbar } = props
  const box = useRef<HTMLDivElement>(null)
  const row = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [size] = useState(() => (coarsePointer() ? COARSE : FINE))
  const [open, setOpen] = useState<'layers' | 'views' | 'shading' | 'about' | 'more' | null>(null)
  const slim = toolbar === 'slim'

  // The strip follows the width of the viewer, not of the window.
  useLayoutEffect(() => {
    const element = box.current
    if (!element) return
    setWidth(element.clientWidth)
    const observer = new ResizeObserver(() => setWidth(element.clientWidth))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  // A menu closes on a press outside it and on Escape, and when the row is switched.
  useEffect(() => { setOpen(null) }, [toolbar])
  useEffect(() => {
    if (!open) return
    const strip = box.current
    const root = strip?.getRootNode() as Document | ShadowRoot | undefined
    if (!strip || !root) return
    const onDown = (event: Event) => { if (!event.composedPath().includes(strip.querySelector('.lv-strip') as EventTarget)) setOpen(null) }
    const onKey = (event: Event) => { if ((event as KeyboardEvent).key === 'Escape') setOpen(null) }
    root.addEventListener('pointerdown', onDown, true)
    strip.addEventListener('keydown', onKey)
    return () => {
      root.removeEventListener('pointerdown', onDown, true)
      strip.removeEventListener('keydown', onKey)
    }
  }, [open])

  const available = (control: StripControl) => {
    if ((LAYERS as readonly string[]).includes(control)) return layers.includes(LAYER_OPTION[control as LayerControl].has)
    if (control === 'fullscreen') return fullscreen !== 'off'
    if (control === 'fullInterface') return fullInterface === 'host'
    return true
  }
  // The way back from the slim toolbar is offered wherever the strip offers the way there.
  const switchOffered = controls === null || controls.includes('slimToolbar')
  const slimAvailable = (control: SlimControl) => {
    if (control in EXTRA_LAYER) {
      const has = EXTRA_LAYER[control as ExtraLayer].has
      return has === null || layers.includes(has)
    }
    if (control === 'measure' || control === 'labelSize' || control === 'labelMode') return layers.includes('stations')
    if (control === 'slimToolbar') return switchOffered
    if ((LAYERS as readonly string[]).includes(control) || control === 'fullscreen' || control === 'fullInterface') return available(control as StripControl)
    return true
  }
  const items = slim ? [] : stripItems(controls, available, width, size)
  const slimRow = slim ? slimItems(slimAvailable, width, size) : []

  // A row too long for the viewer scrolls, and shows its end: the row lies in the viewer's corner,
  // and the controls that take the viewer elsewhere (the whole screen, the whole interface) come last.
  const count = slim ? slimRow.length : items.length
  useLayoutEffect(() => {
    const element = row.current
    if (element && element.scrollWidth > element.clientWidth) element.scrollLeft = element.scrollWidth
  }, [width, count, slim])
  const shading = legShadingOf(opts)

  const isOn = (control: SlimLayer) => {
    if (control in EXTRA_LAYER) {
      const { key, onByDefault } = EXTRA_LAYER[control as ExtraLayer]
      return onByDefault ? opts[key] !== false : Boolean(opts[key])
    }
    return Boolean(opts[LAYER_OPTION[control as LayerControl].key])
  }
  const flip = (control: SlimLayer) => {
    const extra = control in EXTRA_LAYER ? EXTRA_LAYER[control as ExtraLayer] : null
    const key = extra ? extra.key : LAYER_OPTION[control as LayerControl].key
    setOpts(prev => ({ ...prev, [key]: extra?.onByDefault ? prev[key] === false : !prev[key] }))
  }
  const layerButton = (control: SlimLayer, asItem = false) => {
    const icon = control in EXTRA_LAYER ? EXTRA_LAYER[control as ExtraLayer].icon : LAYER_OPTION[control as LayerControl].icon
    return asItem
      ? <Button key={control} label={t(`compact.${control}`)} icon={icon} role="menuitemcheckbox" checked={isOn(control)} onPress={() => flip(control)} size={size} />
      : <Button key={control} label={t(`compact.${control}`)} icon={icon} pressed={isOn(control)} onPress={() => flip(control)} size={size} />
  }
  const viewButton = (control: ViewControl | 'viewIso' | 'fit', asItem = false) => {
    const icon = control === 'viewIso' ? Axis3d : control === 'fit' ? Scan : VIEW_PRESET[control].icon
    const go = () => {
      if (asItem) setOpen(null)
      if (control === 'fit') props.onFit()
      else onView(control === 'viewIso' ? 'iso' : VIEW_PRESET[control].preset)
    }
    return <Button key={control} label={t(`compact.${control}`)} icon={icon} role={asItem ? 'menuitem' : undefined} onPress={go} size={size} />
  }
  const menu = (name: 'layers' | 'views' | 'shading', icon: LucideIcon, children: ReactNode) => (
    <div key={name} className="lv-strip-menu-anchor">
      <Button label={t(`compact.${name}`)} icon={icon} haspopup expanded={open === name} size={size}
        onPress={() => setOpen(open === name ? null : name)} />
      {open === name && (
        <div className={`lv-strip-menu lv-strip-menu-${name === 'shading' ? 'list' : 'row'}`} role="menu" aria-label={t(`compact.${name}`)}>
          {children}
        </div>
      )}
    </div>
  )
  const toggleSlice = () => setOpts(prev => ({ ...prev, showClipping: !prev.showClipping }))
  const toggleProjection = () => setOpts(prev => ({ ...prev, cameraProjection: prev.cameraProjection === 'orthographic' ? 'perspective' : 'orthographic' }))

  const render = (item: Item) => {
    if (item.kind === 'menu') {
      return item.menu === 'layers'
        ? menu('layers', Layers, item.controls.map(c => layerButton(c as LayerControl, true)))
        : menu('views', Eye, item.controls.map(c => viewButton(c as ViewControl, true)))
    }
    return control(item.control)
  }
  const control = (name: StripControl) => {
    if ((LAYERS as readonly string[]).includes(name)) return layerButton(name as LayerControl)
    if ((VIEWS as readonly string[]).includes(name)) return viewButton(name as ViewControl)
    if (name === 'projection') {
      return <Button key={name} label={t('compact.projection')} icon={Box} pressed={opts.cameraProjection === 'orthographic'} size={size} onPress={toggleProjection} />
    }
    if (name === 'shading') {
      return menu('shading', Palette, SHADINGS.map(s => (
        <button key={s} type="button" role="menuitemradio" aria-checked={shading === s} className="lv-strip-choice"
          onClick={() => { setOpen(null); setOpts(prev => ({ ...prev, legShading: s, traverseAltitude: s === 'height' })) }}>
          <Check size={14} strokeWidth={2} aria-hidden="true" className="lv-strip-check" />
          {t(`compact.shading_${s}`)}
        </button>
      )))
    }
    if (name === 'fullInterface') {
      return <Button key={name} label={t('compact.fullInterface')} icon={ExternalLink} onPress={onFullInterface} size={size} />
    }
    if (name === 'slimToolbar') {
      return <Button key={name} label={t(slim ? 'compact.slimOff' : 'compact.slimOn')} icon={slim ? PanelTopClose : PanelTopOpen}
        onPress={() => onToolbar(slim ? 'strip' : 'slim')} size={size} />
    }
    if (name === 'about') {
      // Not a menu: a small panel of text, with one button of its own that shows the details.
      return (
        <div key={name} className="lv-strip-menu-anchor">
          <button type="button" className="lv-strip-button" title={t('about.title')} aria-label={t('about.title')}
            aria-haspopup="dialog" aria-expanded={open === 'about'} data-size={size === COARSE ? 'coarse' : 'fine'}
            onClick={() => setOpen(open === 'about' ? null : 'about')}>
            <Info size={size === COARSE ? 22 : 18} strokeWidth={1.7} aria-hidden="true" />
          </button>
          {open === 'about' && (
            <div className="lv-strip-menu lv-strip-about" role="dialog" aria-label={t('about.title')}>
              <AboutViewer t={t} />
            </div>
          )}
        </div>
      )
    }
    return <Button key={name} label={t(fullscreenOn ? 'compact.exitFullscreen' : 'compact.fullscreen')}
      icon={fullscreenOn ? Minimize : Maximize} pressed={fullscreenOn} onPress={onFullscreen} size={size} />
  }

  if (!slim) {
    return (
      <div ref={box} className={`lv-strip-box lv-strip-${placement}`}>
        <div ref={row} className="lv-strip" role="toolbar" aria-label={t('compact.title')}>
          {items.map(render)}
        </div>
      </div>
    )
  }

  const labelMode = LABEL_MODES.includes(opts.stationLabelMode as typeof LABEL_MODES[number]) ? opts.stationLabelMode : 'short'
  const labelScale = opts.stationLabelScale ?? 1
  const check = (key: string, label: string, on: boolean, change: () => void, icon?: LucideIcon) => {
    const Icon = icon
    return (
      <label key={key} className="lv-more-row">
        <input type="checkbox" checked={on} onChange={change} />
        {Icon && <Icon size={15} aria-hidden="true" />} {label}
      </label>
    )
  }
  const moreEntry = (name: SlimControl) => {
    switch (name) {
      case 'measure':
        // The panel closes, so that the stations to measure between can be pressed.
        return check(name, t('compact.measure'), props.measuring, () => { setOpen(null); props.onMeasure() }, Ruler)
      case 'depthSlice':
        return check(name, t('compact.depthSlice'), Boolean(opts.showClipping), toggleSlice, SlidersVertical)
      case 'projection':
        return check(name, t('compact.projection'), opts.cameraProjection === 'orthographic', toggleProjection, Box)
      case 'autoRotate':
        return (
          <div key={name} className="lv-more-block">
            {check('autoRotate', t('compact.autoRotate'), Boolean(opts.autoRotate), () => setOpts(prev => ({ ...prev, autoRotate: !prev.autoRotate })), RotateCw)}
            <label className="lv-more-row lv-more-range">
              <span>{t('compact.rotateSpeed')}</span>
              <input type="range" min={0.1} max={3} step={0.1} value={opts.autoRotateSpeed ?? 0.5} disabled={!opts.autoRotate}
                onChange={event => { const v = Number(event.target.value); setOpts(prev => ({ ...prev, autoRotateSpeed: v })) }} />
            </label>
          </div>
        )
      case 'labelSize':
        return (
          <label key={name} className="lv-more-row lv-more-range">
            <span>{t('compact.labelSize')} · {labelScale.toFixed(1)}×</span>
            <input type="range" min={0.5} max={3} step={0.1} value={labelScale}
              onChange={event => { const v = Number(event.target.value); setOpts(prev => ({ ...prev, stationLabelScale: v })) }} />
          </label>
        )
      case 'labelMode':
        return (
          <div key={name} className="lv-more-group" role="radiogroup" aria-label={t('compact.labelMode')}>
            <span className="lv-more-caption">{t('compact.labelMode')}</span>
            {LABEL_MODES.map(mode => (
              <button key={mode} type="button" role="radio" aria-checked={labelMode === mode} className="lv-strip-choice"
                onClick={() => setOpts(prev => ({ ...prev, stationLabelMode: mode, showStationNames: true }))}>
                <Check size={14} strokeWidth={2} aria-hidden="true" className="lv-strip-check" />
                {t(`compact.labelMode_${mode}`)}
              </button>
            ))}
          </div>
        )
      case 'gizmo':
        return check(name, t('compact.gizmo'), Boolean(opts.showGizmo), () => setOpts(prev => ({ ...prev, showGizmo: !prev.showGizmo })), Axis3d)
      default:
        return null
    }
  }
  const slimEntry = (item: SlimItem, index: number) => {
    if (item.kind === 'separator') return <span key={`separator-${index}`} className="lv-strip-sep" aria-hidden="true" />
    if (item.kind === 'menu') {
      return item.menu === 'views'
        ? menu('views', Eye, item.controls.map(c => viewButton(c as ViewControl | 'viewIso' | 'fit', true)))
        : menu('layers', Layers, item.controls.map(c => layerButton(c as SlimLayer, true)))
    }
    if (item.kind === 'more') {
      return (
        <div key="more" className="lv-strip-menu-anchor">
          <Button label={t('compact.more')} icon={Ellipsis} haspopup expanded={open === 'more'} size={size} onPress={() => setOpen(open === 'more' ? null : 'more')} />
          {open === 'more' && (
            <div className="lv-strip-menu lv-strip-more" role="dialog" aria-label={t('compact.more')}>
              {item.controls.map(moreEntry)}
            </div>
          )}
        </div>
      )
    }
    const name = item.control
    if (name === 'viewIso' || name === 'fit' || (VIEWS as readonly string[]).includes(name)) return viewButton(name as ViewControl)
    if (name in EXTRA_LAYER) return layerButton(name as SlimLayer)
    if (name === 'measure') return <Button key={name} label={t('compact.measure')} icon={Ruler} pressed={props.measuring} onPress={props.onMeasure} size={size} />
    if (name === 'depthSlice') return <Button key={name} label={t('compact.depthSlice')} icon={SlidersVertical} pressed={Boolean(opts.showClipping)} onPress={toggleSlice} size={size} />
    return control(name as StripControl)
  }
  return (
    <div ref={box} className={`lv-strip-box lv-strip-${placement}`}>
      <div ref={row} className="lv-strip lv-strip-slim" role="toolbar" aria-label={t('compact.title')}>
        {slimRow.map(slimEntry)}
      </div>
    </div>
  )
})

/** The height the strip takes, for what is laid out beside it. */
export function stripHeight(): number {
  return (coarsePointer() ? COARSE : FINE) + 2 * MARGIN
}
