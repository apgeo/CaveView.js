import { memo, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  Box, Check, CircleDot, DoorOpen, ExternalLink, Eye, Info, Layers, Map, Maximize, Minimize, MoveDown, MoveLeft, MoveRight, MoveUp,
  Palette, Radio, Shapes, Tags, Cylinder,
  Axis3d, BoxSelect, Ellipsis, Grid3x3, PanelTopClose, PanelTopOpen, Pin, RotateCw, Ruler, Scan, SlidersVertical, Spline,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { StripControl } from '@shared/host/hostLink'
import type { ViewerOptions, ViewPreset } from '@shared/types'
import { LEG_SHADINGS as SHADINGS, legShadingOf } from '@shared/utils/legShading'
import { AboutViewer } from './AboutViewer'

// The compact interface: the 3D view with one small strip of controls — the layers, the plan and
// the four elevations, the projection, the colouring, the whole screen and, where the host offers it,
// the whole interface in a window of the host's, and what the viewer is. Its controls carry
// pictures, and their names only as tooltips and for assistive technology, so that a strip reads
// the same whatever language the page around it is in.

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
  // ── Slim toolbar (draft) ──
  /** Moves the camera to frame the whole model. */
  onFit?: () => void
  /** Whether a measurement between stations is going on, and the press that starts or ends one. */
  measuring?: boolean
  onMeasure?: () => void
}

// The slim toolbar (a draft): the strip grown into a toolbar with the views, the layers, two tools
// and a "More" panel of the settings readers change most. The strip offers it by a button of its
// own, and the slim toolbar offers the way back.
type SlimLayer = LayerControl | 'box' | 'grid' | 'centreline' | 'fixedStations'
const SLIM_LAYERS_MENU: readonly SlimLayer[] = ['splays', 'walls', 'scraps', 'entrances', 'centreline', 'fixedStations', 'box', 'grid']
const SLIM_EXTRA: Record<'box' | 'grid' | 'centreline' | 'fixedStations', { key: keyof ViewerOptions; icon: LucideIcon; onByDefault?: boolean }> = {
  box: { key: 'showBoundingBox', icon: BoxSelect },
  grid: { key: 'showGrid', icon: Grid3x3 },
  centreline: { key: 'showCenterline', icon: Spline, onByDefault: true },
  fixedStations: { key: 'showFixedStations', icon: Pin },
}
const LABEL_MODES = ['short', 'full', 'altitude'] as const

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
 * where even that does not fit, without the About control.
 */
