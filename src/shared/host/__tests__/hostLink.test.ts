import { describe, expect, it, vi } from 'vitest'
import type { ParsedCave, StationLabel } from '@shared/types'
import { HostLink, hostSettings, LoadFailure } from '../hostLink'
import { stubInstance } from './stubInstance'
import { describeModel, describeStation, modelLayers } from '../modelReport'

const settings = hostSettings({ chrome: 'none', language: 'en', fileControls: false, preserveDrawingBuffer: false })

describe('the link between an instance and the code that mounted it', () => {
  it('tells its listeners of a setting that changed, and of nothing when none did', () => {
    const link = new HostLink({ ...settings })
    const before = link.getSettings()
    const heard = vi.fn()
    const stop = link.subscribe(heard)
    link.update({ chrome: 'none', language: 'en' })
    expect(heard).not.toHaveBeenCalled()
    expect(link.getSettings()).toBe(before)
    link.update({ chrome: 'full' })
    expect(heard).toHaveBeenCalledTimes(1)
    expect(link.getSettings()).toEqual({ ...settings, chrome: 'full' })
    stop()
    link.update({ language: 'sk' })
    expect(heard).toHaveBeenCalledTimes(1)
  })

  it('reports an instance as it attaches, and forgets one that withdrew', () => {
    const link = new HostLink({ ...settings })
    const attached = vi.fn()
    link.reports = { attached }
    expect(link.instance()).toBeNull()
    const first = stubInstance()
    const second = stubInstance()
    const withdrawFirst = link.attach(first)
    expect(link.instance()).toBe(first)
    link.attach(second)
    // The first one's withdrawal, arriving late, does not take the second away.
    withdrawFirst()
    expect(link.instance()).toBe(second)
    expect(attached).toHaveBeenCalledTimes(2)
  })

  it('a load failure carries its kind beside its sentence', () => {
    const failure = new LoadFailure('empty_model', 'nothing in it')
    expect(failure).toBeInstanceOf(Error)
    expect(failure.code).toBe('empty_model')
    expect(failure.message).toBe('nothing in it')
    // What goes to a log is the sentence itself, unless the sentence is not English.
    expect(failure.detail).toBe('nothing in it')
    expect(new LoadFailure('empty_model', 'nič v ňom', 'nothing in it').detail).toBe('nothing in it')
  })
})

function cave(parts: Partial<ParsedCave>): ParsedCave {
  return {
    segments: [], stations: [], stationLabels: [], scraps: [], surfaces: [],
    bounds: { min: { x: -5, y: -10, z: -1 }, max: { x: 5, y: 10, z: 1 }, center: { x: 0, y: 0, z: 0 }, size: { x: 10, y: 20, z: 2 } },
    centerOffset: { x: 1000, y: 2000, z: 300 },
    stationCount: 0, segmentCount: 0, scrapCount: 0, pointCount: 0, hasSurface: false,
    ...parts,
  }
}
const at = { x: 0, y: 0, z: 0 }
const label = (name: string, more: Partial<StationLabel> = {}): StationLabel => ({ pos: at, name, altitude: 0, ...more })

describe('what an instance reports of a model', () => {
  it('names the kinds of thing the model has something of', () => {
    expect(modelLayers(cave({}))).toEqual([])
    expect(modelLayers(cave({
      segments: [{ from: at, to: at, type: 'cave' }, { from: at, to: at, type: 'splay' }, { from: at, to: at, type: 'surface' }],
      stationLabels: [label('1'), label('2', { isEntrance: true, fileEntrance: true })],
      scrapCount: 3, hasSurface: true,
    }))).toEqual(['legs', 'splays', 'surfaceLegs', 'stations', 'stationLabels', 'entrances', 'walls', 'scraps', 'terrain'])
    // An entrance only guessed from a station's name is not one a host is told of.
    expect(modelLayers(cave({ stationLabels: [label('vchod', { isEntrance: true })] }))).toEqual(['stations', 'stationLabels'])
    // Legs alone make no walls; legs with passage dimensions do.
    expect(modelLayers(cave({ segments: [{ from: at, to: at, type: 'cave' }] }))).toEqual(['legs'])
    expect(modelLayers(cave({ segments: [{ from: at, to: at, type: 'cave', fromLrud: { l: 1, r: 1, u: 1, d: 1 } as never }] }))).toEqual(['legs', 'walls'])
  })

  it('counts the stations that have a name, and gives the bounds in the file\'s own coordinates', () => {
    const report = describeModel('a.lox', '.lox', cave({ stationLabels: [label('1'), label(''), label('3')], stationCount: 3, segmentCount: 12 }))
    expect(report).toMatchObject({ name: 'a.lox', format: '.lox', stations: 2, segments: 12 })
    expect(report.bounds).toEqual({ min: { x: 995, y: 1990, z: 299 }, max: { x: 1005, y: 2010, z: 301 } })
  })

  it('describes a clicked station by its path where the reader kept one', () => {
    const station = label('25c', { path: ['p8', 'christmas_aven', '25c'], qualifiedName: '25c@christmas_aven.p8' })
    expect(describeStation(station, { x: 1, y: 2, z: 3 }, 'pen')).toEqual({
      name: '25c', path: ['p8', 'christmas_aven', '25c'], qualifiedName: '25c@christmas_aven.p8', x: 1, y: 2, z: 3, pointer: 'pen',
    })
    // A Survex label is the whole path already: the short name is its last part.
    expect(describeStation(label('cave.series.1', { path: ['cave', 'series', '1'] }), at)).toEqual({
      name: '1', path: ['cave', 'series', '1'], x: 0, y: 0, z: 0, pointer: 'mouse',
    })
    // No path: no name to rebuild one from, and no Therion spelling either.
    expect(describeStation(label('A1', { qualifiedName: 'A1' }), at, 'something else')).toEqual({ name: 'A1', path: null, x: 0, y: 0, z: 0, pointer: 'mouse' })
  })
})
