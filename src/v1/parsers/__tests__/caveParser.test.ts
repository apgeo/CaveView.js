import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loxStationPath, loxSurveyRecords, parseLox, parsePlt, parsePly } from '../caveParser';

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
