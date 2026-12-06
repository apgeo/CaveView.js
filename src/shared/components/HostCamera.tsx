import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import type { ParsedCave, Vec3, ViewPreset } from '@shared/types'
import { calculateFitParams } from './ProjectionController'
import { easeOutCubic, tweenTo, type Tween } from '@shared/utils/tween'
import { instanceEvents, SET_VIEW_EVENT } from '@shared/utils/instanceRoot'

// The camera as code that drives the viewer reaches it: where it looks from, set at once or moved
// to over a short animation, and told when it has come to rest after a move.
//
// Positions here are the scene's: x east, y up, z south, centred on the model. A pose names the
// camera the way CaveView does: `azimuth` turns about the vertical through the point looked at
// (0 looks north, -π/2 looks east), `polar` is the angle from looking straight down (0 is a plan
// view), and `zoom` is 1 where the plan of the whole model just fits the view.

export interface ScenePose {
  azimuth: number
  polar: number
  zoom: number
  target: Vec3
  projection: 'perspective' | 'orthographic'
}

/** Why a move did not reach its end: a later move took its place, or the reader moved the model. */
export class MoveEnded extends Error {
  constructor(readonly code: 'superseded' | 'cancelled') {
    super(code)
    this.name = 'MoveEnded'
  }
}

export type ViewReason = 'user' | 'view' | 'focus'

export interface CameraDriver {
  /** Null while the view has no size (its element is not displayed). */
  getPose(): ScenePose | null
  /** At once, ending a move in flight; the projection is left to the viewer's options. */
  setPose(pose: Partial<Omit<ScenePose, 'projection'>>): boolean
  /** A named view of the whole model; 'reset' is the view a model opens in. */
  goToView(view: ViewPreset | 'reset', animate: boolean): Promise<void>
  /** Looks at a point from where the camera looks now, moving in until about `span` metres are in
   *  view when one is given and more than that is in view now. */
  focusPoint(point: Vec3, span: number | null, animate: boolean): Promise<void>
  /** Frames a box from where the camera looks now. */
  frameBox(min: Vec3, max: Vec3, animate: boolean): Promise<void>
}

export interface CameraLink {
  /** Called with the driver while the scene runs, and with null when it ends. */
  register(driver: CameraDriver | null): void
  /** The camera has come to rest after a move that was not `setPose`. */
  rested(pose: ScenePose, reason: ViewReason): void
  /** The reader started moving the model with the pointer, the wheel or the keys. */
  readerMoved(): void
  /** The first frame of this model has been drawn on a surface with a size. */
  drawn(): void
}

const MOVE_SECONDS = 0.65
// How long the camera has to stay still after a move for it to count as at rest, and what counts as
// still: the slowing down after a drag goes on for hundreds of frames in ever smaller steps, which
// on a slow device would keep the camera from ever being at rest. A step below a ten-thousandth of
// the distance looked from is no movement.
const REST_MS = 250
const STILL = 1e-4
const FOV = 55

interface Move {
  resolve(): void
  reject(reason: MoveEnded): void
  tween: Tween | null
}

