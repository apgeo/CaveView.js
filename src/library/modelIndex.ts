import type { ParsedCave, SectionMask, Vec3 } from '@shared/types'
import { sectionMask } from '@shared/utils/sectionMask'
import type { StationInfo, StationRef, SurveyNode } from './api'

// What a host may ask of a model's stations and surveys, worked out once per model from what the
// readers produced: the stations by their full path, the survey tree, and a looser reading of a
// name somebody wrote.

export interface IndexedStation {
  info: StationInfo
  /** Its place in the model's lists of stations. */
  index: number
}

export interface ModelIndex {
  stations: readonly StationInfo[]
  tree: SurveyNode | null
  station(ref: StationRef): IndexedStation | null
  /** The survey a path names, by its place in the model's list of surveys. */
  survey(ref: StationRef): number | null
  surveyNode(survey: number): SurveyNode
  surveyPath(survey: number): string[]
  /** The survey and every survey inside it. */
  inside(survey: number): number[]
  parentOf(survey: number): number
  resolve(text: string): { kind: 'station' | 'survey'; ref: string; path: string[] } | null
  /** The scene box of everything in a survey and below it, or null for an empty one. */
  sceneBounds(survey: number): { min: Vec3; max: Vec3 } | null
  /** What hiding these surveys takes off the screen. */
  mask(hidden: ReadonlySet<number>): SectionMask
}

const key = (path: readonly string[]) => path.join('\u0000')

function readRef(ref: StationRef): string[] | null {
  if (typeof ref === 'string') return ref === '' ? [] : ref.split('.')
  if (Array.isArray(ref) && ref.every(part => typeof part === 'string')) return [...ref]
  return null
}

/**
 * The index of a model. `stationRefs` says whether the format gives stations full names a host may
 * store; without them the model has no stations and no surveys here. `name` names the root.
 */
