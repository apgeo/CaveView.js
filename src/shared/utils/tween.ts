/**
 * Animates numeric properties of an object (a camera position, an orbit target) towards new values
 * over a time, frame by frame.
 *
 * It does the little the viewer asked of an animation library before: a few camera moves with an
 * ease and callbacks, and cancelling them. It keeps that library's timing: the clock starts when the
 * tween is made, every running tween is advanced once per animation frame in the order they were
 * made, and a frame that comes more than half a second after the one before counts as 33 ms, so a
 * stalled page resumes the movement where it was instead of jumping to its end.
 */

export type Ease = (progress: number) => number

/** Starts fast and slows into the end: 1 − (1 − p)³ (an ease-out of the third power). */
export const easeOutCubic: Ease = p => 1 - (1 - p) ** 3

/** Slow at both ends: half an ease-in and half an ease-out of the third power. */
export const easeInOutCubic: Ease = p => (p < 0.5 ? (2 * p) ** 3 / 2 : 1 - (2 * (1 - p)) ** 3 / 2)

export interface TweenOptions {
  /** Seconds. */
  duration: number
  ease: Ease
  /** Called after every frame's values are set, the last frame's included. */
  onUpdate?: () => void
  /** Called once, after the last frame's `onUpdate`; not called for a tween that is killed. */
  onComplete?: () => void
}

export interface Tween {
  /** Stops the tween where it is, without calling `onComplete`. */
  kill(): void
}

const LAG_THRESHOLD_MS = 500
const LAG_STEP_MS = 33

interface Running {
  target: Record<string, number>
  from: Record<string, number>
  to: Record<string, number>
  durationMs: number
  ease: Ease
  elapsedMs: number
  options: TweenOptions
  alive: boolean
}

const running: Running[] = []
let lastFrame = 0
let frameRequest: number | null = null

function frame() {
  frameRequest = null
  const now = performance.now()
  let step = Math.max(0, now - lastFrame)
  if (step > LAG_THRESHOLD_MS) step = LAG_STEP_MS
  lastFrame = now
  for (const tween of [...running]) {
    if (!tween.alive) continue
    tween.elapsedMs += step
    const progress = tween.durationMs <= 0 ? 1 : Math.min(tween.elapsedMs / tween.durationMs, 1)
    const eased = progress === 1 ? 1 : tween.ease(progress)
    for (const key of Object.keys(tween.to)) {
      tween.target[key] = tween.from[key] + (tween.to[key] - tween.from[key]) * eased
    }
    // A callback that throws stops its own tween only: the others keep moving, and the error is
    // reported rather than lost.
    try {
      tween.options.onUpdate?.()
      if (progress === 1 && tween.alive) {
        remove(tween)
        tween.options.onComplete?.()
      }
    } catch (error) {
      remove(tween)
      console.error('A camera animation callback failed', error)
    }
  }
  // A tween made inside a callback has already asked for the next frame.
  if (running.length > 0 && frameRequest === null) frameRequest = requestAnimationFrame(frame)
}

function remove(tween: Running) {
  tween.alive = false
  const index = running.indexOf(tween)
  if (index >= 0) running.splice(index, 1)
}

/**
 * Moves each property named in `to` from its value now to the value given, over
 * `options.duration` seconds.
 */
export function tweenTo<T extends object>(target: T, to: Partial<Record<keyof T & string, number>>, options: TweenOptions): Tween {
  const values = target as unknown as Record<string, number>
  const end = to as Record<string, number>
  const from: Record<string, number> = {}
  for (const key of Object.keys(end)) from[key] = values[key]
  const tween: Running = {
    target: values,
    from,
    to: end,
    durationMs: options.duration * 1000,
    ease: options.ease,
    elapsedMs: 0,
    options,
    alive: true,
  }
  if (running.length === 0) lastFrame = performance.now()
  running.push(tween)
  if (frameRequest === null) frameRequest = requestAnimationFrame(frame)
  return { kill: () => remove(tween) }
}

/** Stops every running tween of `target`, without calling their `onComplete`. */
export function killTweensOf(target: object) {
  for (const tween of [...running]) {
    if (tween.target === target) remove(tween)
  }
}
