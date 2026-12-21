import { useSyncExternalStore } from 'react'
import type { ViewerCameraSnapshot } from '@shared/types'

export interface ContourLevels {
  major: number
  minor: number
}

const DEFAULT_CONTOUR_LEVELS: ContourLevels = { major: 10, minor: 2.5 }

const CONTOUR_LEVEL_CACHE = new Map<string, ContourLevels>([
  ['0.5:0.1', { major: 0.5, minor: 0.1 }],
  ['1:0.25', { major: 1, minor: 0.25 }],
  ['2.5:0.5', { major: 2.5, minor: 0.5 }],
  ['5:1', { major: 5, minor: 1 }],
  ['10:2.5', DEFAULT_CONTOUR_LEVELS],
  ['25:5', { major: 25, minor: 5 }],
  ['50:10', { major: 50, minor: 10 }],
  ['100:25', { major: 100, minor: 25 }],
])

export function getContourLevelsForDist(dist: number): ContourLevels {
  if (dist < 25) return CONTOUR_LEVEL_CACHE.get('0.5:0.1')!
  if (dist < 60) return CONTOUR_LEVEL_CACHE.get('1:0.25')!
  if (dist < 120) return CONTOUR_LEVEL_CACHE.get('2.5:0.5')!
  if (dist < 300) return CONTOUR_LEVEL_CACHE.get('5:1')!
  if (dist < 600) return CONTOUR_LEVEL_CACHE.get('10:2.5')!
  if (dist < 1200) return CONTOUR_LEVEL_CACHE.get('25:5')!
  if (dist < 3000) return CONTOUR_LEVEL_CACHE.get('50:10')!
  return CONTOUR_LEVEL_CACHE.get('100:25')!
}

let currentSnapshot: ViewerCameraSnapshot | null = null
let currentContourLevels: ContourLevels = DEFAULT_CONTOUR_LEVELS

const snapshotListeners = new Set<() => void>()
const contourListeners = new Set<() => void>()

export function publishCameraSnapshot(snapshot: ViewerCameraSnapshot | null): void {
  currentSnapshot = snapshot
  const nextLevels = snapshot ? getContourLevelsForDist(snapshot.dist) : DEFAULT_CONTOUR_LEVELS
  const levelsChanged = nextLevels !== currentContourLevels
  currentContourLevels = nextLevels

  snapshotListeners.forEach(listener => listener())
  if (levelsChanged) {
    contourListeners.forEach(listener => listener())
  }
}

export function getCameraSnapshot(): ViewerCameraSnapshot | null {
  return currentSnapshot
}

export function subscribeCameraSnapshot(listener: () => void): () => void {
  snapshotListeners.add(listener)
  return () => {
    snapshotListeners.delete(listener)
  }
}

export function useCameraSnapshot(): ViewerCameraSnapshot | null {
  return useSyncExternalStore(subscribeCameraSnapshot, getCameraSnapshot, getCameraSnapshot)
}

function getContourLevelsSnapshot(): ContourLevels {
  return currentContourLevels
}

function subscribeContourLevels(listener: () => void): () => void {
  contourListeners.add(listener)
  return () => {
    contourListeners.delete(listener)
  }
}

export function useContourLevels(): ContourLevels {
  return useSyncExternalStore(subscribeContourLevels, getContourLevelsSnapshot, getContourLevelsSnapshot)
}
