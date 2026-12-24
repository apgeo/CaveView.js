import type { Calibration } from '@shared/types'

export type TerrainShadingMode =
  | 'slope' | 'original3d' | 'classic' | 'multidirectional'
  | 'altitude' | 'sky' | 'swiss' | 'composite'

export const TERRAIN_SHADING_MODES: TerrainShadingMode[] = [
  'slope', 'original3d', 'classic', 'multidirectional', 'altitude', 'sky', 'swiss', 'composite',
]
export const DEFAULT_TERRAIN_SHADING: TerrainShadingMode = 'slope'

/** Slope (degrees) at which the slope style reaches its darkest grey. */
export const SLOPE_FULL_DARK_DEG = 55
export const SLOPE_LIGHT_GREY = 255
export const SLOPE_DARK_GREY = 26

export interface ShadingGrid {
  data: Float64Array
  samples: number
  lines: number
  calib: Calibration
  noDataMask?: Uint8Array
}

type RGB = [number, number, number]

const DEG = Math.PI / 180
const SKY_STEPS = [1, 2, 3, 5, 8, 12, 18, 26]
const SKY_DIRECTIONS = 8

const HYPSO: [number, RGB][] = [
  [0.00, [0.36, 0.55, 0.36]],
  [0.30, [0.68, 0.76, 0.45]],
  [0.55, [0.85, 0.78, 0.55]],
  [0.80, [0.65, 0.50, 0.38]],
  [1.00, [0.97, 0.96, 0.94]],
]

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const clamp01 = (v: number) => Math.max(0, Math.min(1, v))

function ramp(stops: [number, RGB][], t: number): RGB {
  const x = clamp01(t)
  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, c0] = stops[i]
    const [t1, c1] = stops[i + 1]
    if (x <= t1) {
      const f = t1 === t0 ? 0 : (x - t0) / (t1 - t0)
      return [lerp(c0[0], c1[0], f), lerp(c0[1], c1[1], f), lerp(c0[2], c1[2], f)]
    }
  }
  return stops[stops.length - 1][1]
}

function mix(a: RGB, b: RGB, t: number): RGB {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
}

/** Lambert term for a surface with east/north gradients; light azimuth is clockwise from north. */
function lambert(gx: number, gy: number, azimuthDeg: number, altitudeDeg: number): number {
  const inv = 1 / Math.sqrt(gx * gx + gy * gy + 1)
  const alt = altitudeDeg * DEG
  const az = azimuthDeg * DEG
  const lx = Math.sin(az) * Math.cos(alt)
  const ly = Math.cos(az) * Math.cos(alt)
  const lz = Math.sin(alt)
  return clamp01((-gx * lx - gy * ly + lz) * inv)
}

function multidirectional(gx: number, gy: number): number {
  let sum = 0
  let weights = 0
  for (const az of [225, 270, 315, 360]) {
    const w = Math.abs(Math.sin((az - 202.5) * DEG)) + 0.25
    sum += lambert(gx, gy, az, 45) * w
    weights += w
  }
  return sum / weights
}

export function slopeGrey(slopeRad: number): number {
  const t = clamp01(slopeRad / (SLOPE_FULL_DARK_DEG * DEG))
  return lerp(SLOPE_LIGHT_GREY, SLOPE_DARK_GREY, t)
}

/**
 * RGBA image (one texel per DTM sample, row 0 first, sRGB) for the selected shading mode.
 * Gradients are taken in grid space and mapped to world east/north with the inverse transpose
 * of the affine calibration, so rotated or skewed rasters give correct direction and metric slope.
 * NoData cells are excluded from neighbour differences and get alpha 0.
 * Returns null when cancelled.
 */
