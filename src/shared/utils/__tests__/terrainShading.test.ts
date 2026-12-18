import { describe, expect, it } from 'vitest'
import {
  computeTerrainShadingImage, slopeGrey, TERRAIN_SHADING_MODES, type ShadingGrid, type TerrainShadingMode,
} from '../terrainShading'

const DEG = Math.PI / 180

function grid(fn: (c: number, r: number) => number, size = 9, calib?: Partial<ShadingGrid['calib']>, noData: number[] = []): ShadingGrid {
  const data = new Float64Array(size * size)
  const noDataMask = new Uint8Array(size * size)
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) data[r * size + c] = fn(c, r)
  noData.forEach(i => { noDataMask[i] = 1 })
  return { data, samples: size, lines: size, noDataMask, calib: { xOrigin: 0, yOrigin: 0, xx: 1, xy: 0, yx: 0, yy: -1, ...calib } }
}

const run = (g: ShadingGrid, mode: TerrainShadingMode) =>
  computeTerrainShadingImage(g, mode, { minZ: 0, maxZ: 20 })!
const centre = (out: Uint8ClampedArray, size = 9) => out[(Math.floor(size / 2) * size + Math.floor(size / 2)) * 4]

describe('slope style', () => {
  it('is grey 255 when flat and 26 at 55 degrees, saturating beyond', () => {
    expect(slopeGrey(0)).toBe(255)
    expect(slopeGrey(55 * DEG)).toBeCloseTo(26, 6)
    expect(slopeGrey(80 * DEG)).toBeCloseTo(26, 6)

    const flat = run(grid(() => 5), 'slope')
    expect([flat[36 * 4 + 0], flat[36 * 4 + 1], flat[36 * 4 + 2]]).toEqual([255, 255, 255])

    const steep = run(grid(c => c * Math.tan(55 * DEG)), 'slope')
    const i = 40 * 4
    expect([steep[i], steep[i + 1], steep[i + 2]]).toEqual([26, 26, 26])
  })

  it('is neutral grey at half of the slope range', () => {
    const mid = run(grid(c => c * Math.tan(27.5 * DEG)), 'slope')
    expect(centre(mid)).toBeCloseTo((255 + 26) / 2, -0.5)
  })
})

describe('affine calibration', () => {
  it('gives the same metric slope for a plane under rotated and skewed calibration', () => {
    const angle = 30 * DEG
    const s = 2
    // Pixels are 2 m; the plane rises 1 m per world metre toward east (45 degrees).
    const rotated = {
      xx: s * Math.cos(angle), yx: s * Math.sin(angle),
      xy: s * Math.sin(angle), yy: -s * Math.cos(angle),
    }
    const g = grid((c, r) => (rotated.xx * c + rotated.xy * r), 9, rotated)
    expect(centre(run(g, 'slope'))).toBeCloseTo(slopeGrey(45 * DEG), -0.5)
    const axis = grid(c => 2 * c, 9, { xx: 2, yy: -2 })
    expect(centre(run(axis, 'slope'))).toBeCloseTo(slopeGrey(45 * DEG), -0.5)
  })

  it('shades the same physical plane identically under a 90-degree rotated raster', () => {
    // Plane rising to the east: z = c in a north-up raster, z = r when rows run east and cols run north.
    const plain = run(grid(c => c), 'classic')
    const rotated = run(grid((_c, r) => r, 9, { xx: 0, yx: 1, xy: 1, yy: 0 }), 'classic')
    expect(centre(rotated)).toBe(centre(plain))
    const eastFacing = run(grid(c => -c), 'classic')
    expect(centre(plain)).toBeGreaterThan(centre(eastFacing))
  })
})

describe('NoData and modes', () => {
  it('leaves NoData cells transparent and does not pull neighbours toward it', () => {
    const g = grid(() => 5, 9, undefined, [40])
    const out = run(g, 'slope')
    expect(out[40 * 4 + 3]).toBe(0)
    expect(out[41 * 4]).toBe(255)
    expect(out[41 * 4 + 3]).toBe(255)
  })

  it('renders every mode finite and opaque for valid cells', () => {
    const g = grid((c, r) => c * 2 + r, 9, undefined, [40])
    for (const mode of TERRAIN_SHADING_MODES.filter(m => m !== 'original3d')) {
      const out = run(g, mode)
      expect(out).toHaveLength(9 * 9 * 4)
      expect(out[0 + 3]).toBe(255)
    }
  })

  it('composite reacts to sky openness and slope', () => {
    const plain = run(grid(() => 5), 'composite')
    const pit = run(grid((c, r) => (c === 4 && r === 4 ? 0 : 15)), 'composite')
    expect(centre(pit)).toBeLessThan(centre(plain))
  })

  it('stops when cancelled', () => {
    expect(computeTerrainShadingImage(grid(() => 5), 'slope', { minZ: 0, maxZ: 1 }, () => true)).toBeNull()
  })
})
