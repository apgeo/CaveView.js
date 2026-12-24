import type { Calibration, CaveSurface, SurfaceTextureCalibration, Vec3 } from '@shared/types';

export type TerrainExportFormat = 'tiff' | 'jpg' | 'therion' | 'therion-pair';
export interface TerrainExportFile { blob: Blob; name: string }
export type TerrainExportResult =
  | { error: string }
  | { files: TerrainExportFile[]; width: number; height: number; resampled: boolean };
export interface DownloadedSurfaceTexture {
  dataUrl: string;
  bbox: string;
  surface: CaveSurface;
  source: string;
  resolution: number;
}
export interface TerrainCrop { x: number; y: number; width: number; height: number }
export interface TerrainExportRequest {
  format: TerrainExportFormat;
  surface: CaveSurface;
  crop: TerrainCrop;
  epsg: number;
  offset: Vec3;
  texture?: {
    blob: Blob;
    calibration?: SurfaceTextureCalibration | null;
    bitmapCalib?: Calibration | null;
    sjtskBbox?: string;
    offset: { x: number; y: number };
  };
}
export interface ExportGrid {
  data: Float64Array;
  width: number;
  height: number;
  calib: Calibration;
  resampled: boolean;
}

export function gridPoint(c: Calibration, x: number, y: number) {
  return { x: c.xOrigin + x * c.xx + y * c.xy, y: c.yOrigin + x * c.yx + y * c.yy };
}

export function inverseGridPoint(c: Calibration, x: number, y: number) {
  const det = c.xx * c.yy - c.xy * c.yx;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) throw new Error('Invalid terrain calibration.');
  const dx = x - c.xOrigin, dy = y - c.yOrigin;
  return { x: (dx * c.yy - dy * c.xy) / det, y: (dy * c.xx - dx * c.yx) / det };
}

export function cropTerrain(surface: CaveSurface, crop: TerrainCrop, offset: Vec3, squarePixels = false): ExportGrid {
  const { dtm } = surface;
  if (![crop.x, crop.y, crop.width, crop.height].every(Number.isInteger)
    || crop.x < 0 || crop.y < 0 || crop.width < 2 || crop.height < 2
    || crop.x + crop.width > dtm.samples || crop.y + crop.height > dtm.lines
    || dtm.data.length !== dtm.samples * dtm.lines
    || !Object.values(offset).every(Number.isFinite)
    || !Object.values(dtm.calib).every(Number.isFinite)) {
    throw new Error('Invalid crop. Select at least 2 × 2 samples inside the terrain.');
  }
  const origin = gridPoint(dtm.calib, crop.x, crop.y);
  const calib = { ...dtm.calib, xOrigin: origin.x, yOrigin: origin.y };
  inverseGridPoint(calib, origin.x, origin.y);
  let width = crop.width, height = crop.height;
  const resampled = Math.abs(calib.xy) > 1e-10 || Math.abs(calib.yx) > 1e-10 || calib.xx <= 0 || calib.yy >= 0
    || (squarePixels && Math.abs(calib.xx + calib.yy) > 1e-10);
  if (resampled) {
    const center = gridPoint(calib, (width - 1) / 2, (height - 1) / 2);
    const corners = [[0, 0], [width - 1, 0], [0, height - 1], [width - 1, height - 1]]
      .map(([x, y]) => gridPoint(calib, x, y));
    let hx = (Math.max(...corners.map(p => p.x)) - Math.min(...corners.map(p => p.x))) / 2;
    let hy = (Math.max(...corners.map(p => p.y)) - Math.min(...corners.map(p => p.y))) / 2;
    const det = calib.xx * calib.yy - calib.xy * calib.yx;
    // Fit an axis-aligned rectangle inside the source footprint; never invent heights outside it.
    const scale = Math.min(1,
      (width - 1) / 2 / ((Math.abs(calib.yy) * hx + Math.abs(calib.xy) * hy) / Math.abs(det)),
      (height - 1) / 2 / ((Math.abs(calib.yx) * hx + Math.abs(calib.xx) * hy) / Math.abs(det)));
    hx *= scale; hy *= scale;
    width = Math.max(2, Math.floor(2 * hx / Math.hypot(calib.xx, calib.yx)) + 1);
    height = Math.max(2, Math.floor(2 * hy / Math.hypot(calib.xy, calib.yy)) + 1);
    let dx = 2 * hx / (width - 1), dy = 2 * hy / (height - 1);
    if (squarePixels) {
      dx = dy = Math.min(Math.hypot(calib.xx, calib.yx), Math.hypot(calib.xy, calib.yy), 2 * hx, 2 * hy);
      width = Math.max(2, Math.floor(2 * hx / dx + 1e-9) + 1);
      height = Math.max(2, Math.floor(2 * hy / dy + 1e-9) + 1);
      hx = (width - 1) * dx / 2;
      hy = (height - 1) * dy / 2;
    }
    Object.assign(calib, {
      xOrigin: center.x - hx, yOrigin: center.y + hy,
      xx: dx, xy: 0, yx: 0, yy: -dy,
    });
  }
  if (width * height > 4_000_000) throw new Error('Crop exceeds 4 million samples. Select a smaller area.');
  const data = new Float64Array(width * height);
  const sample = (x: number, y: number) => {
    const i = y * dtm.samples + x;
    return dtm.noDataMask?.[i] ? NaN : dtm.data[i];
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let value: number;
      if (!resampled) value = sample(crop.x + x, crop.y + y);
      else {
        const world = gridPoint(calib, x, y);
        const src = inverseGridPoint(dtm.calib, world.x, world.y);
        const sx = Math.max(crop.x, Math.min(crop.x + crop.width - 1, src.x));
        const sy = Math.max(crop.y, Math.min(crop.y + crop.height - 1, src.y));
        const x0 = Math.floor(sx), y0 = Math.floor(sy);
        const x1 = Math.min(x0 + 1, dtm.samples - 1), y1 = Math.min(y0 + 1, dtm.lines - 1);
        const tx = sx - x0, ty = sy - y0;
        const weights = [(1 - tx) * (1 - ty), tx * (1 - ty), (1 - tx) * ty, tx * ty];
        const values = [sample(x0, y0), sample(x1, y0), sample(x0, y1), sample(x1, y1)];
        value = 0;
        for (let k = 0; k < 4; k++) if (weights[k] > 1e-12) value += values[k] * weights[k];
      }
      data[y * width + x] = Number.isFinite(value) && value > -9000 && value < 1e30 ? value + offset.z : NaN;
    }
  }
  calib.xOrigin += offset.x;
  calib.yOrigin += offset.y;
  return { data, width, height, calib, resampled };
}

