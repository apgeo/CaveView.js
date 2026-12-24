import { describe, it, expect, vi } from 'vitest'
import { createCameraStore, getContourLevelsForDist } from '../cameraStore'
import type { ViewerCameraSnapshot } from '@shared/types'

function makeSnapshot(dist: number): ViewerCameraSnapshot {
  return {
    dist,
    fov: 55,
    width: 1280,
    height: 720,
    aspect: 1280 / 720,
    near: 0.1,
    far: 10000,
    position: [0, 0, dist],
    quaternion: [0, 0, 0, 1],
    target: [0, 0, 0],
  }
}

describe('cameraStore', () => {
  it('publishes, retrieves and notifies subscribers outside React state', () => {
    const store = createCameraStore()
    const listener = vi.fn()
    const unsubscribe = store.subscribe(listener)

    expect(store.get()).toBeNull()

    const snap = makeSnapshot(120)
    store.publish(snap)

    expect(store.get()).toBe(snap)
    expect(listener).toHaveBeenCalledTimes(1)

    unsubscribe()
    store.publish(makeSnapshot(200))
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('keeps the cameras of two viewers apart', () => {
    const first = createCameraStore(), second = createCameraStore()
    const told = vi.fn()
    second.subscribe(told)
    second.subscribeContourLevels(told)

    first.publish(makeSnapshot(10))

    expect(second.get()).toBeNull()
    expect(second.getContourLevels()).toEqual({ major: 10, minor: 2.5 })
    expect(told).not.toHaveBeenCalled()
  })

  it('tells of contour levels only when the distance crosses into another bucket', () => {
    const store = createCameraStore()
    const listener = vi.fn()
    store.subscribeContourLevels(listener)
    store.publish(makeSnapshot(400))
    expect(listener).not.toHaveBeenCalled()
    store.publish(makeSnapshot(40))
    store.publish(makeSnapshot(50))
    expect(listener).toHaveBeenCalledTimes(1)
    expect(store.getContourLevels()).toEqual({ major: 1, minor: 0.25 })
  })

  it('returns referentially stable contour levels for identical distance buckets', () => {
    expect(getContourLevelsForDist(10)).toEqual({ major: 0.5, minor: 0.1 })
    expect(getContourLevelsForDist(40)).toEqual({ major: 1, minor: 0.25 })
    expect(getContourLevelsForDist(100)).toEqual({ major: 2.5, minor: 0.5 })
    expect(getContourLevelsForDist(200)).toEqual({ major: 5, minor: 1 })
    expect(getContourLevelsForDist(400)).toEqual({ major: 10, minor: 2.5 })
    expect(getContourLevelsForDist(800)).toEqual({ major: 25, minor: 5 })
    expect(getContourLevelsForDist(1500)).toEqual({ major: 50, minor: 10 })
    expect(getContourLevelsForDist(5000)).toEqual({ major: 100, minor: 25 })

    // Same bucket must return the exact same object reference.
    expect(getContourLevelsForDist(30)).toBe(getContourLevelsForDist(59))
    expect(getContourLevelsForDist(60)).not.toBe(getContourLevelsForDist(59))
  })
})
