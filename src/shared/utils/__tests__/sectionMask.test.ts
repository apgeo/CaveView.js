import { describe, expect, it } from 'vitest'
import type { ParsedCave, Scrap } from '@shared/types'
import { buildPrebuiltScrapBuffers } from '../scrapGeometryBuilder'
import { sectionMask, shownScraps } from '../sectionMask'

const scrap = (survey: number, x: number, triangles = 1): Scrap => ({
  survey,
  vertices: [{ x, y: 0, z: 0 }, { x: x + 1, y: 0, z: 0 }, { x, y: 1, z: 0 }].map(v => ({ ...v, relHeight: 0 })),
  faces: Array.from({ length: triangles }, () => [0, 1, 2] as [number, number, number]),
})
const SCRAPS = [scrap(1, 0), scrap(2, 10, 2), scrap(1, 20), scrap(3, 30)]

// As the parser worker sends a model: its walls are buffers, and the list of scraps is empty.
const asSent = (scraps: Scrap[]) => ({
  segments: [], stations: [], stationLabels: [], scraps: [], prebuiltScrapBuffers: buildPrebuiltScrapBuffers(scraps) ?? undefined,
}) as unknown as ParsedCave

const trianglesAt = (cave: ParsedCave) => {
  const { indices, positions } = cave.prebuiltScrapBuffers!
  return Array.from({ length: indices.length / 3 }, (_, i) => Math.min(...[0, 1, 2].map(k => positions[indices[i * 3 + k] * 3])))
}

describe('hiding surveys of a model whose walls came as buffers', () => {
  it('marks the scraps of the hidden surveys', () => {
    expect(Array.from(sectionMask(asSent(SCRAPS), new Set([1])).scraps)).toEqual([1, 0, 1, 0])
    expect(Array.from(sectionMask(asSent(SCRAPS), new Set()).scraps)).toEqual([0, 0, 0, 0])
  })

  it('leaves out exactly their triangles, and leaves the model itself whole', () => {
    const cave = asSent(SCRAPS)
    const whole = trianglesAt(cave)
    const shown = shownScraps(cave, sectionMask(cave, new Set([1])))
    expect(trianglesAt(shown)).toHaveLength(3)
    expect(new Set(trianglesAt(shown)).size).toBe(2)
    expect(shown.prebuiltScrapBuffers!.faceCount).toBe(3)
    expect(shown.prebuiltScrapBuffers!.positions).toBe(cave.prebuiltScrapBuffers!.positions)
    expect(trianglesAt(cave)).toEqual(whole)
  })

  it('can be applied to what it left, and hides everything when every survey is hidden', () => {
    const cave = asSent(SCRAPS)
    const once = shownScraps(cave, sectionMask(cave, new Set([1])))
    const twice = shownScraps(once, sectionMask(once, new Set([1, 2])))
    expect(twice.prebuiltScrapBuffers!.faceCount).toBe(1)
    expect(shownScraps(cave, sectionMask(cave, new Set([1, 2, 3]))).prebuiltScrapBuffers!.indices).toHaveLength(0)
  })

  it('hands back the same model when nothing of its walls is hidden', () => {
    const cave = asSent(SCRAPS)
    expect(shownScraps(cave, sectionMask(cave, new Set([9])))).toBe(cave)
  })

  it('still filters the list of a model that has one', () => {
    const cave = { ...asSent([]), scraps: SCRAPS, prebuiltScrapBuffers: undefined } as unknown as ParsedCave
    expect(shownScraps(cave, sectionMask(cave, new Set([2]))).scraps.map(s => s.survey)).toEqual([1, 1, 3])
  })
})
