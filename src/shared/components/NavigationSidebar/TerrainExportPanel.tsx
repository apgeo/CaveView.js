import { useEffect, useRef, useState } from 'react';
import { Download, FileArchive, Image, Map } from 'lucide-react';
import type { Language } from '@shared/i18n';
import type { CaveSurface, ViewerOptions } from '@shared/types';
import type { DownloadedSurfaceTexture, TerrainCrop, TerrainExportFormat, TerrainExportRequest, TerrainExportResult } from '@shared/utils/terrainExport';

const text = {
  sk: {
    title: 'Export povrchu', surface: 'Povrch', crs: 'Potvrdený súradnicový systém',
    unknown: 'Vyberte CRS; súradnice sa neprepočítajú', x: 'Prvý stĺpec (od 0)', y: 'Prvý riadok (od 0)',
    width: 'Počet stĺpcov', height: 'Počet riadkov', reset: 'Celý povrch',
    image: 'Obrázok', shade: 'Tieňovaný reliéf', texture: 'Aktuálna textúra',
    tiff: 'Orezaný GeoTIFF', jpg: 'Orezaný JPG', therion: 'Therion: TH + TXT + JPG (ZIP)',
    'therion-pair': 'Therion: samostatné JPG + TXT',
    busy: 'Exportujem…', done: 'Súbor pripravený', cancel: 'Zrušiť export', save: 'Stiahnuť pripravený súbor',
    missingCrs: 'GeoTIFF a exporty Therionu sú vypnuté: vyberte súradnicový systém vyššie. Pri LOX sa CRS nedá spoľahlivo určiť automaticky.',
    invalidCrop: 'Export je vypnutý: zvoľte platný výrez v mriežke, aspoň 2 × 2 a najviac 4 milióny vzoriek.',
    missingTexture: 'Obrazový export je vypnutý: textúra nie je dostupná. Vyberte tieňovaný reliéf alebo počkajte na načítanie textúry.',
    saveHint: 'Ak sa sťahovanie nespustilo automaticky, použite tento odkaz.',
    hint: 'Výrez je nezávislý od 3D rezu. Čísla určujú vzorky načítanej mriežky. Posun povrchu sa započíta; posun jaskyne nie.',
    rotated: 'Upravená mriežka: export sa prevzorkuje do vnútorného severného obdĺžnika. JPG/Therion používajú štvorcové pixely; okraje sa môžu orezať.',
    error: 'Export zlyhal', choose: 'Potvrďte CRS povrchu. Neznámy výškový systém skontrolujte pred použitím.',
  },
  en: {
    title: 'Export surface', surface: 'Surface', crs: 'Confirmed coordinate system',
    unknown: 'Select CRS; coordinates are not reprojected', x: 'First column (from 0)', y: 'First row (from 0)',
    width: 'Column count', height: 'Row count', reset: 'Whole surface',
    image: 'Image', shade: 'Hillshade', texture: 'Current texture',
    tiff: 'Cropped GeoTIFF', jpg: 'Cropped JPG', therion: 'Therion: TH + TXT + JPG (ZIP)',
    'therion-pair': 'Therion: separate JPG + TXT',
    busy: 'Exporting…', done: 'File ready', cancel: 'Cancel export', save: 'Download prepared file',
    missingCrs: 'GeoTIFF and Therion exports are disabled: select the coordinate system above. LOX does not reliably identify its CRS.',
    invalidCrop: 'Export disabled: select a valid crop inside the grid, at least 2 × 2 and at most 4 million samples.',
    missingTexture: 'Image export disabled: texture unavailable. Select hillshade or wait for the texture to load.',
    saveHint: 'If the download did not start automatically, use this link.',
    hint: 'Crop is independent of 3D clipping. Numbers select samples of the loaded grid. Surface offset is included; cave offset is not.',
    rotated: 'Adjusted grid: export resamples an inscribed north-up rectangle. JPG/Therion use square pixels; edges may be trimmed.',
    error: 'Export failed', choose: 'Confirm the surface CRS. Check an unknown height datum before use.',
  },
  fr: {
    title: 'Exporter le terrain', surface: 'Terrain', crs: 'Système de coordonnées confirmé',
    unknown: 'Choisir le SCR ; aucune reprojection', x: 'Première colonne (depuis 0)', y: 'Première ligne (depuis 0)',
    width: 'Nombre de colonnes', height: 'Nombre de lignes', reset: 'Terrain entier',
    image: 'Image', shade: 'Relief ombré', texture: 'Texture actuelle',
    tiff: 'GeoTIFF recadré', jpg: 'JPG recadré', therion: 'Therion : TH + TXT + JPG (ZIP)',
    'therion-pair': 'Therion : JPG + TXT séparés',
    busy: 'Exportation…', done: 'Fichier prêt', cancel: "Annuler l'exportation", save: 'Télécharger le fichier préparé',
    missingCrs: 'GeoTIFF et ZIP Therion désactivés : choisissez le SCR ci-dessus. LOX ne fournit pas de SCR fiable.',
    invalidCrop: 'Exportation désactivée : choisissez un recadrage valide de 2 × 2 à 4 millions de points.',
    missingTexture: 'Texture indisponible : choisissez le relief ombré ou attendez le chargement.',
    saveHint: 'Si le téléchargement ne démarre pas automatiquement, utilisez ce lien.',
    hint: 'Recadrage indépendant des coupes 3D, par échantillons de la grille chargée. Décalage du terrain inclus, celui de la grotte exclu.',
    rotated: 'Grille ajustée : rectangle intérieur orienté au nord. JPG/Therion utilisent des pixels carrés ; les bords peuvent être recadrés.',
    error: "Échec de l'exportation", choose: 'Confirmer le SCR du terrain et vérifier le référentiel vertical inconnu.',
  },
  de: {
    title: 'Gelände exportieren', surface: 'Gelände', crs: 'Bestätigtes Koordinatensystem',
    unknown: 'CRS wählen; keine Umprojektion', x: 'Erste Spalte (ab 0)', y: 'Erste Zeile (ab 0)',
    width: 'Spaltenanzahl', height: 'Zeilenanzahl', reset: 'Gesamtes Gelände',
    image: 'Bild', shade: 'Schummerung', texture: 'Aktuelle Textur',
    tiff: 'Zugeschnittenes GeoTIFF', jpg: 'Zugeschnittenes JPG', therion: 'Therion: TH + TXT + JPG (ZIP)',
    'therion-pair': 'Therion: JPG + TXT einzeln',
    busy: 'Export läuft…', done: 'Datei bereit', cancel: 'Export abbrechen', save: 'Vorbereitete Datei herunterladen',
    missingCrs: 'GeoTIFF und Therion ZIP deaktiviert: Koordinatensystem oben wählen. LOX liefert kein zuverlässiges CRS.',
    invalidCrop: 'Export deaktiviert: gültigen Zuschnitt mit mindestens 2 × 2 und höchstens 4 Millionen Punkten wählen.',
    missingTexture: 'Textur nicht verfügbar: Schummerung wählen oder auf das Laden warten.',
    saveHint: 'Falls der Download nicht automatisch startet, diesen Link verwenden.',
    hint: 'Zuschnitt unabhängig vom 3D-Schnitt, anhand des geladenen Rasters. Geländeversatz enthalten, Höhlenversatz nicht.',
    rotated: 'Angepasstes Raster: inneres nordorientiertes Rechteck. JPG/Therion verwenden quadratische Pixel; Ränder können beschnitten werden.',
    error: 'Export fehlgeschlagen', choose: 'Gelände-CRS bestätigen und unbekannten Höhenbezug vor Nutzung prüfen.',
  },
};

