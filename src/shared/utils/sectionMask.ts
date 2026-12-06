import type { ParsedCave, SectionMask } from '@shared/types'

/**
 * What hiding some surveys takes off the screen: the legs measured in them, the stations and the
 * scraps that lie in them, and the far ends of their splays. `hidden` holds every hidden survey,
 * the ones inside a hidden survey included.
 */
export function sectionMask(cave: ParsedCave, hidden: ReadonlySet<number>): SectionMask {
  const segments = new Uint8Array(cave.segments.length)
  const stations = new Uint8Array(cave.stations.length)
  const scraps = new Uint8Array(cave.scraps.length)
  if (hidden.size > 0) {
    cave.segments.forEach((s, i) => { if (hidden.has(s.survey ?? 0)) segments[i] = 1 })
    // What the reader gave no survey lies in the root, as a leg with none does: it goes with the root.
    cave.stationLabels.forEach((label, i) => { if (hidden.has(label.survey ?? 0)) stations[i] = 1 })
    cave.scraps.forEach((s, i) => { if (hidden.has(s.survey ?? 0)) scraps[i] = 1 })
    cave.segments.forEach((s, i) => {
      if (segments[i] && s.type === 'splay' && s.toStation !== undefined && !cave.stationLabels[s.toStation]?.name) stations[s.toStation] = 1
    })
  }
  return { segments, stations, scraps }
}
