import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { placeOf, samePlace, type CameraPlace } from '../HostCamera'

const at: CameraPlace = { position: { x: 0, y: 20, z: 0 }, target: { x: 0, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 }, zoom: 1 }
const moved = (change: Partial<CameraPlace>): CameraPlace => ({ ...at, ...change })

describe('samePlace', () => {
  it('takes a camera left where it was as not moved, a step too small to see included', () => {
    expect(samePlace(at, { ...at })).toBe(true)
    // A thousandth of a millimetre at twenty metres.
    expect(samePlace(at, moved({ position: { x: 1e-6, y: 20, z: 0 } }))).toBe(true)
  })

  it('takes a turn, a step in or out, a pan, a roll and a magnification as a move', () => {
    expect(samePlace(at, moved({ position: { x: 0.1, y: 20, z: 0 } }))).toBe(false)
    expect(samePlace(at, moved({ position: { x: 0, y: 19.9, z: 0 } }))).toBe(false)
    expect(samePlace(at, moved({ position: { x: 0.1, y: 20, z: 0 }, target: { x: 0.1, y: 0, z: 0 } }))).toBe(false)
    expect(samePlace(at, moved({ up: { x: 0.01, y: 1, z: 0 } }))).toBe(false)
    expect(samePlace(at, moved({ zoom: 1.01 }))).toBe(false)
  })

  it('reads where a camera is and what it looks at', () => {
    const camera = new THREE.OrthographicCamera()
    camera.position.set(1, 2, 3)
    camera.zoom = 2
    const place = placeOf(camera, new THREE.Vector3(4, 5, 6))
    expect(place).toEqual({ position: { x: 1, y: 2, z: 3 }, target: { x: 4, y: 5, z: 6 }, up: { x: 0, y: 1, z: 0 }, zoom: 2 })
    expect(placeOf(new THREE.PerspectiveCamera(), new THREE.Vector3()).zoom).toBe(1)
  })
})
