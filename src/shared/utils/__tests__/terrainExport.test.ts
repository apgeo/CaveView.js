import { describe, expect, it } from 'vitest';
import { fromArrayBuffer, writeArrayBuffer } from 'geotiff';
import type { CaveSurface } from '@shared/types';
import { cropTerrain, encodeTerrainTiff, gridPoint, inverseGridPoint, terrainReadme, therionSurfaceFiles } from '../terrainExport';
import { terrainZip } from '../terrainZip';
import { parseGeoTiff } from '@v1/parsers/tiffParser';

const zero = { x: 0, y: 0, z: 0 };
function surface(): CaveSurface {
  return {
    epsg: 5514, heightSystem: 'bpv',
    dtm: {
      samples: 4, lines: 3, data: Float64Array.from([100, 101, 102, 103, 200, 201, 202, 203, 300, 301, 302, 303]),
      calib: { xOrigin: -300000, yOrigin: -1200000, xx: 2, xy: 0, yx: 0, yy: -3 },
    },
    bitmapUrl: null, centerOffset: { x: -300000, y: -1200000, z: 500 },
  };
}

describe('terrain exports', () => {
  it('crops actual heights and global coordinates without modifying live scene data', async () => {
    const source = surface();
    const grid = cropTerrain(source, { x: 1, y: 1, width: 3, height: 2 }, { x: 10, y: -20, z: 5 });
    expect([...grid.data]).toEqual([206, 207, 208, 306, 307, 308]);
    expect(grid.calib).toMatchObject({ xOrigin: -299988, yOrigin: -1200023, xx: 2, yy: -3 });
    expect(source.dtm.data[5]).toBe(201);
    const bytes = await encodeTerrainTiff(grid, 5514, 'bpv');
    const image = await (await fromArrayBuffer(bytes)).getImage();
    expect(image.getGeoKeys()).toMatchObject({ ProjectedCSTypeGeoKey: 5514, GTRasterTypeGeoKey: 2 });
    expect(image.getOrigin().slice(0, 2)).toEqual([-299988, -1200023]);
    expect(Array.from((await image.readRasters())[0])).toEqual([...grid.data]);
    const parsed = await parseGeoTiff(bytes);
    expect(parsed.epsg).toBe(5514);
    expect(parsed.dtm.calib).toEqual(grid.calib);
    expect([...parsed.dtm.data]).toEqual([...grid.data]);
  });

  it('keeps NoData distinct from valid zero elevation and rejects incomplete Therion grids', async () => {
    const source = surface();
    source.dtm.noDataMask = new Uint8Array(12);
    source.dtm.noDataMask[0] = 1;
    source.dtm.data[1] = 0;
    const grid = cropTerrain(source, { x: 0, y: 0, width: 4, height: 3 }, zero);
    expect(Number.isNaN(grid.data[0])).toBe(true);
    expect(grid.data[1]).toBe(0);
    expect(() => therionSurfaceFiles(grid, 5514)).toThrow('complete grid');
    const parsed = await parseGeoTiff(await encodeTerrainTiff(grid, 5514));
    expect(parsed.dtm.noDataMask?.[0]).toBe(1);
    expect(parsed.dtm.noDataMask?.[1]).toBe(0);
    expect(parsed.dtm.data[2]).toBe(102);
  });

  it('does not discard all valid elevations when input TIFF declares a numeric NoData value', async () => {
    const bytes = writeArrayBuffer(new Float64Array([9999, 0, 500, 501]), {
      width: 2, height: 2, GDAL_NODATA: '9999', ModelPixelScale: [1, 1, 0],
      ModelTiepoint: [0, 0, 0, -300000, -1200000, 0], ProjectedCSTypeGeoKey: 5514,
    });
    const parsed = await parseGeoTiff(bytes);
    expect([...parsed.dtm.data]).toEqual([0, 0, 500, 501]);
    expect([...parsed.dtm.noDataMask!]).toEqual([1, 0, 0, 0]);
  });

  it('resamples a rotated plane only inside the selected footprint', () => {
    const source = surface();
    source.dtm.calib = { xOrigin: 100, yOrigin: 200, xx: 2, xy: 0.6, yx: 0.6, yy: -2 };
    for (let y = 0; y < 3; y++) for (let x = 0; x < 4; x++) {
      const p = gridPoint(source.dtm.calib, x, y);
      source.dtm.data[y * 4 + x] = 3 * p.x + 2 * p.y;
    }
    const grid = cropTerrain(source, { x: 0, y: 0, width: 4, height: 3 }, zero);
    expect(grid.resampled).toBe(true);
    for (let y = 0; y < grid.height; y++) for (let x = 0; x < grid.width; x++) {
      const p = gridPoint(grid.calib, x, y);
      const src = inverseGridPoint(source.dtm.calib, p.x, p.y);
      expect(src.x).toBeGreaterThanOrEqual(-1e-8);
      expect(src.x).toBeLessThanOrEqual(3 + 1e-8);
      expect(src.y).toBeGreaterThanOrEqual(-1e-8);
      expect(src.y).toBeLessThanOrEqual(2 + 1e-8);
      expect(grid.data[y * grid.width + x]).toBeCloseTo(3 * p.x + 2 * p.y, 7);
    }
  });

  it('writes north-to-south Therion rows, southwest origin and image pixel-edge calibration', () => {
    const src = surface();
    src.dtm.calib.yy = -2;
    const grid = cropTerrain(src, { x: 1, y: 0, width: 2, height: 3 }, zero, true);
    const files = therionSurfaceFiles(grid, 5514);
    expect(files.th).toContain('cs ijtsk');
    expect(files.th).toContain('grid -299998 -1200004 2 2 2 3');
    expect(files.th).toContain('bitmap bitmap.jpg [0 3 -299999 -1199999 2 0 -299995 -1200005]');
    expect(files.txt).toBe('101.000 102.000\n201.000 202.000\n301.000 302.000\n');
    expect(files.th).not.toContain('grid-flip');
    expect(terrainReadme(grid, 5514, 'bpv', 'en', false)).toContain('input surface/surface.th');
  });

  it('uses square image pixels so Therion two-point calibration does not distort or rotate the bitmap', () => {
    const grid = cropTerrain(surface(), { x: 0, y: 0, width: 4, height: 3 }, zero, true);
    expect(grid.calib.xx).toBe(-grid.calib.yy);
    expect(grid.resampled).toBe(true);
    expect(therionSurfaceFiles(grid, 3046).th).toContain('cs EPSG:25834');
  });

  it('rejects invalid crops rather than truncating, wrapping or allocating excessive grids', () => {
    for (const crop of [
      { x: -1, y: 0, width: 2, height: 2 }, { x: 0, y: 0, width: 1, height: 2 },
      { x: 0.1, y: 0, width: 2, height: 2 }, { x: 3, y: 0, width: 2, height: 2 },
    ]) expect(() => cropTerrain(surface(), crop, zero)).toThrow('Invalid crop');
  });

  it('writes a valid stored ZIP with file contents, CRC and central directory', () => {
    const bytes = terrainZip([{ name: 'surface.th', data: new TextEncoder().encode('abc') }]);
    const view = new DataView(bytes.buffer);
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    expect(view.getUint32(14, true)).toBe(0x352441c2);
    expect(new TextDecoder().decode(bytes.subarray(40, 43))).toBe('abc');
    expect(view.getUint32(43, true)).toBe(0x02014b50);
    expect(view.getUint32(bytes.length - 22, true)).toBe(0x06054b50);
  });
});