interface Props {
  surfaces: CaveSurface[];
  opts: ViewerOptions;
  lang: Language;
  downloadableTexture: DownloadedSurfaceTexture | null;
}

export function TerrainExportPanel({ surfaces, opts, lang, downloadableTexture }: Props) {
  const t = text[lang];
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
        if (!textureUrl) throw new Error(t.texture);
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
        if ('error' in event.data) { setStatus(`${t.error}: ${event.data.error}`); return; }
        const files = event.data.files.map(({ blob, name }) => ({ url: URL.createObjectURL(blob), name }));
        setResult(files);
        setStatus(`${t.done}: ${event.data.width} × ${event.data.height}`);
        if (files.length !== 1) return;
        const link = document.createElement('a');
        link.href = files[0].url; link.download = files[0].name;
        document.body.appendChild(link); link.click(); link.remove();
      };
      job.onerror = event => {
        if (generation.current !== serial) return;
        job.terminate(); worker.current = null; setBusy(false); setStatus(`${t.error}: ${event.message}`);
      };
      job.postMessage(request);
    } catch (error) {
      if (generation.current !== serial) return;
      worker.current?.terminate(); worker.current = null;
      setBusy(false); setStatus(`${t.error}: ${error instanceof Error ? error.message : String(error)}`);
    }
  };
  return <details className="terrain-export">
    <summary className="cad-card-title">{t.title}</summary>
    <fieldset disabled={busy} aria-busy={busy} aria-label={t.title}>
    <label>{t.surface}
      <select value={index} onChange={e => setIndex(Number(e.target.value))}>
        {surfaces.map((s, i) => <option key={i} value={i}>{i + 1}: {s.dtm.samples} × {s.dtm.lines}</option>)}
      </select>
    </label>
    <p>{t.hint}</p>
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
      {(['x', 'y', 'width', 'height'] as const).map(key => <label key={key}>{t[key]}
        <input type="number" step={1} min={key === 'x' || key === 'y' ? 0 : 2}
          max={key === 'x' || key === 'width' ? surface.dtm.samples : surface.dtm.lines}
          value={Number.isNaN(crop[key]) ? '' : crop[key]} style={{ width: '100%' }}
          onChange={e => setCrop(p => ({ ...p, [key]: e.target.valueAsNumber }))} />
      </label>)}
    </div>
    <button type="button" className="btn-mini" onClick={() => setCrop(fullCrop())}>{t.reset}</button>
    <label>{t.crs}
      <select value={epsg} onChange={e => setEpsg(e.target.value)}>
        <option value="">{t.unknown}</option>
        {[...new Set([5514, 3046, 25833, 25834, 32633, 32634, ...(surface.epsg ? [surface.epsg] : [])])]
          .map(code => <option key={code} value={code}>EPSG:{code}{code === 5514 ? ' (S-JTSK / ijtsk)' : ''}</option>)}
      </select>
    </label>
    <label>{t.image}
      <select value={image} onChange={e => setImage(e.target.value as 'shade' | 'texture')}>
        <option value="shade">{t.shade}</option>
        <option value="texture" disabled={!textureUrl}>{t.texture}</option>
      </select>
    </label>
    <p>{t.choose} {surface.heightSystem || '?'}</p>
    {adjusted && <p role="note">{t.rotated}</p>}
    {!valid && <p role="alert">{t.invalidCrop}</p>}
    {!epsg && <p role="note">{t.missingCrs}</p>}
    {image === 'texture' && !textureUrl && <p role="alert">{t.missingTexture}</p>}
    {(['tiff', 'jpg', 'therion', 'therion-pair'] as const).map(format => {
      const Icon = format === 'tiff' ? Map : format === 'therion' ? FileArchive : Image;
      return <button key={format} type="button" className={`btn-back terrain-export-action terrain-export-${format === 'therion-pair' ? 'therion' : format}`}
        disabled={!valid || ((format !== 'jpg' || needsTextureCrs) && !epsg) || (format !== 'tiff' && image === 'texture' && !textureUrl)}
        onClick={() => void download(format)}><Icon size={17} aria-hidden="true" /><span>{t[format]}</span></button>;
    })}
    <p role="status" aria-live="polite">{busy ? t.busy : status}</p>
    </fieldset>
    {result.length > 0 && <div className="terrain-export-result">
      {result.map(file => <a key={file.name} className="btn-back terrain-export-action terrain-export-ready" href={file.url} download={file.name}>
        <Download size={17} aria-hidden="true" /><span>{t.save}: {file.name}</span>
      </a>)}
      {result.length === 1 && <p>{t.saveHint}</p>}
    </div>}
    {busy && <button type="button" className="btn-back" onClick={cancel}>{t.cancel}</button>}
  </details>;
}
