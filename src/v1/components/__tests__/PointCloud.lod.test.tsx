import { describe, expect, it, vi, afterEach } from 'vitest'
import { render } from '@testing-library/react'
import * as THREE from 'three'

const frames = vi.hoisted(() => ({ cbs: [] as Array<(s: any) => void> }))

vi.mock('@react-three/fiber', () => ({
  Canvas: () => null,
  useThree: () => ({ camera: {}, scene: null, size: { width: 800, height: 600 } }),
  useFrame: (cb: (s: any) => void) => { frames.cbs[0] = cb },
}))
vi.mock('@react-three/drei', () => ({
  OrbitControls: () => null, Grid: () => null, Html: () => null,
  GizmoHelper: () => null, GizmoViewport: () => null,
}))

import { PointCloud, applyPointCloudLod } from '../CaveViewer3D'

const N = 100
const makeCave = (n = N, cls?: number[]): any => {
  const points = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) points.set([i, i, i], i * 3)
  return {
    points, pointCount: n, pointColors: null,
    pointClassification: cls ? Uint8Array.from(cls) : null,
    bounds: { min: { x: 0, y: 0, z: 0 }, max: { x: n, y: n, z: n } },
    centerOffset: { x: 0, y: 0, z: 0 },
  }
}
const opts: any = {
  smoothScraps: false, accurateScraps: false, scrapsWireframe: false, useSurfaceNet: false,
  scrapsAltitude: false, showVegetation: true, showGround: true, showCaveLiDAR: true, scrapsOpacity: 1,
}

const captured: THREE.BufferGeometry[] = []
const grab = () => {
  const orig = THREE.BufferGeometry.prototype.setIndex
  vi.spyOn(THREE.BufferGeometry.prototype, 'setIndex').mockImplementation(function (this: THREE.BufferGeometry, i: any) {
    captured.push(this); return orig.call(this, i)
  })
}
const drawn = (g: THREE.BufferGeometry) =>
  Array.from((g.index!.array as Uint32Array).slice(g.drawRange.start, g.drawRange.start + g.drawRange.count))
const frame = (t: number) => frames.cbs[0]({ clock: { getElapsedTime: () => t / 1000 } })
const expectedStride = (n: number, s: number) =>
  Array.from({ length: Math.ceil(n / s) }, (_, j) => Math.min(j * s, n - 1))

