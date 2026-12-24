import { computeTerrainShadingImage, type ShadingGrid, type TerrainShadingMode } from '../utils/terrainShading';

export interface TerrainShadingRequest {
  grid: ShadingGrid
  mode: TerrainShadingMode
  heightRange: { minZ: number; maxZ: number }
}

export type TerrainShadingResponse =
  | { ok: true; pixels: Uint8ClampedArray; width: number; height: number }
  | { ok: false; error: string }

self.onmessage = (event: MessageEvent<TerrainShadingRequest>) => {
  const { grid, mode, heightRange } = event.data;
  try {
    const pixels = computeTerrainShadingImage(grid, mode, heightRange);
    if (!pixels) return;
    const response: TerrainShadingResponse = { ok: true, pixels, width: grid.samples, height: grid.lines };
    (self as unknown as Worker).postMessage(response, [pixels.buffer]);
  } catch (error) {
    const response: TerrainShadingResponse = { ok: false, error: error instanceof Error ? error.message : String(error) };
    (self as unknown as Worker).postMessage(response);
  }
};
