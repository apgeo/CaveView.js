import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { easeInOutCubic, easeOutCubic, killTweensOf, tweenTo } from '../tween'

// Frames are driven by hand: `frames(n, ms)` advances the clock and runs one animation frame per step.

let clock = 0
let pending: FrameRequestCallback[] = []

function frames(count: number, ms = 16) {
  for (let i = 0; i < count; i++) {
    clock += ms
    const callbacks = pending
    pending = []
    for (const callback of callbacks) callback(clock)
  }
}

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => pending.push(callback))
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
})

afterEach(() => {
  // Lets the frame loop see that nothing is running and stop, so the next test starts it afresh.
  for (let i = 0; i < 1000 && pending.length > 0; i++) frames(1)
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('eases', () => {
  // The values the camera moves had before, from the animation library's power2 eases.
  it('ease out of the third power', () => {
    expect(easeOutCubic(0)).toBe(0)
    expect(easeOutCubic(0.25)).toBeCloseTo(0.578125, 6)
    expect(easeOutCubic(0.5)).toBeCloseTo(0.875, 6)
    expect(easeOutCubic(0.75)).toBeCloseTo(0.984375, 6)
    expect(easeOutCubic(1)).toBe(1)
  })

  it('ease in and out of the third power', () => {
    expect(easeInOutCubic(0)).toBe(0)
    expect(easeInOutCubic(0.25)).toBeCloseTo(0.0625, 6)
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5, 6)
    expect(easeInOutCubic(0.75)).toBeCloseTo(0.9375, 6)
    expect(easeInOutCubic(1)).toBe(1)
  })
})

describe('tweenTo', () => {
  it('moves the named properties along the ease and lands exactly on the end values', () => {
    const point = { x: 0, y: 10, z: -5, w: 7 }
    const seen: number[] = []
    const onComplete = vi.fn()
    tweenTo(point, { x: 100, y: 20, z: -5 }, { duration: 0.64, ease: easeOutCubic, onUpdate: () => seen.push(point.x), onComplete })

    frames(20)
    // Half the time in, an ease-out is well past half the way.
    expect(point.x).toBeGreaterThan(80)
    expect(point.x).toBeLessThan(95)
    expect(point.y).toBeCloseTo(10 + point.x / 10, 6)
    expect(onComplete).not.toHaveBeenCalled()

    frames(25)
    expect(point).toEqual({ x: 100, y: 20, z: -5, w: 7 })
    expect(onComplete).toHaveBeenCalledTimes(1)
    // Frame by frame and only forwards; the last update is the end value.
    expect(seen.length).toBeGreaterThan(30)
    for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeGreaterThanOrEqual(seen[i - 1])
    expect(seen[seen.length - 1]).toBe(100)
  })

  it('follows the ease at every frame', () => {
    const point = { x: 0 }
    const samples: { t: number; x: number }[] = []
    const start = performance.now()
    tweenTo(point, { x: 1 }, { duration: 1, ease: easeInOutCubic, onUpdate: () => samples.push({ t: performance.now() - start, x: point.x }) })
    frames(69)
    for (const s of samples) expect(s.x).toBeCloseTo(easeInOutCubic(Math.min(s.t / 1000, 1)), 6)
  })

  it('calls onUpdate on the last frame before onComplete', () => {
    const calls: string[] = []
    tweenTo({ x: 0 }, { x: 1 }, { duration: 0.1, ease: easeOutCubic, onUpdate: () => calls.push('update'), onComplete: () => calls.push('complete') })
    frames(13)
    expect(calls.slice(-2)).toEqual(['update', 'complete'])
    expect(calls.filter(c => c === 'complete')).toHaveLength(1)
  })

  it('stops where it is when killed, without completing', () => {
    const point = { x: 0 }
    const onComplete = vi.fn()
    const tween = tweenTo(point, { x: 10 }, { duration: 1, ease: easeOutCubic, onComplete })
    frames(19)
    tween.kill()
    const stoppedAt = point.x
    expect(stoppedAt).toBeGreaterThan(0)
    expect(stoppedAt).toBeLessThan(10)
    frames(125)
    expect(point.x).toBe(stoppedAt)
    expect(onComplete).not.toHaveBeenCalled()
  })

  it('killTweensOf stops every tween of that object and leaves the others running', () => {
    const a = { x: 0 }
    const b = { x: 0 }
    tweenTo(a, { x: 10 }, { duration: 1, ease: easeOutCubic })
    tweenTo(a, { x: 10 }, { duration: 2, ease: easeOutCubic })
    tweenTo(b, { x: 10 }, { duration: 1, ease: easeOutCubic })
    frames(7)
    killTweensOf(a)
    const stoppedAt = a.x
    frames(125)
    expect(a.x).toBe(stoppedAt)
    expect(b.x).toBe(10)
  })

  it('a frame after a long stall counts as a short step, not as the whole gap', () => {
    const point = { x: 0 }
    tweenTo(point, { x: 1 }, { duration: 1, ease: p => p })
    frames(1)
    const before = point.x
    // The next frame comes two seconds later, as when the page was busy or hidden.
    frames(1, 2000)
    expect(point.x - before).toBeCloseTo(0.033, 6)
    // A frame up to half a second late still counts in full.
    frames(1, 400)
    expect(point.x - before).toBeCloseTo(0.433, 6)
  })

  it('a callback that throws stops its own tween only, and the error is reported', () => {
    const failed = vi.spyOn(console, 'error').mockImplementation(() => {})
    const broken = { x: 0 }
    const other = { x: 0 }
    tweenTo(broken, { x: 10 }, { duration: 1, ease: p => p, onUpdate: () => { if (broken.x > 2) throw new Error('boom') } })
    tweenTo(other, { x: 10 }, { duration: 1, ease: p => p })
    frames(20)
    expect(failed).toHaveBeenCalledTimes(1)
    const stoppedAt = broken.x
    expect(stoppedAt).toBeGreaterThan(2)
    expect(stoppedAt).toBeLessThan(10)
    frames(60)
    expect(broken.x).toBe(stoppedAt)
    expect(other.x).toBe(10)
    // A tween made after the failure runs too.
    const later = { x: 0 }
    tweenTo(later, { x: 1 }, { duration: 0.5, ease: p => p })
    frames(40)
    expect(later.x).toBe(1)
  })

  it('a tween made inside a callback does not start a second frame loop', () => {
    const point = { x: 0 }
    const next = { x: 0 }
    tweenTo(point, { x: 1 }, { duration: 0.1, ease: p => p, onComplete: () => { tweenTo(next, { x: 1 }, { duration: 0.5, ease: p => p }) } })
    for (let i = 0; i < 40; i++) {
      frames(1)
      expect(pending.length).toBeLessThanOrEqual(1)
    }
    expect(next.x).toBe(1)
  })

  it('a tween of zero length lands on the first frame', () => {
    const point = { x: 3 }
    const onComplete = vi.fn()
    tweenTo(point, { x: 9 }, { duration: 0, ease: easeOutCubic, onComplete })
    frames(1)
    expect(point.x).toBe(9)
    expect(onComplete).toHaveBeenCalledTimes(1)
  })
})
