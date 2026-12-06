import { describe, expect, it } from 'vitest'
import type { ParsedCave, Segment, StationLabel, SurveyRecord } from '@shared/types'
import { indexModel } from '../modelIndex'

// A model with surveys nested two deep, one of them with no name of its own, and a short name met
// in two surveys.
const surveys: SurveyRecord[] = [
  { path: [], parent: -1 },
  { path: ['p8'], parent: 0 },
  { path: ['p8', 'main'], parent: 1 },
  { path: ['p8', 'side'], parent: 1 },
  { path: ['p8', ''], parent: 1 },
  { path: ['p8', '', 'deep'], parent: 4 },
]
const station = (path: string[], survey: number, x: number, extra: Partial<StationLabel> = {}): StationLabel => ({
  pos: { x, y: 2 * x, z: -x }, name: path[path.length - 1], altitude: 0, path, survey, ...extra,
})
const labels: StationLabel[] = [
  station(['p8', 'main', '1'], 2, 0, { fileEntrance: true, isEntrance: true, isFixed: true, comment: 'by the road' }),
  station(['p8', 'main', '2'], 2, 1),
  station(['p8', 'side', '1'], 3, 2),
  station(['p8', 'side', '2.5'], 3, 3),
  station(['p8', '', 'deep', 'x'], 5, 4, { isEntrance: true }),
  // The far end of a splay, which the reader gave no survey.
  { pos: { x: 9, y: 9, z: 9 }, name: '', altitude: 0 },
]
const leg = (from: number, to: number, survey: number, type: Segment['type'] = 'cave'): Segment => ({
  from: labels[from].pos, to: labels[to].pos, type, survey, fromStation: from, toStation: to,
})
const cave = {
  segments: [leg(0, 1, 2), leg(1, 2, 3), leg(2, 3, 3), leg(3, 4, 5), leg(1, 5, 2, 'splay')],
  stations: labels.map(l => l.pos),
  stationLabels: labels,
  surveys,
  scraps: [{ vertices: [], faces: [], survey: 3 }, { vertices: [], faces: [], survey: 2 }],
  surfaces: [],
  bounds: { min: { x: 0, y: 0, z: -4 }, max: { x: 4, y: 8, z: 0 }, center: { x: 0, y: 0, z: 0 }, size: { x: 4, y: 8, z: 4 } },
  centerOffset: { x: 1000, y: 2000, z: 300 },
} as unknown as ParsedCave

const index = indexModel(cave, 'P8.lox', true, true)

describe('the stations of a model', () => {
  it('are the named ones, by their full path, in the file\'s own coordinates, with the file\'s own flags', () => {
    expect(index.stations.map(s => s.ref)).toEqual(['p8.main.1', 'p8.main.2', 'p8.side.1', 'p8.side.2.5', 'p8..deep.x'])
    expect(index.stations[0]).toEqual({
      ref: 'p8.main.1', path: ['p8', 'main', '1'], name: '1', x: 1000, y: 2000, z: 300, entrance: true, fixed: true, comment: 'by the road',
    })
    // An entrance only guessed from a name is not flagged.
    expect(index.stations[4].entrance).toBeUndefined()
    expect(Object.isFrozen(index.stations[0])).toBe(true)
  })

  it('are found by the exact path, joined or split, and by nothing looser', () => {
    expect(index.station('p8.side.1')?.index).toBe(2)
    expect(index.station(['p8', 'side', '2.5'])?.index).toBe(3)
    expect(index.station('p8.side.2.5')?.index).toBe(3)
    for (const miss of ['P8.side.1', ' p8.side.1', 'side.1', '1', ['p8', 'side']]) expect(index.station(miss as string)).toBeNull()
  })

  it('are none for a format that gives no names a host may store', () => {
    const plain = indexModel(cave, 'x.plt', false, false)
    expect(plain.stations).toEqual([])
    expect(plain.tree).toBeNull()
    expect(plain.station('p8.main.1')).toBeNull()
  })

  it('leave out a station its reader does not list, from the list, the lookups, the looser reading and the counts', () => {
    const unlisted = { ...cave, stationLabels: labels.map((l, i) => (i === 3 ? { ...l, listed: false } : i < 5 ? { ...l, listed: true } : l)) }
    const some = indexModel(unlisted, 'P8.lox', true, true)
    expect(some.stations.map(s => s.ref)).toEqual(['p8.main.1', 'p8.main.2', 'p8.side.1', 'p8..deep.x'])
    expect(some.station('p8.side.2.5')).toBeNull()
    expect(some.resolve('2.5@side.p8')).toBeNull()
    expect(some.tree!.stations).toBe(4)
    expect(some.tree!.children[0].children.find(c => c.name === 'side')!.stations).toBe(1)
  })
})

