import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

vi.mock('@react-three/fiber', () => ({
  Canvas: () => null,
  useThree: () => ({ camera: {}, scene: null, size: { width: 800, height: 600 } }),
  useFrame: () => {},
}));
vi.mock('@react-three/drei', () => ({
  OrbitControls: () => null,
  Grid: () => null,
  Html: () => null,
  GizmoHelper: () => null,
  GizmoViewport: () => null,
}));

import { buildTerrainGeo, buildTerrainTileData, terrainTilesPerStep } from '../CaveViewer3D';
import type { CaveSurface } from '@shared/types';

function makeSurface(samples: number, lines: number, noDataMask?: Uint8Array): CaveSurface {
  const data = new Float64Array(samples * lines);
  for (let i = 0; i < data.length; i++) data[i] = 100 + (i % samples) * 0.5 + Math.floor(i / samples) * 0.2;
  return {
    dtm: {
      samples,
      lines,
      data,
      noDataMask,
      calib: { xOrigin: 0, yOrigin: 0, xx: 1, xy: 0, yx: 0, yy: -1 },
    },
    centerOffset: { x: 0, y: 0, z: 100 },
    bitmapUrl: null,
  } as CaveSurface;
}

describe('terrain tile geometry building', () => {
  it('brings a surface of any size into full detail in at most eight redraws', () => {
    for (const tiles of [1, 2, 24, 25, 169, 5000]) expect(Math.ceil(tiles / terrainTilesPerStep(tiles))).toBeLessThanOrEqual(8);
    expect(terrainTilesPerStep(4)).toBe(2);
  });

  it('returns typed Uint16Array indices for standard tiles and skips eager boundsTree', () => {
    const surface = makeSurface(128, 128);
    const tile = buildTerrainTileData(surface, 0, 0, 128, 128, 1, { minZ: 100, maxZ: 200 });

    expect(tile.indices).toBeInstanceOf(Uint16Array);
    expect(tile.indices.length).toBe(127 * 127 * 6);

    const geo = buildTerrainGeo(tile);
    try {
      expect(geo.index?.array).toBeInstanceOf(Uint16Array);
      expect((geo as any).boundsTree).toBeUndefined();
      expect(geo.getAttribute('normal')).toBeDefined();
    } finally {
      geo.dispose();
    }
  });

  it('uses Uint32Array when tile vertex count exceeds 65535 and trims masked triangles', () => {
    const noDataMask = new Uint8Array(10 * 10);
    noDataMask[0] = 1;
    const maskedSurface = makeSurface(10, 10, noDataMask);
    const maskedTile = buildTerrainTileData(maskedSurface, 0, 0, 10, 10, 1, { minZ: 100, maxZ: 120 });
    expect(maskedTile.indices).toBeInstanceOf(Uint16Array);
    expect(maskedTile.indices.length).toBeLessThan(9 * 9 * 6);

    const largeSurface = makeSurface(260, 260);
    const largeTile = buildTerrainTileData(largeSurface, 0, 0, 260, 260, 1, { minZ: 100, maxZ: 300 });
    expect(largeTile.indices).toBeInstanceOf(Uint32Array);
    expect(largeTile.indices.length).toBe(259 * 259 * 6);
  });

  it('still builds boundsTree when explicitly requested', () => {
    const surface = makeSurface(8, 8);
    const tile = buildTerrainTileData(surface, 0, 0, 8, 8, 1, { minZ: 100, maxZ: 110 });
    const geo = buildTerrainGeo(tile, true) as THREE.BufferGeometry & { boundsTree?: unknown; disposeBoundsTree?: () => void };
    try {
      expect(geo.boundsTree).toBeDefined();
    } finally {
      geo.disposeBoundsTree?.();
      geo.dispose();
    }
  });
});
