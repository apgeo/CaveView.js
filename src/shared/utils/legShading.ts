import * as THREE from 'three'
import type { LegShading, ParsedCave, Segment, ViewerOptions } from '@shared/types'
import { elevColor, normZ } from './colorUtils'
import { sampleDtmAt } from './stationAltitude'

// How the passage legs are coloured. Each colouring but one colour runs from the low end of the
// height scale's colours to its high end: by height, by length, by inclination and by depth below
// the surface; by survey gives each survey a colour of its own.

/** The colourings a reader chooses among, in the order the compact strip and the side panel offer them. */
export const LEG_SHADINGS: readonly LegShading[] = ['single', 'height', 'depth', 'survey', 'length', 'inclination']

/** The colouring the legs are drawn with: one chosen among the colourings, or else the height switch's. */
export function legShadingOf(options: Pick<ViewerOptions, 'legShading' | 'traverseAltitude'>): LegShading {
  return options.legShading ?? (options.traverseAltitude ? 'height' : 'single')
}

/** Where a leg is coloured: at its start, at its end, or as a whole (a tube drawn for it). */
export type LegPart = 0 | 1 | 'mid'

export interface LegPalette {
  /** The colour of a part of the leg at this place in the list the palette was made for. */
  colorAt(leg: number, part: LegPart): THREE.Color
  /** The scale a legend shows, in metres or degrees, for the colourings that run along one. */
  range: { min: number; max: number; unit: 'm' | '°' } | null
}

// Survey colours are spread round the colour wheel by the golden angle, so that neighbours differ.
const GOLDEN = 0.6180339887498949

export function surveyColor(survey: number): THREE.Color {
  return new THREE.Color().setHSL((survey * GOLDEN) % 1, 0.72, 0.56)
}

function extent(values: Iterable<number>) {
  let min = Infinity, max = -Infinity
  for (const v of values) { if (v < min) min = v; if (v > max) max = v }
  return Number.isFinite(min) ? { min, max } : { min: 0, max: 0 }
}

/**
 * The depth below the surface of each place, in metres: below the terrain a file carries where it
 * covers the place, else below the highest entrance the file flags, else below the model's top.
 */
function depthBelowSurface(cave: ParsedCave): (p: { x: number; y: number; z: number }) => number {
  const offset = cave.centerOffset
  const surface = cave.surfaces?.find(s => s.dtm)
  const entrances = cave.stationLabels.filter(label => label.fileEntrance)
  const top = entrances.length > 0
    ? Math.max(...entrances.map(label => label.pos.z))
    : cave.bounds.max.z
  return p => {
    const ground = surface ? sampleDtmAt(surface, p.x + offset.x, p.y + offset.y) : null
    const above = ground === null ? top : ground - offset.z
    return Math.max(0, above - p.z)
  }
}

/**
 * The colours of a list of legs under a colouring, or null for one colour. The scales are worked
 * out over the whole list, so a leg keeps its colour whatever else is shown.
 */
export function legPalette(cave: ParsedCave, legs: readonly Segment[], shading: LegShading): LegPalette | null {
  switch (shading) {
    case 'single':
      return null
    case 'height': {
      const { min, max } = extent(legs.flatMap(s => [s.from.z, s.to.z]))
      const at = (z: number) => elevColor(normZ(z, min, max))
      return {
        colorAt: (i, part) => {
          const s = legs[i]
          return at(part === 0 ? s.from.z : part === 1 ? s.to.z : (s.from.z + s.to.z) / 2)
        },
        range: { min: min + cave.centerOffset.z, max: max + cave.centerOffset.z, unit: 'm' },
      }
    }
    case 'survey':
      return { colorAt: i => surveyColor(legs[i].survey ?? 0), range: null }
    case 'length': {
      const lengths = legs.map(s => Math.hypot(s.to.x - s.from.x, s.to.y - s.from.y, s.to.z - s.from.z))
      const { min, max } = extent(lengths)
      return { colorAt: i => elevColor(normZ(lengths[i], min, max)), range: { min, max, unit: 'm' } }
    }
    case 'inclination': {
      const angles = legs.map(s => {
        const flat = Math.hypot(s.to.x - s.from.x, s.to.y - s.from.y)
        return Math.abs(Math.atan2(s.to.z - s.from.z, flat)) * 180 / Math.PI
      })
      return { colorAt: i => elevColor(normZ(angles[i], 0, 90)), range: { min: 0, max: 90, unit: '°' } }
    }
    case 'depth': {
      const depthOf = depthBelowSurface(cave)
      const depths = legs.map(s => [depthOf(s.from), depthOf(s.to)] as const)
      const { min, max } = extent(depths.flat())
      // Deeper is further along the scale.
      const at = (d: number) => elevColor(normZ(d, min, max))
      return {
        colorAt: (i, part) => at(part === 'mid' ? (depths[i][0] + depths[i][1]) / 2 : depths[i][part]),
        range: { min, max, unit: 'm' },
      }
    }
  }
}