export function computeTerrainShadingImage(
  grid: ShadingGrid,
  mode: TerrainShadingMode,
  heightRange: { minZ: number; maxZ: number },
  isCancelled: () => boolean = () => false,
): Uint8ClampedArray | null {
  const { data, samples, lines, calib, noDataMask } = grid
  const out = new Uint8ClampedArray(samples * lines * 4)
  const zSpan = heightRange.maxZ - heightRange.minZ || 1

  // M maps (col, row) to world (east, north); gradient_world = M^-T * gradient_grid.
  const det = calib.xx * calib.yy - calib.xy * calib.yx
  const safeDet = det === 0 ? 1 : det
  const i00 = calib.yy / safeDet
  const i01 = -calib.xy / safeDet
  const i10 = -calib.yx / safeDet
  const i11 = calib.xx / safeDet
  const stepX = Math.hypot(calib.xx, calib.yx) || 1
  const stepY = Math.hypot(calib.xy, calib.yy) || 1

  const valid = (c: number, r: number) =>
    c >= 0 && r >= 0 && c < samples && r < lines && !noDataMask?.[r * samples + c]

  const diff = (c: number, r: number, dc: number, dr: number, z: number) => {
    const aOk = valid(c - dc, r - dr)
    const bOk = valid(c + dc, r + dr)
    const a = aOk ? data[(r - dr) * samples + (c - dc)] : z
    const b = bOk ? data[(r + dr) * samples + (c + dc)] : z
    const span = (aOk ? 1 : 0) + (bOk ? 1 : 0)
    return span === 0 ? 0 : (b - a) / span
  }

  const skyView = (c: number, r: number, z: number): number => {
    let sum = 0
    for (let d = 0; d < SKY_DIRECTIONS; d++) {
      const ang = (d / SKY_DIRECTIONS) * Math.PI * 2
      const dc = Math.cos(ang)
      const dr = Math.sin(ang)
      let maxAngle = 0
      for (const s of SKY_STEPS) {
        const cc = Math.round(c + dc * s)
        const rr = Math.round(r + dr * s)
        if (cc < 0 || rr < 0 || cc >= samples || rr >= lines) break
        const idx = rr * samples + cc
        if (noDataMask?.[idx]) continue
        const dist = Math.hypot(dc * s * stepX, dr * s * stepY)
        maxAngle = Math.max(maxAngle, Math.atan2(data[idx] - z, dist))
      }
      sum += 1 - maxAngle / (Math.PI / 2)
    }
    return clamp01(sum / SKY_DIRECTIONS)
  }

  let o = 0
  for (let r = 0; r < lines; r++) {
    if ((r & 63) === 0 && isCancelled()) return null
    for (let c = 0; c < samples; c++, o += 4) {
      const idx = r * samples + c
      if (noDataMask?.[idx]) continue

      const z = data[idx]
      const gc = diff(c, r, 1, 0, z)
      const gr = diff(c, r, 0, 1, z)
      const gx = i00 * gc + i10 * gr
      const gy = i01 * gc + i11 * gr
      const slope = Math.atan(Math.hypot(gx, gy))
      const tZ = (z - heightRange.minZ) / zSpan
      let rgb: RGB

      switch (mode) {
        case 'classic': {
          const v = lambert(gx, gy, 315, 45)
          rgb = [v, v, v]
          break
        }
        case 'multidirectional': {
          const v = multidirectional(gx, gy)
          rgb = [v, v, v]
          break
        }
        case 'altitude':
          rgb = ramp(HYPSO, tZ)
          break
        case 'sky': {
          const v = skyView(c, r, z)
          rgb = [v, v, v]
          break
        }
        case 'swiss': {
          const v = lambert(gx, gy, 315, 40)
          rgb = mix(mix([0.40, 0.47, 0.62], [1.0, 0.96, 0.84], v), ramp(HYPSO, tZ), 0.25)
          break
        }
        case 'composite': {
          const v = 0.5 * multidirectional(gx, gy) + 0.25 * skyView(c, r, z) + 0.25 * (slopeGrey(slope) / 255)
          rgb = [v, v, v]
          break
        }
        case 'slope':
        default: {
          const v = slopeGrey(slope) / 255
          rgb = [v, v, v]
          break
        }
      }

      out[o] = Math.round(rgb[0] * 255)
      out[o + 1] = Math.round(rgb[1] * 255)
      out[o + 2] = Math.round(rgb[2] * 255)
      out[o + 3] = 255
    }
  }
  return out
}
