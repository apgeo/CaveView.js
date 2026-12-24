import type { ParsedCave, SectionMask } from '@shared/types'

/**
 * What hiding some surveys takes off the screen: the legs measured in them, the stations and the
 * scraps that lie in them, and the far ends of their splays. `hidden` holds every hidden survey,
 * the ones inside a hidden survey included.
 */
export function sectionMask(cave: ParsedCave, hidden: ReadonlySet<number>): SectionMask {
  const segments = new Uint8Array(cave.segments.length)
  const stations = new Uint8Array(cave.stations.length)
  const scrapSurveys = cave.prebuiltScrapBuffers?.scrapSurveys ?? cave.scraps.map(s => s.survey ?? 0)
  const scraps = new Uint8Array(scrapSurveys.length)
  if (hidden.size > 0) {
    cave.segments.forEach((s, i) => { if (hidden.has(s.survey ?? 0)) segments[i] = 1 })
    // What the reader gave no survey lies in the root, as a leg with none does: it goes with the root.
    cave.stationLabels.forEach((label, i) => { if (hidden.has(label.survey ?? 0)) stations[i] = 1 })
    scrapSurveys.forEach((survey, i) => { if (hidden.has(survey)) scraps[i] = 1 })
    cave.segments.forEach((s, i) => {
      if (segments[i] && s.type === 'splay' && s.toStation !== undefined && !cave.stationLabels[s.toStation]?.name) stations[s.toStation] = 1
    })
  }
  return { segments, stations, scraps }
}

/** The model with the walls of its hidden scraps left out; their colours by height stay the whole model's. */
export function shownScraps(cave: ParsedCave, mask: SectionMask): ParsedCave {
  if (!mask.scraps.some(Boolean)) return cave
  const walls = cave.prebuiltScrapBuffers
  if (!walls) return { ...cave, scraps: cave.scraps.filter((_, i) => !mask.scraps[i]) }
  const indices = new Uint32Array(walls.indices.length)
  const scrapEnds = new Uint32Array(walls.scrapEnds.length)
  let length = 0
  for (let i = 0, start = 0; i < walls.scrapEnds.length; start = walls.scrapEnds[i++]) {
    if (!mask.scraps[i]) {
      indices.set(walls.indices.subarray(start, walls.scrapEnds[i]), length)
      length += walls.scrapEnds[i] - start
    }
    scrapEnds[i] = length
  }
  return { ...cave, prebuiltScrapBuffers: { ...walls, indices: indices.slice(0, length), scrapEnds, faceCount: length / 3 } }
}
