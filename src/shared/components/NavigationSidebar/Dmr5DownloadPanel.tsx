import React, { useState, useEffect } from 'react';
import type { ParsedCave } from '@shared/types';
import { fmt, getTranslation, type Language } from '@shared/i18n';
import { guessCaveCoordinates } from '@shared/utils/dmrDownloader';
import { detectCaveCoordinateSystem } from '@shared/utils/caveCoordinateSystem';

interface Dmr5DownloadPanelProps {
  cave?: ParsedCave | null;
  lang: Language;
  onDownload: (lat: number, lon: number, extentMeters: number, heightSystem?: 'bpv' | 'etrs89') => Promise<void>;
  isDownloading: boolean;
  lastDownloadedDmr: {
    tifBuffer: ArrayBuffer;
    tfwText: string;
    filename: string;
    minZ: number;
    maxZ: number;
    width: number;
    height: number;
    heightSystem?: 'bpv' | 'etrs89';
    quasigeoidUndulation?: number;
  } | null;
  onSaveFiles: () => void;
}

export function Dmr5DownloadPanel({
  cave,
  lang,
  onDownload,
  isDownloading,
  lastDownloadedDmr,
  onSaveFiles,
}: Dmr5DownloadPanelProps) {
  const t = (key: string) => getTranslation(lang, key);

  // Inicializácia zo známych GPS súradníc jaskyne
  const initialGps = guessCaveCoordinates(cave);
  const crsInfo = detectCaveCoordinateSystem(cave, lang);
  const [latStr, setLatStr] = useState<string>(initialGps ? initialGps.lat.toFixed(6) : '48.665276');
  const [lonStr, setLonStr] = useState<string>(initialGps ? initialGps.lon.toFixed(6) : '20.817054');
  const [extent, setExtent] = useState<number>(500);
  const [heightSystem, setHeightSystem] = useState<'bpv' | 'etrs89'>('bpv');

  // Aktualizácia pri zmene jaskyne
  useEffect(() => {
    const coords = guessCaveCoordinates(cave);
    if (coords) {
      setLatStr(coords.lat.toFixed(6));
      setLonStr(coords.lon.toFixed(6));
    }
  }, [cave]);

  const lat = parseFloat(latStr);
  const lon = parseFloat(lonStr);
  const isValidCoords = Number.isFinite(lat) && Number.isFinite(lon) && lat >= 47.0 && lat <= 50.0 && lon >= 16.0 && lon <= 23.0;

  const handleDownloadClick = async () => {
    if (!isValidCoords || isDownloading) return;
    await onDownload(lat, lon, extent, heightSystem);
  };

  const getSourceLabel = () => {
    if (!initialGps) return t('dmr5.manualGps');
    if (initialGps.source === 'entrance_gps') {
      return fmt(t('dmr5.entrance'), initialGps.stationName || 'GPS');
    }
    if (initialGps.source === 'station_gps') {
      return fmt(t('dmr5.station'), initialGps.stationName || 'GPS');
    }
    return t('dmr5.model');
  };

  return (
    <div className="cad-subcard" style={{ padding: '8px 10px', marginTop: '6px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span className="material-symbols-outlined" style={{ fontSize: '15px', color: '#f59e0b' }} aria-hidden="true">
            cloud_download
          </span>
          <span style={{ fontSize: '11px', fontWeight: 700, color: '#f59e0b' }}>
            {t('dmr5.title')}
          </span>
        </div>
        <span style={{ fontSize: '8.5px', color: 'var(--cv-text-muted)', fontFamily: 'var(--cv-font-mono)' }}>
          WCS 2.0.1 · 1 m
        </span>
      </div>

      <p style={{ fontSize: '9px', color: 'var(--cv-text-muted)', margin: '0 0 8px 0', lineHeight: 1.35 }}>
        {t('dmr5.desc')}
      </p>

      {/* Detekcia súradnicového systému jaskyne */}
      {cave && (
        <div style={{
          padding: '4px 6px',
          borderRadius: '4px',
          background: 'rgba(255, 255, 255, 0.04)',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          marginBottom: '6px',
          display: 'flex',
          flexDirection: 'column',
          gap: '2px',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '9px' }}>
            <span style={{ color: 'var(--cv-text-muted)' }}>{t('dmr5.caveCrs')}</span>
            <span style={{ color: crsInfo.georeferenced ? '#10b981' : '#f59e0b', fontWeight: 600 }}>
              {crsInfo.label}
            </span>
          </div>
          {crsInfo.entranceStation && (
            <div style={{ fontSize: '8.5px', color: 'var(--cv-text-muted)' }}>
              {t('dmr5.entranceLabel')} <strong style={{ color: 'var(--cv-text)' }}>{crsInfo.entranceStation.name}</strong>
              {crsInfo.entranceStation.altitude ? fmt(t('dmr5Extra.entranceAltitude'), crsInfo.entranceStation.altitude.toFixed(1)) : ''}
            </div>
          )}
        </div>
      )}

      {/* Zdroj súradníc */}
      <div style={{ fontSize: '9px', color: 'var(--cv-primary)', marginBottom: '6px', fontWeight: 600 }}>
        {getSourceLabel()}
      </div>

      {/* Vstupy Lat / Lon */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px', marginBottom: '8px' }}>
        <div>
          <label style={{ fontSize: '9px', color: 'var(--cv-text-muted)', display: 'block', marginBottom: '2px' }}>
            Lat (°N)
          </label>
          <input
            type="number"
            step="0.000001"
            value={latStr}
            onChange={(e) => setLatStr(e.target.value)}
            disabled={isDownloading}
            style={{
              width: '100%',
              fontSize: '10px',
              fontFamily: 'var(--cv-font-mono)',
              padding: '3px 6px',
              background: 'rgba(0,0,0,0.25)',
              border: `1px solid ${isValidCoords ? 'var(--cv-border)' : '#f87171'}`,
              borderRadius: '4px',
              color: 'var(--cv-text)',
            }}
          />
        </div>
        <div>
          <label style={{ fontSize: '9px', color: 'var(--cv-text-muted)', display: 'block', marginBottom: '2px' }}>
            Lon (°E)
          </label>
          <input
            type="number"
            step="0.000001"
            value={lonStr}
            onChange={(e) => setLonStr(e.target.value)}
            disabled={isDownloading}
            style={{
              width: '100%',
              fontSize: '10px',
              fontFamily: 'var(--cv-font-mono)',
              padding: '3px 6px',
              background: 'rgba(0,0,0,0.25)',
              border: `1px solid ${isValidCoords ? 'var(--cv-border)' : '#f87171'}`,
              borderRadius: '4px',
              color: 'var(--cv-text)',
            }}
          />
        </div>
      </div>

      {/* Výber rozsahu (Extent) */}
      <div style={{ marginBottom: '8px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '3px' }}>
          <span style={{ fontSize: '9px', color: 'var(--cv-text-muted)' }}>
            {t('dmr5.extent')}
          </span>
          <span style={{ fontSize: '9px', fontFamily: 'var(--cv-font-mono)', color: 'var(--cv-primary)', fontWeight: 600 }}>
            {extent >= 1000 ? `${(extent / 1000).toFixed(extent % 1000 === 0 ? 0 : 1)} km` : `${extent} m`} ({extent} × {extent} m · {((extent * extent) / 10000).toFixed(0)} ha)
          </span>
        </div>

        {/* Rýchle predvoľby vrátane vlastnej */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '4px', marginBottom: '6px' }}>
          {[500, 1000, 2000].map((ext) => (
            <button
              key={ext}
              type="button"
              className={`btn-mini ${extent === ext ? 'active' : ''}`}
              style={{
                fontSize: '9px',
                padding: '3px 0',
                background: extent === ext ? 'rgba(245, 158, 11, 0.2)' : undefined,
                borderColor: extent === ext ? '#f59e0b' : undefined,
                color: extent === ext ? '#f59e0b' : undefined,
                fontWeight: extent === ext ? 700 : undefined,
              }}
              onClick={() => setExtent(ext)}
              disabled={isDownloading}
            >
              {ext >= 1000 ? `${ext / 1000} km` : `${ext} m`}
            </button>
          ))}
          <button
            type="button"
            className={`btn-mini ${![500, 1000, 2000].includes(extent) ? 'active' : ''}`}
            style={{
              fontSize: '9px',
              padding: '3px 0',
              background: ![500, 1000, 2000].includes(extent) ? 'rgba(245, 158, 11, 0.2)' : undefined,
              borderColor: ![500, 1000, 2000].includes(extent) ? '#f59e0b' : undefined,
              color: ![500, 1000, 2000].includes(extent) ? '#f59e0b' : undefined,
              fontWeight: ![500, 1000, 2000].includes(extent) ? 700 : undefined,
            }}
            onClick={() => {
              if ([500, 1000, 2000].includes(extent)) {
                setExtent(1500);
              }
            }}
            disabled={isDownloading}
          >
            {t('dmr5.custom')}
          </button>
        </div>

        {/* Jemné krokovanie a posuvník po 500 m */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '5px', marginBottom: '4px' }}>
          <button
            type="button"
            className="btn-mini"
            onClick={() => setExtent((prev) => Math.max(500, (Math.round(prev / 500) - 1) * 500))}
            disabled={isDownloading || extent <= 500}
            style={{ padding: '2px 5px', fontSize: '9px', fontFamily: 'var(--cv-font-mono)', minWidth: '46px' }}
            title={t('dmr5.decrease')}
          >
            -500 m
          </button>

          <input
            type="range"
            min="500"
            max="5000"
            step="500"
            value={Math.min(extent, 5000)}
            onChange={(e) => setExtent(parseInt(e.target.value, 10))}
            disabled={isDownloading}
            className="cad-slider"
            style={{ flex: 1, margin: 0 }}
            title={fmt(t('dmr5.extentValue'), extent)}
          />

          <button
            type="button"
            className="btn-mini"
            onClick={() => setExtent((prev) => Math.min(10000, (Math.round(prev / 500) + 1) * 500))}
            disabled={isDownloading || extent >= 10000}
            style={{ padding: '2px 5px', fontSize: '9px', fontFamily: 'var(--cv-font-mono)', minWidth: '46px' }}
            title={t('dmr5.increase')}
          >
            +500 m
          </button>
        </div>

        {/* Priame zadanie vlastnej hodnoty */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '8.5px', color: 'var(--cv-text-muted)' }}>
          <span>{t('dmr5.customSize')}</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
            <input
              type="number"
              min="500"
              max="10000"
              step="500"
              value={extent}
              onChange={(e) => {
                const val = parseInt(e.target.value, 10);
                if (Number.isFinite(val)) {
                  setExtent(Math.max(500, Math.min(10000, val)));
                }
              }}
              disabled={isDownloading}
              style={{
                width: '54px',
                fontSize: '9.5px',
                fontFamily: 'var(--cv-font-mono)',
                padding: '1px 4px',
                textAlign: 'right',
                background: 'rgba(0,0,0,0.25)',
                border: '1px solid var(--cv-border)',
                borderRadius: '3px',
                color: 'var(--cv-primary)',
                fontWeight: 600,
              }}
            />
            <span>m</span>
          </div>
        </div>
      </div>

      {/* Výber výškového systému */}
      <div style={{ marginBottom: '8px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '3px' }}>
          <span style={{ fontSize: '9px', color: 'var(--cv-text-muted)' }}>
            {t('dmr5.datum')}
          </span>
          <span style={{ fontSize: '8.5px', color: heightSystem === 'bpv' ? '#10b981' : '#f59e0b', fontWeight: 600 }}>
            {heightSystem === 'bpv'
              ? (t('dmr5.bpvGeoid'))
              : (t('dmr5.etrsEllipsoid'))}
          </span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px' }}>
          <button
            type="button"
            className={`btn-mini ${heightSystem === 'bpv' ? 'active' : ''}`}
            onClick={() => setHeightSystem('bpv')}
            disabled={isDownloading}
            style={{
              fontSize: '9px',
              padding: '3px 0',
              background: heightSystem === 'bpv' ? 'rgba(16, 185, 129, 0.2)' : undefined,
              borderColor: heightSystem === 'bpv' ? '#10b981' : undefined,
              color: heightSystem === 'bpv' ? '#10b981' : undefined,
              fontWeight: heightSystem === 'bpv' ? 700 : undefined,
            }}
            title={t('dmr5.bpvTitle')}
          >
            {t('dmr5.bpv')}
          </button>
          <button
            type="button"
            className={`btn-mini ${heightSystem === 'etrs89' ? 'active' : ''}`}
            onClick={() => setHeightSystem('etrs89')}
            disabled={isDownloading}
            style={{
              fontSize: '9px',
              padding: '3px 0',
              background: heightSystem === 'etrs89' ? 'rgba(245, 158, 11, 0.2)' : undefined,
              borderColor: heightSystem === 'etrs89' ? '#f59e0b' : undefined,
              color: heightSystem === 'etrs89' ? '#f59e0b' : undefined,
              fontWeight: heightSystem === 'etrs89' ? 700 : undefined,
            }}
            title={t('dmr5.etrsTitle')}
          >
            {t('dmr5.etrs')}
          </button>
        </div>
        <div style={{ fontSize: '8px', color: 'var(--cv-text-muted)', marginTop: '2px', lineHeight: 1.25 }}>
          {heightSystem === 'bpv'
            ? (t('dmr5.bpvNote'))
            : (t('dmr5.etrsNote'))}
        </div>
      </div>

      {/* Akčné tlačidlo Stiahnuť */}
      <button
        type="button"
        className="btn-mini"
        onClick={handleDownloadClick}
        disabled={!isValidCoords || isDownloading}
        style={{
          width: '100%',
          padding: '6px 8px',
          fontWeight: 600,
          background: isDownloading ? 'rgba(245, 158, 11, 0.1)' : 'rgba(245, 158, 11, 0.15)',
          borderColor: '#f59e0b',
          color: '#f59e0b',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '6px',
          cursor: isDownloading || !isValidCoords ? 'not-allowed' : 'pointer',
        }}
      >
        <span className="material-symbols-outlined" style={{ fontSize: '14px' }}>
          {isDownloading ? 'hourglass_top' : 'download'}
        </span>
        <span>
          {isDownloading
            ? (t('dmr5.downloading'))
            : (t('dmr5.download'))}
        </span>
      </button>

      {/* Štatistika a export naposledy stiahnutého modelu */}
      {lastDownloadedDmr && (
        <div style={{ marginTop: '8px', paddingTop: '6px', borderTop: '1px dashed rgba(245, 158, 11, 0.25)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '9px', marginBottom: '2px' }}>
            <span style={{ color: 'var(--cv-text-muted)' }}>{t('dmr5.system')}</span>
            <span style={{ fontFamily: 'var(--cv-font-mono)', color: lastDownloadedDmr.heightSystem === 'etrs89' ? '#f59e0b' : '#10b981', fontWeight: 600 }}>
              {lastDownloadedDmr.heightSystem === 'etrs89'
                ? 'ETRS89 (elipsoid)'
                : fmt(t('dmr5Extra.systemBpv'), (lastDownloadedDmr.quasigeoidUndulation || 41.6).toFixed(1))}
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '9px', marginBottom: '4px' }}>
            <span style={{ color: 'var(--cv-text-muted)' }}>{t('dmr5.range')}</span>
            <span style={{ fontFamily: 'var(--cv-font-mono)', color: '#38bdf8', fontWeight: 600 }}>
              {lastDownloadedDmr.minZ.toFixed(1)} – {lastDownloadedDmr.maxZ.toFixed(1)} m
            </span>
          </div>
          <button
            type="button"
            className="btn-mini"
            onClick={onSaveFiles}
            style={{
              width: '100%',
              fontSize: '9px',
              padding: '4px',
              color: '#10b981',
              borderColor: 'rgba(16, 185, 129, 0.4)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '4px',
            }}
            title={t('dmr5.saveTitle')}
          >
            <span className="material-symbols-outlined" style={{ fontSize: '13px' }}>save_alt</span>
            <span>{t('dmr5.save')}</span>
          </button>
        </div>
      )}
    </div>
  );
}
