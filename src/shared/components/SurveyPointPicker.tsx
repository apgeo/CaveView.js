import { useEffect, useMemo } from 'react'
import { useThree } from '@react-three/fiber'
import { Vector3 } from 'three'
import type { ParsedCave, SectionMask, Vec3, ViewerOptions } from '@shared/types'
import { isHosted } from '@shared/utils/hosted'
import { isStationPoint } from '@shared/utils/stationInteraction'

/** `pointer` is what the click was made with: 'mouse', 'touch' or 'pen'. */
export type StationClick = (idx: number, x: number, y: number, ctrl: boolean, point?: Vec3, pointer?: string) => void
/** A click on a passage leg, by its place in the model's list of legs. */
export type LegClick = (segment: number, pointer: string) => void

// How near a click has to be to a passage leg drawn on the screen, in pixels, when no station is
// near enough: a leg is a line a pixel wide.
const LEG_REACH_PX = 6

export function SurveyPointPicker({ cave, options, onStationClick, onLegClick, hidden }: {
  cave: ParsedCave
  options: ViewerOptions
  onStationClick?: StationClick
  /** Given only by a viewer whose host is told of legs clicked. */
  onLegClick?: LegClick
  hidden?: SectionMask | null
}) {
  const { gl, camera } = useThree()
  // The legs a host is told of are the ones CaveView.js takes for passage legs.
  const legs = useMemo(() => onLegClick && options.showCenterline !== false
    ? cave.segments.flatMap((seg, i) => seg.type === 'cave' && seg.passage !== false && !hidden?.segments[i] ? [{ seg, i }] : [])
    : [], [cave, hidden, onLegClick, options.showCenterline])
  const targets = useMemo(() => {
    const hosted = isHosted()
    // A survey's stations are picked whether or not their squares are drawn, as CaveView.js picks
    // them with its stations layer off: a reader turns the squares off to see the legs, and a click
    // on a station still means that station. A mesh has no legs, and its one named point (the
    // model's centre) is picked only while it is drawn. The far ends of splays, and the named points
    // a hosted viewer treats as such, are picked only while the splays are drawn.
    const survey = cave.segments.length > 0
    return [
      ...cave.stations.flatMap((pos, idx) => {
        if (hidden?.stations[idx]) return []
        const label = cave.stationLabels[idx]
        const pickable = isStationPoint(label, hosted)
          ? survey || options.showStations || (options.showFixedStations && label.isFixed)
          : options.showSplay
        return pickable ? [{ pos, idx }] : []
      }),
      ...(options.showSplay ? cave.segments.flatMap((seg, i) => seg.type === 'splay'
        ? [{ pos: seg.to, idx: cave.stations.length + i }] : []) : []),
    ]
  }, [cave, hidden, options.showStations, options.showFixedStations, options.showSplay])

  useEffect(() => {
    const canvas = gl.domElement
    let down: { x: number; y: number; pointer: string } | null = null
    let dragged = false
    const onDown = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY, pointer: e.pointerType }; dragged = false }
    const onMove = (e: PointerEvent) => {
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) dragged = true
    }
    const onClick = (e: MouseEvent) => {
      if (!down || dragged || e.button !== 0) return
      const rect = canvas.getBoundingClientRect()
      const offset = options.caveCalibrationOffset
      const projected = new Vector3()
      let best: (typeof targets)[number] | undefined
      let distance = 10 * 10
      let depth = Infinity
      camera.updateMatrixWorld()
      for (const target of targets) {
        projected.set(target.pos.x + offset.x, target.pos.z + offset.z, -target.pos.y - offset.y).project(camera)
        if (projected.z < -1 || projected.z > 1) continue
        if (options.showClipping && !options.excludeModelFromClipping && target.pos.z + cave.centerOffset.z + offset.z > options.clippingHeight) continue
        const x = rect.left + (projected.x + 1) * rect.width / 2
        const y = rect.top + (1 - projected.y) * rect.height / 2
        const d = (x - e.clientX) ** 2 + (y - e.clientY) ** 2
        if (d < distance - 0.01 || (Math.abs(d - distance) < 0.01 && projected.z < depth)) {
          best = target
          distance = d
          depth = projected.z
        }
      }
      if (best) {
        e.stopImmediatePropagation()
        e.preventDefault()
        onStationClick?.(best.idx, e.clientX, e.clientY, e.ctrlKey || e.metaKey, best.pos, down.pointer)
        return
      }
      if (!onLegClick || legs.length === 0) return
      // No station near: the nearest leg drawn under the click, if one passes close enough. Only
      // reported: what else the click does is left as it was.
      const a = new Vector3(), b = new Vector3()
      let nearest = -1
      let reach = LEG_REACH_PX * LEG_REACH_PX
      let nearestDepth = Infinity
      for (const { seg, i } of legs) {
        a.set(seg.from.x + offset.x, seg.from.z + offset.z, -seg.from.y - offset.y).project(camera)
        b.set(seg.to.x + offset.x, seg.to.z + offset.z, -seg.to.y - offset.y).project(camera)
        if (a.z < -1 || a.z > 1 || b.z < -1 || b.z > 1) continue
        const ax = rect.left + (a.x + 1) * rect.width / 2, ay = rect.top + (1 - a.y) * rect.height / 2
        const bx = rect.left + (b.x + 1) * rect.width / 2, by = rect.top + (1 - b.y) * rect.height / 2
        const dx = bx - ax, dy = by - ay
        const span = dx * dx + dy * dy
        const f = span === 0 ? 0 : Math.max(0, Math.min(1, ((e.clientX - ax) * dx + (e.clientY - ay) * dy) / span))
        const d = (ax + f * dx - e.clientX) ** 2 + (ay + f * dy - e.clientY) ** 2
        const depth = a.z + f * (b.z - a.z)
        if (d < reach - 0.01 || (Math.abs(d - reach) < 0.01 && depth < nearestDepth)) {
          nearest = i
          reach = d
          nearestDepth = depth
        }
      }
      if (nearest >= 0) onLegClick(nearest, down.pointer)
    }
    canvas.addEventListener('pointerdown', onDown, true)
    canvas.addEventListener('pointermove', onMove, true)
    canvas.addEventListener('click', onClick, true)
    return () => {
      canvas.removeEventListener('pointerdown', onDown, true)
      canvas.removeEventListener('pointermove', onMove, true)
      canvas.removeEventListener('click', onClick, true)
    }
  }, [gl, camera, targets, legs, onLegClick, cave.centerOffset.z, options.caveCalibrationOffset, options.showClipping, options.excludeModelFromClipping, options.clippingHeight, onStationClick])
  return null
}
