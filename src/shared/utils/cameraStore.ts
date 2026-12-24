import { useSyncExternalStore } from 'react'
import type { ViewerCameraSnapshot } from '@shared/types'

export interface ContourLevels {
  major: number
  minor: number
}

const DEFAULT_CONTOUR_LEVELS: ContourLevels = { major: 10, minor: 2.5 }

// One object for each distance bucket, so that levels are compared by identity.
const CONTOUR_LEVELS: readonly [number, ContourLevels][] = [
  [25, { major: 0.5, minor: 0.1 }],
  [60, { major: 1, minor: 0.25 }],
  [120, { major: 2.5, minor: 0.5 }],
  [300, { major: 5, minor: 1 }],
  [600, DEFAULT_CONTOUR_LEVELS],
  [1200, { major: 25, minor: 5 }],
  [3000, { major: 50, minor: 10 }],
  [Infinity, { major: 100, minor: 25 }],
]

export function getContourLevelsForDist(dist: number): ContourLevels {
  return (CONTOUR_LEVELS.find(([below]) => dist < below) ?? CONTOUR_LEVELS[CONTOUR_LEVELS.length - 1])[1]
}

/**
 * Where the camera of one viewer is, kept outside React state: while the model is turned only the
 * parts that follow the camera (scale bar, compass, grid) are drawn again, not the application.
 * Each instance of the application makes its own, as a page may hold several viewers.
 */
export interface CameraStore {
  get(): ViewerCameraSnapshot | null
  publish(snapshot: ViewerCameraSnapshot | null): void
  subscribe(listener: () => void): () => void
  getContourLevels(): ContourLevels
  /** Told only when the distance crosses into another bucket of levels. */
  subscribeContourLevels(listener: () => void): () => void
}

export function createCameraStore(): CameraStore {
  let snapshot: ViewerCameraSnapshot | null = null
  let levels = DEFAULT_CONTOUR_LEVELS
  const snapshotListeners = new Set<() => void>()
  const levelListeners = new Set<() => void>()

  return {
    get: () => snapshot,
    publish(next) {
      snapshot = next
      const nextLevels = next ? getContourLevelsForDist(next.dist) : DEFAULT_CONTOUR_LEVELS
      const levelsChanged = nextLevels !== levels
      levels = nextLevels
      snapshotListeners.forEach(listener => listener())
      if (levelsChanged) levelListeners.forEach(listener => listener())
    },
    subscribe(listener) {
      snapshotListeners.add(listener)
      return () => { snapshotListeners.delete(listener) }
    },
    getContourLevels: () => levels,
    subscribeContourLevels(listener) {
      levelListeners.add(listener)
      return () => { levelListeners.delete(listener) }
    },
  }
}

export function useCameraSnapshot(store: CameraStore): ViewerCameraSnapshot | null {
  return useSyncExternalStore(store.subscribe, store.get, store.get)
}

export function useContourLevels(store: CameraStore): ContourLevels {
  return useSyncExternalStore(store.subscribeContourLevels, store.getContourLevels, store.getContourLevels)
}
