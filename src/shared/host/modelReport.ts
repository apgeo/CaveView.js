import type { ParsedCave, Segment, StationLabel } from '@shared/types'
import type { LegReport, LoadedReport, StationReport } from './hostLink'

// What an instance tells the code driving it about a model and about a clicked station, worked
// out from what the readers produced.

/**
 * The kinds of thing a model has something of, named as the options that show them: a host hides
 * a control that would have nothing to show.
 */
export function modelLayers(cave: ParsedCave): string[] {
  const layers: string[] = []
  const has = (type: string) => cave.segments.some(segment => segment.type === type)
  const named = cave.stationLabels.some(label => label.name && label.listed !== false)
  if (has('cave')) layers.push('legs')
  if (has('splay')) layers.push('splays')
  if (has('surface')) layers.push('surfaceLegs')
  if (named) layers.push('stations', 'stationLabels')
  // A host is told of the entrances the file flags, the ones a hosted viewer marks.
  if (cave.stationLabels.some(label => label.fileEntrance)) layers.push('entrances')
  // Passage walls are built from the survey itself: from passage dimensions or from splays.
  if (cave.segments.some(segment => segment.fromLrud || segment.toLrud) || has('splay')) layers.push('walls')
  if (cave.scrapCount > 0) layers.push('scraps')
  if (cave.hasSurface) layers.push('terrain')
  return layers
}

export function describeModel(name: string, format: string, cave: ParsedCave): LoadedReport {
  const { min, max } = cave.bounds
  const centre = cave.centerOffset
  return {
    name,
    format,
    stations: cave.stationLabels.filter(label => label.name && label.listed !== false).length,
    segments: cave.segmentCount,
    layers: modelLayers(cave),
    bounds: {
      min: { x: min.x + centre.x, y: min.y + centre.y, z: min.z + centre.z },
      max: { x: max.x + centre.x, y: max.y + centre.y, z: max.z + centre.z },
    },
  }
}

const POINTERS = ['mouse', 'touch', 'pen'] as const

/** A clicked station. `position` is in the file's own coordinates. */
export function describeStation(label: StationLabel, position: { x: number; y: number; z: number }, pointer?: string): StationReport {
  const path = label.path && label.path.length > 0 ? label.path : null
  return {
    // The station's own short name: the last part of its path where the format keeps one.
    name: path ? path[path.length - 1] : label.name,
    path,
    ...(path && label.qualifiedName ? { qualifiedName: label.qualifiedName } : {}),
    x: position.x,
    y: position.y,
    z: position.z,
    pointer: POINTERS.find(kind => kind === pointer) ?? 'mouse',
  }
}

/** A clicked passage leg: the stations at its ends, in the file's own coordinates, and its survey. */
export function describeLeg(cave: ParsedCave, segment: Segment, pointer?: string): LegReport {
  const end = (index: number | undefined): StationReport | null => {
    const label = index === undefined ? undefined : cave.stationLabels[index]
    if (!label || !label.name) return null
    const c = cave.centerOffset
    return describeStation(label, { x: label.pos.x + c.x, y: label.pos.y + c.y, z: label.pos.z + c.z }, pointer)
  }
  const survey = segment.survey === undefined ? undefined : cave.surveys?.[segment.survey]
  return {
    from: end(segment.fromStation),
    to: end(segment.toStation),
    survey: survey ? [...survey.path] : null,
    pointer: POINTERS.find(kind => kind === pointer) ?? 'mouse',
  }
}