export function indexModel(cave: ParsedCave, name: string, stationRefs: boolean, surveyTree: boolean): ModelIndex {
  const c = cave.centerOffset
  const stations: StationInfo[] = []
  const byPath = new Map<string, IndexedStation>()
  const byJoined = new Map<string, IndexedStation>()
  const surveys = stationRefs && surveyTree ? cave.surveys ?? [] : []
  const surveyByPath = new Map<string, number>()
  surveys.forEach((survey, i) => { if (!surveyByPath.has(key(survey.path))) surveyByPath.set(key(survey.path), i) })
  const counts = new Array<number>(surveys.length).fill(0)
  const children: number[][] = surveys.map(() => [])
  surveys.forEach((survey, i) => { if (survey.parent >= 0) children[survey.parent].push(i) })

  if (stationRefs) {
    cave.stationLabels.forEach((label, index) => {
      // Only the stations the reader lists: the ones CaveView.js lists for the same file.
      if (!label.name || !label.path || label.path.length === 0 || label.listed === false) return
      const path = [...label.path]
      const ref = path.join('.')
      if (byPath.has(key(path))) return
      const info: StationInfo = {
        ref, path, name: path[path.length - 1],
        x: label.pos.x + c.x, y: label.pos.y + c.y, z: label.pos.z + c.z,
      }
      if (label.fileEntrance) info.entrance = true
      if (label.isFixed) info.fixed = true
      if (label.comment) info.comment = label.comment
      Object.freeze(info.path)
      Object.freeze(info)
      stations.push(info)
      const entry = { info, index }
      byPath.set(key(path), entry)
      if (!byJoined.has(ref)) byJoined.set(ref, entry)
      for (let s = label.survey; s !== undefined && s >= 0 && s < counts.length; s = surveys[s].parent) counts[s]++
    })
  }

  const nodes = new Map<number, SurveyNode>()
  const nodeOf = (i: number): SurveyNode => {
    let node = nodes.get(i)
    if (!node) {
      const path = [...surveys[i].path]
      node = {
        name: i === 0 ? name : path[path.length - 1],
        ref: path.join('.'), path, stations: counts[i],
        children: children[i].map(nodeOf),
      }
      nodes.set(i, node)
    }
    return node
  }
  const tree = surveys.length > 0 ? nodeOf(0) : null

  const station = (ref: StationRef): IndexedStation | null => {
    if (typeof ref === 'string') return byJoined.get(ref) ?? null
    const path = readRef(ref)
    return path ? byPath.get(key(path)) ?? null : null
  }
  const survey = (ref: StationRef): number | null => {
    const path = readRef(ref)
    if (!path) return null
    if (typeof ref === 'string') {
      // A joined name is matched as it is joined: a survey whose own name holds a full stop is
      // found by its parts.
      const found = surveys.findIndex(s => s.path.join('.') === ref)
      return found >= 0 ? found : null
    }
    return surveyByPath.get(key(path)) ?? null
  }
  const inside = (i: number): number[] => [i, ...children[i].flatMap(inside)]

  // What a looser reading may name, made once per model.
  const candidates: { kind: 'station' | 'survey'; path: string[] }[] = [
    ...stations.map(s => ({ kind: 'station' as const, path: s.path })),
    ...surveys.slice(1).map(s => ({ kind: 'survey' as const, path: s.path })),
  ]

  // A looser reading: the whole text as a path, then Therion's `name@inner.outer`, then the text
  // read against a survey outside the one loaded (leading names dropped) and against one inside it
  // (a path that ends the same way). A text of several names keeps at least two of them: the last
  // name alone, a station's name met in any cave, says nothing of which survey is meant.
  const resolve = (text: string): ReturnType<ModelIndex['resolve']> => {
    if (typeof text !== 'string') return null
    const trimmed = text.trim()
    if (!trimmed) return null
    const exactStation = byJoined.get(trimmed)
    if (exactStation) return { kind: 'station', ref: exactStation.info.ref, path: [...exactStation.info.path] }
    const exactSurvey = survey(trimmed)
    if (exactSurvey !== null && exactSurvey !== 0) return { kind: 'survey', ref: surveys[exactSurvey].path.join('.'), path: [...surveys[exactSurvey].path] }
    let words: string[]
    const at = trimmed.indexOf('@')
    if (at >= 0) {
      const own = trimmed.slice(0, at)
      const outer = trimmed.slice(at + 1)
      words = [...(outer ? outer.split('.').reverse() : []), ...(own ? own.split('.') : [])]
    } else {
      words = trimmed.split('.')
    }
    // Empty names (a survey with no name of its own) are not written by people: they are matched
    // as absent.
    const solid = (path: readonly string[]) => path.filter(part => part !== '')
    const want = solid(words)
    if (want.length === 0) return null
    const endsWith = (path: readonly string[], tail: readonly string[]) => {
      const p = solid(path)
      if (tail.length > p.length) return false
      for (let i = 1; i <= tail.length; i++) if (p[p.length - i] !== tail[tail.length - i]) return false
      return true
    }
    const lastDrop = want.length > 1 ? want.length - 2 : 0
    for (let drop = 0; drop <= lastDrop; drop++) {
      const tail = want.slice(drop)
      const found = candidates.filter(entry => endsWith(entry.path, tail))
      if (found.length === 1) return { kind: found[0].kind, ref: found[0].path.join('.'), path: [...found[0].path] }
      if (found.length > 1) {
        // Of several that end the same way, the ones with nothing more in front are the ones meant.
        const whole = found.filter(entry => solid(entry.path).length === tail.length)
        if (whole.length === 1) return { kind: whole[0].kind, ref: whole[0].path.join('.'), path: [...whole[0].path] }
        return null
      }
    }
    return null
  }

  const stationSurvey = cave.stationLabels.map(label => label.survey ?? 0)
  const sceneBounds = (i: number) => {
    const set = new Set(inside(i))
    const min = { x: Infinity, y: Infinity, z: Infinity }, max = { x: -Infinity, y: -Infinity, z: -Infinity }
    const add = (p: Vec3) => {
      // Scene axes: x east, y up, z south.
      const x = p.x, y = p.z, z = -p.y
      if (x < min.x) min.x = x; if (y < min.y) min.y = y; if (z < min.z) min.z = z
      if (x > max.x) max.x = x; if (y > max.y) max.y = y; if (z > max.z) max.z = z
    }
    cave.segments.forEach(s => { if (s.type !== 'splay' && set.has(s.survey ?? 0)) { add(s.from); add(s.to) } })
    cave.stationLabels.forEach((label, index) => { if (label.name && set.has(stationSurvey[index])) add(label.pos) })
    return Number.isFinite(min.x) ? { min, max } : null
  }

  const mask = (hidden: ReadonlySet<number>): SectionMask => sectionMask(cave, hidden)

  return {
    stations: Object.freeze(stations),
    tree,
    station,
    survey,
    surveyNode: nodeOf,
    surveyPath: i => [...surveys[i].path],
    inside,
    parentOf: i => surveys[i].parent,
    resolve,
    sceneBounds,
    mask,
  }
}