export function HostCamera({ cave, link }: { cave: ParsedCave; link: CameraLink }) {
  const get = useThree(state => state.get)
  const controls = useThree(state => state.controls) as (THREE.EventDispatcher & { target: THREE.Vector3; update(): void }) | null
  const move = useRef<Move | null>(null)
  const pending = useRef<{ reason: ViewReason; changed: number } | null>(null)
  const drawnFor = useRef<ParsedCave | null>(null)
  const linkRef = useRef(link)
  linkRef.current = link

  // The first frame that is drawn for this model, on a surface with a size: the frame is drawn
  // right after the callbacks of the frame have run, so it is reported once that is done.
  useFrame(state => {
    if (drawnFor.current === cave || state.size.width === 0 || state.size.height === 0) return
    drawnFor.current = cave
    queueMicrotask(() => linkRef.current.drawn())
  })

  useEffect(() => {
    const centre = () => new THREE.Vector3(cave.bounds.center.x, cave.bounds.center.z, -cave.bounds.center.y)
    const targetOf = () => {
      const c = get().controls as unknown as { target?: THREE.Vector3 } | null
      return c?.target ?? centre()
    }
    const size = () => get().size
    const planFit = () => calculateFitParams(cave.bounds, size(), FOV, 'top').fitDist
    const isOrtho = (camera: THREE.Camera): camera is THREE.OrthographicCamera => camera instanceof THREE.OrthographicCamera

    const getPose = (): ScenePose | null => {
      const { camera, gl } = get()
      const s = size()
      if (s.width === 0 || s.height === 0 || gl.domElement.getClientRects().length === 0) return null
      const target = targetOf()
      const offset = camera.position.clone().sub(target)
      const distance = Math.max(offset.length(), 1e-6)
      const polar = Math.acos(Math.max(-1, Math.min(1, offset.y / distance)))
      // Looking straight down there is no direction to the camera: the way the view is turned is
      // the camera's up direction instead, which points where the camera faces.
      const azimuth = Math.hypot(offset.x, offset.z) < distance * 1e-3
        ? Math.atan2(-camera.up.x, -camera.up.z) || 0
        : Math.atan2(offset.x, offset.z)
      const magnification = isOrtho(camera) ? camera.zoom : 1
      return {
        azimuth, polar,
        zoom: planFit() / distance * magnification,
        target: { x: target.x, y: target.y, z: target.z },
        projection: isOrtho(camera) ? 'orthographic' : 'perspective',
      }
    }

    // Puts the camera at a place looking at a target, with the camera's up, in one step.
    const place = (position: THREE.Vector3, target: THREE.Vector3, up: THREE.Vector3) => {
      const state = get()
      const camera = state.camera
      camera.position.copy(position)
      camera.up.copy(up)
      if (isOrtho(camera)) { camera.zoom = 1; camera.updateProjectionMatrix() }
      const c = state.controls as unknown as { target?: THREE.Vector3; update?(): void } | null
      c?.target?.copy(target)
      camera.lookAt(target)
      c?.update?.()
      state.invalidate()
    }

    const endMove = (reason: MoveEnded | null) => {
      const current = move.current
      if (!current) return
      move.current = null
      current.tween?.kill()
      if (reason) current.reject(reason)
      else current.resolve()
    }

    // Moves the camera to a place, at once or over a short animation, and settles the promise when
    // it is there.
    const fly = (position: THREE.Vector3, target: THREE.Vector3, up: THREE.Vector3, animate: boolean, reason: ViewReason) => {
      endMove(new MoveEnded('superseded'))
      pending.current = null
      return new Promise<void>((resolve, reject) => {
        const entry: Move = { resolve, reject, tween: null }
        move.current = entry
        const arrive = () => {
          place(position, target, up)
          if (move.current !== entry) return
          move.current = null
          const pose = getPose()
          resolve()
          if (pose) linkRef.current.rested(pose, reason)
        }
        if (!animate) { arrive(); return }
        const { camera } = get()
        const fromPosition = camera.position.clone()
        const fromTarget = targetOf().clone()
        const fromUp = camera.up.clone()
        const fromZoom = isOrtho(camera) ? camera.zoom : 1
        const progress = { t: 0 }
        const p = new THREE.Vector3(), t = new THREE.Vector3(), u = new THREE.Vector3()
        entry.tween = tweenTo(progress, { t: 1 }, {
          duration: MOVE_SECONDS,
          ease: easeOutCubic,
          onUpdate: () => {
            if (move.current !== entry) return
            p.lerpVectors(fromPosition, position, progress.t)
            t.lerpVectors(fromTarget, target, progress.t)
            u.lerpVectors(fromUp, up, progress.t)
            if (u.lengthSq() < 1e-6) u.copy(up)
            u.normalize()
            const state = get()
            state.camera.position.copy(p)
            state.camera.up.copy(u)
            if (isOrtho(state.camera)) { state.camera.zoom = fromZoom + (1 - fromZoom) * progress.t; state.camera.updateProjectionMatrix() }
            const c = state.controls as unknown as { target?: THREE.Vector3; update?(): void } | null
            c?.target?.copy(t)
            state.camera.lookAt(t)
            c?.update?.()
            state.invalidate()
          },
          onComplete: arrive,
        })
      })
    }

    const presetPlace = (view: ViewPreset | 'reset') => {
      const target = centre()
      const kind = view === 'reset' ? 'iso' : view
      const { fitDist } = calculateFitParams(cave.bounds, size(), FOV, kind)
      const up = new THREE.Vector3(0, 1, 0)
      const position = target.clone()
      switch (kind) {
        case 'top': position.y += fitDist; up.set(0, 0, -1); break
        case 'bottom': position.y -= fitDist; up.set(0, 0, -1); break
        case 'front': position.z += fitDist; break
        case 'back': position.z -= fitDist; break
        case 'side': position.x -= fitDist; break
        case 'east': position.x += fitDist; break
        default: position.add(new THREE.Vector3(0.707, 0.577, 0.707).multiplyScalar(fitDist))
      }
      return { position, target, up }
    }

    // The distance the camera looks from now, as far as what is in view goes: an orthographic
    // camera's own magnification counts as coming nearer.
    const viewingDistance = () => {
      const { camera } = get()
      const d = camera.position.distanceTo(targetOf())
      return isOrtho(camera) ? d / camera.zoom : d
    }
    const direction = () => {
      const { camera } = get()
      const d = camera.position.clone().sub(targetOf())
      return d.lengthSq() < 1e-9 ? new THREE.Vector3(0.707, 0.577, 0.707).normalize() : d.normalize()
    }

    const driver: CameraDriver = {
      getPose,
      setPose(pose) {
        const now = getPose()
        if (!now) return false
        endMove(new MoveEnded('superseded'))
        pending.current = null
        const azimuth = pose.azimuth ?? now.azimuth
        const polar = Math.max(0, Math.min(Math.PI, pose.polar ?? now.polar))
        const zoom = pose.zoom ?? now.zoom
        const t = pose.target ?? now.target
        const target = new THREE.Vector3(t.x, t.y, t.z)
        const distance = planFit() / zoom
        const position = target.clone()
        const up = new THREE.Vector3(0, 1, 0)
        if (polar < 1e-3 || Math.PI - polar < 1e-3) {
          // Straight down (or up): the turn of the view is carried by the camera's up direction.
          position.y += polar < 1e-3 ? distance : -distance
          up.set(-Math.sin(azimuth), 0, -Math.cos(azimuth))
        } else {
          position.add(new THREE.Vector3(Math.sin(polar) * Math.sin(azimuth), Math.cos(polar), Math.sin(polar) * Math.cos(azimuth)).multiplyScalar(distance))
        }
        place(position, target, up)
        return true
      },
      goToView(view, animate) {
        const { position, target, up } = presetPlace(view)
        return fly(position, target, up, animate, 'view')
      },
      focusPoint(point, span, animate) {
        const target = new THREE.Vector3(point.x, point.y, point.z)
        const now = viewingDistance()
        // The distance at which `span` metres fill the narrower side of the view.
        const s = size()
        const aspect = Math.max(s.width, 1) / Math.max(s.height, 1)
        const distance = span === null ? null : span / (2 * Math.tan((FOV * Math.PI) / 360) * Math.min(1, aspect))
        const d = distance === null ? now : Math.min(now, distance)
        const position = target.clone().addScaledVector(direction(), d)
        return fly(position, target, get().camera.up.clone(), animate, 'focus')
      },
      frameBox(min, max, animate) {
        const bounds = {
          min, max,
          center: { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2, z: (min.z + max.z) / 2 },
          // Scene axes: x east, y up, z south; the fit reads a survey's x east, y north, z up.
          size: { x: Math.max(max.x - min.x, 1), y: Math.max(max.z - min.z, 1), z: Math.max(max.y - min.y, 1) },
        }
        const { fitDist } = calculateFitParams(bounds, size(), FOV, 'iso')
        const target = new THREE.Vector3(bounds.center.x, bounds.center.y, bounds.center.z)
        const position = target.clone().addScaledVector(direction(), fitDist)
        return fly(position, target, get().camera.up.clone(), animate, 'focus')
      },
    }
    linkRef.current.register(driver)

    // A preset the viewer's own controls asked for takes the place of a move in flight, and its end
    // is reported like the end of any other move.
    const events = instanceEvents(get().gl.domElement)
    const onPreset = () => {
      endMove(new MoveEnded('superseded'))
      pending.current = { reason: 'view', changed: performance.now() }
    }
    events.addEventListener(SET_VIEW_EVENT, onPreset)

    const timer = setInterval(() => {
      const waiting = pending.current
      if (!waiting || performance.now() - waiting.changed < REST_MS) return
      pending.current = null
      const pose = getPose()
      if (pose) linkRef.current.rested(pose, waiting.reason)
    }, 100)

    return () => {
      events.removeEventListener(SET_VIEW_EVENT, onPreset)
      clearInterval(timer)
      endMove(new MoveEnded('cancelled'))
      linkRef.current.register(null)
    }
  }, [cave, get])

  // The reader's own moves: a press, a drag, the wheel. They end a move in flight, and their end is
  // reported once the camera has stopped, its slowing down after the release included.
  useEffect(() => {
    if (!controls) return
    const onStart = () => {
      const current = move.current
      if (current) {
        move.current = null
        current.tween?.kill()
        current.reject(new MoveEnded('cancelled'))
      }
      pending.current = { reason: 'user', changed: performance.now() }
      linkRef.current.readerMoved()
    }
    const lastPosition = new THREE.Vector3()
    const lastTarget = new THREE.Vector3()
    const onChange = () => {
      const { camera } = get()
      const distance = Math.max(camera.position.distanceTo(controls.target), 1e-6)
      const step = camera.position.distanceTo(lastPosition) + controls.target.distanceTo(lastTarget)
      if (step <= distance * STILL) return
      lastPosition.copy(camera.position)
      lastTarget.copy(controls.target)
      if (pending.current) pending.current.changed = performance.now()
    }
    controls.addEventListener('start', onStart)
    controls.addEventListener('change', onChange)
    return () => {
      controls.removeEventListener('start', onStart)
      controls.removeEventListener('change', onChange)
    }
  }, [controls, get])

  return null
}
