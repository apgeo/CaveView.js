import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import type { ParsedCave, Vec3, ViewPreset } from '@shared/types'
import { calculateFitParams } from './ProjectionController'
import { easeOutCubic, tweenTo, type Tween } from '@shared/utils/tween'
import { instanceEvents, SET_VIEW_EVENT, VIEW_ARRIVED_EVENT } from '@shared/utils/instanceRoot'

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
  /**
   * At once, ending a move in flight. The projection is the viewer's options' to switch; given the
   * projection being switched to, the pose is held until the camera of that projection is in place
   * (the next frame) and set on it, so that the switch does not lose it.
   */
  setPose(pose: Partial<Omit<ScenePose, 'projection'>>, projection?: ScenePose['projection']): boolean
  /** Ends a move in flight where the camera is. */
  stop(): void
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
// the distance looked from is no movement. A view preset of the viewer's own is reported when its
// move says it has arrived; only one that never says so is taken as at rest by stillness, and late.
const REST_MS = 250
const STILL = 1e-4
const PRESET_FALLBACK_MS = 10_000
// How many frames a pose set with a projection is held on the new camera before it is let go.
const HELD_FRAMES = 3
const FOV = 55

/** Where a camera is: enough to tell whether it has moved. */
export interface CameraPlace { position: Vec3; target: Vec3; up: Vec3; zoom: number }

export function placeOf(camera: THREE.Camera, target: THREE.Vector3): CameraPlace {
  const { position: p, up: u } = camera
  return {
    position: { x: p.x, y: p.y, z: p.z }, target: { x: target.x, y: target.y, z: target.z }, up: { x: u.x, y: u.y, z: u.z },
    zoom: camera instanceof THREE.OrthographicCamera ? camera.zoom : 1,
  }
}

/**
 * Whether the camera is where it was, to the eye: a press and a release with no movement between
 * them leave it there, and that is no move to report. Positions within a ten-thousandth of the
 * distance looked from, the camera's up and the magnification within a ten-thousandth.
 */
export function samePlace(a: CameraPlace, b: CameraPlace): boolean {
  const gap = (u: Vec3, v: Vec3) => Math.hypot(u.x - v.x, u.y - v.y, u.z - v.z)
  const distance = Math.max(gap(a.position, a.target), 1e-6)
  return gap(a.position, b.position) + gap(a.target, b.target) <= distance * STILL
    && gap(a.up, b.up) <= STILL && Math.abs(a.zoom - b.zoom) <= Math.max(a.zoom, b.zoom) * STILL
}

/**
 * A camera's pose, looking at `target`, on a view of this size: zoom 1 is where the plan of the
 * whole model just fits it.
 */
function poseFrom(camera: THREE.Camera, target: THREE.Vector3, size: { width: number; height: number }, cave: ParsedCave): ScenePose {
  const offset = camera.position.clone().sub(target)
  const distance = Math.max(offset.length(), 1e-6)
  const polar = Math.acos(Math.max(-1, Math.min(1, offset.y / distance)))
  // Looking straight down there is no direction to the camera: the way the view is turned is
  // the camera's up direction instead, which points where the camera faces.
  const azimuth = Math.hypot(offset.x, offset.z) < distance * 1e-3
    ? Math.atan2(-camera.up.x, -camera.up.z) || 0
    : Math.atan2(offset.x, offset.z)
  const ortho = camera instanceof THREE.OrthographicCamera
  return {
    azimuth, polar,
    zoom: calculateFitParams(cave.bounds, size, FOV, 'top').fitDist / distance * (ortho ? camera.zoom : 1),
    target: { x: target.x, y: target.y, z: target.z },
    projection: ortho ? 'orthographic' : 'perspective',
  }
}

interface Move {
  resolve(): void
  reject(reason: MoveEnded): void
  tween: Tween | null
}

