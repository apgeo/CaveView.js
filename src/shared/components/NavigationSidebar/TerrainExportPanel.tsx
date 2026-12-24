import { useEffect, useRef, useState } from 'react';
import { Download, FileArchive, Image, Map } from 'lucide-react';
import type { CaveSurface, ViewerOptions } from '@shared/types';
import type { DownloadedSurfaceTexture, TerrainCrop, TerrainExportFormat, TerrainExportRequest, TerrainExportResult } from '@shared/utils/terrainExport';

interface Props {
  /** The interface's catalogue; the panel's texts are under `terrainExport.`. */
  t: (key: string) => string;
  surfaces: CaveSurface[];
  opts: ViewerOptions;
  downloadableTexture: DownloadedSurfaceTexture | null;
}

export function TerrainExportPanel({ t: translate, surfaces, opts, downloadableTexture }: Props) {
  const tr = (key: string) => translate(`terrainExport.${key}`);
  const [index, setIndex] = useState(0);
  const surface = surfaces[index] ?? surfaces[0];
  const fullCrop = (): TerrainCrop => ({ x: 0, y: 0, width: surface?.dtm.samples ?? 2, height: surface?.dtm.lines ?? 2 });
  const [crop, setCrop] = useState<TerrainCrop>(fullCrop);
  const [epsg, setEpsg] = useState(surface?.epsg?.toString() ?? '');
  const [image, setImage] = useState<'shade' | 'texture'>('shade');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [result, setResult] = useState<{ url: string; name: string }[]>([]);
  const worker = useRef<Worker | null>(null);
  const generation = useRef(0);
  useEffect(() => {
    generation.current++;
    worker.current?.terminate();
    worker.current = null;
    setBusy(false); setStatus(''); setResult([]);
    setCrop(fullCrop()); setEpsg(surface?.epsg?.toString() ?? '');
    return () => { generation.current++; worker.current?.terminate(); };
  }, [surface]);
  useEffect(() => () => { for (const file of result) URL.revokeObjectURL(file.url); }, [result]);

  if (!surface) return null;
  const valid = [crop.x, crop.y, crop.width, crop.height].every(Number.isInteger)
    && crop.x >= 0 && crop.y >= 0 && crop.width >= 2 && crop.height >= 2
    && crop.x + crop.width <= surface.dtm.samples && crop.y + crop.height <= surface.dtm.lines
    && crop.width * crop.height <= 4_000_000;
  const cachedTexture = downloadableTexture?.surface === surface
    && downloadableTexture.source === opts.surfaceTextureSource
    && downloadableTexture.resolution === opts.surfaceWmsResolution ? downloadableTexture : null;
  const textureUrl = opts.surfaceTextureSource === 'custom'
    ? opts.surfaceTextureUrl || surface.bitmapUrl
    : cachedTexture?.dataUrl;
  const needsTextureCrs = image === 'texture' && opts.surfaceTextureSource !== 'custom';
  const { xx, xy, yx, yy } = surface.dtm.calib;
  const adjusted = Math.abs(xy) > 1e-10 || Math.abs(yx) > 1e-10 || xx <= 0 || yy >= 0 || Math.abs(xx + yy) > 1e-10;
  const cancel = () => {
    generation.current++; worker.current?.terminate(); worker.current = null; setBusy(false); setStatus('');
  };
  const download = async (format: TerrainExportFormat) => {
    if (!valid || busy || ((format !== 'jpg' || needsTextureCrs) && !epsg)) return;
    setBusy(true); setStatus(''); setResult([]);
    const serial = ++generation.current;
    try {
      const request: TerrainExportRequest = {
        format, surface, crop, epsg: Number(epsg), offset: opts.surfaceOffset,
      };
      if (format !== 'tiff' && image === 'texture') {
        if (!textureUrl) throw new Error(tr('texture'));
        const response = await fetch(textureUrl);
        if (!response.ok) throw new Error(`Texture HTTP ${response.status}`);
        const blob = await response.blob();
        request.texture = {
          blob, offset: opts.surfaceTextureOffset,
          ...(opts.surfaceTextureSource !== 'custom' && cachedTexture
            ? { sjtskBbox: cachedTexture.bbox }
            : { calibration: opts.surfaceTextureCalibration, bitmapCalib: surface.bitmapCalib }),
        };
      }
      if (generation.current !== serial) return;
      const job = new Worker(new URL('../../workers/terrainExport.worker.ts', import.meta.url), { type: 'module' });
      worker.current = job;
      job.onmessage = (event: MessageEvent<TerrainExportResult>) => {
        if (generation.current !== serial) return;
        job.terminate(); worker.current = null; setBusy(false);
        if ('error' in event.data) { setStatus(`${tr('error')}: ${event.data.error}`); return; }
        const files = event.data.files.map(({ blob, name }) => ({ url: URL.createObjectURL(blob), name }));
        setResult(files);
        setStatus(`${tr('done')}: ${event.data.width} × ${event.data.height}`);
        if (files.length !== 1) return;
        const link = document.createElement('a');
        link.href = files[0].url; link.download = files[0].name;
        document.body.appendChild(link); link.click(); link.remove();
      };
      job.onerror = event => {
        if (generation.current !== serial) return;
        job.terminate(); worker.current = null; setBusy(false); setStatus(`${tr('error')}: ${event.message}`);
      };
      job.postMessage(request);
    } catch (error) {
      if (generation.current !== serial) return;
      worker.current?.terminate(); worker.current = null;
      setBusy(false); setStatus(`${tr('error')}: ${error instanceof Error ? error.message : String(error)}`);
    }
  };
  return <details className="terrain-export">
    <summary className="cad-card-title">{tr('title')}</summary>
    <fieldset disabled={busy} aria-busy={busy} aria-label={tr('title')}>
    <label>{tr('surface')}
      <select value={index} onChange={e => setIndex(Number(e.target.value))}>
        {surfaces.map((s, i) => <option key={i} value={i}>{i + 1}: {s.dtm.samples} × {s.dtm.lines}</option>)}
      </select>
    </label>
    <p>{tr('hint')}</p>
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
      {(['x', 'y', 'width', 'height'] as const).map(key => <label key={key}>{tr(key)}
        <input type="number" step={1} min={key === 'x' || key === 'y' ? 0 : 2}
          max={key === 'x' || key === 'width' ? surface.dtm.samples : surface.dtm.lines}
          value={Number.isNaN(crop[key]) ? '' : crop[key]} style={{ width: '100%' }}
          onChange={e => setCrop(p => ({ ...p, [key]: e.target.valueAsNumber }))} />
      </label>)}
    </div>
    <button type="button" className="btn-mini" onClick={() => setCrop(fullCrop())}>{tr('reset')}</button>
    <label>{tr('crs')}
      <select value={epsg} onChange={e => setEpsg(e.target.value)}>
        <option value="">{tr('unknown')}</option>
        {[...new Set([5514, 3046, 25833, 25834, 32633, 32634, ...(surface.epsg ? [surface.epsg] : [])])]
          .map(code => <option key={code} value={code}>EPSG:{code}{code === 5514 ? ' (S-JTSK / ijtsk)' : ''}</option>)}
      </select>
    </label>
    <label>{tr('image')}
      <select value={image} onChange={e => setImage(e.target.value as 'shade' | 'texture')}>
        <option value="shade">{tr('shade')}</option>
        <option value="texture" disabled={!textureUrl}>{tr('texture')}</option>
      </select>
    </label>
    <p>{tr('choose')} {surface.heightSystem || '?'}</p>
    {adjusted && <p role="note">{tr('rotated')}</p>}
    {!valid && <p role="alert">{tr('invalidCrop')}</p>}
    {!epsg && <p role="note">{tr('missingCrs')}</p>}
    {image === 'texture' && !textureUrl && <p role="alert">{tr('missingTexture')}</p>}
    {(['tiff', 'jpg', 'therion', 'therion-pair'] as const).map(format => {
      const Icon = format === 'tiff' ? Map : format === 'therion' ? FileArchive : Image;
      return <button key={format} type="button" className={`btn-back terrain-export-action terrain-export-${format === 'therion-pair' ? 'therion' : format}`}
        disabled={!valid || ((format !== 'jpg' || needsTextureCrs) && !epsg) || (format !== 'tiff' && image === 'texture' && !textureUrl)}
        onClick={() => void download(format)}><Icon size={17} aria-hidden="true" /><span>{tr(format === 'therion-pair' ? 'therionPair' : format)}</span></button>;
    })}
    <p role="status" aria-live="polite">{busy ? tr('busy') : status}</p>
    </fieldset>
    {result.length > 0 && <div className="terrain-export-result">
      {result.map(file => <a key={file.name} className="btn-back terrain-export-action terrain-export-ready" href={file.url} download={file.name}>
        <Download size={17} aria-hidden="true" /><span>{tr('save')}: {file.name}</span>
      </a>)}
      {result.length === 1 && <p>{tr('saveHint')}</p>}
    </div>}
    {busy && <button type="button" className="btn-back" onClick={cancel}>{tr('cancel')}</button>}
  </details>;
}
