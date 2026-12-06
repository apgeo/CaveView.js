import { describe, expect, it } from 'vitest'
import type { ParsedCave, Segment } from '@shared/types'
import { elevColor } from '../colorUtils'
import { legPalette, legShadingOf, surveyColor } from '../legShading'

const leg = (from: [number, number, number], to: [number, number, number], survey = 0): Segment => ({
  from: { x: from[0], y: from[1], z: from[2] }, to: { x: to[0], y: to[1], z: to[2] }, type: 'cave', survey,
})
const legs = [leg([0, 0, 0], [10, 0, 0], 1), leg([10, 0, 0], [10, 0, -10], 2), leg([10, 0, -10], [10, 30, -10], 1)]
const cave = (extra: Partial<ParsedCave> = {}) => ({
  segments: legs, stationLabels: [], surfaces: [], centerOffset: { x: 0, y: 0, z: 100 },
  bounds: { min: { x: 0, y: 0, z: -10 }, max: { x: 10, y: 30, z: 0 }, center: { x: 0, y: 0, z: 0 }, size: { x: 10, y: 30, z: 10 } },
  ...extra,
} as unknown as ParsedCave)
const same = (a: { r: number; g: number; b: number }, b: { r: number; g: number; b: number }) => expect([a.r, a.g, a.b]).toEqual([b.r, b.g, b.b])

describe('the colourings of the legs', () => {
  it('follow the height switch unless one is chosen', () => {
    expect(legShadingOf({ traverseAltitude: true })).toBe('height')
    expect(legShadingOf({ traverseAltitude: false })).toBe('single')
    expect(legShadingOf({ traverseAltitude: true, legShading: 'survey' })).toBe('survey')
  })

  it('one colour has no palette', () => {
    expect(legPalette(cave(), legs, 'single')).toBeNull()
  })

  it('by height run from the lowest end to the highest, with the scale in the file\'s own heights', () => {
    const p = legPalette(cave(), legs, 'height')!
    same(p.colorAt(0, 0), elevColor(1))
    same(p.colorAt(1, 1), elevColor(0))
    same(p.colorAt(1, 'mid'), elevColor(0.5))
    expect(p.range).toEqual({ min: 90, max: 100, unit: 'm' })
  })

  it('by survey give each survey its own colour, the same for every leg of it', () => {
    const p = legPalette(cave(), legs, 'survey')!
    same(p.colorAt(0, 0), surveyColor(1))
    same(p.colorAt(2, 1), surveyColor(1))
    expect(p.colorAt(1, 0).equals(p.colorAt(0, 0))).toBe(false)
  })

  it('by length and by inclination run along the scale of the whole list', () => {
    const length = legPalette(cave(), legs, 'length')!
    same(length.colorAt(2, 0), elevColor(1))
    same(length.colorAt(0, 0), elevColor(0))
    const inclination = legPalette(cave(), legs, 'inclination')!
    same(inclination.colorAt(1, 0), elevColor(1))
    same(inclination.colorAt(0, 0), elevColor(0))
    expect(inclination.range).toEqual({ min: 0, max: 90, unit: '°' })
  })

  it('by depth measure below the highest flagged entrance where there is no terrain', () => {
    const p = legPalette(cave({ stationLabels: [{ pos: { x: 0, y: 0, z: 0 }, name: 'e', altitude: 100, fileEntrance: true }] as never }), legs, 'depth')!
    expect(p.range).toEqual({ min: 0, max: 10, unit: 'm' })
    same(p.colorAt(1, 1), elevColor(1))
    same(p.colorAt(0, 0), elevColor(0))
  })

  it('by depth measure below the terrain a file carries where it covers the place', () => {
    // A flat surface 50 m above the model's centre, over the whole model.
    const dtm = { data: new Float64Array(4).fill(150), samples: 2, lines: 2, calib: { xOrigin: -100, yOrigin: -100, xx: 200, xy: 0, yx: 0, yy: 200 } }
    const p = legPalette(cave({ surfaces: [{ dtm } as never] }), legs, 'depth')!
    expect(p.range).toEqual({ min: 50, max: 60, unit: 'm' })
  })
})