export function stripItems(controls: readonly StripControl[] | null, available: (control: StripControl) => boolean, width: number, size: number): Item[] {
  if (controls) return controls.filter(available).map(control => ({ kind: 'control' as const, control }))
  const layers = LAYERS.filter(available)
  const views = VIEWS.filter(available)
  const rest = (['projection', 'shading', 'about', 'fullscreen', 'fullInterface'] as const).filter(available)
  const fits = (count: number) => count * size + Math.max(0, count - 1) * GAP + 2 * MARGIN <= width
  const single = (list: readonly StripControl[]) => list.map(control => ({ kind: 'control' as const, control }))
  const viewMenu: Item[] = views.length > 0 ? [{ kind: 'menu', menu: 'views', controls: [...views] }] : []
  const layerMenu: Item[] = layers.length > 0 ? [{ kind: 'menu', menu: 'layers', controls: [...layers] }] : []
  if (fits(layers.length + views.length + rest.length)) return [...single(layers), ...single(views), ...single(rest)]
  if (fits(layers.length + viewMenu.length + rest.length)) return [...single(layers), ...viewMenu, ...single(rest)]
  if (fits(layerMenu.length + viewMenu.length + rest.length)) return [...layerMenu, ...viewMenu, ...single(rest)]
  // Narrower still, as a phone's model window is: what the viewer is gives way before anything that
  // works the model, since the whole interface says it too. A row that overflows its viewer puts the
  // first control out of reach.
  return [...layerMenu, ...viewMenu, ...single(rest.filter(control => control !== 'about'))]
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
  const { t, opts, setOpts, layers, controls, placement, fullscreen, fullscreenOn, onFullscreen, fullInterface, onFullInterface, onView } = props
  const box = useRef<HTMLDivElement>(null)
  const row = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [size] = useState(() => (coarsePointer() ? COARSE : FINE))
  const [open, setOpen] = useState<'layers' | 'views' | 'shading' | 'about' | 'more' | null>(null)
  const [slim, setSlim] = useState(false)

  // The strip follows the width of the viewer, not of the window.
  useLayoutEffect(() => {
    const element = box.current
    if (!element) return
    setWidth(element.clientWidth)
    const observer = new ResizeObserver(() => setWidth(element.clientWidth))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  // A menu closes on a press outside it and on Escape.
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
  const items = stripItems(controls, available, Math.max(0, width - size - GAP), size)
  const fits = (count: number) => count * size + Math.max(0, count - 1) * GAP + 2 * MARGIN <= width

  // A row too long for the viewer scrolls, and shows its end: the strip lies in the viewer's corner,
  // and the controls that take the viewer elsewhere (the whole screen, the whole interface) come last.
  const count = items.length
  useLayoutEffect(() => {
    const element = row.current
    if (element && element.scrollWidth > element.clientWidth) element.scrollLeft = element.scrollWidth
  }, [width, count])
  const shading = legShadingOf(opts)

  const layerButton = (control: LayerControl, asItem = false) => {
    const { key, icon } = LAYER_OPTION[control]
    const on = Boolean(opts[key])
    const toggle = () => setOpts(prev => ({ ...prev, [key]: !prev[key] }))
    return asItem
      ? <Button key={control} label={t(`compact.${control}`)} icon={icon} role="menuitemcheckbox" checked={on} onPress={toggle} size={size} />
      : <Button key={control} label={t(`compact.${control}`)} icon={icon} pressed={on} onPress={toggle} size={size} />
  }
  const viewButton = (control: ViewControl, asItem = false) => {
    const { preset, icon } = VIEW_PRESET[control]
    return <Button key={control} label={t(`compact.${control}`)} icon={icon} role={asItem ? 'menuitem' : undefined}
      onPress={() => { if (asItem) setOpen(null); onView(preset) }} size={size} />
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

  const render = (item: Item) => {
    if (item.kind === 'menu') {
      return item.menu === 'layers'
        ? menu('layers', Layers, item.controls.map(c => layerButton(c as LayerControl, true)))
        : menu('views', Eye, item.controls.map(c => viewButton(c as ViewControl, true)))
    }
    const control = item.control
    if ((LAYERS as readonly string[]).includes(control)) return layerButton(control as LayerControl)
    if ((VIEWS as readonly string[]).includes(control)) return viewButton(control as ViewControl)
    if (control === 'projection') {
      const ortho = opts.cameraProjection === 'orthographic'
      return <Button key={control} label={t('compact.projection')} icon={Box} pressed={ortho} size={size}
        onPress={() => setOpts(prev => ({ ...prev, cameraProjection: prev.cameraProjection === 'orthographic' ? 'perspective' : 'orthographic' }))} />
    }
    if (control === 'shading') {
      return menu('shading', Palette, SHADINGS.map(s => (
        <button key={s} type="button" role="menuitemradio" aria-checked={shading === s} className="lv-strip-choice"
          onClick={() => { setOpen(null); setOpts(prev => ({ ...prev, legShading: s, traverseAltitude: s === 'height' })) }}>
          <Check size={14} strokeWidth={2} aria-hidden="true" className="lv-strip-check" />
          {t(`compact.shading_${s}`)}
        </button>
      )))
    }
    if (control === 'fullInterface') {
      return <Button key={control} label={t('compact.fullInterface')} icon={ExternalLink} onPress={onFullInterface} size={size} />
    }
    if (control === 'about') {
      // Not a menu: a small panel of text, with one button of its own that shows the details.
      return (
        <div key={control} className="lv-strip-menu-anchor">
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
    return <Button key={control} label={t(fullscreenOn ? 'compact.exitFullscreen' : 'compact.fullscreen')}
      icon={fullscreenOn ? Minimize : Maximize} pressed={fullscreenOn} onPress={onFullscreen} size={size} />
  }

  const slimToggle = (
    <Button key="slim" label={t(slim ? 'compact.slimOff' : 'compact.slimOn')} icon={slim ? PanelTopClose : PanelTopOpen}
      onPress={() => { setOpen(null); setSlim(!slim) }} size={size} />
  )

  if (slim) {
    const has = (control: SlimLayer) => (control in SLIM_EXTRA ? (control === 'fixedStations' ? layers.includes('stations') : true) : available(control as StripControl))
    const isOn = (control: SlimLayer) => {
      if (control in SLIM_EXTRA) {
        const { key, onByDefault } = SLIM_EXTRA[control as keyof typeof SLIM_EXTRA]
        return onByDefault ? opts[key] !== false : Boolean(opts[key])
      }
      return Boolean(opts[LAYER_OPTION[control as LayerControl].key])
    }
    const flip = (control: SlimLayer) => {
      const key = control in SLIM_EXTRA ? SLIM_EXTRA[control as keyof typeof SLIM_EXTRA].key : LAYER_OPTION[control as LayerControl].key
      const onByDefault = control in SLIM_EXTRA && SLIM_EXTRA[control as keyof typeof SLIM_EXTRA].onByDefault
      setOpts(prev => ({ ...prev, [key]: onByDefault ? prev[key] === false : !prev[key] }))
    }
    const iconOf = (control: SlimLayer) => (control in SLIM_EXTRA ? SLIM_EXTRA[control as keyof typeof SLIM_EXTRA].icon : LAYER_OPTION[control as LayerControl].icon)
    const slimLayer = (control: SlimLayer, asItem: boolean) => asItem
      ? <Button key={control} label={t(`compact.${control}`)} icon={iconOf(control)} role="menuitemcheckbox" checked={isOn(control)} onPress={() => flip(control)} size={size} />
      : <Button key={control} label={t(`compact.${control}`)} icon={iconOf(control)} pressed={isOn(control)} onPress={() => flip(control)} size={size} />

    const viewList = [...VIEWS.map(v => viewButton(v, false)),
      <Button key="viewIso" label={t('compact.viewIso')} icon={Axis3d} onPress={() => onView('iso')} size={size} />,
      ...(props.onFit ? [<Button key="fit" label={t('compact.fit')} icon={Scan} onPress={props.onFit} size={size} />] : [])]
    const viewMenuItems = [...VIEWS.map(v => viewButton(v, true)),
      <Button key="viewIso" label={t('compact.viewIso')} icon={Axis3d} role="menuitem" onPress={() => { setOpen(null); onView('iso') }} size={size} />,
      ...(props.onFit ? [<Button key="fit" label={t('compact.fit')} icon={Scan} role="menuitem" onPress={() => { setOpen(null); props.onFit?.() }} size={size} />] : [])]
    // Fold the views into a menu where the row would not fit: about 26 controls side by side.
    const foldViews = !fits(23)
    // Narrower still (a phone): the tools move into the More panel, and the separators and About go.
    const narrow = !fits(17)
    const labelMode = opts.stationLabelMode && LABEL_MODES.includes(opts.stationLabelMode as typeof LABEL_MODES[number]) ? opts.stationLabelMode : 'short'
    const labelScale = opts.stationLabelScale ?? 1
    const more = (
      <div key="more" className="lv-strip-menu-anchor">
        <Button label={t('compact.more')} icon={Ellipsis} haspopup expanded={open === 'more'} size={size} onPress={() => setOpen(open === 'more' ? null : 'more')} />
        {open === 'more' && (
          <div className="lv-strip-menu lv-strip-more" role="dialog" aria-label={t('compact.more')}>
            {narrow && <>
              {props.onMeasure && <label className="lv-more-row">
                <input type="checkbox" checked={Boolean(props.measuring)} onChange={() => { setOpen(null); props.onMeasure?.() }} />
                <Ruler size={15} aria-hidden="true" /> {t('compact.measure')}
              </label>}
              <label className="lv-more-row">
                <input type="checkbox" checked={Boolean(opts.showClipping)} onChange={() => setOpts(prev => ({ ...prev, showClipping: !prev.showClipping }))} />
                <SlidersVertical size={15} aria-hidden="true" /> {t('compact.depthSlice')}
              </label>
            </>}
            <label className="lv-more-row">
              <input type="checkbox" checked={Boolean(opts.autoRotate)} onChange={() => setOpts(prev => ({ ...prev, autoRotate: !prev.autoRotate }))} />
              <RotateCw size={15} aria-hidden="true" /> {t('compact.autoRotate')}
            </label>
            <label className="lv-more-row lv-more-range">
              <span>{t('compact.rotateSpeed')}</span>
              <input type="range" min={0.1} max={3} step={0.1} value={opts.autoRotateSpeed ?? 1} disabled={!opts.autoRotate}
                onChange={event => { const v = Number(event.target.value); setOpts(prev => ({ ...prev, autoRotateSpeed: v })) }} />
            </label>
            <label className="lv-more-row lv-more-range">
              <span>{t('compact.labelSize')} · {labelScale.toFixed(1)}×</span>
              <input type="range" min={0.5} max={3} step={0.1} value={labelScale}
                onChange={event => { const v = Number(event.target.value); setOpts(prev => ({ ...prev, stationLabelScale: v })) }} />
            </label>
            <div className="lv-more-group" role="radiogroup" aria-label={t('compact.labelMode')}>
              <span className="lv-more-caption">{t('compact.labelMode')}</span>
              {LABEL_MODES.map(mode => (
                <button key={mode} type="button" role="radio" aria-checked={labelMode === mode} className="lv-strip-choice"
                  onClick={() => setOpts(prev => ({ ...prev, stationLabelMode: mode, showStationNames: true }))}>
                  <Check size={14} strokeWidth={2} aria-hidden="true" className="lv-strip-check" />
                  {t(`compact.labelMode_${mode}`)}
                </button>
              ))}
            </div>
            <label className="lv-more-row">
              <input type="checkbox" checked={Boolean(opts.showGizmo)} onChange={() => setOpts(prev => ({ ...prev, showGizmo: !prev.showGizmo }))} />
              {t('compact.gizmo')}
            </label>
          </div>
        )}
      </div>
    )
    const sep = (key: string) => (narrow ? null : <span key={key} className="lv-strip-sep" aria-hidden="true" />)
    const tools = narrow ? [] : [
      ...(props.onMeasure ? [<Button key="measure" label={t('compact.measure')} icon={Ruler} pressed={Boolean(props.measuring)} onPress={props.onMeasure} size={size} />] : []),
      <Button key="depthSlice" label={t('compact.depthSlice')} icon={SlidersVertical} pressed={Boolean(opts.showClipping)}
        onPress={() => setOpts(prev => ({ ...prev, showClipping: !prev.showClipping }))} size={size} />,
    ]
    const slimItems: ReactNode[] = [
      ...(foldViews ? [menu('views', Eye, viewMenuItems)] : viewList),
      sep('s1'),
      render({ kind: 'control', control: 'projection' }),
      render({ kind: 'control', control: 'shading' }),
      sep('s2'),
      ...(['stations', 'stationLabels'] as const).filter(has).map(c => slimLayer(c, false)),
      menu('layers', Layers, SLIM_LAYERS_MENU.filter(has).map(c => slimLayer(c, true))),
      sep('s3'),
      ...tools,
      more,
      sep('s4'),
      ...(['about', 'fullscreen', 'fullInterface'] as const).filter(available).filter(c => !(narrow && c === 'about')).map(control => render({ kind: 'control', control })),
      slimToggle,
    ]
    return (
      <div ref={box} className={`lv-strip-box lv-strip-${placement}`}>
        <div ref={row} className="lv-strip lv-strip-slim" role="toolbar" aria-label={t('compact.title')}>
          {slimItems}
        </div>
      </div>
    )
  }

  return (
    <div ref={box} className={`lv-strip-box lv-strip-${placement}`}>
      <div ref={row} className="lv-strip" role="toolbar" aria-label={t('compact.title')}>
        {items.map(render)}
        {slimToggle}
      </div>
    </div>
  )
})

/** The height the strip takes, for what is laid out beside it. */
export function stripHeight(): number {
  return (coarsePointer() ? COARSE : FINE) + 2 * MARGIN
}
