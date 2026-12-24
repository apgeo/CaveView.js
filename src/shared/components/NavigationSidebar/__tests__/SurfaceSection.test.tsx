import React, { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { SurfaceSection, type SurfaceSectionBindings } from '../SurfaceSection';
import type { ViewerOptions } from '@shared/types';
import { getTranslation } from '@shared/i18n';
import { isHosted } from '@shared/utils/hosted';

vi.mock('@shared/utils/hosted', () => ({ isHosted: vi.fn(() => false) }));

vi.mock('../TerrainExportPanel', () => ({ TerrainExportPanel: () => null }));
vi.mock('../Dmr5DownloadPanel', () => ({ Dmr5DownloadPanel: () => null }));

const baseOpts = {
  showSurfaceMesh: true, showSurfaceMeshWire: false, showSurfaceTexture: false, showSurfaceNetwork: false,
  showContours: false, showContourLabels: false, surfaceColor: '#888', colorTerrainWire: '#0f0',
  contourColor: '#fff', contourColor10: '#fff', surfaceOpacity: 1, terrainShading: 'slope',
  surfaceTextureSource: 'wms-orto', surfaceTextureUrl: null, surfaceTextureOpacity: 1, surfaceWmsResolution: 1024,
  surfaceTextureOffset: { x: 0, y: 0 }, caveCalibrationOffset: { x: 0, y: 0, z: 0 }, surfaceOffset: { x: 0, y: 0, z: 0 }, surfaceTextureCalibration: null,
} as unknown as ViewerOptions;

function Harness({ info = null, init = {}, embedded = false, chooseFiles = true }: { info?: unknown; init?: Record<string, unknown>; embedded?: boolean; chooseFiles?: boolean }) {
  const [opts, setOpts] = useState({ ...baseOpts, ...init } as ViewerOptions);
  const bindings = {
    // The switches are found by their keys, the texture panel by its English texts.
    t: (k: string) => k.startsWith('terrain.') ? k : getTranslation('en', k),
    fullControls: { surfaceImage: chooseFiles },
    cave: { hasSurface: true, surfaces: [{ isGeoTiff: false, bitmapUrl: embedded ? 'blob:x' : undefined }] },
    lang: 'en', opts, setOpts, toggleOpt: vi.fn(), contourLevels: { major: 10, minor: 2 },
    trackObjectUrl: (u: string) => u, clearSurfaceTextureUrl: vi.fn(), textureDownloadInfo: info,
    handleClearTileCache: vi.fn(), textureFileInputRef: { current: null }, calibFileInputRef: { current: null },
    handleCalibFile: vi.fn(), handleTextureFile: vi.fn(), shiftTexture: vi.fn(),
  } as unknown as SurfaceSectionBindings;
  return <SurfaceSection bindings={bindings} />;
}

describe('SurfaceSection', () => {
  afterEach(() => vi.mocked(isHosted).mockReturnValue(false));

  it('lists no online source, resolution or tile inspector in a hosted viewer', () => {
    vi.mocked(isHosted).mockReturnValue(true);
    render(<Harness embedded init={{ showSurfaceTexture: true, surfaceTextureSource: 'custom' }} />);
    expect(screen.getByText('Local image (JPG/PNG)')).toBeInTheDocument();
    expect(screen.queryByText('Online source')).toBeNull();
    expect(screen.queryByText('Resolution')).toBeNull();
    expect(screen.queryByRole('button', { name: /Tile inspector/ })).toBeNull();
  });

  it('opens no file chooser for a host that hands them out to no one', () => {
    const { container } = render(<Harness embedded chooseFiles={false} init={{ showSurfaceTexture: true, surfaceTextureSource: 'custom' }} />);
    expect(screen.queryByRole('button', { name: 'Choose image' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Choose TXT' })).toBeNull();
    expect(container.querySelector('input[type="file"]')).toBeNull();
    expect(screen.getByText('Texture offset')).toBeInTheDocument();
  });

  it('lets a LOX surface switch from the height network to shaded styles', () => {
    render(<Harness init={{ showSurfaceMesh: false, showSurfaceNetwork: true }} />);
    const appearance = screen.getByRole('combobox', { name: 'terrain.shading' });
    expect(appearance).toHaveValue('slope');
    expect(appearance.querySelectorAll('option')).toHaveLength(8);
    fireEvent.change(appearance, { target: { value: 'swiss' } });
    expect(appearance).toHaveValue('swiss');
    expect(screen.getByRole('switch', { name: 'terrain.network' })).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('switch', { name: 'terrain.shaded' })).toHaveAttribute('aria-checked', 'true');
  });

  it('shows no upload controls while texture is off and expands when switched on', () => {
    render(<Harness />);
    expect(screen.queryByText('Choose image')).toBeNull();
    expect(screen.queryByText('Choose TXT')).toBeNull();
    expect(screen.queryByText('Local image (JPG/PNG)')).toBeNull();

    fireEvent.click(screen.getByRole('switch', { name: 'terrain.texture' }));
    expect(screen.getByText('Online source')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Choose image' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Choose TXT' })).toBeInTheDocument();
    expect(screen.getByText('Local image (JPG/PNG)')).toBeInTheDocument();
    expect(screen.getByText('Calibration (.txt)')).toBeInTheDocument();
  });

  it('lists the online source first, with no nested cards, and keeps the inspector collapsed', () => {
    const { container } = render(<Harness />);
    fireEvent.click(screen.getByRole('switch', { name: 'terrain.texture' }));

    const rows = Array.from(container.querySelectorAll('.texture-panel > .texture-row')).map(r => r.textContent ?? '');
    expect(rows[0]).toContain('Online source');
    expect(container.querySelector('.texture-panel .cad-subcard')).toBeNull();

    const toggle = screen.getByRole('button', { name: /Tile inspector/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveTextContent('Idle');
    expect(toggle).toHaveTextContent('+');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(toggle).toHaveTextContent('−');
  });

  it('lets WMS return to embedded LOX texture or local image without a new upload', () => {
    const { unmount } = render(<Harness embedded init={{ showSurfaceTexture: true }} />);
    expect(screen.getByRole('button', { name: 'Use embedded' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Use embedded' }));
    expect(screen.queryByRole('button', { name: 'Use embedded' })).toBeNull();
    unmount();

    render(<Harness init={{ showSurfaceTexture: true, surfaceTextureUrl: 'blob:img' }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Use image' }));
    expect(screen.getByText('Loaded')).toBeInTheDocument();
  });

  it('does not mark TXT calibration active for WMS sources', () => {
    render(<Harness init={{ showSurfaceTexture: true, surfaceTextureCalibration: { source: 'x' } }} />);
    expect(screen.queryByText('Active')).toBeNull();
    expect(screen.getByText('Saved (unused)')).toBeInTheDocument();
  });

  it('restores shaded mesh when turning off surface texture', () => {
    render(<Harness embedded init={{ showSurfaceMesh: false, showSurfaceTexture: true }} />);
    const textureSwitch = screen.getByRole('switch', { name: 'terrain.texture' });
    const shadedSwitch = screen.getByRole('switch', { name: 'terrain.shaded' });
    expect(textureSwitch).toHaveAttribute('aria-checked', 'true');
    expect(shadedSwitch).toHaveAttribute('aria-checked', 'false');

    fireEvent.click(textureSwitch);
    expect(textureSwitch).toHaveAttribute('aria-checked', 'false');
    expect(shadedSwitch).toHaveAttribute('aria-checked', 'true');
  });
});
