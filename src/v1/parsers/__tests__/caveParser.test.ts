import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loxStationPath, loxSurveyRecords, parseLox, parsePlt, parsePly } from '../caveParser';
import { loxFile } from '../../../test/loxFixture';

function makeBinaryPly(header: string, bodyLength: number, writeBody: (dv: DataView) => void) {
  const headerBytes = new TextEncoder().encode(header);
  const buffer = new ArrayBuffer(headerBytes.byteLength + bodyLength);
  new Uint8Array(buffer).set(headerBytes);
  writeBody(new DataView(buffer, headerBytes.byteLength));
  return buffer;
}

describe('caveParser', () => {
  describe('the full path of a .lox station', () => {
    // 0 is the file's root, the one survey that is its own parent.
    const surveys = new Map([
      [0, { name: 'root', parent: 0 }],
      [1, { name: 'p8', parent: 0 }],
      [2, { name: 'christmas_aven', parent: 1 }],
      [3, { name: '', parent: 1 }],
      [4, { name: 'side', parent: 3 }],
    ]);

    it('names the surveys from the outermost below the root, then the station', () => {
      expect(loxStationPath(surveys, 2, '25c')).toEqual(['p8', 'christmas_aven', '25c']);
      expect(loxStationPath(surveys, 1, 'a')).toEqual(['p8', 'a']);
    });

    it('leaves the root out even when it has a name, and for a station right under it', () => {
      expect(loxStationPath(surveys, 0, 'a')).toEqual(['a']);
    });

    it('keeps the place of a survey with an empty name', () => {
      expect(loxStationPath(surveys, 4, '1')).toEqual(['p8', '', 'side', '1']);
    });

    it('ends at a survey the file does not have, and does not go round a loop', () => {
      expect(loxStationPath(surveys, 9, 'a')).toEqual(['a']);
      expect(loxStationPath(surveys, undefined, 'a')).toEqual(['a']);
      const loop = new Map([[1, { name: 'one', parent: 2 }], [2, { name: 'two', parent: 1 }]]);
      expect(loxStationPath(loop, 1, 'a')).toEqual(['two', 'one', 'a']);
    });

    it('is written for every station of a file with surveys nested two deep', () => {
      const bytes = readFileSync(resolve(__dirname, '../../../../public/zadiel.lox'));
      const cave = parseLox(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
      const named = cave.stationLabels.filter((s) => s.name);
      expect(named).toHaveLength(35);
      for (const station of named) {
        expect(station.path).toHaveLength(3);
        expect(station.path![2]).toBe(station.name);
        // Therion's spelling is the same surveys the other way round.
        expect(station.qualifiedName).toBe(`${station.name}@${[...station.path!.slice(0, 2)].reverse().join('.')}`);
      }
      expect(new Set(named.map((s) => s.path!.join('.'))).size).toBe(35);
      expect(named[0].path).toEqual(['index', 'dvoj', '0']);
    });
  });

  describe('the survey of each leg, station and scrap of a .lox file', () => {
    it('lists the surveys with the root first and each after the one it lies in, whatever order the file has them in', () => {
      const surveys = new Map([
        [4, { name: 'side', parent: 3 }],
        [2, { name: 'christmas_aven', parent: 1 }],
        [0, { name: 'root', parent: 0 }],
        [3, { name: '', parent: 1 }],
        [1, { name: 'p8', parent: 0 }],
      ]);
      const { records, indexOf } = loxSurveyRecords(surveys);
      expect(records[0]).toEqual({ path: [], parent: -1 });
      expect(records.map((r) => r.path.join('.')).sort()).toEqual(['', 'p8', 'p8.', 'p8..side', 'p8.christmas_aven']);
      records.forEach((record, i) => {
        if (i === 0) return;
        expect(record.parent).toBeLessThan(i);
        expect(records[record.parent].path).toEqual(record.path.slice(0, -1));
      });
      expect(indexOf(0)).toBe(0);
      expect(records[indexOf(4)].path).toEqual(['p8', '', 'side']);
      // A number the file has no record for, or none at all, is the root.
      expect(indexOf(99)).toBe(0);
      expect(indexOf(undefined)).toBe(0);
    });

    it('reads a file in which a survey names a parent the file has no record of, placing that survey under the root', () => {
      // An invented file: a root, survey 1 under it, survey 2 under a survey 7 the file lacks; a
      // station in each of the two and a leg between them.
      const chunk = (type: number, records: ((dv: DataView, at: number) => number)[], recordSize: number, data: string[]) => {
        const area = new TextEncoder().encode(data.map((d) => d + '\0').join(''));
        const buffer = new ArrayBuffer(16 + records.length * recordSize + area.length);
        const dv = new DataView(buffer);
        dv.setUint32(0, type, true); dv.setUint32(4, records.length * recordSize, true);
        dv.setUint32(8, records.length, true); dv.setUint32(12, area.length, true);
        records.forEach((write, i) => write(dv, 16 + i * recordSize));
        new Uint8Array(buffer, 16 + records.length * recordSize).set(area);
        return new Uint8Array(buffer);
      };
      // Where each string of a chunk's data area starts, and its size with the closing zero.
      const ptr = (data: string[], i: number) => ({ position: data.slice(0, i).reduce((n, d) => n + new TextEncoder().encode(d).length + 1, 0), size: new TextEncoder().encode(data[i]).length + 1 });
      const surveyNames = ['root', 'first', 'stray'];
      const survey = (id: number, name: number, parent: number) => (dv: DataView, at: number) => {
        const p = ptr(surveyNames, name);
        dv.setUint32(at, id, true); dv.setUint32(at + 4, p.position, true); dv.setUint32(at + 8, p.size, true);
        dv.setUint32(at + 12, parent, true); dv.setUint32(at + 16, 0, true); dv.setUint32(at + 20, 0, true);
        return at + 24;
      };
      const stationNames = ['a1', 'b1'];
      const station = (id: number, surveyId: number, name: number, x: number) => (dv: DataView, at: number) => {
        const p = ptr(stationNames, name);
        dv.setUint32(at, id, true); dv.setUint32(at + 4, surveyId, true);
        dv.setUint32(at + 8, p.position, true); dv.setUint32(at + 12, p.size, true);
        dv.setUint32(at + 16, 0, true); dv.setUint32(at + 20, 0, true); dv.setUint32(at + 24, 0, true);
        dv.setFloat64(at + 28, x, true); dv.setFloat64(at + 36, 0, true); dv.setFloat64(at + 44, 0, true);
        return at + 52;
      };
      const shot = (dv: DataView, at: number) => {
        dv.setUint32(at, 10, true); dv.setUint32(at + 4, 11, true);
        dv.setUint32(at + 72, 0, true); dv.setUint32(at + 76, 0, true); dv.setUint32(at + 80, 2, true);
        return at + 92;
      };
      const parts = [
        chunk(1, [survey(0, 0, 0), survey(1, 1, 0), survey(2, 2, 7)], 24, surveyNames),
        chunk(2, [station(10, 1, 0, 0), station(11, 2, 1, 5)], 52, stationNames),
        chunk(3, [shot], 92, []),
      ];
      const bytes = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
      parts.reduce((at, p) => { bytes.set(p, at); return at + p.length; }, 0);
      const cave = parseLox(bytes.buffer);
      expect(cave.surveys!.map((s) => [s.path.join('.'), s.parent])).toEqual([['', -1], ['first', 0], ['stray', 0]]);
      expect(cave.stationLabels.map((l) => l.path)).toEqual([['first', 'a1'], ['stray', 'b1']]);
      expect(cave.segments).toHaveLength(1);
      expect(cave.surveys![cave.segments[0].survey!].path).toEqual(['stray']);
    });

    it('gives every leg its survey and the stations at its two ends, every station its survey, and every scrap its survey', () => {
      const bytes = readFileSync(resolve(__dirname, '../../../../public/zadiel.lox'));
      const cave = parseLox(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
      const surveys = cave.surveys!;
      expect(surveys.map((s) => s.path.join('.')).sort()).toEqual(['', 'index', 'index.dvoj', 'index.kluc']);
      for (const segment of cave.segments) {
        const from = cave.stationLabels[segment.fromStation!];
        const to = cave.stationLabels[segment.toStation!];
        // The ends are where the leg is drawn from and to.
        expect(cave.stations[segment.fromStation!]).toEqual(segment.from);
        expect(cave.stations[segment.toStation!]).toEqual(segment.to);
        // A leg is measured in the survey of one of its ends, or in one above both.
        const legSurvey = surveys[segment.survey!].path.join('.');
        expect([from, to].some((end) => end.path!.slice(0, -1).join('.').startsWith(legSurvey))).toBe(true);
      }
      for (const label of cave.stationLabels) expect(surveys[label.survey!].path).toEqual(label.path!.slice(0, -1));
      expect(cave.scraps.every((scrap) => scrap.survey !== undefined && surveys[scrap.survey] !== undefined)).toBe(true);
      // The file's own entrance flag is kept apart from the guess made from a station's name.
      expect(cave.stationLabels.filter((l) => l.fileEntrance)).toHaveLength(2);
      expect(cave.stationLabels.filter((l) => l.comment)).toHaveLength(2);
    });
  });

  describe('parsePlt', () => {
    it('should parse simple PLT data correctly', () => {
      const pltData = `
M 0 0 0
D 10 0 0 Station1
D 10 10 5 Station2
`;
      const result = parsePlt(pltData);

      expect(result.stationCount).toBe(3);
      expect(result.segmentCount).toBe(2);
      
      // Feet to Meters conversion check (0.3048)
      // 10 feet = 3.048 meters
      expect(result.bounds.size.x).toBeCloseTo(3.048);
      expect(result.bounds.size.y).toBeCloseTo(3.048);
      expect(result.bounds.size.z).toBeCloseTo(1.524); // 5 * 0.3048
    });

    it('should handle invalid lines gracefully', () => {
      const pltData = `
INVALID LINE
M 0 0 0
D 10 0 0
X 10 10 10
D 10 10 10
`;
      const result = parsePlt(pltData);
      expect(result.stationCount).toBe(3);
      expect(result.segmentCount).toBe(1); // M -> D works, then X breaks, then D fails because prevPos is null
    });
  });

  describe('the survey of each leg of a Compass plot', () => {
    it('is the survey the file named last, side by side under the root, and the leg runs between the lines it joins', () => {
      const result = parsePlt(`Z 0 0 0 0 0 0
SSECTION
NONE D 1 1 1990 C first
M 0 0 0 SA1 P 0 0 0 0
D 10 0 0 SA2 P 0 0 0 0
NTWO D 1 1 1990
M 10 0 0 SB1 P 0 0 0 0
D 10 10 0 SB2 P 0 0 0 0
X
`);
      expect(result.surveys!.map((s) => [s.path, s.parent])).toEqual([[[], -1], [['ONE'], 0], [['TWO'], 0]]);
      expect(result.segments.map((s) => [result.surveys![s.survey!].path[0], s.fromStation, s.toStation])).toEqual([['ONE', 0, 1], ['TWO', 2, 3]]);
    });
  });

  describe('parsePly', () => {
    it('parses typed binary coordinates, colors, intensity, and classification', () => {
      const header = [
        'ply',
        'format binary_little_endian 1.0',
        'element vertex 2',
        'property double x',
        'property double y',
        'property double z',
        'property ushort red',
        'property uchar green',
        'property float blue',
        'property ushort intensity',
        'property uchar classification',
        'end_header',
        ''
      ].join('\n');

      const stride = 34;
      const buffer = makeBinaryPly(header, stride * 2, dv => {
        const writeVertex = (base: number, x: number, y: number, z: number, red: number, green: number, blue: number, intensity: number, cls: number) => {
          dv.setFloat64(base, x, true);
          dv.setFloat64(base + 8, y, true);
          dv.setFloat64(base + 16, z, true);
          dv.setUint16(base + 24, red, true);
          dv.setUint8(base + 26, green);
          dv.setFloat32(base + 27, blue, true);
          dv.setUint16(base + 31, intensity, true);
          dv.setUint8(base + 33, cls);
        };

        writeVertex(0, 10, 20, 30, 32768, 128, 0.5, 65535, 10);
        writeVertex(stride, 14, 26, 36, 65535, 64, 1.0, 32768, 2);
      });

      const result = parsePly(buffer);

      expect(result.pointCount).toBe(2);
      expect(result.points![0]).toBeCloseTo(-2);
      expect(result.points![1]).toBeCloseTo(-3);
      expect(result.points![2]).toBeCloseTo(-3);
      expect(result.points![3]).toBeCloseTo(2);
      expect(result.points![4]).toBeCloseTo(3);
      expect(result.points![5]).toBeCloseTo(3);
      expect(result.pointColors![0]).toBeCloseTo(32768 / 65535);
      expect(result.pointColors![1]).toBeCloseTo(128 / 255);
      expect(result.pointColors![2]).toBeCloseTo(0.5);
      expect(result.hasPointColors).toBe(true);
      expect(result.hasPointNormals).toBe(false);
      expect(result.pointIntensity![0]).toBeCloseTo(1);
      expect(result.pointIntensity![1]).toBeCloseTo(32768 / 65535);
      expect(result.pointClassification![0]).toBe(10);
      expect(result.pointClassification![1]).toBe(2);
    });

    it('preserves PLY normals for edited LiDAR direct rendering', () => {
      const header = [
        'ply',
        'format binary_little_endian 1.0',
        'element vertex 1',
        'property float x',
        'property float y',
        'property float z',
        'property float nx',
        'property float ny',
        'property float nz',
        'end_header',
        ''
      ].join('\n');

      const buffer = makeBinaryPly(header, 24, dv => {
        dv.setFloat32(0, 10, true);
        dv.setFloat32(4, 20, true);
        dv.setFloat32(8, 30, true);
        dv.setFloat32(12, 0.25, true);
        dv.setFloat32(16, -0.5, true);
        dv.setFloat32(20, 0.75, true);
      });

      const result = parsePly(buffer);

      expect(result.pointNormals).toHaveLength(3);
      expect(result.pointNormals![0]).toBeCloseTo(0.25);
      expect(result.pointNormals![1]).toBeCloseTo(-0.5);
      expect(result.pointNormals![2]).toBeCloseTo(0.75);
      expect(result.hasPointColors).toBe(false);
      expect(result.hasPointNormals).toBe(true);
    });

    it('parses LOX datasets and extracts splay segments correctly', async () => {
      const fs = await import('fs');
      const { parseLox } = await import('../caveParser');
      if (fs.existsSync('public/zlomiskovo.lox')) {
        const buf = fs.readFileSync('public/zlomiskovo.lox');
        const cave = parseLox(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
        expect(cave.segments.length).toBeGreaterThan(0);
        const splaySegs = cave.segments.filter((s: any) => s.type === 'splay');
        expect(splaySegs.length).toBe(457);
      }
    });
  });
});

// The stations a host is given are the ones CaveView.js lists for the same file: in a .lox file, a
// station at an end of at least one shot with no flag at all.
describe('the stations CaveView lists, of a .lox file', () => {
  it('are the ends of passage shots, whatever else lies at the same place', () => {
    const file = loxFile({
      surveys: [{ id: 0, name: '', parent: 0 }, { id: 1, name: 'c', parent: 0 }],
      stations: [
        { id: 0, survey: 1, name: '0', x: 0, y: 0, z: 0 },
        { id: 1, survey: 1, name: '1', x: 10, y: 0, z: 0 },
        { id: 2, survey: 1, name: 'twin', x: 10, y: 0, z: 0 },       // a second station at 1's place
        { id: 3, survey: 1, name: '3', x: 20, y: 0, z: 0 },          // only at the end of a shot without dimensions
        { id: 4, survey: 1, name: '4', x: 30, y: 0, z: 0 },          // only at the end of a hidden shot
        { id: 5, survey: 1, name: '5', flags: 1, x: 0, y: 0, z: 9 }, // only at the end of a surface shot
        { id: 6, survey: 1, name: '', x: 12, y: 1, z: 0 },           // the far end of a splay
      ],
      shots: [
        { from: 0, to: 1, survey: 1 },
        { from: 1, to: 3, flags: 8, survey: 1 },
        { from: 3, to: 4, flags: 4, survey: 1 },
        { from: 0, to: 5, flags: 1, survey: 1 },
        { from: 1, to: 6, flags: 16, survey: 1 },
      ],
    });
    const cave = parseLox(file.slice().buffer as ArrayBuffer);
    expect(cave.stationLabels.map((l) => [l.name, l.listed])).toEqual([
      ['0', true], ['1', true], ['twin', false], ['3', false], ['4', false], ['5', false], ['[6]', false],
    ]);
    // Drawn as passage legs, the shots without dimensions and the hidden ones are splays to CaveView.
    expect(cave.segments.map((s) => [s.type, s.passage])).toEqual([
      ['cave', true], ['cave', false], ['cave', false], ['surface', false], ['splay', false],
    ]);
  });
});