export function HostCamera({ cave, link }: { cave: ParsedCave; link: CameraLink }) {
  const get = useThree(state => state.get)
  const controls = useThree(state => state.controls) as (THREE.EventDispatcher & { target: THREE.Vector3; update(): void }) | null
  const move = useRef<Move | null>(null)
  // `from`: where the camera was when the reader pressed, when nothing else was moving it then; a
  // reader's move that ends there was no move.
  const pending = useRef<{ reason: ViewReason; changed: number; since: number; from?: CameraPlace } | null>(null)
  // A pose waiting for the camera of another projection, and the call that sets it. A new camera
  // comes with new controls a moment later, and the viewer frames the whole model again for each
  // (an effect of a component before this one, run when the camera, the controls or the view's size
  // change): the pose is set again after each of those, and let go once they have all been drawn
  // with for a few frames.
  const held = useRef<{
    pose: Omit<ScenePose, 'projection'>
    projection: ScenePose['projection']
    on: { camera: THREE.Camera; controls: unknown; size: unknown } | null
    frames: number
  } | null>(null)
  const placeHeld = useRef<((again: boolean) => boolean) | null>(null)
  // What this component last rendered with: the viewer's framing has run for these.
  const committed = useRef<{ camera: THREE.Camera; controls: unknown; size: unknown } | null>(null)
  // The pose of the last frame drawn with the camera, the controls and the size of the last commit:
  // what the reader saw before the viewer framed the model again by itself.
  const shownPose = useRef<{ cave: ParsedCave; pose: ScenePose } | null>(null)
  const camera = useThree(state => state.camera)
  const viewSize = useThree(state => state.size)
  // The camera is being placed by a call of a host's, whose end is not reported.
  const placing = useRef(false)
  // Between the controls' start and end: the reader may hold still mid-drag, which is no end.
  const dragging = useRef(false)
  // The last to move the camera was the reader: a change after its end was reported is still theirs.
  const readerOwns = useRef(false)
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

  // The viewer frames the whole model again by itself when the view's size, its camera (a switch of
  // projection) or its controls change. In a host that would throw away where the reader, or the
  // host's own call, had put the camera: a window that settles its size, a panel that opens beside
  // the view, the whole screen. So the pose shown before is held and set again, in the projection
  // of the camera now; only a new model, a named view and the viewer's own fit frame it afresh.
  // A pose set with a projection is set once the camera of that projection is the one drawn with,
  // and again after each framing of the viewer's own.
  useEffect(() => {
    const changed = committed.current !== null
    committed.current = { camera, controls, size: viewSize }
    const shown = shownPose.current
    if (changed && !held.current && !move.current && shown?.cave === cave && viewSize.width > 0 && viewSize.height > 0) {
      const { projection: _, ...pose } = shown.pose
      held.current = { pose, projection: camera instanceof THREE.OrthographicCamera ? 'orthographic' : 'perspective', on: null, frames: 0 }
    }
    placeHeld.current?.(true)
  }, [camera, controls, viewSize, cave])
  useFrame(state => {
    const done = committed.current
    if (drawnFor.current !== cave || state.size.width === 0 || state.size.height === 0) return
    if (done?.camera !== state.camera || done.controls !== state.controls || done.size !== state.size) return
    const target = (state.controls as unknown as { target?: THREE.Vector3 } | null)?.target
    if (target) shownPose.current = { cave, pose: poseFrom(state.camera, target, state.size, cave) }
  })
  useFrame(state => {
    const waiting = held.current
    if (!placeHeld.current?.(false) || !waiting) return
    const done = committed.current
    if (done?.camera !== state.camera || done.controls !== state.controls || done.size !== state.size) return
    if (++waiting.frames >= HELD_FRAMES) held.current = null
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
      return poseFrom(camera, targetOf(), s, cave)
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
      placing.current = true
      try {
        c?.update?.()
      } finally {
        placing.current = false
      }
      // What is shown from now on, should the viewer frame the model by itself before a frame is drawn.
      if (state.size.width > 0 && state.size.height > 0) shownPose.current = { cave, pose: poseFrom(camera, target, state.size, cave) }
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
      held.current = null
      readerOwns.current = false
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

    /** Places the camera at a whole pose, at once. */
    const placePose = (pose: Omit<ScenePose, 'projection'>) => {
      const { azimuth, zoom } = pose
      const polar = Math.max(0, Math.min(Math.PI, pose.polar))
      const t = pose.target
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
    }
    // Sets the held pose on the camera of its projection, again for each new camera or controls;
    // true while it stands on the camera drawn with.
    placeHeld.current = again => {
      const waiting = held.current
      if (!waiting) return false
      const state = get()
      if ((waiting.projection === 'orthographic') !== isOrtho(state.camera)) return false
      if (again || waiting.on?.camera !== state.camera || waiting.on.controls !== state.controls || waiting.on.size !== state.size) {
        placePose(waiting.pose)
        waiting.on = { camera: state.camera, controls: state.controls, size: state.size }
        waiting.frames = 0
      }
      return true
    }

    const driver: CameraDriver = {
      getPose,
      setPose(pose, projection) {
        const now = getPose()
        if (!now) return false
        endMove(new MoveEnded('superseded'))
        pending.current = null
        readerOwns.current = false
        // What the pose leaves out is taken from where the camera is now, before any switch.
        const whole = {
          azimuth: pose.azimuth ?? now.azimuth,
          polar: pose.polar ?? now.polar,
          zoom: pose.zoom ?? now.zoom,
          target: pose.target ?? now.target,
        }
        if (projection !== undefined && projection !== now.projection) {
          held.current = { pose: whole, projection, on: null, frames: 0 }
          return true
        }
        held.current = null
        placePose(whole)
        return true
      },
      stop() {
        endMove(new MoveEnded('superseded'))
        pending.current = null
        held.current = null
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
    readerOwns.current = false
    const onPreset = () => {
      endMove(new MoveEnded('superseded'))
      held.current = null
      readerOwns.current = false
      const now = performance.now()
      pending.current = { reason: 'view', changed: now, since: now }
    }
    const settle = () => {
      const waiting = pending.current
      if (!waiting) return
      pending.current = null
      // The slowing down after the reader's move goes on in steps too small to see; what is left
      // of it is done at once, so the pose told is the one the camera stays at.
      const c = get().controls as unknown as { enableDamping?: boolean; update?(): void; target?: THREE.Vector3 } | null
      if (waiting.reason === 'user' && c?.enableDamping && c.update) {
        placing.current = true
        try {
          c.enableDamping = false
          c.update()
        } finally {
          c.enableDamping = true
          placing.current = false
        }
      }
      // A press that did not move the camera (a click, a tap) is no move of the reader's.
      if (waiting.from && c?.target && samePlace(waiting.from, placeOf(get().camera, c.target))) return
      const pose = getPose()
      if (pose) linkRef.current.rested(pose, waiting.reason)
    }
    const onArrived = () => { if (pending.current?.reason === 'view') settle() }
    events.addEventListener(SET_VIEW_EVENT, onPreset)
    events.addEventListener(VIEW_ARRIVED_EVENT, onArrived)

    const timer = setInterval(() => {
      const waiting = pending.current
      // Never in the middle of the reader's gesture, however still the camera is held.
      if (!waiting || dragging.current) return
      const now = performance.now()
      if (now - waiting.changed < REST_MS) return
      if (waiting.reason === 'view' && now - waiting.since < PRESET_FALLBACK_MS) return
      settle()
    }, 100)

    return () => {
      events.removeEventListener(SET_VIEW_EVENT, onPreset)
      events.removeEventListener(VIEW_ARRIVED_EVENT, onArrived)
      clearInterval(timer)
      endMove(new MoveEnded('cancelled'))
      held.current = null
      placeHeld.current = null
      linkRef.current.register(null)
    }
  }, [cave, get])

  // The reader's own moves: a press, a drag, the wheel. They end a move in flight, and their end is
  // reported once the camera has stopped, its slowing down after the release included.
  useEffect(() => {
    if (!controls) return
    const onStart = () => {
      const current = move.current
      // Where the camera is as the press starts, unless a move of the viewer's own is under way or
      // the end of an earlier one of the reader's is still to be told: then the camera is not where
      // it was last told to be, and the end is told wherever the reader leaves it.
      const from = current || pending.current ? undefined : placeOf(get().camera, controls.target)
      if (current) {
        move.current = null
        current.tween?.kill()
        current.reject(new MoveEnded('cancelled'))
      }
      held.current = null
      dragging.current = true
      readerOwns.current = true
      const now = performance.now()
      pending.current = { reason: 'user', changed: now, since: now, from }
      linkRef.current.readerMoved()
    }
    const onEnd = () => {
      dragging.current = false
      if (pending.current) pending.current.changed = performance.now()
    }
    const lastPosition = new THREE.Vector3()
    const lastTarget = new THREE.Vector3()
    // Where the camera was at the change before this one.
    const previousPosition = new THREE.Vector3()
    const previousTarget = new THREE.Vector3()
    const onChange = () => {
      const { camera } = get()
      const distance = Math.max(camera.position.distanceTo(controls.target), 1e-6)
      // This change alone: a camera whose steps have all become too small to see is not moving again.
      const stepNow = camera.position.distanceTo(previousPosition) + controls.target.distanceTo(previousTarget)
      previousPosition.copy(camera.position)
      previousTarget.copy(controls.target)
      // Since the last change that counted: many small steps add up to one that counts.
      const step = camera.position.distanceTo(lastPosition) + controls.target.distanceTo(lastTarget)
      if (step <= distance * STILL) return
      lastPosition.copy(camera.position)
      lastTarget.copy(controls.target)
      if (placing.current) return
      const now = performance.now()
      if (pending.current) pending.current.changed = now
      // The camera moving on after the reader's move was reported (its frames far apart on a slow
      // device): the end is reported again once it stops.
      else if (stepNow > distance * STILL && readerOwns.current && !move.current && !(controls as { autoRotate?: boolean }).autoRotate) {
        pending.current = { reason: 'user', changed: now, since: now }
      }
    }
    controls.addEventListener('start', onStart)
    controls.addEventListener('end', onEnd)
    controls.addEventListener('change', onChange)
    return () => {
      controls.removeEventListener('start', onStart)
      controls.removeEventListener('end', onEnd)
      controls.removeEventListener('change', onChange)
      dragging.current = false
    }
  }, [controls, get])

  return null
}