describe('the survey tree', () => {
  it('starts at the file\'s root, named after the file, and counts the named stations in and below each survey', () => {
    const tree = index.tree!
    expect([tree.name, tree.ref, tree.path, tree.stations]).toEqual(['P8.lox', '', [], 5])
    const p8 = tree.children[0]
    expect([p8.ref, p8.stations]).toEqual(['p8', 5])
    expect(p8.children.map(c => [c.ref, c.name, c.stations])).toEqual([['p8.main', 'main', 2], ['p8.side', 'side', 2], ['p8.', '', 1]])
    expect(p8.children[2].children.map(c => c.ref)).toEqual(['p8..deep'])
  })

  it('finds a survey by its path, and lists the surveys inside one', () => {
    expect(index.survey('p8.side')).toBe(3)
    expect(index.survey(['p8', ''])).toBe(4)
    expect(index.survey('p8.side.1')).toBeNull()
    expect(index.inside(1).sort()).toEqual([1, 2, 3, 4, 5])
    expect(index.inside(3)).toEqual([3])
  })

  it('takes a survey\'s box from its legs and stations, in scene terms', () => {
    // Scene axes: x east, y up, z south.
    expect(index.sceneBounds(3)).toEqual({ min: { x: 1, y: -3, z: -6 }, max: { x: 3, y: -1, z: -2 } })
  })
})

describe('reading a name somebody wrote', () => {
  it('takes a full path, and Therion\'s name@inner.outer', () => {
    expect(index.resolve('p8.side.2.5')).toEqual({ kind: 'station', ref: 'p8.side.2.5', path: ['p8', 'side', '2.5'] })
    expect(index.resolve('2@main.p8')).toEqual({ kind: 'station', ref: 'p8.main.2', path: ['p8', 'main', '2'] })
    expect(index.resolve('x@deep.p8')).toMatchObject({ ref: 'p8..deep.x' })
    expect(index.resolve('p8.side')).toEqual({ kind: 'survey', ref: 'p8.side', path: ['p8', 'side'] })
  })

  it('takes a path written against a survey outside the one loaded, or inside it', () => {
    // The file was a part of a bigger survey: the outer names are dropped.
    expect(index.resolve('system.p8.main.2')).toMatchObject({ kind: 'station', ref: 'p8.main.2' })
    expect(index.resolve('2@main.p8.system')).toMatchObject({ ref: 'p8.main.2' })
    // Written inside a survey of the file.
    expect(index.resolve('main.2')).toMatchObject({ ref: 'p8.main.2' })
    expect(index.resolve('deep')).toMatchObject({ kind: 'survey', ref: 'p8..deep' })
  })

  it('answers null for no match and for more than one', () => {
    expect(index.resolve('1')).toBeNull()
    expect(index.resolve('nowhere.9')).toBeNull()
    expect(index.resolve('')).toBeNull()
  })

  it('of a text of several names, never keeps the last alone: a station name in some other cave is not one of this file', () => {
    expect(index.resolve('x')).toMatchObject({ ref: 'p8..deep.x' })
    expect(index.resolve('deep.x')).toMatchObject({ ref: 'p8..deep.x' })
    expect(index.resolve('no.such.cave.x')).toBeNull()
    expect(index.resolve('x@nowhere')).toBeNull()
    expect(index.resolve('no.such.cave.deep')).toBeNull()
    expect(index.resolve('no.such.cave.p8.side')).toMatchObject({ kind: 'survey', ref: 'p8.side' })
  })
})

describe('hiding surveys', () => {
  it('takes off their legs, stations, the far ends of their splays and their scraps', () => {
    const mask = index.mask(new Set([2]))
    expect(Array.from(mask.segments)).toEqual([1, 0, 0, 0, 1])
    expect(Array.from(mask.stations)).toEqual([1, 1, 0, 0, 0, 1])
    expect(Array.from(mask.scraps)).toEqual([0, 1])
    expect(Array.from(index.mask(new Set()).segments)).toEqual([0, 0, 0, 0, 0])
  })

  it('takes off with the root whatever the reader gave no survey, stations as well as legs', () => {
    const loose = {
      ...cave,
      segments: [...cave.segments, { from: labels[0].pos, to: labels[1].pos, type: 'cave' } as Segment],
      stationLabels: [...labels, { pos: { x: 5, y: 5, z: 5 }, name: 'loose', altitude: 0 }],
      stations: [...cave.stations, { x: 5, y: 5, z: 5 }],
      scraps: [...cave.scraps, { vertices: [], faces: [] }],
    } as unknown as ParsedCave
    const mask = indexModel(loose, 'P8.lox', true, true).mask(new Set([0]))
    expect(mask.segments.at(-1)).toBe(1)
    expect(mask.stations.at(-1)).toBe(1)
    expect(mask.scraps.at(-1)).toBe(1)
    const other = indexModel(loose, 'P8.lox', true, true).mask(new Set([2]))
    expect([other.segments.at(-1), other.stations.at(-1), other.scraps.at(-1)]).toEqual([0, 0, 0])
  })
})
