import type { PrebuiltScrapBuffers, Scrap } from '@shared/types'

// Mirrors ELEV_STOPS in colorUtils.ts without pulling Three.js into parser.worker.ts.
const ELEV_STOPS: readonly [number, readonly [number, number, number]][] = [
  [0.00, [0.08, 0.18, 0.65]],
  [0.18, [0.10, 0.48, 0.85]],
  [0.35, [0.12, 0.78, 0.72]],
  [0.50, [0.18, 0.87, 0.38]],
  [0.65, [0.80, 0.94, 0.10]],
  [0.80, [0.97, 0.60, 0.05]],
  [1.00, [0.88, 0.10, 0.10]],
]

function normZ(z: number, minZ: number, maxZ: number): number {
  return maxZ === minZ ? 0.5 : Math.max(0, Math.min(1, (z - minZ) / (maxZ - minZ)))
}

function writeElevColor(t: number, out: Float32Array, offset: number): void {
  const clampedT = Math.max(0, Math.min(1, t))
  for (let i = 0; i < ELEV_STOPS.length - 1; i++) {
    const [t0, c0] = ELEV_STOPS[i]
    const [t1, c1] = ELEV_STOPS[i + 1]
    if (clampedT >= t0 && clampedT <= t1) {
      const f = (clampedT - t0) / (t1 - t0)
      out[offset]     = c0[0] + f * (c1[0] - c0[0])
      out[offset + 1] = c0[1] + f * (c1[1] - c0[1])
      out[offset + 2] = c0[2] + f * (c1[2] - c0[2])
      return
    }
  }
  out[offset]     = 0.88
  out[offset + 1] = 0.10
  out[offset + 2] = 0.10
}

function computeVertexNormals(positions: Float32Array, indices: Uint32Array): Float32Array {
  const normals = new Float32Array(positions.length)
  for (let i = 0; i < indices.length; i += 3) {
    const i0 = indices[i] * 3
    const i1 = indices[i + 1] * 3
    const i2 = indices[i + 2] * 3

    const ax = positions[i0], ay = positions[i0 + 1], az = positions[i0 + 2]
    const bx = positions[i1], by = positions[i1 + 1], bz = positions[i1 + 2]
    const cx = positions[i2], cy = positions[i2 + 1], cz = positions[i2 + 2]

    // Matches THREE.BufferGeometry.computeVertexNormals(): (C - B) x (A - B)
    const cbx = cx - bx, cby = cy - by, cbz = cz - bz
    const abx = ax - bx, aby = ay - by, abz = az - bz
    const nx = cby * abz - cbz * aby
    const ny = cbz * abx - cbx * abz
    const nz = cbx * aby - cby * abx

    normals[i0]     += nx; normals[i0 + 1] += ny; normals[i0 + 2] += nz
    normals[i1]     += nx; normals[i1 + 1] += ny; normals[i1 + 2] += nz
    normals[i2]     += nx; normals[i2 + 1] += ny; normals[i2 + 2] += nz
  }

  for (let i = 0; i < normals.length; i += 3) {
    const x = normals[i], y = normals[i + 1], z = normals[i + 2]
    const len = Math.sqrt(x * x + y * y + z * z)
    if (len > 0) {
      const inv = 1 / len
      normals[i]     = x * inv
      normals[i + 1] = y * inv
      normals[i + 2] = z * inv
    }
  }
  return normals
}

export function buildPrebuiltScrapBuffers(scraps: Scrap[]): PrebuiltScrapBuffers | null {
  if (!scraps || scraps.length === 0) return null

  let minZ = Infinity
  let maxZ = -Infinity
  let numVertices = 0
  let numFaces = 0

  for (const sc of scraps) {
    numVertices += sc.vertices.length
    numFaces += sc.faces.length
    for (const v of sc.vertices) {
      if (v.z < minZ) minZ = v.z
      if (v.z > maxZ) maxZ = v.z
    }
  }

  if (numVertices === 0 || numFaces === 0) return null

  const positions = new Float32Array(numVertices * 3)
  const uvs = new Float32Array(numVertices * 2)
  const colors = new Float32Array(numVertices * 3)
  const relHeights = new Float32Array(numVertices)
  const rawIndices = new Uint32Array(numFaces * 3)
  const scrapEnds = new Uint32Array(scraps.length)
  const scrapSurveys = new Int32Array(scraps.length)

  let base = 0
  let vIdx = 0
  let uvIdx = 0
  let cIdx = 0
  let rIdx = 0
  let iIdx = 0

  for (let s = 0; s < scraps.length; s++) {
    const sc = scraps[s]
    for (const v of sc.vertices) {
      positions[vIdx++] = v.x
      positions[vIdx++] = v.z
      positions[vIdx++] = -v.y

      uvs[uvIdx++] = v.x * 0.2
      uvs[uvIdx++] = (v.z + v.y) * 0.2

      relHeights[rIdx++] = v.relHeight || 0.0

      writeElevColor(normZ(v.z, minZ, maxZ), colors, cIdx)
      cIdx += 3
    }

    const vLen = sc.vertices.length
    for (const [a, b, c] of sc.faces) {
      if (a < vLen && b < vLen && c < vLen) {
        rawIndices[iIdx++] = base + a
        rawIndices[iIdx++] = base + b
        rawIndices[iIdx++] = base + c
      }
    }
    base += vLen
    scrapEnds[s] = iIdx
    scrapSurveys[s] = sc.survey ?? 0
  }

  if (iIdx === 0) return null
  // Slice when shorter so the transferred buffer is tightly sized.
  const indices = iIdx < rawIndices.length ? rawIndices.slice(0, iIdx) : rawIndices
  const normals = computeVertexNormals(positions, indices)

  return {
    positions,
    uvs,
    relHeights,
    colors,
    normals,
    indices,
    vertexCount: numVertices,
    faceCount: iIdx / 3,
    scrapEnds,
    scrapSurveys,
    minZ,
    maxZ,
  }
}
