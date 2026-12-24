import { describe, expect, it, vi, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TerrainExportPanel } from '../TerrainExportPanel';
import type { CaveSurface, ViewerOptions } from '@shared/types';
import { getTranslation } from '@shared/i18n';

const source: CaveSurface = {
  dtm: { data: new Float64Array(12), samples: 4, lines: 3, calib: { xOrigin: -300000, yOrigin: -1200000, xx: 1, xy: 0, yx: 0, yy: -1 } },
  bitmapUrl: null, centerOffset: { x: 0, y: 0, z: 0 },
};
const opts = { surfaceOffset: { x: 0, y: 0, z: 0 }, surfaceTextureSource: 'custom', surfaceTextureOffset: { x: 0, y: 0 } } as ViewerOptions;

afterEach(() => vi.unstubAllGlobals());

describe('TerrainExportPanel', () => {
  it('requires explicit CRS for GeoTIFF/Therion and validates the crop', () => {
    render(<TerrainExportPanel surfaces={[source]} t={(key: string) => getTranslation('sk', key)} opts={opts} downloadableTexture={null} />);
    fireEvent.click(screen.getByText('Export povrchu'));
    expect(screen.getByRole('button', { name: 'Orezaný GeoTIFF' })).toBeDisabled();
    expect(screen.getByText(/GeoTIFF a exporty Therionu sú vypnuté:/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Therion: samostatné JPG + TXT' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Orezaný JPG' })).toBeEnabled();
    fireEvent.change(screen.getByLabelText('Potvrdený súradnicový systém'), { target: { value: '5514' } });
    expect(screen.getByRole('button', { name: 'Therion: TH + TXT + JPG (ZIP)' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Therion: samostatné JPG + TXT' })).toBeEnabled();
    fireEvent.change(screen.getByLabelText('Počet stĺpcov'), { target: { value: '1' } });
    expect(screen.getByRole('button', { name: 'Orezaný JPG' })).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent('zvoľte platný výrez');
  });

  it('cleans up a worker when its request cannot be cloned and reports the error', async () => {
    const terminate = vi.fn();
    vi.stubGlobal('Worker', class {
      terminate = terminate;
      postMessage() { throw new DOMException('Cannot clone terrain', 'DataCloneError'); }
    });
    render(<TerrainExportPanel surfaces={[{ ...source, epsg: 5514 }]} t={(key: string) => getTranslation('en', key)} opts={opts} downloadableTexture={null} />);
    fireEvent.click(screen.getByText('Export surface'));
    fireEvent.click(screen.getByRole('button', { name: 'Cropped GeoTIFF' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Cannot clone terrain'));
    expect(terminate).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: 'Cropped GeoTIFF' })).toBeEnabled();
  });

  it('sends the crop to a worker and permits cancellation while controls are disabled', async () => {
    const postMessage = vi.fn(), terminate = vi.fn();
    vi.stubGlobal('Worker', class { postMessage = postMessage; terminate = terminate; });
    render(<TerrainExportPanel surfaces={[{ ...source, epsg: 5514 }]} t={(key: string) => getTranslation('en', key)} opts={opts} downloadableTexture={null} />);
    fireEvent.click(screen.getByText('Export surface'));
    fireEvent.click(screen.getByRole('button', { name: 'Cropped GeoTIFF' }));
    await waitFor(() => expect(postMessage).toHaveBeenCalledOnce());
    expect(postMessage.mock.calls[0][0]).toMatchObject({ format: 'tiff', epsg: 5514, crop: { x: 0, y: 0, width: 4, height: 3 } });
    expect(screen.getByRole('button', { name: 'Cropped GeoTIFF' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel export' }));
    expect(terminate).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: 'Cropped GeoTIFF' })).toBeEnabled();
  });

  it('does not offer a cached texture from another surface or map source', () => {
    const downloaded = { dataUrl: 'blob:map', bbox: '-4,-4,-1,-1', surface: source, source: 'wms-orto', resolution: 1024 };
    const options = { ...opts, surfaceTextureSource: 'wms-orto', surfaceWmsResolution: 1024 } as ViewerOptions;
    const { rerender } = render(<TerrainExportPanel surfaces={[source]} t={(key: string) => getTranslation('en', key)} opts={options} downloadableTexture={downloaded} />);
    fireEvent.click(screen.getByText('Export surface'));
    expect(screen.getByRole('option', { name: 'Current texture' })).toBeEnabled();
    rerender(<TerrainExportPanel surfaces={[{ ...source }]} t={(key: string) => getTranslation('en', key)} opts={options} downloadableTexture={downloaded} />);
    expect(screen.getByRole('option', { name: 'Current texture' })).toBeDisabled();
    rerender(<TerrainExportPanel surfaces={[source]} t={(key: string) => getTranslation('en', key)} opts={{ ...options, surfaceTextureSource: 'wms-shadow' }} downloadableTexture={downloaded} />);
    expect(screen.getByRole('option', { name: 'Current texture' })).toBeDisabled();
  });
});
