import { describe, it, expect } from 'vitest'
import { calculateVolumeAndProfile } from '../speleoAnalysis'
import { buildPrebuiltScrapBuffers } from '../scrapGeometryBuilder'
import type { ParsedCave, Scrap, Segment } from '@shared/types'

function makePassageBoxScraps(): Scrap[] {
  // Passage running along +X from x=0..10, walls at y=±3, floor at z=-2, ceiling at z=+4
  // Oriented with inward normals so ray.intersectTriangle(..., backFaceCulling=true) hits all 4 walls.
  const makeQuad = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
  ): Scrap => ({
    vertices: [
      { x: p0[0], y: p0[1], z: p0[2] },
      { x: p1[0], y: p1[1], z: p1[2] },
      { x: p2[0], y: p2[1], z: p2[2] },
      { x: p3[0], y: p3[1], z: p3[2] },
    ],
    faces: [
      [0, 1, 2],
      [0, 2, 3],
    ],
  })

  return [
    // Right wall (y = -3), inward normal +Y (ray heading -Y hits front face)
    makeQuad([0, -3, -2], [0, -3, 4], [10, -3, 4], [10, -3, -2]),
    // Left wall (y = +3), inward normal -Y (ray heading +Y hits front face)
    makeQuad([0, 3, 4], [0, 3, -2], [10, 3, -2], [10, 3, 4]),
    // Floor (z = -2), inward normal +Z (ray heading -Z hits front face)
    makeQuad([0, 3, -2], [0, -3, -2], [10, -3, -2], [10, 3, -2]),
    // Ceiling (z = +4), inward normal -Z (ray heading +Z hits front face)
    makeQuad([0, -3, 4], [0, 3, 4], [10, 3, 4], [10, -3, 4]),
  ]
}

function makeCave(scraps: Scrap[], prebuiltScrapBuffers?: ParsedCave['prebuiltScrapBuffers'], scrapCount = scraps.length): ParsedCave {
  return {
    segments: [],
    stations: [],
    stationLabels: [],
    scraps,
    prebuiltScrapBuffers,
    surfaces: [],
    bounds: {
      min: { x: 0, y: -3, z: -2 },
      max: { x: 10, y: 3, z: 4 },
      center: { x: 5, y: 0, z: 1 },
      size: { x: 10, y: 6, z: 6 },
    },
    centerOffset: { x: 0, y: 0, z: 0 },
    stationCount: 0,
    segmentCount: 0,
    scrapCount,
    pointCount: 0,
    hasSurface: false,
  }
}

describe('speleoAnalysis prebuilt binary scrap raycast', () => {
  it('produces identical LRUD, area, and volume with empty raw scraps', () => {
    const scraps = makePassageBoxScraps()
    const prebuilt = buildPrebuiltScrapBuffers(scraps)!
    const segment: Segment = {
      from: { x: 0, y: 0, z: 0 },
      to: { x: 10, y: 0, z: 0 },
      type: 'cave',
    }

    const rawResult = calculateVolumeAndProfile(segment, makeCave(scraps))
    const prebuiltResult = calculateVolumeAndProfile(segment, makeCave([], prebuilt, scraps.length))

    expect(prebuiltResult.isEstimated).toBe(true)
    expect(prebuiltResult.lrud.l).toBeCloseTo(rawResult.lrud.l, 5)
    expect(prebuiltResult.lrud.r).toBeCloseTo(rawResult.lrud.r, 5)
    expect(prebuiltResult.lrud.u).toBeCloseTo(rawResult.lrud.u, 5)
    expect(prebuiltResult.lrud.d).toBeCloseTo(rawResult.lrud.d, 5)
    expect(prebuiltResult.area).toBeCloseTo(rawResult.area, 5)
    expect(prebuiltResult.volume).toBeCloseTo(rawResult.volume, 5)
    // Exact box distances from (5,0,0): L=3, R=3, U=4, D=2
    expect(prebuiltResult.lrud.l).toBeCloseTo(3, 5)
    expect(prebuiltResult.lrud.r).toBeCloseTo(3, 5)
    expect(prebuiltResult.lrud.u).toBeCloseTo(4, 5)
    expect(prebuiltResult.lrud.d).toBeCloseTo(2, 5)
  })
})