export async function encodeTerrainTiff(grid: ExportGrid, epsg: number, heightSystem?: string) {
  if (!Number.isInteger(epsg) || epsg < 1 || epsg > 32766) throw new Error('Confirm a valid projected EPSG code.');
  const { writeArrayBuffer } = await import('geotiff');
  const metadata = {
    width: grid.width, height: grid.height,
    BitsPerSample: [64], SampleFormat: [3], PhotometricInterpretation: 1,
    ModelPixelScale: [grid.calib.xx, -grid.calib.yy, 0],
    ModelTiepoint: [0, 0, 0, grid.calib.xOrigin, grid.calib.yOrigin, 0],
    GTModelTypeGeoKey: 1, GTRasterTypeGeoKey: 2, ProjectedCSTypeGeoKey: epsg,
    GDAL_NODATA: 'nan', ImageDescription: `LochViewer terrain; heights=${heightSystem || 'unknown'}; metres; grid samples`,
  };
  return writeArrayBuffer(grid.data, metadata);
}

export function terrainWorldFile(grid: ExportGrid): string {
  const c = grid.calib;
  return [c.xx, c.yx, c.xy, c.yy, c.xOrigin, c.yOrigin].join('\n') + '\n';
}

export function therionSurfaceFiles(grid: ExportGrid, epsg: number) {
  if (!Number.isInteger(epsg) || epsg < 1 || epsg > 32766) throw new Error('Confirm a valid projected EPSG code.');
  if (grid.data.some(value => !Number.isFinite(value))) {
    throw new Error('Therion needs a complete grid. Crop out missing elevation data; GeoTIFF can preserve NoData.');
  }
  if (Math.abs(grid.calib.xx + grid.calib.yy) > 1e-8) throw new Error('Therion bitmap requires square pixels.');
  const c = grid.calib, bottom = c.yOrigin + (grid.height - 1) * c.yy;
  // EPSG:3046 has north/east axis order; our raster stores east/north, as in EPSG:25834.
  const cs = epsg === 5514 ? 'ijtsk' : `EPSG:${epsg === 3046 ? 25834 : epsg}`;
  const rows: string[] = [];
  for (let y = 0; y < grid.height; y++) {
    rows.push(Array.from(grid.data.subarray(y * grid.width, (y + 1) * grid.width), v => v.toFixed(3)).join(' '));
  }
  // Therion reads north-to-south rows by default, with the grid origin at the southwest sample.
  const th = `encoding utf-8
surface
  cs ${cs}
  grid-units m
  grid ${c.xOrigin} ${bottom} ${c.xx} ${-c.yy} ${grid.width} ${grid.height}
  input surface.txt
  bitmap bitmap.jpg [0 ${grid.height} ${c.xOrigin - c.xx / 2} ${c.yOrigin - c.yy / 2} ${grid.width} 0 ${c.xOrigin + (grid.width - 0.5) * c.xx} ${bottom + c.yy / 2}]
endsurface
`;
  return { th, txt: rows.join('\n') + '\n' };
}