describe('PointCloud LOD index buffer', () => {
  afterEach(() => { vi.restoreAllMocks(); captured.length = 0 })

  it('keeps one index attribute and refines 16x→1x', () => {
    grab()
    const cave = makeCave()
    render(<PointCloud cave={cave} options={opts} clippingPlanes={[]} isMoving={false} />)
    const g = captured[0]
    const idx = g.index!
    expect(drawn(g)).toEqual(expectedStride(N, 16))
    let t = 1000
    for (const s of [8, 4, 2, 1]) {
      t += 200; frame(t)
      expect(g.index).toBe(idx)
      expect(drawn(g)).toEqual(expectedStride(N, s))
    }
    t += 200; frame(t)
    expect(drawn(g).length).toBe(N)
  })

  it('moving resets to sparse LOD repeatedly without new index', () => {
    grab()
    const cave = makeCave()
    const setIdx = vi.spyOn(THREE.BufferGeometry.prototype, 'setIndex')
    const view = render(<PointCloud cave={cave} options={opts} clippingPlanes={[]} isMoving={false} />)
    const g = captured[0]; const idx = g.index!
    const calls = setIdx.mock.calls.length
    let t = 0
    for (let r = 0; r < 5; r++) {
      for (let k = 0; k < 4; k++) { t += 200; frame(t) }
      view.rerender(<PointCloud cave={cave} options={opts} clippingPlanes={[]} isMoving={true} />)
      frame(t += 10)
      expect(drawn(g)).toEqual(expectedStride(N, 16))
      view.rerender(<PointCloud cave={cave} options={opts} clippingPlanes={[]} isMoving={false} />)
    }
    expect(g.index).toBe(idx)
    expect(setIdx.mock.calls.length).toBe(calls)
  })

  it('geometry replacement resets LOD and disposes old geometry', () => {
    grab()
    const cave = makeCave()
    const spy = vi.spyOn(THREE.BufferGeometry.prototype, 'dispose')
    const view = render(<PointCloud cave={cave} options={opts} clippingPlanes={[]} isMoving={false} />)
    let t = 0
    for (let k = 0; k < 5; k++) { t += 200; frame(t) }
    expect(drawn(captured[0]).length).toBe(N)
    const cave2 = makeCave(60, Array(60).fill(2))
    view.rerender(<PointCloud cave={cave2} options={{ ...opts, showGround: false }} clippingPlanes={[]} isMoving={false} />)
    view.rerender(<PointCloud cave={cave2} options={opts} clippingPlanes={[]} isMoving={false} />)
    const g2 = captured[captured.length - 1]
    expect(g2).not.toBe(captured[0])
    expect(drawn(g2)).toEqual(expectedStride(60, 16))
    t += 200; frame(t)
    expect(drawn(g2)).toEqual(expectedStride(60, 8))
    expect(spy).toHaveBeenCalled()
    spy.mockClear()
    view.unmount()
    expect(spy).toHaveBeenCalled()
  })

  it('hide flag toggling does not break hooks', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const cave = makeCave()
    const view = render(<PointCloud cave={cave} options={opts} clippingPlanes={[]} />)
    expect(() => view.rerender(<PointCloud cave={cave} options={{ ...opts, smoothScraps: true }} clippingPlanes={[]} />)).not.toThrow()
    expect(() => view.rerender(<PointCloud cave={cave} options={opts} clippingPlanes={[]} />)).not.toThrow()
    expect(err.mock.calls.filter(c => String(c[0]).includes('hook'))).toEqual([])
  })

  it('applyPointCloudLod allocates no new attribute', () => {
    const g = new THREE.BufferGeometry()
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(8), 1))
    const idx = g.index!
    applyPointCloudLod(g, [new Uint32Array([0, 4]), new Uint32Array([0, 2, 4, 6])], 1)
    expect(g.index).toBe(idx); expect(g.drawRange.count).toBe(4)
  })

  it('WebGL buffer create/delete balance across LOD changes', () => {
    const created = new Set<object>(), deleted = new Set<object>()
    const consts: Record<string, number> = { VERSION: 0x1f02, LINK_STATUS: 0x8b82, COMPILE_STATUS: 0x8b81, SHADING_LANGUAGE_VERSION: 0x8b8c }
    const gl: any = new Proxy({}, { get: (_t, k: string) => {
      if (k === 'createBuffer') return () => { const b = {}; created.add(b); return b }
      if (k === 'deleteBuffer') return (b: object) => { deleted.add(b) }
      if (k === 'getContextAttributes') return () => ({ alpha: false, antialias: false, depth: true, stencil: false, premultipliedAlpha: true })
      if (k === 'getParameter') return (p: number) => (p === 0x1f02 ? 'WebGL 2.0' : p === 0x8b8c ? 'WebGL GLSL ES 3.00' : 16)
      if (k === 'getShaderPrecisionFormat') return () => ({ rangeMin: 127, rangeMax: 127, precision: 23 })
      if (k === 'getExtension') return () => null
      if (k === 'getProgramParameter' || k === 'getShaderParameter') return (_o: unknown, p: number) => (p === consts.LINK_STATUS || p === consts.COMPILE_STATUS ? true : 0)
      if (k === 'getShaderInfoLog' || k === 'getProgramInfoLog') return () => ''
      if (k === 'canvas') return { addEventListener() {}, removeEventListener() {}, style: {}, width: 1, height: 1 }
      if (/^[A-Z_0-9]+$/.test(k)) return (consts[k] ??= Object.keys(consts).length + 100)
      return () => 0
    } })
    const r = new THREE.WebGLRenderer({ context: gl, canvas: gl.canvas })
    grab()
    render(<PointCloud cave={makeCave()} options={opts} clippingPlanes={[]} isMoving={false} />)
    const g = captured[0]
    const scene = new THREE.Scene()
    scene.add(new THREE.Points(g, new THREE.PointsMaterial()))
    const cam = new THREE.PerspectiveCamera()
    r.render(scene, cam)
    const baseline = created.size
    let t = 0
    for (let k = 0; k < 20; k++) {
      frame(t += 200)
      r.render(scene, cam)
    }
    expect(created.size).toBe(baseline)
    expect(deleted.size).toBe(0)
    g.dispose()
    expect(deleted.size).toBe(baseline)
    r.dispose()
  })
})
