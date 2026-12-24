import proj4 from 'proj4';
import { SJTSK_DEF } from '../utils/geoUtils';
import {
  cropTerrain, encodeTerrainTiff, gridPoint, hillshadePixels, inverseGridPoint,
  terrainReadme, terrainWorldFile, therionSurfaceFiles,
  type ExportGrid, type TerrainExportFile, type TerrainExportRequest, type TerrainExportResult,
} from '../utils/terrainExport';
import { terrainZip } from '../utils/terrainZip';

async function terrainJpeg(grid: ExportGrid, request: TerrainExportRequest): Promise<Blob> {
  if (grid.width > 16384 || grid.height > 16384) throw new Error('Image exceeds 16384 pixels per side. Select a smaller crop.');
  if (typeof OffscreenCanvas === 'undefined') throw new Error('This browser does not support OffscreenCanvas. Use a current browser.');
  const canvas = new OffscreenCanvas(grid.width, grid.height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Cannot create export canvas.');
  let pixels = hillshadePixels(grid);
  const texture = request.texture;
  if (texture) {
    const bitmap = await createImageBitmap(texture.blob);
    try {
      if (bitmap.width * bitmap.height > 32_000_000) throw new Error('Texture exceeds 32 million pixels.');
      const source = new OffscreenCanvas(bitmap.width, bitmap.height);
      const ctx = source.getContext('2d');
      if (!ctx) throw new Error('Cannot read texture.');
      ctx.drawImage(bitmap, 0, 0);
      const image = ctx.getImageData(0, 0, bitmap.width, bitmap.height).data;
      const bbox = texture.sjtskBbox?.split(',').map(Number);
      if (bbox && (bbox.length !== 4 || !bbox.every(Number.isFinite) || bbox[0] >= bbox[2] || bbox[1] >= bbox[3])) {
        throw new Error('Invalid texture bounds.');
      }
      const toSjtsk = bbox && request.epsg !== 5514
        ? proj4(request.epsg >= 32601 && request.epsg <= 32660
          ? `+proj=utm +zone=${request.epsg - 32600} +datum=WGS84 +units=m +no_defs`
          : request.epsg >= 25828 && request.epsg <= 25838
            ? `+proj=utm +zone=${request.epsg - 25800} +ellps=GRS80 +units=m +no_defs`
            : request.epsg === 3046 ? '+proj=utm +zone=34 +ellps=GRS80 +units=m +no_defs' : `EPSG:${request.epsg}`, SJTSK_DEF)
        : null;
      pixels = new Uint8ClampedArray(pixels.length);
      pixels.fill(255);
      for (let y = 0; y < grid.height; y++) for (let x = 0; x < grid.width; x++) {
        if (!Number.isFinite(grid.data[y * grid.width + x])) continue;
        const world = gridPoint(grid.calib, x, y);
        world.x -= request.offset.x;
        world.y -= request.offset.y;
        let u: number, v: number;
        if (bbox) {
          const [wx, wy] = toSjtsk ? toSjtsk.forward([world.x, world.y]) : [world.x, world.y];
          u = (wx - bbox[0]) / (bbox[2] - bbox[0]);
          v = (bbox[3] - wy) / (bbox[3] - bbox[1]);
        } else if (texture.calibration) {
          const { p1, p2, source } = texture.calibration;
          if (p1.mx === p2.mx || p1.my === p2.my) throw new Error('Invalid image calibration.');
          if (source === 'sjtsk-bbox') {
            u = (world.x - p1.mx) / (p2.mx - p1.mx);
            v = 1 - (world.y - p1.my) / (p2.my - p1.my);
          } else {
            u = (p1.x + (world.x - p1.mx) * (p2.x - p1.x) / (p2.mx - p1.mx)) / bitmap.width;
            v = 1 - (p1.y + (world.y - p1.my) * (p2.y - p1.y) / (p2.my - p1.my)) / bitmap.height;
          }
        } else if (texture.bitmapCalib) {
          const pixel = inverseGridPoint(texture.bitmapCalib, world.x, world.y);
          u = pixel.x / bitmap.width;
          v = 1 - pixel.y / bitmap.height;
        } else {
          const pixel = inverseGridPoint(request.surface.dtm.calib, world.x, world.y);
          u = pixel.x / (request.surface.dtm.samples - 1)
            + texture.offset.x / ((request.surface.dtm.samples - 1) * Math.abs(request.surface.dtm.calib.xx));
          v = 1 - pixel.y / (request.surface.dtm.lines - 1)
            - texture.offset.y / ((request.surface.dtm.lines - 1) * Math.abs(request.surface.dtm.calib.yy));
        }
        if (u < 0 || u > 1 || v < 0 || v > 1) continue;
        const sx = Math.min(bitmap.width - 1, Math.floor(u * bitmap.width));
        const sy = Math.min(bitmap.height - 1, Math.floor(v * bitmap.height));
        const i = (y * grid.width + x) * 4, j = (sy * bitmap.width + sx) * 4;
        const alpha = image[j + 3] / 255;
        for (let k = 0; k < 3; k++) pixels[i + k] = image[j + k] * alpha + 255 * (1 - alpha);
      }
    } finally { bitmap.close(); }
  }
  const imageData = context.createImageData(grid.width, grid.height);
  imageData.data.set(pixels);
  context.putImageData(imageData, 0, 0);
  return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.95 });
}

self.onmessage = async (event: MessageEvent<TerrainExportRequest>) => {
  try {
    const request = event.data;
    const grid = cropTerrain(request.surface, request.crop, request.offset, request.format !== 'tiff');
    const send = (files: TerrainExportFile[]) =>
      self.postMessage({ files, width: grid.width, height: grid.height, resampled: grid.resampled } satisfies TerrainExportResult);
    let blob: Blob, name: string;
    if (request.format === 'tiff') {
      const bytes = await encodeTerrainTiff(grid, request.epsg, request.surface.heightSystem);
      blob = new Blob([bytes], { type: 'image/tiff' });
      name = 'surface.tif';
    } else {
      const files = request.format === 'jpg' ? null : therionSurfaceFiles(grid, request.epsg);
      const jpg = await terrainJpeg(grid, request);
      if (request.format === 'therion-pair' && files) {
        send([
          { name: 'bitmap.jpg', blob: jpg },
          { name: 'surface.txt', blob: new Blob([files.txt], { type: 'text/plain;charset=utf-8' }) },
        ]);
        return;
      }
      if (files) {
        const encode = (text: string) => new TextEncoder().encode(text);
        const zip = terrainZip([
          { name: 'surface.th', data: encode(files.th) },
          { name: 'surface.txt', data: encode(files.txt) },
          { name: 'bitmap.jpg', data: new Uint8Array(await jpg.arrayBuffer()) },
          { name: 'bitmap.jgw', data: encode(terrainWorldFile(grid)) },
          { name: 'README_SK.md', data: encode(terrainReadme(grid, request.epsg, request.surface.heightSystem, 'sk', !!request.texture)) },
          { name: 'README_EN.md', data: encode(terrainReadme(grid, request.epsg, request.surface.heightSystem, 'en', !!request.texture)) },
        ]);
        blob = new Blob([zip as BlobPart], { type: 'application/zip' });
        name = 'therion-surface.zip';
      } else {
        blob = jpg;
        name = 'surface.jpg';
      }
    }
    send([{ blob, name }]);
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