export function terrainReadme(grid: ExportGrid, epsg: number, heightSystem: string | undefined, lang: 'sk' | 'en', texture: boolean): string {
  const metadata = `EPSG:${epsg}; ${grid.width} × ${grid.height}; ${grid.calib.xx} × ${-grid.calib.yy} m; ${heightSystem || 'unknown'}.\n`;
  const note = grid.resampled
    ? (lang === 'sk' ? 'Mriežka bola bilineárne prevzorkovaná na štvorcové pixely do vnútorného severne orientovaného obdĺžnika; okraje pôvodného výrezu môžu byť orezané.\n' : 'Grid was bilinearly resampled to square pixels inside a north-up rectangle; original crop edges may be trimmed.\n')
    : '';
  return lang === 'sk' ? `# Povrch pre Therion

${metadata}${note}
Rozbaľte celý ZIP do priečinka surface vedľa hlavného zdrojového .th súboru.
Do hlavného .th pridajte na najvyššej úrovni (mimo survey/centerline):

    input surface/surface.th

V existujúcom thconfig ponechajte zdroje jaskyne a pridajte:

    export model -fmt loch -o model.lox

Spustite: therion thconfig
Model otvorte v Loch alebo LochViewer. Balík neobsahuje zdrojové merania ani kresbu jaskyne.
Nepridávajte druhý povrch, ak už projekt jeden obsahuje; pôvodný vstup nahraďte.
Mriežka má počiatok v juhozápadnej vzorke, TXT ide zo severu na juh, bez grid-flip.
JPG je ${texture ? 'kalibrovaná textúra' : 'tieňovaný reliéf z výšok'}, nie snímka 3D plátna.
Posun povrchu je započítaný, posun jaskyne nie. Pre neznáme CRS potvrďte správny projektovaný EPSG pred exportom.
Výšky pochádzajú z aktuálnej načítanej mriežky (môže byť zriedená oproti pôvodnému TIFF), nie zo surového TIFF.
Výškový systém sa exportom nemení. Bpv korekcia je aproximácia použitá prehliadačom, nie geodetická certifikácia.
Overte súlad CRS a výškového systému s meraniami jaskyne. Zdroje a licenciu mapových dát overte pred šírením.
` : `# Therion surface

${metadata}${note}
Extract the complete ZIP into a surface folder beside the main source .th file.
Add this at top level in the main .th (outside survey/centerline):

    input surface/surface.th

Keep the cave sources in your existing thconfig and add:

    export model -fmt loch -o model.lox

Run: therion thconfig
Open the model in Loch or LochViewer. This package contains no cave survey or drawing sources.
Replace an existing surface input rather than adding a second surface.
Grid origin is the southwest sample; TXT rows run north to south, without grid-flip.
JPG is ${texture ? 'a calibrated texture' : 'hillshade generated from elevations'}, not a 3D canvas screenshot.
Surface offset is included; cave offset is not. Confirm the correct projected EPSG before exporting an unknown CRS.
Heights come from the current loaded grid (possibly subsampled from the original TIFF), not the raw TIFF.
Export does not change the height system. Bpv correction is the viewer approximation, not a certified geodetic transformation.
Check the cave CRS and height datum. Verify map data sources and licensing before redistribution.
`;
}

export function hillshadePixels(grid: ExportGrid): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(grid.width * grid.height * 4);
  const at = (x: number, y: number, fallback: number) => {
    const value = grid.data[Math.max(0, Math.min(grid.height - 1, y)) * grid.width + Math.max(0, Math.min(grid.width - 1, x))];
    return Number.isFinite(value) ? value : fallback;
  };
  for (let y = 0; y < grid.height; y++) for (let x = 0; x < grid.width; x++) {
    const i = y * grid.width + x, z = grid.data[i];
    const gx = (at(x + 1, y, z) - at(x - 1, y, z)) / (2 * grid.calib.xx);
    const gy = (at(x, y - 1, z) - at(x, y + 1, z)) / (-2 * grid.calib.yy);
    const shade = Math.max(0, (-gx * -0.5 - gy * 0.5 + Math.SQRT1_2) / Math.hypot(gx, gy, 1));
    const v = Number.isFinite(z) ? 35 + 220 * shade : 255;
    rgba.set([v, v, v, 255], i * 4);
  }
  return rgba;
}
