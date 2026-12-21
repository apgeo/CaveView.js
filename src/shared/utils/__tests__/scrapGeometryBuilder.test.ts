import { describe, it, expect } from 'vitest'
import * as THREE from 'three'
import { buildPrebuiltScrapBuffers } from '../scrapGeometryBuilder'
import { buildScrapsGeo } from '@shared/components/Scraps'
import type { ParsedCave, Scrap } from '@shared/types'

function makeSampleScraps(): Scrap[] {
  return [
    {
      survey: 1,
      vertices: [
        { x: 0, y: 0, z: 0, relHeight: 0.1 },
        { x: 10, y: 0, z: 0, relHeight: 0.5 },
        { x: 0, y: 10, z: 5, relHeight: 0.9 },
      ],
      faces: [
        [0, 1, 2],
        [0, 99, 2], // out-of-range index should be filtered out
      ],
    },
  ]
}

function makeCave(scraps: Scrap[]): ParsedCave {
  return {
    segments: [],
    stations: [],
    stationLabels: [],
    scraps,
    surfaces: [],
    bounds: {
      min: { x: 0, y: 0, z: 0 },
      max: { x: 10, y: 10, z: 5 },
      center: { x: 5, y: 5, z: 2.5 },
      size: { x: 10, y: 10, z: 5 },
    },
    centerOffset: { x: 0, y: 0, z: 0 },
    stationCount: 0,
    segmentCount: 0,
    scrapCount: scraps.length,
    pointCount: 0,
    hasSurface: false,
  }
}

describe('scrapGeometryBuilder', () => {
  it('returns null for empty scraps', () => {
    expect(buildPrebuiltScrapBuffers([])).toBeNull()
  })

  it('matches buildScrapsGeo attributes and vertex normals', () => {
    const scraps = makeSampleScraps()
    const prebuilt = buildPrebuiltScrapBuffers(scraps)
    expect(prebuilt).not.toBeNull()
    expect(prebuilt!.vertexCount).toBe(3)
    expect(prebuilt!.faceCount).toBe(1)
    expect(prebuilt!.minZ).toBe(0)
    expect(prebuilt!.maxZ).toBe(5)
    expect(prebuilt!.indices).toEqual(new Uint32Array([0, 1, 2]))

    const caveNoPrebuilt = makeCave(scraps)
    const fallbackGeo = buildScrapsGeo(caveNoPrebuilt, true, false, 1) as THREE.BufferGeometry
    expect(fallbackGeo).not.toBeNull()

    const caveWithPrebuilt: ParsedCave = { ...makeCave(scraps), prebuiltScrapBuffers: prebuilt! }
    const fastGeo = buildScrapsGeo(caveWithPrebuilt, true, false, 1) as THREE.BufferGeometry
    expect(fastGeo).not.toBeNull()

    for (const attr of ['position', 'uv', 'relHeight', 'color', 'normal']) {
      const a = Array.from(fastGeo.getAttribute(attr).array as Float32Array)
      const b = Array.from(fallbackGeo.getAttribute(attr).array as Float32Array)
      expect(a.length).toBe(b.length)
      for (let i = 0; i < a.length; i++) {
        expect(a[i]).toBeCloseTo(b[i], 5)
      }
    }

    // Disposing the geometry must leave the backing typed arrays reusable.
    fastGeo.dispose()
    const secondGeo = buildScrapsGeo(caveWithPrebuilt, true, false, 1) as THREE.BufferGeometry
    expect(secondGeo.getAttribute('position').count).toBe(3)
    secondGeo.dispose()
    fallbackGeo.dispose()
  })

  it('builds both unsmoothed and smoothed geometry when raw scraps are empty', () => {
    const scraps = makeSampleScraps()
    const prebuilt = buildPrebuiltScrapBuffers(scraps)!
    const positionsBefore = Array.from(prebuilt.positions)

    const binaryOnlyCave: ParsedCave = {
      ...makeCave([]),
      scrapCount: 1,
      prebuiltScrapBuffers: prebuilt,
    }

    const solidGeo = buildScrapsGeo(binaryOnlyCave, true, false, 2) as THREE.BufferGeometry
    expect(solidGeo).not.toBeNull()
    expect(solidGeo.getAttribute('position').count).toBe(3)
    expect(solidGeo.getAttribute('normal').count).toBe(3)
    solidGeo.dispose()

    const smoothGeo = buildScrapsGeo(binaryOnlyCave, true, true, 2) as THREE.BufferGeometry
    expect(smoothGeo).not.toBeNull()
    expect(smoothGeo.getAttribute('position').count).toBeGreaterThan(0)
    expect(smoothGeo.getAttribute('normal').count).toBe(smoothGeo.getAttribute('position').count)
    smoothGeo.dispose()

    // Taubin smoothing / mergeVertices must not mutate the cached prebuilt buffers.
    expect(Array.from(prebuilt.positions)).toEqual(positionsBefore)
  })
})
