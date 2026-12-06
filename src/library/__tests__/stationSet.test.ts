import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parseLox, parseSvx } from '@v1/parsers/caveParser'
import { describeModel } from '@shared/host/modelReport'
import { inventedLox } from '../../test/loxFixture'
import { indexModel } from '../modelIndex'

// The stations a host is given are the ones CaveView.js lists for the same file, because every name
// a host stores was first handed out by CaveView. The counts are CaveView's own, measured by running
// its bundle on these bytes; the checks print counts only, never a name.

const fixture = (name: string) => {
  const bytes = readFileSync(resolve(__dirname, '../../../e2e/fixtures', name))
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
}
const copy = (bytes: Uint8Array) => bytes.slice().buffer as ArrayBuffer

const models = [
  { name: 'P8_Master.3d', cave: () => parseSvx(fixture('P8_Master.3d')), caveView: 232 },
  { name: 'pestera_inventata.lox', cave: () => parseLox(copy(inventedLox())), caveView: 11 },
  { name: 'Cheddar-Whitebeam.lox', cave: () => parseLox(fixture('Cheddar-Whitebeam.lox')), caveView: 52 },
]

describe('a host is given the stations CaveView lists', () => {
  for (const model of models) {
    it(`${model.name}: as many stations as CaveView lists`, () => {
      const cave = model.cave()
      const index = indexModel(cave, model.name, true, true)
      expect(index.stations.length).toBe(model.caveView)
      expect(describeModel(model.name, model.name.slice(model.name.lastIndexOf('.')), cave).stations).toBe(model.caveView)
      // The survey tree counts the same stations.
      expect(index.tree?.stations).toBe(model.caveView)
      // No station is listed twice, and every listed one is found by its name.
      expect(new Set(index.stations.map(s => s.ref)).size).toBe(model.caveView)
      expect(index.stations.every(s => index.station(s.path)?.info === s)).toBe(true)
    })
  }
})
