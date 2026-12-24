import { describe, expect, it, vi, afterEach } from 'vitest'
import { render } from '@testing-library/react'
import * as THREE from 'three'

const stableScene = vi.hoisted(() => ({ current: null as unknown as import('three').Scene }))

vi.mock('@react-three/fiber', () => ({
  Canvas: () => null,
  useThree: (pick?: (state: unknown) => unknown) => {
    const state = { camera: {}, scene: stableScene.current, size: { width: 800, height: 600 } }
    return pick ? pick(state) : state
  },
  useFrame: vi.fn(),
}))

vi.mock('@react-three/drei', () => ({
  OrbitControls: () => null,
  Grid: () => null,
  Html: () => null,
  GizmoHelper: ({ children }: { children?: React.ReactNode }) => children ?? null,
  GizmoViewport: () => null,
}))

import { SceneBackground, CaveTraverse } from '../CaveViewer3D'
import { ClippingEdges } from '@shared/components/Scraps'

const makeTex = () => new THREE.Texture()

describe('GPU resource lifecycle', () => {
  afterEach(() => vi.restoreAllMocks())

  it('SceneBackground detaches before dispose, once per replacement/unmount', () => {
    stableScene.current = new THREE.Scene()
    const scene = stableScene.current
    const t1 = makeTex(), t2 = makeTex()
    const order: string[] = []
    for (const t of [t1, t2]) {
      vi.spyOn(t, 'dispose').mockImplementation(() => {
        order.push(scene.background === t ? 'attached-dispose' : 'detached-dispose')
      })
    }
    const view = render(<SceneBackground texture={t1} color="#000" />)
    expect(scene.background).toBe(t1)

    view.rerender(<SceneBackground texture={t2} color="#000" />)
    expect(t1.dispose).toHaveBeenCalledTimes(1)
    expect(t2.dispose).not.toHaveBeenCalled()
    expect(scene.background).toBe(t2)

    view.unmount()
    expect(t2.dispose).toHaveBeenCalledTimes(1)
    expect(t1.dispose).toHaveBeenCalledTimes(1)
    expect(scene.background).toBeNull()
    expect(order).toEqual(['detached-dispose', 'detached-dispose'])
  })

  it('SceneBackground does not restore stale previous background', () => {
    stableScene.current = new THREE.Scene()
    const stale = makeTex()
    stableScene.current.background = stale
    const view = render(<SceneBackground texture={null} color="#123456" />)
    view.unmount()
    expect(stableScene.current.background).toBeNull()
  })

  it('ClippingEdges disposes its owned line geometry on unmount', () => {
    const spy = vi.spyOn(THREE.BufferGeometry.prototype, 'dispose')
    const view = render(<ClippingEdges geo={null} planes={[]} active={false} />)
    const before = spy.mock.calls.length
    view.unmount()
    expect(spy.mock.calls.length).toBeGreaterThan(before)
  })

  it('CaveTraverse survives isMoving toggling (stable hook order)', () => {
    stableScene.current = new THREE.Scene()
    const cave: any = { segments: [] }
    const props = { cave, radius: 0.1, shading: 'single' as const, clippingPlanes: [] }
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const view = render(<CaveTraverse {...props} isMoving={false} />)
    expect(() => view.rerender(<CaveTraverse {...props} isMoving={true} />)).not.toThrow()
    expect(() => view.rerender(<CaveTraverse {...props} isMoving={false} />)).not.toThrow()
    expect(err).not.toHaveBeenCalled()
  })
})
