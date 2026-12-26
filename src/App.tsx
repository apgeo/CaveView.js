import { NavigationSidebar } from '@shared/components/NavigationSidebar/NavigationSidebar';
import { activeRecorders, drawingSurfaces, inFullscreen, instanceElement, type HandedModel, instanceEvents, instanceRoot, instanceSize, isInShadowRoot, isTyping, keyboardEvents, OPEN_DIALOG, requestView, SET_VIEW_EVENT, type SetViewDetail } from '@shared/utils/instanceRoot'
import { ALL_FULL_CONTROLS, LoadFailure, type CompactToolbar, type HostLink, type HostSettings, type ShownModel } from '@shared/host/hostLink'
import { describeLeg, describeModel, describeStation, modelLayers } from '@shared/host/modelReport'
import { themeColours } from '@shared/host/theme'
import { sectionMask } from '@shared/utils/sectionMask'
import { legPalette, legShadingOf } from '@shared/utils/legShading'
import type { CameraDriver, CameraLink } from '@shared/components/HostCamera'
import { CompactStrip, stripHeight } from '@shared/components/CompactStrip'
import { AboutDialog } from '@shared/components/AboutViewer'
import { startWorker } from '@shared/utils/workers'
import { askReader, NOTICE_EVENT, type NoticeDetail } from '@shared/utils/pageDialogs'
import { ViewerToolbar } from '@shared/components/ViewerToolbar'
import { ProjectSection } from '@shared/components/NavigationSidebar/ProjectSection';
import { ViewSection } from '@shared/components/NavigationSidebar/ViewSection';
import { LayersSection } from '@shared/components/NavigationSidebar/LayersSection';
import { SurfaceSection } from '@shared/components/NavigationSidebar/SurfaceSection';
import { AnalysisSection } from '@shared/components/NavigationSidebar/AnalysisSection';
import { SystemSection } from '@shared/components/NavigationSidebar/SystemSection';
import type { NavigationBindings } from '@shared/components/NavigationSidebar/types';

import React, { useState, useRef, useCallback, useEffect, Suspense, useMemo, useSyncExternalStore } from 'react';
import type * as THREE from 'three'
import proj4 from 'proj4'

import packageJson from '../package.json'
import { SJTSK_DEF, fetchAltitudeFromZbgis, wgs84ToJtsk } from '@shared/utils/geoUtils';
import { useEmbedHost, postToHost } from '@shared/embed/embedMessages';
import { ErrorBoundary } from '@shared/components/ErrorBoundary';
import { loadGoogleIdentity } from '@shared/utils/googleIdentity';
import { tryUtmToWgs84, tryJtskToWgs84, worldToWgs84, getZbgisPointUrl } from "@shared/utils/coords";
import type { ParsedCave, ViewerOptions, CaveSurface, StationLabel, Vec3, ViewerCameraSnapshot, ViewPreset } from '@shared/types';
import type { DownloadedSurfaceTexture } from '@shared/utils/terrainExport';
import type { TextureDownloadInspector } from '@shared/utils/XyzTileDownloader';
import { clearBrowserTileCache } from '@shared/utils/tileCache';
import { isHosted } from '@shared/utils/hosted';
import type { ProfileResult } from '@shared/utils/speleoAnalysis';
import { calculateTectonics } from '@shared/utils/tectonics';
import { getSjtskBoundsFromDtm } from '@shared/utils/surfaceBounds';
import { createSurfaceTextureCalibrationFromSjtskBbox, parseSjtskBboxCalibrationText } from '@shared/utils/surfaceTextureCalibration';
import { getDefaultPointCloudSize, getPreferredEngineForFile, isPlyLidarData } from '@shared/utils/modelDefaults';
import { renderLidarPlanMapToDataUrl, type LidarPlanMapData } from '@shared/utils/lidarPlanMap';
import { cloneLidarEditSnapshot, downsampleStrokePoints, filterLidarPointsByMask, selectProjectedLidarPoints, type LidarEditMode, type LidarScreenPoint } from '@shared/utils/lidarPointEditing';
import type { LiDARAnomaly } from '@shared/utils/speleoAnalysis';
import { DEFAULT_POINT_CLOUD_SHAPE } from '@v2/components/pointCloudShape';
import { hasRenderablePointColors } from '@shared/utils/pointCloudColors';
import { CompassRose } from '@shared/components/CompassRose';
import { createCameraStore, useCameraSnapshot, useContourLevels, type CameraStore } from '@shared/utils/cameraStore';
import { clearLoadMarks, markLoad } from '@shared/utils/loadMarks';
import { useLatestState } from '@shared/utils/useLatestState';
import { FloatingClippingSlider } from '@shared/components/FloatingClippingSlider';
import { MeasurementPanel } from '@shared/components/MeasurementPanel';
import { isStationPoint, resolveStationPosition } from '@shared/utils/stationInteraction'
import { calculateStationDepths, findReferenceStation, sampleDtmAt } from '@shared/utils/stationAltitude'
import {
  calculateDmr5Bounds,
  fetchDmr5GeoTiff,
  createDmr5Surface,
  downloadDmrFiles,
} from '@shared/utils/dmrDownloader'

const HelpModal = React.lazy(() => import('@shared/components/HelpModal').then(m => ({ default: m.HelpModal })))

const CaveViewer3D = React.lazy(() => import('@v1/components/CaveViewer3D'))
const CaveViewerNextGen = React.lazy(() => import('@v2/components/CaveViewerNextGen'))
const APP_VERSION = packageJson.version
const GIT_COMMIT = typeof __GIT_COMMIT__ !== 'undefined' ? __GIT_COMMIT__ : ''







type SpeleoWorkerMessage =
  | { type: 'status'; requestId: number; message: string | null }
  | { type: 'done'; requestId: number; anomalies: LiDARAnomaly[] }
  | { type: 'error'; requestId: number; error: string }

type LidarPlanMapPreview = {
  dataUrl: string;
  width: number;
  height: number;
  usedPoints: number;
  occupiedCells: number;
  cellSize: number;
};

type LidarPlanMapWorkerMessage =
  | { type: 'done'; requestId: number; data: LidarPlanMapData }
  | { type: 'error'; requestId: number; error: string }

// The text of every entry is in the catalogues, under changelog.<key> and changelog.<key>_<n>.
const WELCOME_CHANGELOG = [
  { version: APP_VERSION, current: true, key: 'current', items: 3 },
  { version: '2.5.27', key: 'v2_5_27', items: 3 },
  { version: '2.5.26', key: 'v2_5_26', items: 2 },
  { version: '2.5.25', key: 'v2_5_25', items: 3 },
  { version: '2.5.24', key: 'v2_5_24', items: 3 },
  { version: '2.5.23', key: 'v2_5_23', items: 1 },
  { version: '2.5.22', key: 'v2_5_22', items: 1 },
  { version: '2.5.21', key: 'v2_5_21', items: 2 },
  { version: '2.5.20', key: 'v2_5_20', items: 1 },
  { version: '2.5.19', key: 'v2_5_19', items: 3 },
  { version: '2.5.18', key: 'v2_5_18', items: 2 },
  { version: '2.4.22', key: 'v2_4_22', items: 3 },
  { version: '2.4.20', key: 'v2_4_20', items: 3 },
  { version: '2.4.19', key: 'v2_4_19', items: 3 },
  { version: '2.4.18', key: 'v2_4_18', items: 3 },
  { version: '2.4.17', key: 'v2_4_17', items: 6 },
  { version: '2.2.0', key: 'v2_2_0', items: 3 },
  { version: '2.1.0', key: 'v2_1_0', items: 3 },
  { version: '2.0.2', key: 'v2_0_2', items: 3 },
]

async function parseGeoTiffLazy(
  buffer: ArrayBuffer,
  tfwText: string | null,
  centerOffset?: { x: number; y: number; z: number }
): Promise<CaveSurface> {
  const { parseGeoTiff } = await import('@v1/parsers/tiffParser')
  return parseGeoTiff(buffer, tfwText, centerOffset)
}

import { fmt, getBrowserLanguage, getTranslation, Language } from '@shared/i18n';

// ── Google Drive Config (Vymeň za tvoje reálne kľúče v .env súbore) ──
const GOOGLE_CLIENT_ID = __LV_LIBRARY__ ? '' : import.meta.env.VITE_GOOGLE_CLIENT_ID || ''
const GOOGLE_API_KEY = __LV_LIBRARY__ ? '' : import.meta.env.VITE_GOOGLE_API_KEY || ''
const LIDAR_CAVE_COLOR_FALLBACK = '#b3a694'

const htmlAttrEscapes: Record<string, string> = {
  '&': '&amp;',
  '"': '&quot;',
  "'": '&#39;',
  '<': '&lt;',
  '>': '&gt;'
}

function normalizeLidarCaveColor(primary?: string, fallback?: string): string {
  const isUsable = (color?: string) => /^#[0-9a-f]{6}$/i.test(color || '') && color!.toLowerCase() !== '#ffffff'
  if (isUsable(primary)) return primary!.toLowerCase()
  if (isUsable(fallback)) return fallback!.toLowerCase()
  return LIDAR_CAVE_COLOR_FALLBACK
}

function escapeHtmlAttribute(value: string): string {
  return value.replace(/[&"'<>]/g, ch => htmlAttrEscapes[ch])
}

function clampEmbedDimension(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.max(120, Math.min(4096, Math.round(value)))
}

function imageExtensionFromDataUrl(dataUrl: string): string {
  const match = /^data:image\/([^;,]+)/.exec(dataUrl)
  if (!match) return 'jpg'
  if (match[1] === 'jpeg') return 'jpg'
  if (match[1] === 'svg+xml') return 'svg'
  return match[1]
}













type AppState = 'welcome' | 'loading' | 'viewer' | 'error'

interface LoadedFile {
  name: string
  size: number
  ext: string
}

const SUPPORTED = [
  { ext: '.lox', label: 'Therion LOX', icon: '🗺️' },
  { ext: '.3d',  label: 'Survex 3D',   icon: '📐' },
  { ext: '.plt', label: 'Compass PLT', icon: '🧭' },
  { ext: '.ply', label: 'LiDAR PLY',   icon: '☁️' },
  { ext: '.stl', label: '3D Mesh STL', icon: '🧱' },
]



// ─── Station detail card ─────────────────────────────────────────────────────────────

export interface SelStation {
  idx:          number
  name:         string
  origX:        number
  origY:        number
  altitude:     number    // m n.m.
  pos:          Vec3      // Pridané súradnice pre 3D
  gps:          { lat: number; lon: number; zone?: number; epsg?: string } | null
  distToSurf:   number | null   // m, kladné = jaskyňa je pod povrchom, záporné = nad povrchom (kolmo hore)
  surfaceZ?:    number | null   // m n.m. nadmorská výška povrchu priamo kolmo nad bodom
  closestSurfDist?: number | null // m, najkratšia 3D vzdialenosť k povrchu
  closestSurfPos?: Vec3 | null    // Centrované súradnice najbližšieho bodu povrchu (pre 3D visual)
  closestSurfWorld?: Vec3 | null  // World súradnice najbližšieho bodu povrchu
  closestSurfAltitude?: number | null // m n.m. v najbližšom bode povrchu
  closestHorizontalDist?: number | null // m, horizontálny posun od kolmice
  closestSurfGps?: { lat: number; lon: number } | null // GPS súradnice najbližšieho bodu povrchu
  entranceAlt?: number | null   // m n.m. nadmorská výška referenčného vchodu / bodu
  denivEntrance?: number | null // m, prevýšenie / denivelácia od vchodu (altitude - entranceAlt)
  refStationName?: string | null // meno referenčného vchodu / bodu
  refStationType?: 'entrance_gps' | 'entrance' | 'lowest_station' | 'none'
  screenX:      number
  screenY:      number
  centerX?:     number
  centerY?:     number
  centerZ?:     number
}

function StationDetailCard({ stations, onClose, onPlaceCaver, onSetProfile, onUpdateGps, onDownloadDmr, t, lang, baseAltitude, altitudeMode }: { 
  stations: SelStation[]; 
  onClose: () => void;
  onPlaceCaver: (pos: [number, number, number] | null, pose: 'standing' | 'crawling') => void;
  onSetProfile: (sts: SelStation[]) => void;
  onUpdateGps: (stIdx: number, lat: number, lon: number, alt: number) => void;
  onDownloadDmr?: (lat: number, lon: number, extentMeters: number) => Promise<void>;
  t: (key: string) => string;
  lang: string;
  baseAltitude?: number;
  altitudeMode?: 'absolute' | 'relative';
}) {
  const [posOffset, setPosOffset] = useState({ x: 0, y: 0 })
  const dragRef = useRef<{ startX: number; startY: number; isDragging: boolean }>({ startX: 0, startY: 0, isDragging: false })
  const [copied, setCopied] = useState(false)
  // A hosted viewer's card says nothing that places the station on the earth: no latitude or
  // longitude, worked out or guessed, no map links and no terrain download. Nor does it offer what
  // only the standalone application does with a station: standing or crawling a caver figure there,
  // or cutting a profile through the stations chosen. The station's name, the file's own
  // coordinates, the depths and the measurements between chosen stations stay.
  const hosted = isHosted()
  
  // State for manual GPS entry
  const [editGps, setEditGps] = useState(false)
  const [latInput, setLatInput] = useState('')
  const [lonInput, setLonInput] = useState('')
  const [altInput, setAltInput] = useState('')
  const [isFetchingAlt, setIsFetchingAlt] = useState(false)

  if (stations.length === 0) return null
  const st1 = stations[0]
  const st2 = stations.length > 1 ? stations[1] : null
  const st3 = stations.length > 2 ? stations[2] : null

  // Tectonic analysis for 3 points
  const tectonics = useMemo(() => {
    if (!st1 || !st2 || !st3) return null
    return calculateTectonics(
      { x: st1.origX, y: st1.origY, z: st1.altitude },
      { x: st2.origX, y: st2.origY, z: st2.altitude },
      { x: st3.origX, y: st3.origY, z: st3.altitude },
      lang
    )
  }, [st1, st2, st3, lang])

  // Initialize inputs when station changes or enters edit mode
  useEffect(() => {
    if (st1) {
      setLatInput(st1.gps?.lat.toString() || '')
      setLonInput(st1.gps?.lon.toString() || '')
      setAltInput(st1.altitude.toFixed(2))
    }
  }, [st1, editGps])

  const handleFetchAlt = async () => {
    const lat = parseFloat(latInput)
    const lon = parseFloat(lonInput)
    if (isNaN(lat) || isNaN(lon)) return
    
    setIsFetchingAlt(true)
    try {
      const alt = await fetchAltitudeFromZbgis(lat, lon)
      if (alt !== null) {
        setAltInput(alt.toFixed(2))
      }
    } finally {
      setIsFetchingAlt(false)
    }
  }

  const handleApplyGps = () => {
    const lat = parseFloat(latInput)
    const lon = parseFloat(lonInput)
    const alt = parseFloat(altInput)
    if (isNaN(lat) || isNaN(lon) || isNaN(alt)) return
    
    onUpdateGps(st1.idx, lat, lon, alt)
    setEditGps(false)
  }

  const handleCopyTectonics = () => {
    if (!tectonics || !st1 || !st2 || !st3) return
    const text = [
      `=== ${t('measuring.tectonicsTitle')} ===`,
      `${t('measuring.dip')}: ${tectonics.dipAngle.toFixed(1)}°`,
      `${t('measuring.dipDirection')}: ${tectonics.dipDirection.toFixed(1)}° (${tectonics.cardinalDirection})`,
      `${t('measuring.strike')}: ${Math.round(tectonics.strike[0]).toString().padStart(3, '0')}° - ${Math.round(tectonics.strike[1]).toString().padStart(3, '0')}°`,
      `Notation: ${tectonics.notation} (${tectonics.cardinalDirection})`,
      `${t('measuring.normalVector')}: [${tectonics.normal.map(n => n.toFixed(3)).join(', ')}]`,
      `${t('measuring.triangleArea')}: ${tectonics.area.toFixed(2)} m²`,
      `${t('measuring.perimeter')}: ${tectonics.perimeter.toFixed(2)} m`,
      `Points:`,
      `  P1: ${st1.name} (${st1.origX.toFixed(2)}, ${st1.origY.toFixed(2)}, ${st1.altitude.toFixed(2)})`,
      `  P2: ${st2.name} (${st2.origX.toFixed(2)}, ${st2.origY.toFixed(2)}, ${st2.altitude.toFixed(2)})`,
      `  P3: ${st3.name} (${st3.origX.toFixed(2)}, ${st3.origY.toFixed(2)}, ${st3.altitude.toFixed(2)})`,
    ].join('\n')
    navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 2500)
  }

  // Pôvodná poloha karty ukotvená na bočný okraj
  const defaultLeft = 20
  const defaultTop = 92

  const handleMouseDown = (e: React.MouseEvent) => {
    dragRef.current = {
      startX: e.clientX - posOffset.x,
      startY: e.clientY - posOffset.y,
      isDragging: true
    }
    const handleMouseMove = (em: MouseEvent) => {
      if (!dragRef.current.isDragging) return
      setPosOffset({
        x: em.clientX - dragRef.current.startX,
        y: em.clientY - dragRef.current.startY
      })
    }
    const handleMouseUp = () => {
      dragRef.current.isDragging = false
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('mouseup', handleMouseUp)
    }
    window.addEventListener('mousemove', handleMouseMove)
    window.addEventListener('mouseup', handleMouseUp)
  }

  const Row = ({ label, value, sub }: { label: string; value: string; sub?: string }) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline',
      padding: '5px 0', borderBottom: '1px solid rgba(255,255,255,.06)', gap: 8 }}>
      <span style={{ fontSize: 11, color: '#94a3b8', flexShrink: 0 }}>{label}</span>
      <span style={{ fontSize: 12, color: '#e2e8f0', fontWeight: 600, textAlign: 'right', fontFamily: 'monospace' }}>
        {value}{sub && <span style={{ fontSize: 10, color: '#64748b', marginLeft: 4 }}>{sub}</span>}
      </span>
    </div>
  )

  const headerTitle = stations.length === 1
    ? st1.name
    : stations.length === 2
    ? `${t('measuring.selection')}: ${st1.name} → ${st2?.name}`
    : `${t('measuring.tectonicsTitle')}`

  const headerSub = stations.length === 3
    ? `${st1.name} • ${st2?.name} • ${st3?.name}`
    : null

  return (
    <div className="station-detail-card" role="region" aria-label={headerTitle} style={{
      position: 'fixed', left: defaultLeft + posOffset.x, top: defaultTop + posOffset.y, zIndex: 200, minWidth: 300, maxWidth: 360,
      maxHeight: 'calc(100cqh - 112px)', overflowY: 'auto',
      background: 'linear-gradient(135deg,rgba(8,15,35,.97),rgba(15,25,50,.97))',
      border: stations.length === 3 ? '1px solid rgba(192,132,252,.5)' : '1px solid rgba(79,195,247,.35)',
      borderRadius: 14, padding: '16px 18px',
      boxShadow: stations.length === 3 
        ? '0 8px 40px rgba(0,0,0,.8), 0 0 20px rgba(168,85,247,.25)'
        : '0 8px 40px rgba(0,0,0,.7),0 0 0 1px rgba(79,195,247,.1)',
      backdropFilter: 'blur(12px)',
      fontFamily: '"LochViewer Inter", system-ui, sans-serif',
      userSelect: 'text',
    }}>
      {/* Header - Drag Handle */}
      <div 
        onMouseDown={handleMouseDown}
        style={{ 
          display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, 
          cursor: 'grab', padding: '4px 0' 
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ 
            width: 8, height: 8, borderRadius: '50%', 
            background: stations.length === 3 ? '#c084fc' : '#4fc3f7', 
            boxShadow: stations.length === 3 ? '0 0 8px #c084fc' : '0 0 6px #4fc3f7' 
          }} />
          <div>
            <div style={{ fontSize: 14, fontWeight: 700, color: '#e2e8f0', letterSpacing: '0.01em' }}>
              {headerTitle}
            </div>
            {headerSub && (
              <div style={{ fontSize: 10, color: '#c084fc', fontWeight: 600 }}>
                {headerSub}
              </div>
            )}
          </div>
        </div>
        <button onClick={onClose} style={{
          background: '#ef4444', border: 'none', color: '#fff', cursor: 'pointer',
          fontSize: 14, fontWeight: '700', lineHeight: 1, padding: '4px 8px', borderRadius: 6,
          transition: 'background 0.2s'
        }} title={t('ui.close')} aria-label={t('ui.close')}>✕</button>
      </div>

      {/* Zoznam vybraných bodov */}
      <div style={{ maxHeight: stations.length === 3 ? '130px' : 'none', overflowY: stations.length === 3 ? 'auto' : 'visible', marginBottom: 8 }}>
        {stations.map((st, i) => (
          <div key={i} style={{ marginBottom: stations.length > 1 ? 8 : 0, background: stations.length > 1 ? 'rgba(255,255,255,0.02)' : 'none', padding: stations.length > 1 ? '4px 6px' : 0, borderRadius: 6 }}>
            {stations.length > 1 && (
              <div style={{ fontSize: 9, color: i === 0 ? '#fbbf24' : i === 1 ? '#ef4444' : '#c084fc', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 2 }}>
                {i === 0 ? `1. ${t('measuring.startPoint')}` : i === 1 ? `2. ${t('measuring.endPoint')}` : `3. ${t('measuring.point3')}`}: {st.name}
              </div>
            )}
            {stations.length === 1 && (
              st.idx !== -1 ? (
                <Row label={t('stations.title')} value={st.name} />
              ) : (
                <Row label={t('stations.coordinates')} value={st.name} />
              )
            )}
            {stations.length === 1 && <Row label={t('stations.coordinates')}
              value={`X ${st.origX.toFixed(2)} · Y ${st.origY.toFixed(2)}`} />}
            
            {(!editGps || stations.length > 1) ? (
              <Row
                label={t('stations.altitude')}
                value={`${st.altitude.toFixed(2)} m`}
                sub={st.gps ? t('units.asl') : 'Z (rel)'}
              />
            ) : (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '4px 0', borderBottom: '1px solid rgba(255,255,255,.06)' }}>
                <span style={{ fontSize: 11, color: '#94a3b8' }}>{t('stations.altitude')}</span>
                <input 
                  type="text" value={altInput} onChange={e => setAltInput(e.target.value)}
                  style={{ width: 80, background: 'rgba(0,0,0,0.3)', border: '1px solid #4fc3f7', color: '#fff', fontSize: 12, textAlign: 'right', borderRadius: 4, padding: '2px 4px' }}
                />
              </div>
            )}

            {/* 1. Denivelácia od vchodu / referenčného bodu (+/- hodnota) */}
            {stations.length === 1 && (
              <Row
                label={st.refStationType === 'lowest_station'
                  ? `${t('stations.refDenivelation')} ${st.refStationName || ''}`.trim()
                  : t('stations.entranceDenivelation')}
                value={st.denivEntrance !== null && st.denivEntrance !== undefined
                  ? `${st.denivEntrance >= 0 ? '+' : ''}${st.denivEntrance.toFixed(2)} m`
                  : (baseAltitude !== undefined ? `${(st.altitude - baseAltitude) >= 0 ? '+' : ''}${(st.altitude - baseAltitude).toFixed(2)} m` : t('measuring.unavailable'))}
                sub={st.refStationName ? (
                  `${t(st.refStationType === 'entrance_gps' ? 'stationCard.refEntranceGps' : st.refStationType === 'entrance' ? 'stationCard.refEntrance' : 'stationCard.refPoint')} ${st.refStationName}${st.entranceAlt !== null && st.entranceAlt !== undefined ? ` (${st.entranceAlt.toFixed(1)} m)` : ''}`
                ) : undefined}
              />
            )}

            {/* 2. Najkratšia 3D vzdialenosť k povrchu (minimálna hrúbka masívu) */}
            {stations.length === 1 && (
              <div style={{
                background: 'rgba(245, 158, 11, 0.08)',
                border: '1px solid rgba(245, 158, 11, 0.35)',
                borderRadius: 8,
                padding: '8px 10px',
                margin: '6px 0'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 11, color: '#fbbf24', fontWeight: 600 }}>
                    ★ {t('stations.closestSurfaceDist')}
                  </span>
                  <span style={{ fontSize: 13, color: '#fef08a', fontWeight: 700, fontFamily: 'monospace' }}>
                    {st.closestSurfDist === null || st.closestSurfDist === undefined ? t('measuring.unavailable') : `${st.closestSurfDist.toFixed(1)} m`}
                  </span>
                </div>

                {st.closestSurfDist !== null && st.closestSurfDist !== undefined ? (
                  <div style={{ fontSize: 10, color: '#94a3b8', marginTop: 4, display: 'flex', flexDirection: 'column', gap: 3 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', color: '#cbd5e1' }}>
                      <span>{t('stations.minRockCover')}</span>
                      <span style={{ fontFamily: 'monospace', fontSize: 10, color: '#fde68a' }}>
                        {st.closestHorizontalDist != null && `${t('stations.horizontalOffset')}: ${st.closestHorizontalDist.toFixed(1)} m`}
                        {st.closestSurfAltitude != null && ` • ${t('stations.surfaceAltitude')}: ${st.closestSurfAltitude.toFixed(1)} m`}
                      </span>
                    </div>

                    {st.closestSurfGps && !__LV_LIBRARY__ && !hosted && (
                      <div style={{
                        marginTop: 4,
                        paddingTop: 4,
                        borderTop: '1px dashed rgba(245, 158, 11, 0.25)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 3
                      }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ color: '#d97706', fontWeight: 600, fontSize: 10 }}>{t('stations.surfaceGps')}:</span>
                          <span style={{ color: '#fde68a', fontFamily: 'monospace', fontSize: 10 }}>
                            {st.closestSurfGps.lat.toFixed(6)}°, {st.closestSurfGps.lon.toFixed(6)}°
                          </span>
                        </div>
                        <div style={{ display: 'flex', gap: 14, marginTop: 2, alignItems: 'center' }}>
                          <a
                            href={`https://maps.google.com/?q=${st.closestSurfGps.lat.toFixed(6)},${st.closestSurfGps.lon.toFixed(6)}`}
                            target="_blank" rel="noopener noreferrer"
                            style={{ fontSize: 10, color: '#38bdf8', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 3 }}
                          >
                            🗺️ {t('ui.googleMaps')}
                          </a>
                          <a
                            href={getZbgisPointUrl(st.closestSurfGps.lat, st.closestSurfGps.lon)}
                            target="_blank" rel="noopener noreferrer"
                            style={{ fontSize: 10, color: '#f59e0b', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 3 }}
                          >
                            🏔️ {t('ui.zbgisLidar')}
                          </a>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 3 }}>
                    <div style={{ fontSize: 10, color: '#64748b' }}>
                      {t('stations.noSurfaceDtm')}
                    </div>
                    {st.gps && onDownloadDmr && !__LV_LIBRARY__ && !hosted && (
                      <button
                        type="button"
                        onClick={() => onDownloadDmr(st.gps!.lat, st.gps!.lon, 500)}
                        style={{
                          background: 'rgba(245, 158, 11, 0.15)',
                          border: '1px solid rgba(245, 158, 11, 0.4)',
                          borderRadius: '4px',
                          color: '#f59e0b',
                          fontSize: '10px',
                          padding: '3px 6px',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          alignSelf: 'flex-start',
                          marginTop: '2px',
                        }}
                        title={t('main.dmr5AroundPointTitle')}
                      >
                        <span className="material-symbols-outlined" style={{ fontSize: '12px' }}>cloud_download</span>
                        <span>{t('main.dmr5AroundPoint')}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* 3. Vertikálna hĺbka pod povrchom (kolmo hore) */}
            {stations.length === 1 && (
              <Row
                label={t('stations.surfaceDepth')}
                value={st.distToSurf === null || st.distToSurf === undefined ? t('measuring.unavailable') : `${Math.abs(st.distToSurf).toFixed(1)} m`}
                sub={st.distToSurf === null || st.distToSurf === undefined
                  ? t('stations.noSurfaceDtm')
                  : `${st.distToSurf >= 0 ? t('stations.underSurface') : t('stations.aboveSurface')}${st.surfaceZ !== null && st.surfaceZ !== undefined ? ` (${t('stations.surfaceAltitude')}: ${st.surfaceZ.toFixed(1)} m)` : ''}`}
              />
            )}

            {/* GPS Section pre 1 bod */}
            {stations.length === 1 && !__LV_LIBRARY__ && !hosted && (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '10px 0 2px' }}>
                  <div style={{ fontSize: 10, color: '#4fc3f7', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                    GPS WGS84 {st.gps ? (st.gps.zone ? `(UTM ${st.gps.zone}N)` : `(${st.gps.epsg})`) : ''}
                  </div>
                  {!editGps && (
                    <button 
                      onClick={() => setEditGps(true)}
                      style={{ background: 'none', border: 'none', color: '#4fc3f7', cursor: 'pointer', fontSize: 10, textDecoration: 'underline', padding: 0 }}
                    >
                      {st.gps ? t('ui.edit') : t('ui.add')}
                    </button>
                  )}
                </div>

                {!editGps ? (
                  st.gps ? (
                    <>
                      <Row label={t('main.latitude')} value={`${st.gps.lat.toFixed(6)}°`} />
                      <Row label={t('main.longitude')} value={`${st.gps.lon.toFixed(6)}°`} />
                      <div style={{ marginTop: 6, display: 'flex', gap: 14, alignItems: 'center' }}>
                        <a
                          href={`https://maps.google.com/?q=${st.gps.lat.toFixed(6)},${st.gps.lon.toFixed(6)}`}
                          target="_blank" rel="noopener noreferrer"
                          style={{ fontSize: 11, color: '#4fc3f7', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                        >
                          🗺️ {t('ui.googleMaps')}
                        </a>
                        <a
                          href={getZbgisPointUrl(st.gps.lat, st.gps.lon)}
                          target="_blank" rel="noopener noreferrer"
                          style={{ fontSize: 11, color: '#f59e0b', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                        >
                          🏔️ {t('ui.zbgisLidar')}
                        </a>
                      </div>
                    </>
                  ) : (
                    <Row label="GPS" value={t('measuring.unavailable')} sub="" />
                  )
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontSize: 11, color: '#94a3b8', width: 60 }}>Lat</span>
                      <input 
                        type="text" placeholder="48.123456" value={latInput} onChange={e => setLatInput(e.target.value)}
                        style={{ flex: 1, background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(255,255,255,0.2)', color: '#fff', fontSize: 12, borderRadius: 4, padding: '4px' }}
                      />
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontSize: 11, color: '#94a3b8', width: 60 }}>Lon</span>
                      <input 
                        type="text" placeholder="17.123456" value={lonInput} onChange={e => setLonInput(e.target.value)}
                        style={{ flex: 1, background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(255,255,255,0.2)', color: '#fff', fontSize: 12, borderRadius: 4, padding: '4px' }}
                      />
                    </div>
                    <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                      <button 
                        onClick={handleFetchAlt} disabled={isFetchingAlt}
                        style={{ flex: 1, padding: '6px', background: 'rgba(79,195,247,0.1)', border: '1px solid rgba(79,195,247,0.3)', borderRadius: 6, color: '#4fc3f7', cursor: 'pointer', fontSize: 10, fontWeight: 700 }}
                      >
                        {isFetchingAlt ? t('ui.loadingAltitude') : t('ui.fetchAltitude')}
                      </button>
                      <button 
                        onClick={handleApplyGps}
                        style={{ flex: 1, padding: '6px', background: '#3b82f6', border: 'none', borderRadius: 6, color: 'white', cursor: 'pointer', fontSize: 10, fontWeight: 700 }}
                      >
                        {t('ui.apply')}
                      </button>
                      <button 
                        onClick={() => setEditGps(false)}
                        style={{ padding: '6px', background: 'rgba(255,255,255,0.1)', border: 'none', borderRadius: 6, color: '#fff', cursor: 'pointer', fontSize: 10 }}
                      >
                        {t('ui.cancel')}
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        ))}
      </div>

      {/* Meranie ak sú zvolené presne dva body */}
      {stations.length === 2 && st1 && st2 && (() => {
        const dx = st2.origX - st1.origX
        const dy = st2.origY - st1.origY
        const dz = st2.altitude - st1.altitude
        const horizDist = Math.sqrt(dx * dx + dy * dy)
        const dist3D = Math.sqrt(dx * dx + dy * dy + dz * dz)
        const az = (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360
        const inc = Math.asin(dz / dist3D) * 180 / Math.PI
        return (
          <div style={{ marginTop: 8, paddingTop: 10, borderTop: '1px solid rgba(255,255,255,.1)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6, color: '#ef4444', fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              <div style={{ width: 14, height: 2, borderBottom: '2px dashed #ef4444' }}></div>
              {t('measuring.title')}
            </div>
            <Row label={t('measuring.dist3d')} value={`${dist3D.toFixed(2)} m`} />
            <Row label={t('measuring.distHoriz')} value={`${horizDist.toFixed(2)} m`} />
            <Row label={t('measuring.climb')} value={`${(dz > 0 ? '+' : '')}${dz.toFixed(2)} m`} />
            <Row label={t('measuring.azimuth')} value={`${az.toFixed(1)}°`} />
            <Row label={t('measuring.slope')} value={`${(inc > 0 ? '+' : '')}${inc.toFixed(1)}°`} />
          </div>
        )
      })()}

      {/* Tektonické meranie roviny z 3 bodov */}
      {stations.length === 3 && tectonics && (
        <div style={{ marginTop: 8, paddingTop: 10, borderTop: '1px solid rgba(192,132,252,.3)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#c084fc', fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              <span style={{ fontSize: 14 }}>📐</span>
              {t('measuring.tectonicsTitle')}
            </div>
            <span style={{ fontSize: 11, background: '#7e22ce', color: '#fff', fontWeight: 700, padding: '2px 6px', borderRadius: 4 }}>
              {tectonics.notation} {tectonics.cardinalDirection}
            </span>
          </div>

          <Row label={t('measuring.dip')} value={`${tectonics.dipAngle.toFixed(1)}°`} />
          <Row label={t('measuring.dipDirection')} value={`${tectonics.dipDirection.toFixed(1)}°`} sub={`(${tectonics.cardinalDirection})`} />
          <Row label={t('measuring.strike')} value={`${Math.round(tectonics.strike[0]).toString().padStart(3, '0')}° - ${Math.round(tectonics.strike[1]).toString().padStart(3, '0')}°`} />
          <Row label={t('measuring.normalVector')} value={`[${tectonics.normal.map(n => n.toFixed(2)).join(', ')}]`} />
          <Row label={t('measuring.triangleArea')} value={`${tectonics.area.toFixed(2)} m²`} />
          <Row label={t('measuring.perimeter')} value={`${tectonics.perimeter.toFixed(2)} m`} />

          {/* Copy data button */}
          <div style={{ marginTop: 8, display: 'flex', gap: 6 }}>
            <button
              onClick={handleCopyTectonics}
              style={{
                flex: 1,
                padding: '6px 10px',
                background: copied ? '#10b981' : 'rgba(192,132,252,0.15)',
                border: copied ? '1px solid #10b981' : '1px solid rgba(192,132,252,0.4)',
                borderRadius: 6,
                color: copied ? '#fff' : '#c084fc',
                cursor: 'pointer',
                fontSize: 11,
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 5,
                transition: 'all 0.2s',
              }}
            >
              <span>{copied ? '✓' : '📋'}</span>
              <span>{copied ? t('measuring.copied') : t('measuring.copyData')}</span>
            </button>
          </div>
        </div>
      )}

      {/* Mierka - Jaskyniar */}
      {stations.length === 1 && !editGps && !hosted && (
        <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <button 
              onClick={() => onPlaceCaver([st1.pos.x, st1.pos.y, st1.pos.z], 'standing')}
              style={{ flex: 1, minWidth: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '8px 12px', background: 'rgba(79,195,247,.1)', border: '1px solid rgba(79,195,247,.3)', borderRadius: 8, color: '#4fc3f7', cursor: 'pointer', fontSize: 11, fontWeight: 600 }}
            >
              <span className="material-symbols-outlined" style={{ fontSize: 18, display: 'block' }}>accessibility_new</span>
              <span>{t('caver.standing')}</span>
            </button>
            <button 
              onClick={() => onPlaceCaver([st1.pos.x, st1.pos.y, st1.pos.z], 'crawling')}
              style={{ flex: 1, minWidth: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '8px 12px', background: 'rgba(79,195,247,.1)', border: '1px solid rgba(79,195,247,.3)', borderRadius: 8, color: '#4fc3f7', cursor: 'pointer', fontSize: 11, fontWeight: 600 }}
            >
              <span className="material-symbols-outlined" style={{ fontSize: 18, display: 'block' }}>child_care</span>
              <span>{t('caver.crawling')}</span>
            </button>
          </div>
          <button 
            onClick={() => onPlaceCaver(null, 'standing')}
            style={{ width: '100%', padding: '6px', background: 'none', border: '1px solid rgba(248,113,113,0.3)', borderRadius: 6, color: '#f87171', cursor: 'pointer', fontSize: 10, fontWeight: 700 }}
          >
            {t('caver.remove').toUpperCase()}
          </button>
        </div>
      )}

      {stations.length >= 2 && !hosted && (
        <button 
          onClick={() => onSetProfile(stations)}
          style={{ marginTop: 8, width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, padding: '10px', background: '#3b82f6', border: 'none', borderRadius: 8, color: 'white', cursor: 'pointer', fontSize: 12, fontWeight: 700 }}
        >
          <span className="material-symbols-outlined" style={{ fontSize: 20, display: 'block' }}>content_cut</span>
          <span>{t('clipping.create')}</span>
        </button>
      )}

      <div style={{ marginTop: 10 }}>
        <button 
          className="btn-back" 
          style={{ width: '100%', padding: '8px', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#94a3b8', borderRadius: '6px', cursor: 'pointer', fontSize: '11px' }} 
          onClick={onClose}
        >
          {t('ui.closeWindow')}
        </button>
      </div>

      {/* Footer hint */}
      <div style={{ marginTop: 12, fontSize: 10, color: '#64748b', textAlign: 'center' }}>
        {t('toolbar.inspectHint')}
      </div>
    </div>
  )
}

const MemoizedStatusBadge = React.memo(({ isMoving }: { isMoving: boolean }) => (
  <div className={`tb-badge ${isMoving ? 'draft' : 'stable'}`} style={{
    fontSize: 9, fontWeight: 800, padding: '2px 6px', borderRadius: 4,
    background: isMoving ? '#f56565' : '#48bb78',
    color: '#fff', marginLeft: -4, boxShadow: isMoving ? '0 0 10px rgba(245,101,101,0.4)' : 'none',
    transition: 'all 0.1s'
  }}>
    {isMoving ? 'DRAFT' : 'STABLE'}
  </div>
))

// ─── Color Picker Component (Opravený — neblokuje UI) ─────────────────────────


// ─── Scale Bar UI Component (Stabilná — mimo Canvasu) ─────────────────────────
const ScaleBar = React.memo(({ store, bottom = 12 }: { store: CameraStore, bottom?: number }) => {
  const cameraData = useCameraSnapshot(store)
  if (!cameraData) return null
  const { dist, fov, height } = cameraData
  const fovRad = fov * Math.PI / 180
  const visibleHeight = 2 * Math.tan(fovRad / 2) * dist
  const pixelsPerUnit = height / visibleHeight
  const targetPx = 100
  const targetUnits = targetPx / pixelsPerUnit
  const niceUnits = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000]
  let best = niceUnits[0]
  for (const u of niceUnits) if (Math.abs(u - targetUnits) < Math.abs(best - targetUnits)) best = u
  const width = best * pixelsPerUnit
  const label = best < 1 ? `${best * 100} cm` : `${best} m`
  return (
    <div className="lv-hud-text" style={{ position: 'fixed', bottom, left: '50%', transform: 'translateX(-50%)', display: 'flex', flexDirection: 'column', alignItems: 'center', pointerEvents: 'none', zIndex: 100 }}>
      <div style={{ fontSize: 9, color: '#fff', marginBottom: 1, textShadow: '0 1px 2px #000', fontWeight: 600 }}>{label}</div>
      <div className="lv-hud-bar" style={{ width: `${width}px`, height: 3, border: '1px solid white', borderTop: 'none', background: 'rgba(255,255,255,0.2)' }} />
    </div>
  )
})

const CompassRoseConnected = React.memo(({ store, lang, size, onResetNorth }: { store: CameraStore, lang: Language, size: number, onResetNorth: () => void }) => {
  const cameraData = useCameraSnapshot(store)
  return <CompassRose cameraData={cameraData} lang={lang} size={size} onResetNorth={onResetNorth} />
})

// ─── Color Scale Legend (Zobrazenie výšok pre farby) ─────────────────────────
const ColorScaleLegend = ({ caveLegend, surfLegend, shadingLegend = null, lang, baseAltitude, altitudeMode, bottom = 12 }: { 
  caveLegend: { minAlt: number, maxAlt: number } | null, 
  surfLegend: { minAlt: number, maxAlt: number } | null,
  /** The scale of a colouring of the legs other than by height, with its name. */
  shadingLegend?: { min: number, max: number, unit: string, title: string } | null,
  lang: string,
  baseAltitude?: number,
  altitudeMode?: 'absolute' | 'relative'
  bottom?: number
}) => {
  const t = (key: string) => getTranslation(lang as Language, key)
  if (!caveLegend && !surfLegend && !shadingLegend) return null
  
  const gradient = 'linear-gradient(to top, #142ea6 0%, #197ad9 18%, #1fc7b8 35%, #2ede61 50%, #ccf01a 65%, #f7990d 80%, #e01a1a 100%)'
  const isRel = altitudeMode === 'relative'
  const base = baseAltitude ?? 0

  const formatAlt = (val: number) => {
    if (!isRel) return `${Math.round(val)} m`
    const diff = Math.round(val - base)
    return `${diff > 0 ? '+' : ''}${diff} m`
  }

  return (
    <div className="lv-hud-text" style={{
      position: 'fixed', bottom, left: 12, 
      display: 'flex', gap: 16, alignItems: 'flex-end',
      pointerEvents: 'none', zIndex: 100
    }}>
      {shadingLegend && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <div style={{ fontSize: 9, color: '#fff', textShadow: '0 1px 2px #000', marginBottom: 4, fontWeight: 600 }}>
             {Math.round(shadingLegend.max)} {shadingLegend.unit}
          </div>
          <div style={{ width: 12, height: 100, background: gradient, borderRadius: 2, border: '1px solid rgba(255,255,255,0.3)' }} />
          <div style={{ fontSize: 9, color: '#fff', textShadow: '0 1px 2px #000', marginTop: 4, fontWeight: 600 }}>
             {Math.round(shadingLegend.min)} {shadingLegend.unit}
          </div>
          <div style={{ fontSize: 8, color: '#fff', textShadow: '0 1px 2px #000', marginTop: 2, fontWeight: 700, letterSpacing: '0.02em' }}>{shadingLegend.title}</div>
        </div>
      )}
      {caveLegend && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <div style={{ fontSize: 9, color: '#fff', textShadow: '0 1px 2px #000', marginBottom: 4, fontWeight: 600 }}>
             {formatAlt(caveLegend.maxAlt)}
          </div>
          <div style={{ width: 12, height: 100, background: gradient, borderRadius: 2, border: '1px solid rgba(255,255,255,0.3)' }} />
          <div style={{ fontSize: 9, color: '#fff', textShadow: '0 1px 2px #000', marginTop: 4, fontWeight: 600 }}>
             {formatAlt(caveLegend.minAlt)}
          </div>
          <div style={{ fontSize: 8, color: '#fff', textShadow: '0 1px 2px #000', marginTop: 2, fontWeight: 700, letterSpacing: '0.02em' }}>
            {t('scaleLegend.cave')}{isRel ? ' (rel)' : ''}
          </div>
        </div>
      )}
      {surfLegend && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <div style={{ fontSize: 9, color: '#fff', textShadow: '0 1px 2px #000', marginBottom: 4, fontWeight: 600 }}>
             {Math.round(surfLegend.maxAlt)} m
          </div>
          <div style={{ width: 12, height: 100, background: gradient, borderRadius: 2, border: '1px solid rgba(255,255,255,0.3)' }} />
          <div style={{ fontSize: 9, color: '#fff', textShadow: '0 1px 2px #000', marginTop: 4, fontWeight: 600 }}>
             {Math.round(surfLegend.minAlt)} m
          </div>
          <div style={{ fontSize: 8, color: '#fff', textShadow: '0 1px 2px #000', marginTop: 2, fontWeight: 700, letterSpacing: '0.02em' }}>{t('scaleLegend.surface')}</div>
        </div>
      )}
      <div style={{ alignSelf: 'flex-end', fontSize: '8px', color: 'rgba(255,255,255,0.4)', fontWeight: 600, paddingBottom: '2px', letterSpacing: '0.02em' }}>
        LochViewer by DankeZ
      </div>
    </div>
  )
}

// ─── Processing Overlay (Zobrazí sa len ak operácia trvá > 0.5s) ────────────────
const ProcessingOverlay = ({ info, lang }: { info: string | null, lang: string }) => {
  if (!info) return null
  const t = (key: string) => getTranslation(lang as Language, key)

  return (
    <div style={{
      position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
      background: 'rgba(15, 23, 42, 0.6)', backdropFilter: 'blur(8px)',
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      zIndex: 9999, transition: 'all 0.3s ease'
    }}>
      <div style={{
        background: '#1e293b', padding: '24px 40px', borderRadius: 16,
        border: '1px solid rgba(255,255,255,0.1)', boxShadow: '0 20px 50px rgba(0,0,0,0.5)',
        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16
      }}>
        <div className="processing-spinner" style={{
          width: 40, height: 40, border: '3px solid rgba(79, 195, 247, 0.1)',
          borderTopColor: '#4fc3f7', borderRadius: '50%', animation: 'spin 0.8s linear infinite'
        }} />
        <div style={{ color: '#e2e8f0', fontSize: 14, fontWeight: 600, letterSpacing: '0.02em' }}>{info}</div>
        <div style={{ color: '#64748b', fontSize: 11 }}>{t('main.mayTakeAWhile')}</div>
      </div>
    </div>
  )
}

export interface AppProps {
  /**
   * Given when a host page mounts the application into an element of its own. Such an instance
   * takes nothing from the page's address — no model, no layout, no view settings: the address
   * belongs to the host page, and a link to it would otherwise choose what every viewer on it
   * opens. The host hands the model over here instead. Nor does it listen for a model sent by
   * the window that framed or opened the host page.
   */
  mounted?: {
    model?: HandedModel
    /**
     * Given by code that drives the instance: it decides how much of the interface is shown and in
     * which language, hands over models, and is told how each fared and which station was clicked.
     */
    link?: HostLink
  }
}

const noSettings = () => null
const neverChanges = () => () => {}

export default function App({ mounted }: AppProps = {}) {
  // The application's first element, always rendered: from it the application finds the instance
  // it belongs to (the page itself, or a shadow root on a host page) and keeps to it.
  const anchorRef = useRef<HTMLTemplateElement>(null)
  // What the code driving this instance asked for; nothing as the page, and nothing for an
  // instance that was only mounted.
  const link = mounted?.link
  const hostSettings: HostSettings | null = useSyncExternalStore(link ? link.subscribe : neverChanges, link ? link.getSettings : noSettings)
  // The toolbar, the sidebar and the cards and panels over the 3D view.
  const showChrome = !hostSettings || hostSettings.chrome === 'full'
  // The application's own page has one main region; a mounted instance sits inside a host's page,
  // which has its own, so there the same region is a plain element.
  const Landmark = mounted ? 'div' : 'main'
  // The one small strip of controls over the 3D view.
  const compactChrome = hostSettings?.chrome === 'compact'
  // Whether a click on a station opens the station card.
  const stationPopup = hostSettings ? hostSettings.stationPopup : true
  const fullscreenMode = hostSettings?.fullscreen ?? 'self'
  // The groups of the full interface's controls a host leaves out where its page cannot serve them.
  const fullControls = hostSettings?.fullControls ?? ALL_FULL_CONTROLS
  // The application's own ways of opening a model, and of closing the one on screen.
  const fileControls = hostSettings ? hostSettings.fileControls : true
  // The screen a model is chosen on. A driven instance without file controls waits for its model
  // on its plain background.
  const showStart = hostSettings ? hostSettings.fileControls && showChrome : true
  // Read once, when a drawing surface is made; the application as the page keeps its pixels for
  // its screenshot and its recording.
  const preserveDrawingBuffer = hostSettings?.preserveDrawingBuffer ?? false
  const reportContextLost = useCallback(() => link?.reports.problem?.('context_lost', 'The drawing context was lost'), [link])
  const reportDrawingError = useCallback((error: Error) => link?.reports.problem?.('internal', error.message), [link])
  const [appState, setAppState] = useState<AppState>('welcome')
  const [loadedFile, setLoadedFile] = useState<LoadedFile | null>(null)
  const [showStationCard, setShowStationCard] = useState(false)
  const [activeProfilePoints, setActiveProfilePoints] = useState<SelStation[] | null>(null)
  const [cave, setCave] = useState<ParsedCave | null>(null)
  const isPlyLidar = useMemo(() => isPlyLidarData(loadedFile?.ext, cave), [loadedFile?.ext, cave])
  const refStationInfo = useMemo(() => cave ? findReferenceStation(cave) : null, [cave])
  const baseAltitude = useMemo(() => {
    if (refStationInfo && refStationInfo.type !== 'none') return refStationInfo.altitude
    if (!cave) return undefined
    return cave.stations?.[0] ? (cave.stations[0].z + (cave.centerOffset?.z || 0)) : undefined
  }, [cave, refStationInfo])
  const [isDragging, setIsDragging] = useState(false)
  const [progress, setProgress] = useState(0)
  const [loadingStatus, setLoadingStatus] = useState<string>('')
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [selectedStations, setSelectedStations] = useState<SelStation[]>([])
  const [measurementMode, setMeasurementMode] = useState<'off' | 'distance' | 'polygon'>('off')
  const isMeasuringMode = measurementMode !== 'off'
  const [profilePicking, setProfilePicking] = useState(false)
  const startProfilePick = useCallback(() => {
    setOpts(prev => ({ ...prev, autoRotate: false, showProfileClipping: true, profileClipOffset: 0 }))
    setActiveProfilePoints(null)
    setSelectedStations([])
    setMeasurementMode('distance')
    setProfilePicking(true)
  }, [])
  const setProfileClipping = useCallback((on: boolean) => {
    if (!on) {
      setProfilePicking(false)
      setOpts(prev => ({ ...prev, showProfileClipping: false }))
      return
    }
    if (activeProfilePoints?.length === 2) setOpts(prev => ({ ...prev, showProfileClipping: true }))
    else startProfilePick()
  }, [activeProfilePoints, startProfilePick])

  const cycleMeasurementMode = () => {
    setOpts(prev => ({ ...prev, autoRotate: false }))
    setMeasurementMode(prev => {
      if (prev === 'off') return 'distance'
      if (prev === 'distance') return 'polygon'
      return 'off'
    })
    setSelectedStations([])
  }
  // Embed / Share
  // The library build reads nothing of the page's address: the page is the host's.
  const [isEmbedMode] = useState(() => !__LV_LIBRARY__ && !mounted && new URLSearchParams(window.location.search).get('embed') === 'true')
  const [embedAllowSidebar] = useState(() => !__LV_LIBRARY__ && !mounted && new URLSearchParams(window.location.search).get('sidebar') === '1')
  // const [shareDialogOpen, setShareDialogOpen] = useState(false) // moved up
  const [shareCopied, setShareCopied] = useState(false)
  const [customShareUrl, setCustomShareUrl] = useState('')
  const [urlValidationStatus, setUrlValidationStatus] = useState<'idle' | 'checking' | 'valid' | 'invalid'>('idle')
  const [urlValidationError, setUrlValidationError] = useState<string | null>(null)
  const [iframeWidth, setIframeWidth] = useState(800)
  const [iframeHeight, setIframeHeight] = useState(500)
  const [allowSidebarInEmbed, setAllowSidebarInEmbed] = useState(false)
  const [man1, setMan1] = useState('')
  const [man2, setMan2] = useState('')
  const [surfPointCache, setSurfPointCache] = useState<Record<string, SelStation>>({})
  const [fitTrigger, setFitTrigger] = useState(0)
  const [lang, setLang] = useState<Language>(() => hostSettings?.language ?? getBrowserLanguage())
  // The language is the host's whenever it names one, at the start and each time it changes it.
  const hostLanguage = hostSettings?.language
  useEffect(() => { if (hostLanguage) setLang(hostLanguage) }, [hostLanguage])
  const [isCalibrating, setIsCalibrating] = useState(false)
  const [isRecording, setIsRecording] = useState(false)
  const [manualMatches, setManualMatches] = useState<{ src: { x: number; y: number }; dst: { x: number; y: number } }[] | null>(null)

  useEffect(() => {
    // Mounted in a host page, the page's language is the host's: the instance marks its own root.
    const anchor = anchorRef.current
    if (isInShadowRoot(anchor)) instanceElement(anchor).lang = lang
    else document.documentElement.lang = lang
  }, [lang])

  // GDrive states
  const [lastLoadedBuffer, setLastLoadedBuffer] = useState<ArrayBuffer | null>(null)
  const [gdriveStatus, setGdriveStatus] = useState<'idle' | 'uploading' | 'success' | 'error'>('idle')
  const [shareDialogOpen, setShareDialogOpen] = useState(false)
  const [helpDialogOpen, setHelpDialogOpen] = useState(false)
  const [aboutDialogOpen, setAboutDialogOpen] = useState(false)
  const [activeViewPreset, setActiveViewPreset] = useState<ViewPreset | null>(null)

  useEffect(() => {
    // A driven instance takes its language from its host, never from the browser or from storage.
    if (__LV_LIBRARY__ || link) return;
    const savedLang = localStorage.getItem('cv-language');
    if (savedLang) return; 

    const detected = getBrowserLanguage();
    if (detected !== lang) {
      setLang(detected);
    }
  }, []);

  const t = useCallback((key: string) => getTranslation(lang, key), [lang])

  const [isModelMoving, setIsModelMoving] = useState(false)

  // Under a host's fullscreen of its own, the control asks the host for the other state than the
  // one the screen is in; under none, it does nothing.
  const toggleFullscreen = useCallback(() => {
    if (fullscreenMode === 'off') return
    const root = instanceRoot(anchorRef.current)
    if (fullscreenMode === 'host') {
      const element = root instanceof ShadowRoot ? root.host : null
      link?.reports.fullscreen?.(!(element && inFullscreen(element)), true)
      return
    }
    if (root instanceof ShadowRoot) {
      // Mounted in a host page, the element the host gave the viewer fills the screen, not the page.
      // It is asked of the tree that element sits in: the document names only the outermost
      // element of its own tree, which is another shadow root's host when the host page put the
      // viewer's element inside one.
      const scope = root.host.getRootNode() as Document | ShadowRoot
      if ((scope.fullscreenElement ?? document.fullscreenElement) === root.host) document.exitFullscreen().catch(() => {})
      else root.host.requestFullscreen().catch(() => {})
      return
    }
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {})
    } else {
      document.exitFullscreen().catch(() => {})
    }
  }, [fullscreenMode, link])
  const [cameraStore] = useState(createCameraStore)
  const [processingInfo, setProcessingInfo] = useState<string | null>(null)
  const [appStatus, setAppStatus] = useState<{ msg: string; type: 'info' | 'error' | 'success' | 'progress'; progress?: number } | null>(null)
  // What the application as the page says in a message box of the browser, a mounted instance says
  // in its status line.
  useEffect(() => {
    const anchor = anchorRef.current
    if (!isInShadowRoot(anchor)) return
    const events = instanceEvents(anchor)
    const onNotice = (event: Event) => setAppStatus({ msg: (event as CustomEvent<NoticeDetail>).detail.message, type: 'info' })
    events.addEventListener(NOTICE_EVENT, onNotice)
    return () => events.removeEventListener(NOTICE_EVENT, onNotice)
  }, [])
  const [downloadableTexture, setDownloadableTexture] = useState<DownloadedSurfaceTexture | null>(null)
  const [textureDownloadInfo, setTextureDownloadInfo] = useState<TextureDownloadInspector | null>(null)
  const [isDmrDownloading, setIsDmrDownloading] = useState(false)
  const dmrDownloadRef = useRef<AbortController | null>(null)
  const [lastDownloadedDmr, setLastDownloadedDmr] = useState<{
    tifBuffer: ArrayBuffer;
    tfwText: string;
    filename: string;
    minZ: number;
    maxZ: number;
    width: number;
    height: number;
    heightSystem?: 'bpv' | 'etrs89';
    quasigeoidUndulation?: number;
  } | null>(null)
  const [currentTheme, setCurrentTheme] = useState<string>('precision')
  
  // Speleological & LiDAR analysis states
  const [anomalies, setAnomalies] = useState<LiDARAnomaly[]>([])
  const [activeAnomalyId, setActiveAnomalyId] = useState<string | null>(null)
  const [isLiDARAnalyzing, setIsLiDARAnalyzing] = useState(false)
  const [isLidarMapGenerating, setIsLidarMapGenerating] = useState(false)
  const [lidarPlanMapPreview, setLidarPlanMapPreview] = useState<LidarPlanMapPreview | null>(null)
  const [lidarEditMode, setLidarEditMode] = useState<LidarEditMode>('off')
  const [lidarBrushSize, setLidarBrushSize] = useState(42)
  const [lidarEditStroke, setLidarEditStroke] = useState<LidarScreenPoint[]>([])
  const [lidarEditCursor, setLidarEditCursor] = useState<LidarScreenPoint | null>(null)
  const [lidarKeepSelectionCount, setLidarKeepSelectionCount] = useState(0)
  const [lidarEditBusy, setLidarEditBusy] = useState(false)
  const [lidarEditRemovedCount, setLidarEditRemovedCount] = useState(0)
  const [selectedSegmentProfile, setSelectedSegmentProfile] = useState<ProfileResult | null>(null)
  const currentCaveRef = useRef(cave)
  currentCaveRef.current = cave

  const lidarWorkerRef = useRef<Worker | null>(null)
  const lidarMapWorkerRef = useRef<Worker | null>(null)
  const lidarAnalysisRequestId = useRef(0)
  const lidarMapRequestId = useRef(0)
  const lidarKeepMaskRef = useRef<Uint8Array | null>(null)
  const lidarOriginalCaveRef = useRef<ParsedCave | null>(null)
  const lidarUndoCaveRef = useRef<ParsedCave | null>(null)
  const lidarActiveStrokeRef = useRef<LidarScreenPoint[]>([])
  const surfNextId = useRef(1)
  const managedObjectUrls = useRef<Set<string>>(new Set())

  const trackObjectUrl = useCallback((url: string) => {
    managedObjectUrls.current.add(url)
    return url
  }, [])

  const revokeManagedObjectUrl = useCallback((url?: string | null) => {
    if (!url || !managedObjectUrls.current.delete(url)) return
    URL.revokeObjectURL(url)
  }, [])

  const revokeCaveObjectUrls = useCallback((target: ParsedCave | null) => {
    if (!target) return
    revokeManagedObjectUrl(target.pointCloudUrl)
    target.surfaces?.forEach(surface => revokeManagedObjectUrl(surface.bitmapUrl))
  }, [revokeManagedObjectUrl])

  const clearSurfaceTextureUrl = useCallback((url?: string | null) => {
    revokeManagedObjectUrl(url)
  }, [revokeManagedObjectUrl])

  useEffect(() => {
    return () => {
      managedObjectUrls.current.forEach(url => URL.revokeObjectURL(url))
      managedObjectUrls.current.clear()
    }
  }, [])

  const contourLevels = useContourLevels(cameraStore)
  const [opts, setOpts] = useState<ViewerOptions>(() => ({
    engine:              'v1',
    enableScrapsBatching: true,
    enableSplayWalls:    false,
    splayVoxelSize:      0.22,
    splaySmoothK:        0.06,
    splayCapsuleRadius:  0.10,
    splayAltitude:       true,
    enableEDL:           false,
    cameraProjection:    'perspective',
    altitudeMode:        'absolute',
    showSplay:           false,
    showStations:        true,
    showStationNames:    false,
    showStationAlt:      false,
    showEntrances:       true,
    showEntranceLabels:  true,
    showGrid:            false,
    showGizmo:           false,
    colorGrid:           '#222222',
    colorBoundingBox:    '#990000',
    showBoundingBox:     false,
    colorBackground:     '#103258', // Modrý technický gradient (hore)
    colorBackground2:    '#1d5b9b', // Svetlejšia modrá (dole)
    // Cave scraps
    showScraps:          true,
    scrapsOpacity:       1.0,
    scrapsSolid:         true,
    scrapsWireframe:     false,
    scrapsAltitude:      false,
    scrapsIntensity:     false,
    scrapsClassification: false,
    scrapsRelief:        0.35,
    scrapsViewMode:      'all',
    scrapsHeightThreshold: 0.1,
    scrapsAngleThreshold: 0.0,
    scrapsSectionWidth:  0.08,
    smoothScraps:        false,
    accurateScraps:      false,
    organicLevel:        5,
    organicVoxelSize:     0.3,
    organicDilation:      0,
    showRenderCave:      false,
    caveTexture:         'limestone',
    renderOpacity:       1.0,
    placedCaver:         null,
    // Cave traverse
    showTraverse:        true,   // polygonový ťah
    traverseRadius:      0.1,     // polomer rúrky v m
    traverseAltitude:    true,   // farebné podľa výšky
    // Terrain surface
    showSurfaceMesh:     true,
    terrainShading:      'slope',
    showSurfaceMeshWire: false,
    showSurfaceTexture:  false,
    showSurfaceNetwork:  false,
    showContours:        false,
    showContourLabels:  true,
    contourColor:        '#e1bba2',
    contourColor10:      '#f29d62',
    surfaceOpacity:      0.8,
    surfaceColor:        '#ffffff',
    showVegetation:      true,
    showGround:          true,
    showCaveLiDAR:       true,
    // Mapbox Terrain
    showMapboxTerrain:   false,
    mapboxToken:         __LV_LIBRARY__ ? '' : import.meta.env.VITE_MAPBOX_TOKEN || '',
    mapboxZoom:          13,
    mapboxRadius:        2.0,
    mapboxOpacity:       0.5,
    pointCloudSize:      1.0,
    pointCloudBrightness: 1.2,
    pointCloudColorMode: 'original',
    pointCloudCustomColor: '#b3a694',
    pointCloudPlasticity: 1.0,
    pointCloudShape: DEFAULT_POINT_CLOUD_SHAPE,
    pointCloudViewMode: 'all',
    pointCloudHeightThreshold: 0.1,
    pointCloudAngleThreshold: 0.3,
    edlStrength:         0.8,
    edlRadius:           1.2,

    surfaceTextureOffset: { x: 0, y: 0 },
    surfaceTextureScale:  { x: 1, y: 1 },
    surfaceTextureCalibration: null,
    surfaceTextureUrl:   null,
    surfaceTextureSource: 'custom',
    surfaceTextureOpacity: 1.0,
    surfaceWmsResolution: 4096,
    surfaceOffset:       { x: 0, y: 0, z: 0 },
    colorSplay:          '#78909c',
    colorTraverse:       '#4fc3f7',
    colorScraps:         '#cbd5e1',
    colorScrapsWire:     '#6a9fd8',
    colorStations:       '#fbbf24',
    colorStationNames:   '#fbbf24',
    colorStationAlt:     '#a5f3fc',
    colorTerrainWire:    '#6ab04c',
    // Clipping
    showClipping:        false,
    clippingHeight:      0,
    showProfileClipping: false,
    profileClipFlip:     false,
    profileClipOffset:   0,
    showClippingEdges:   true,
    showSurfaceClippingEdges: true,
    colorClippingEdges:  '#ff4444',
    colorSurfaceClippingEdges: '#44ff44',
    useSurfaceNet:       false,
    // Floor Map
    floorMapSvg:         null,
    floorMapTh2:         null,
    floorMapOpacity:     0.8,
    manualMatches:       null,
    // Cinematic / Presentation
    autoRotate:          false,
    autoRotateSpeed:     2.0,
    cinematicMode:       false,
    recordingDuration:   10, // 0 = manual
    excludeModelFromClipping: false,
    caveCalibrationOffset: { x: 0, y: 0, z: 0 },
    terrainCalibrationMode: false,
    // What the code driving the instance starts it with.
    ...hostSettings?.initialOptions,
  }))
  // The options as they are now, a change just asked for included, for code that reads them back
  // before the application has drawn again.
  const optsRef = useLatestState(opts)

  useEffect(() => {
    setDownloadableTexture(null);
    setTextureDownloadInfo(null);
  }, [opts.surfaceTextureSource, opts.surfaceWmsResolution]);

  const handleClearTileCache = useCallback(async () => {
    await clearBrowserTileCache();
    setTextureDownloadInfo(null);
    setAppStatus({
      msg: t('status.tileCacheCleared'),
      type: 'success',
    });
    setTimeout(() => setAppStatus(null), 2500);
  }, [lang]);

  useEffect(() => {
    return () => {
      lidarAnalysisRequestId.current += 1;
      lidarWorkerRef.current?.terminate();
      lidarWorkerRef.current = null;
      lidarMapRequestId.current += 1;
      lidarMapWorkerRef.current?.terminate();
      lidarMapWorkerRef.current = null;
    }
  }, []);

  const cancelLiDARAnalysis = useCallback(() => {
    lidarAnalysisRequestId.current += 1;
    lidarWorkerRef.current?.terminate();
    lidarWorkerRef.current = null;
    setIsLiDARAnalyzing(false);
    setAppStatus({
      msg: t('status.lidarAnalysisCancelled'),
      type: 'info',
    });
    setTimeout(() => setAppStatus(null), 1800);
  }, [lang]);

  const splayCount = useMemo(() => {
    if (!cave || !cave.segments) return 0;
    return cave.segments.filter((s: any) => s.type === 'splay').length;
  }, [cave]);

  const runLiDARAnalysis = useCallback(() => {
    if (!cave?.points || cave.pointCount === 0) return;

    lidarWorkerRef.current?.terminate();
    const requestId = lidarAnalysisRequestId.current + 1;
    lidarAnalysisRequestId.current = requestId;
    setIsLiDARAnalyzing(true);
    setActiveAnomalyId(null);
    setAppStatus({
      msg: t('status.lidarPreparing'),
      type: 'progress',
    });

    try {
      const points = cave.points.slice();
      const pointNormals = cave.pointNormals ? cave.pointNormals.slice() : null;
      const worker = startWorker(anchorRef.current, 'speleo');
      lidarWorkerRef.current = worker;

      const finishRequest = () => {
        if (lidarWorkerRef.current === worker) {
          lidarWorkerRef.current = null;
        }
        worker.terminate();
      };

      worker.onmessage = (event: MessageEvent<SpeleoWorkerMessage>) => {
        const message = event.data;
        if (!message || message.requestId !== lidarAnalysisRequestId.current || lidarWorkerRef.current !== worker) return;

        if (message.type === 'status') {
          if (message.message) {
            setAppStatus({ msg: message.message, type: 'progress' });
          }
          return;
        }

        finishRequest();
        setIsLiDARAnalyzing(false);

        if (message.type === 'done') {
          setAnomalies(message.anomalies);
          setAppStatus({
            msg: fmt(t('status.lidarAnalysisDone'), message.anomalies.length),
            type: 'success',
          });
          setTimeout(() => {
            if (lidarAnalysisRequestId.current === requestId) setAppStatus(null);
          }, 2500);
        } else {
          setAppStatus({
            msg: fmt(t('status.lidarAnalysisFailed'), message.error),
            type: 'error',
          });
        }
      };

      worker.onerror = (event) => {
        if (lidarAnalysisRequestId.current !== requestId || lidarWorkerRef.current !== worker) return;
        finishRequest();
        setIsLiDARAnalyzing(false);
        setAppStatus({
          msg: fmt(t('status.lidarWorkerFailed'), event.message),
          type: 'error',
        });
      };

      const transferables: Transferable[] = [points.buffer as ArrayBuffer];
      if (pointNormals) transferables.push(pointNormals.buffer as ArrayBuffer);
      worker.postMessage({
        type: 'analyze-lidar',
        requestId,
        points,
        pointNormals,
        pointCount: cave.pointCount,
        segments: cave.segments || [],
      }, transferables);
    } catch (error) {
      lidarWorkerRef.current?.terminate();
      lidarWorkerRef.current = null;
      setIsLiDARAnalyzing(false);
      setAppStatus({
        msg: fmt(t('status.lidarAnalysisNoStart'), error instanceof Error ? error.message : String(error)),
        type: 'error',
      });
    }
  }, [cave, lang]);

  const cancelLidarPlanMap = useCallback(() => {
    lidarMapRequestId.current += 1;
    lidarMapWorkerRef.current?.terminate();
    lidarMapWorkerRef.current = null;
    setIsLidarMapGenerating(false);
    setAppStatus({
      msg: t('status.planMapCancelled'),
      type: 'info',
    });
    setTimeout(() => setAppStatus(null), 1800);
  }, [lang]);

  const generateLidarPlanMap = useCallback(() => {
    if (!cave?.points || cave.pointCount === 0) return;

    lidarMapWorkerRef.current?.terminate();
    const requestId = lidarMapRequestId.current + 1;
    lidarMapRequestId.current = requestId;
    setIsLidarMapGenerating(true);
    setAppStatus({
      msg: t('status.planMapBuilding'),
      type: 'progress',
    });

    try {
      const points = cave.points.slice();
      const pointClassification = cave.pointClassification && cave.pointClassification.length > 0
        ? cave.pointClassification.slice()
        : null;
      const worker = startWorker(anchorRef.current, 'lidarPlanMap');
      lidarMapWorkerRef.current = worker;

      const finishRequest = () => {
        if (lidarMapWorkerRef.current === worker) {
          lidarMapWorkerRef.current = null;
        }
        worker.terminate();
      };

      worker.onmessage = (event: MessageEvent<LidarPlanMapWorkerMessage>) => {
        const message = event.data;
        if (!message || message.requestId !== lidarMapRequestId.current || lidarMapWorkerRef.current !== worker) return;

        finishRequest();
        setIsLidarMapGenerating(false);

        if (message.type === 'done') {
          const rendered = renderLidarPlanMapToDataUrl(message.data, {
            contourInterval: 0.5,
            minOutlineLengthMeters: 5,
            minContourLengthMeters: 5,
          });
          setLidarPlanMapPreview({
            ...rendered,
            usedPoints: message.data.usedPoints,
            occupiedCells: message.data.occupiedCells,
            cellSize: message.data.cellSize,
          });
          setAppStatus({
            msg: t('status.planMapReady'),
            type: 'success',
          });
          setTimeout(() => {
            if (lidarMapRequestId.current === requestId) setAppStatus(null);
          }, 2200);
        } else {
          setAppStatus({
            msg: fmt(t('status.planMapFailed'), message.error),
            type: 'error',
          });
        }
      };

      worker.onerror = (event) => {
        if (lidarMapRequestId.current !== requestId || lidarMapWorkerRef.current !== worker) return;
        finishRequest();
        setIsLidarMapGenerating(false);
        setAppStatus({
          msg: fmt(t('status.planMapWorkerFailed'), event.message),
          type: 'error',
        });
      };

      const transferables: Transferable[] = [points.buffer as ArrayBuffer];
      if (pointClassification) transferables.push(pointClassification.buffer as ArrayBuffer);
      worker.postMessage({
        type: 'build-lidar-plan-map',
        requestId,
        points,
        pointCount: cave.pointCount,
        pointClassification,
        options: { targetSize: 1024, contourInterval: 0.5, minOutlineLengthMeters: 5, minContourLengthMeters: 5 },
      }, transferables);
    } catch (error) {
      lidarMapWorkerRef.current?.terminate();
      lidarMapWorkerRef.current = null;
      setIsLidarMapGenerating(false);
      setAppStatus({
        msg: fmt(t('status.planMapNoStart'), error instanceof Error ? error.message : String(error)),
        type: 'error',
      });
    }
  }, [cave, lang]);

  useEffect(() => {
    const anchor = anchorRef.current
    const handleGlobalKeyDown = (event: Event) => {
      const e = event as KeyboardEvent
      if (isTyping(e)) return
      // An open dialog (the guide) has the keys to itself: the model's shortcuts wait.
      if (e.defaultPrevented || (anchor?.getRootNode() as Document | ShadowRoot | undefined)?.querySelector(OPEN_DIALOG)) return
      if (e.ctrlKey || e.altKey || e.metaKey) return

      if (e.key === 'o' || e.key === 'O') {
        setOpts(p => {
          const next = p.cameraProjection === 'orthographic' ? 'perspective' : 'orthographic'
          if (next === 'perspective') setActiveViewPreset(null)
          return { ...p, cameraProjection: next }
        })
      } else if (e.key === 'c' || e.key === 'C') {
        setOpts(p => {
          if (p.engine === 'v2' && isPlyLidar) {
            const modes: Array<ViewerOptions['pointCloudColorMode']> = ['original', 'elevation', 'natural']
            const curIdx = modes.indexOf(p.pointCloudColorMode || 'original')
            const nextMode = modes[(curIdx + 1) % modes.length]
            return { ...p, pointCloudColorMode: nextMode }
          } else {
            return { ...p, scrapsAltitude: !p.scrapsAltitude }
          }
        })
      } else if (e.key === 'h' || e.key === 'H') {
        setOpts(p => ({
          ...p,
          altitudeMode: p.altitudeMode === 'relative' ? 'absolute' : 'relative'
        }))
      } else if (e.key === '1') {
        setOpts(p => ({ ...p, cameraProjection: 'orthographic' }))
        setActiveViewPreset('top')
        requestView(anchor, 'top')
      } else if (e.key === '2') {
        setOpts(p => ({ ...p, cameraProjection: 'orthographic' }))
        setActiveViewPreset('front')
        requestView(anchor, 'front')
      } else if (e.key === '3') {
        setOpts(p => ({ ...p, cameraProjection: 'orthographic' }))
        setActiveViewPreset('side')
        requestView(anchor, 'side')
      } else if (e.key === '4') {
        setActiveViewPreset('iso')
        requestView(anchor, 'iso')
      }
    }

    const handleSetViewEvent = (e: Event) => {
      const customEvent = e as CustomEvent<SetViewDetail>
      if (customEvent.detail?.view && customEvent.detail.view !== 'fit') {
        setActiveViewPreset(customEvent.detail.view)
      }
    }

    const keys = keyboardEvents(anchor)
    const events = instanceEvents(anchor)
    keys.addEventListener('keydown', handleGlobalKeyDown)
    events.addEventListener(SET_VIEW_EVENT, handleSetViewEvent)
    return () => {
      keys.removeEventListener('keydown', handleGlobalKeyDown)
      events.removeEventListener(SET_VIEW_EVENT, handleSetViewEvent)
    }
  }, [])

  const clearLidarKeepSelection = useCallback(() => {
    lidarKeepMaskRef.current = null;
    setLidarKeepSelectionCount(0);
  }, []);

  const getActiveViewerCanvas = useCallback((): HTMLCanvasElement | null => {
    const id = opts.engine === 'v2' ? 'nextgen-cave-canvas' : 'main-cave-canvas';
    // R3F puts the id on its wrapper div, not on the <canvas> itself.
    const root = instanceRoot(anchorRef.current);
    const canvasById = root.querySelector<HTMLCanvasElement>(`#${id} canvas`);
    if (canvasById) return canvasById;
    const canvases = Array.from(root.querySelectorAll('canvas')) as HTMLCanvasElement[];
    return canvases.find(canvas => {
      const rect = canvas.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && !String(canvas.className || '').includes('bg-canvas');
    }) || null;
  }, [opts.engine]);

  const handleExportScreenshot = useCallback(() => {
    const canvas = getActiveViewerCanvas();
    if (!canvas) return;
    try {
      // A drawing surface that does not keep its pixels is blank until it is drawn again: it is
      // drawn and read in the same task.
      for (const surface of drawingSurfaces(instanceRoot(canvas))) if (surface.canvas === canvas) surface.draw();
      const dataUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      const safeName = 'cave_view';
      a.download = `${safeName}_${new Date().toISOString().slice(0, 10)}.png`;
      a.href = dataUrl;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      const msg = t('status.pngSaved');
      setAppStatus({ msg, type: 'success' });
      window.setTimeout(() => setAppStatus(prev => (prev?.msg === msg ? null : prev)), 2500);
    } catch (err) {
      console.error('Screenshot export failed:', err);
    }
  }, [getActiveViewerCanvas, t]);

  const getLidarPointerPoint = useCallback((event: React.PointerEvent<HTMLElement>): LidarScreenPoint | null => {
    const canvas = getActiveViewerCanvas();
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    };
  }, [getActiveViewerCanvas]);

  const pushLidarUndoSnapshot = useCallback((source: ParsedCave) => {
    lidarUndoCaveRef.current = cloneLidarEditSnapshot(source);
  }, []);

  const commitEditedLidarCave = useCallback((nextCave: ParsedCave, removedCount: number) => {
    const hasRenderableColors = hasRenderablePointColors(nextCave);
    setCave(nextCave);
    if (!hasRenderableColors) {
      setOpts(prev => ({
        ...prev,
        pointCloudColorMode: prev.pointCloudColorMode === 'elevation' ? 'elevation' : 'natural',
        pointCloudCustomColor: normalizeLidarCaveColor(prev.pointCloudCustomColor, prev.colorScraps),
      }));
    }
    setAnomalies([]);
    setActiveAnomalyId(null);
    setLidarPlanMapPreview(null);
    setLidarEditRemovedCount(prev => prev + removedCount);
  }, []);

  const applyLidarMaskEdit = useCallback((mask: Uint8Array, keepSelected: boolean) => {
    if (!cave?.points || cave.pointCount === 0) return 0;
    const result = filterLidarPointsByMask(cave, mask, keepSelected);
    if (result.removedCount <= 0) return 0;
    if (result.keptCount < 8) {
      setAppStatus({
        msg: t('status.lidarEditTooMuch'),
        type: 'error',
      });
      return 0;
    }

    pushLidarUndoSnapshot(cave);
    commitEditedLidarCave(result.cave, result.removedCount);
    return result.removedCount;
  }, [cave, commitEditedLidarCave, lang, pushLidarUndoSnapshot]);

  const selectLidarStrokePoints = useCallback(async (stroke: LidarScreenPoint[], existingMask?: Uint8Array | null) => {
    const cameraData = cameraStore.get();
    if (!cave?.points || cave.pointCount === 0 || !cameraData) return null;
    const canvas = getActiveViewerCanvas();
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const sampledStroke = downsampleStrokePoints(stroke, Math.max(4, lidarBrushSize * 0.35));
    return selectProjectedLidarPoints(
      cave,
      cameraData,
      { width: rect.width, height: rect.height },
      sampledStroke,
      lidarBrushSize,
      existingMask,
      opts.caveCalibrationOffset
    );
  }, [cave, getActiveViewerCanvas, lidarBrushSize, opts.caveCalibrationOffset]);

  const applyLidarEditStroke = useCallback((stroke: LidarScreenPoint[], mode: LidarEditMode) => {
    if (mode === 'off' || stroke.length === 0 || lidarEditBusy) return;
    if (!cameraStore.get()) {
      setAppStatus({
        msg: t('status.lidarCameraNotReady'),
        type: 'error',
      });
      return;
    }

    setLidarEditBusy(true);
    window.requestAnimationFrame(async () => {
      try {
        const selection = await selectLidarStrokePoints(stroke, mode === 'keep' ? lidarKeepMaskRef.current : null);
        if (currentCaveRef.current !== cave) return;
        if (!selection || selection.newlySelectedCount === 0) {
          setAppStatus({
            msg: t('status.lidarBrushEmpty'),
            type: 'info',
          });
          return;
        }

        if (mode === 'keep') {
          lidarKeepMaskRef.current = selection.mask;
          setLidarKeepSelectionCount(selection.selectedCount);
          setAppStatus({
            msg: fmt(t('status.lidarMarkedToKeep'), selection.selectedCount.toLocaleString()),
            type: 'info',
          });
          return;
        }

        const removed = applyLidarMaskEdit(selection.mask, false);
        if (removed > 0) {
          setAppStatus({
            msg: fmt(t('status.lidarEraserRemoved'), removed.toLocaleString()),
            type: 'success',
          });
        }
      } catch (error) {
        setAppStatus({
          msg: t('status.lidarEditFailed'),
          type: 'error',
        });
        console.warn('Failed to select LiDAR points:', error);
      } finally {
        setLidarEditBusy(false);
      }
    });
  }, [applyLidarMaskEdit, cave, lang, lidarEditBusy, selectLidarStrokePoints]);

  const applyLidarKeepSelection = useCallback(() => {
    const mask = lidarKeepMaskRef.current;
    if (!mask || lidarKeepSelectionCount === 0) {
      setAppStatus({
        msg: t('status.lidarMarkFirst'),
        type: 'info',
      });
      return;
    }

    const removed = applyLidarMaskEdit(mask, true);
    if (removed > 0) {
      clearLidarKeepSelection();
      setLidarEditMode('off');
      setAppStatus({
        msg: fmt(t('status.lidarKeptRemoved'), removed.toLocaleString()),
        type: 'success',
      });
    }
  }, [applyLidarMaskEdit, clearLidarKeepSelection, lang, lidarKeepSelectionCount]);

  const undoLidarEdit = useCallback(() => {
    const snapshot = lidarUndoCaveRef.current;
    if (!snapshot) return;
    const current = cave ? cloneLidarEditSnapshot(cave) : null;
    setCave(cloneLidarEditSnapshot(snapshot));
    lidarUndoCaveRef.current = current;
    clearLidarKeepSelection();
    setAnomalies([]);
    setActiveAnomalyId(null);
    setLidarPlanMapPreview(null);
    setAppStatus({
      msg: t('status.lidarEditUndone'),
      type: 'success',
    });
  }, [cave, clearLidarKeepSelection, lang]);

  const resetLidarEdits = useCallback(() => {
    const original = lidarOriginalCaveRef.current;
    if (!original) return;
    if (cave) pushLidarUndoSnapshot(cave);
    setCave(cloneLidarEditSnapshot(original));
    clearLidarKeepSelection();
    setLidarEditRemovedCount(0);
    setAnomalies([]);
    setActiveAnomalyId(null);
    setLidarPlanMapPreview(null);
    setAppStatus({
      msg: t('status.lidarRestored'),
      type: 'success',
    });
  }, [cave, clearLidarKeepSelection, lang, pushLidarUndoSnapshot]);

  const beginLidarEditStroke = useCallback((event: React.PointerEvent<HTMLElement>) => {
    if (lidarEditMode === 'off' || lidarEditBusy || !cave?.points || cave.pointCount === 0) return;
    const point = getLidarPointerPoint(event);
    if (!point) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    lidarActiveStrokeRef.current = [point];
    setLidarEditCursor(point);
    setLidarEditStroke([point]);
  }, [cave, getLidarPointerPoint, lidarEditBusy, lidarEditMode]);

  const moveLidarEditStroke = useCallback((event: React.PointerEvent<HTMLElement>) => {
    if (lidarActiveStrokeRef.current.length === 0) {
      const hoverPoint = getLidarPointerPoint(event);
      setLidarEditCursor(hoverPoint);
      return;
    }
    const point = getLidarPointerPoint(event);
    if (!point) return;
    event.preventDefault();
    const stroke = lidarActiveStrokeRef.current;
    const last = stroke[stroke.length - 1];
    const dx = point.x - last.x;
    const dy = point.y - last.y;
    if (dx * dx + dy * dy < 9) return;
    stroke.push(point);
    setLidarEditCursor(point);
    setLidarEditStroke([...stroke]);
  }, [getLidarPointerPoint]);

  const endLidarEditStroke = useCallback((event: React.PointerEvent<HTMLElement>) => {
    if (lidarActiveStrokeRef.current.length === 0) return;
    event.preventDefault();
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Pointer capture can already be released by the browser on touch cancellation.
    }
    const stroke = lidarActiveStrokeRef.current;
    lidarActiveStrokeRef.current = [];
    setLidarEditStroke([]);
    applyLidarEditStroke(stroke, lidarEditMode);
  }, [applyLidarEditStroke, lidarEditMode]);

  // ─── DEFINÍCIA ŠABLÓN (STITCH CAD & FIELDWORK) ───────────────────────────────
  const THEMES = {
    classic: {
      colorBackground:   '#050505',
      colorBackground2:  undefined,
      colorTraverse:     '#ffffff',
      colorSplay:        '#78909c',
      colorStations:     '#fbbf24',
      colorStationNames: '#fbbf24',
      colorStationAlt:   '#a5f3fc',
      showEntrances: true,
      showEntranceLabels: true,
      colorGrid:         '#224422',
      colorScraps:       '#cbd5e1',
      colorScrapsWire:   '#6a9fd8',
      colorTerrainWire:  '#6ab04c',
      colorBoundingBox:  '#990000',
      surfaceColor:      '#e2e8f0',
    },
    precision: {
      colorBackground:   '#103258', // Modrý technický gradient (hore)
      colorBackground2:  '#1d5b9b', // Svetlejšia modrá (dole)
      colorTraverse:     '#ffffff',
      colorSplay:        '#00d2ff', // Electric Cyan
      colorStations:     '#fbbf24',
      colorStationNames: '#f8fafc',
      colorStationAlt:   '#38bdf8',
      showEntrances: true,
      showEntranceLabels: true,
      colorGrid:         '#1e293b',
      colorScraps:       '#cbd5e1',
      colorScrapsWire:   '#00d2ff',
      colorTerrainWire:  '#10b981', // Subterranean Emerald
      colorBoundingBox:  '#ef4444',
      surfaceColor:      '#dee2f2',
    },
    light: {
      colorBackground:   '#f7f3eb', // Jemná svetlá piesková (hore)
      colorBackground2:  '#d5c4ad', // Tmavšia piesková (dole)
      colorTraverse:     '#0f2b48', // Centerline Survey Vectors (Dark Navy)
      colorSplay:        '#0284c7', // Volumetric rays
      colorStations:     '#ea580c',
      colorStationNames: '#1c1917',
      colorStationAlt:   '#0284c7',
      showEntrances: true,
      showEntranceLabels: true,
      colorGrid:         '#c2b3a0', // Teplá piesková mriežka
      colorScraps:       '#a89988',
      colorScrapsWire:   '#0284c7',
      colorTerrainWire:  '#059669',
      colorBoundingBox:  '#dc2626',
      surfaceColor:      '#ffffff',
    }
  }

  const applyTheme = (name: keyof typeof THEMES) => {
    setCurrentTheme(name)
    setOpts(prev => ({ ...prev, ...THEMES[name] }))
  }

  // The look the code driving the instance asked for: the dark one or the light one, with colours
  // of its own over it. The instance's own box takes the look too, before a model is shown.
  const hostTheme = hostSettings?.theme
  useEffect(() => {
    if (!hostTheme) return
    const name = hostTheme.base === 'light' ? 'light' : 'precision'
    setCurrentTheme(name)
    // Only the look's colours: what is shown (its entrances and their labels) stays the host's.
    const colours = Object.fromEntries(Object.entries(THEMES[name]).filter(([key]) => !key.startsWith('show'))) as Partial<ViewerOptions>
    setOpts(prev => ({ ...prev, ...colours, colorTraverseTube: undefined, ...themeColours(hostTheme) }))
    const anchor = anchorRef.current
    if (isInShadowRoot(anchor)) instanceElement(anchor).classList.toggle('theme-light', name === 'light')
  }, [hostTheme])

  const fileInputRef = useRef<HTMLInputElement>(null)
  const textureFileInputRef = useRef<HTMLInputElement>(null)
  const tiffFileInputRef = useRef<HTMLInputElement>(null)
  const tfwFileInputRef = useRef<HTMLInputElement>(null)
  const calibFileInputRef = useRef<HTMLInputElement>(null)

  const getProjectProjection = useCallback(() => {
    if (!cave) return null
    for (const label of cave.stationLabels) {
      if (label.gps?.epsg === 'S-JTSK Křovák') return SJTSK_DEF
      if (label.gps?.zone) {
        return `+proj=utm +zone=${label.gps.zone} +ellps=WGS84 +datum=WGS84 +units=m +no_defs`
      }
    }
    return null
  }, [cave])

  const shiftTexture = (dx: number, dy: number) => {
    setOpts(p => ({
      ...p,
      surfaceTextureOffset: { x: p.surfaceTextureOffset.x + dx, y: p.surfaceTextureOffset.y + dy }
    }))
  }

  const handleTextureFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    
    const url = trackObjectUrl(URL.createObjectURL(file))
    setOpts(p => {
      clearSurfaceTextureUrl(p.surfaceTextureUrl)
      return { 
        ...p, 
        surfaceTextureUrl: url,
        surfaceTextureSource: 'custom',
        showSurfaceTexture: true 
      }
    })
  }

  const shiftCave = (dx: number, dy: number, dz: number) => {
    setOpts(p => ({
      ...p,
      caveCalibrationOffset: { 
        x: p.caveCalibrationOffset.x + dx, 
        y: p.caveCalibrationOffset.y + dy,
        z: p.caveCalibrationOffset.z + dz 
      }
    }))
  }

  const downloadGeneratedTexture = () => {
    if (!downloadableTexture) return;
    const { dataUrl, bbox } = downloadableTexture;

    // Download Image
    const aImg = document.createElement('a');
    aImg.href = dataUrl;
    aImg.download = `povrch_textura_${opts.surfaceTextureSource}.${imageExtensionFromDataUrl(dataUrl)}`;
    aImg.click();

    // Create a .txt file with calibration bbox data
    const calibText = `S-JTSK Bounding Box (Krovak EPSG:5514)\nminX, minY, maxX, maxY\n${bbox}\n\nTento súbor sa dá neskôr použiť na ručnú kalibráciu pre túto vygenerovanú textúru v CaveViewer aplikácii.`;
    const blob = new Blob([calibText], { type: 'text/plain;charset=utf-8' });
    const aTxt = document.createElement('a');
    const txtUrl = URL.createObjectURL(blob);
    aTxt.href = txtUrl;
    aTxt.download = `povrch_textura_${opts.surfaceTextureSource}_calib.txt`;
    aTxt.click();
    setTimeout(() => URL.revokeObjectURL(txtUrl), 0);
  }

  const handleCalibFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !cave) return
    const reader = new FileReader()
    reader.onload = (ev) => {
      const text = ev.target?.result as string
      const sjtskBbox = parseSjtskBboxCalibrationText(text)
      if (sjtskBbox && cave.surfaces?.[0]) {
        const calibration = createSurfaceTextureCalibrationFromSjtskBbox(cave.surfaces[0], sjtskBbox)
        if (calibration) {
          setOpts(p => ({
            ...p,
            surfaceTextureCalibration: calibration,
            surfaceTextureSource: 'custom',
            showSurfaceTexture: true
          }))
        }
        return
      }

      // Match [x1 y1 lat1 lon1 x2 y2 lat2 lon2]
      const match = text.match(/\[\s*([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\s*\]/)
      if (match) {
        const [_, x1, y1, lat1, lon1, x2, y2, lat2, lon2] = match.map(Number)
        const proj = getProjectProjection()
        if (proj) {
          const m1 = proj4("WGS84", proj, [lon1, lat1])
          const m2 = proj4("WGS84", proj, [lon2, lat2])
          setOpts(p => ({
            ...p,
            surfaceTextureCalibration: {
              source: 'therion',
              p1: { x: x1, y: y1, lat: lat1, lon: lon1, mx: m1[0], my: m1[1] },
              p2: { x: x2, y: y2, lat: lat2, lon: lon2, mx: m2[0], my: m2[1] }
            },
            surfaceTextureSource: 'custom',
            showSurfaceTexture: true
          }))
        }
      }
    }
    reader.readAsText(file)
  }
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const lastClickRef = useRef<{time: number, idx: number}>({time: 0, idx: -1})

  const handleStationClick = useCallback((idx: number, screenX: number, screenY: number, ctrlKey: boolean, point?: Vec3, pointer?: string) => {
    if (!cave) return
    const now = Date.now()
    if (idx >= 0 && now - lastClickRef.current.time < 300 && lastClickRef.current.idx === idx) {
      return 
    }
    lastClickRef.current = { time: now, idx }

    const resolved = resolveStationPosition(cave, idx, point)
    if (!resolved) return
    const sl = cave.stationLabels[idx]
    const ox = resolved.position.x + cave.centerOffset.x
    const oy = resolved.position.y + cave.centerOffset.y
    const alt = resolved.position.z + cave.centerOffset.z
    const name = resolved.name

    // Filter interaction
    const isPolygon = resolved.station
    if (!isMeasuringMode && !ctrlKey && !isPolygon && !point) return

    let gps: { lat: number; lon: number; zone?: number; epsg?: string } | null = null;
    gps = sl?.gps ?? tryUtmToWgs84(ox, oy);
    if (!gps) {
      gps = tryJtskToWgs84(ox, oy);
    }

    const depthInfo = calculateStationDepths(
      cave,
      { x: ox, y: oy, z: alt },
      { caveCalibrationOffset: opts.caveCalibrationOffset, surfaceOffset: opts.surfaceOffset }
    )

    const closestPosCentered = depthInfo.closestSurfWorld ? {
      x: depthInfo.closestSurfWorld.x - cave.centerOffset.x,
      y: depthInfo.closestSurfWorld.y - cave.centerOffset.y,
      z: depthInfo.closestSurfWorld.z - cave.centerOffset.z,
    } : null

    const closestGps = depthInfo.closestSurfWorld ? (
      worldToWgs84(depthInfo.closestSurfWorld.x, depthInfo.closestSurfWorld.y, { x: ox, y: oy, gps: gps || undefined })
    ) : null

    // A hosted viewer reports only the stations its reader lists: a host stores what it is told.
    if (resolved.station && isStationPoint(sl)) {
      if (!__LV_LIBRARY__) postToHost({ type: 'lochviewer:station', name: sl.name, x: ox, y: oy, z: alt })
      link?.reports.station?.(describeStation(sl, { x: ox, y: oy, z: alt }, pointer))
    }

    const newSt: SelStation = { 
      idx, name, origX: ox, origY: oy, altitude: alt, gps,
      distToSurf: depthInfo.distToSurf,
      surfaceZ: depthInfo.surfaceZ,
      closestSurfDist: depthInfo.closestSurfDist,
      closestSurfPos: closestPosCentered,
      closestSurfWorld: depthInfo.closestSurfWorld,
      closestSurfAltitude: depthInfo.closestSurfAltitude,
      closestHorizontalDist: depthInfo.closestHorizontalDist,
      closestSurfGps: closestGps,
      denivEntrance: depthInfo.denivEntrance,
      refStationName: depthInfo.refStationName,
      refStationType: depthInfo.refStationType,
      entranceAlt: depthInfo.entranceAlt,
      screenX, screenY,
      pos: resolved.position,
      centerX: cave.centerOffset.x, centerY: cave.centerOffset.y, centerZ: cave.centerOffset.z
    }
    
    setSelectedStations(prev => {
      if (measurementMode === 'off' && !ctrlKey) return [newSt]
      if (measurementMode === 'distance') {
        if (prev.length >= 2) return [prev[0], newSt]
        return [...prev, newSt]
      }
      if (measurementMode === 'polygon') {
        const isDuplicate = prev.some(p => Math.abs(p.origX - newSt.origX) < 0.001 && Math.abs(p.origY - newSt.origY) < 0.001 && Math.abs(p.altitude - newSt.altitude) < 0.001)
        if (isDuplicate) return prev
        return [...prev, newSt]
      }
      return [newSt]
    })
    if (measurementMode === 'off') {
      setShowStationCard(true)
    }
  }, [cave, isMeasuringMode, measurementMode, opts.caveCalibrationOffset, opts.surfaceOffset]);

  useEffect(() => {
    if (!profilePicking) return
    if (measurementMode !== 'distance') { setProfilePicking(false); return }
    if (selectedStations.length !== 2) return
    setActiveProfilePoints([...selectedStations])
    setOpts(p => ({ ...p, showProfileClipping: true, profileClipOffset: 0 }))
    setProfilePicking(false)
    setMeasurementMode('off')
    setSelectedStations([])
  }, [profilePicking, measurementMode, selectedStations])

  useEffect(() => {
    if (!cave || selectedStations.length !== 2) {
      setSelectedSegmentProfile(null);
      return;
    }
    
    const s1 = selectedStations[0];
    const s2 = selectedStations[1];
    
    let activeSegment: any = null;
    if (cave.segments) {
      activeSegment = cave.segments.find((s: any) => 
        (s.from?.name === s1.name && s.to?.name === s2.name) ||
        (s.from?.name === s2.name && s.to?.name === s1.name)
      );
    }
    
    if (!activeSegment) {
      activeSegment = {
        from: s1.pos,
        to: s2.pos,
        fromLrud: undefined,
        toLrud: undefined,
        type: 'cave'
      };
    }
    
    let cancelled = false;
    setSelectedSegmentProfile(null);
    import('@shared/utils/speleoAnalysis').then(({ calculateVolumeAndProfile }) => {
      if (!cancelled) setSelectedSegmentProfile(calculateVolumeAndProfile(activeSegment, cave));
    }).catch(e => {
      if (cancelled) return;
      console.warn("Failed to calculate segment profile:", e);
      setSelectedSegmentProfile(null);
    });
    return () => { cancelled = true; };
  }, [selectedStations, cave]);

  const handleSurfaceClick = useCallback((origX: number, origY: number, altitude: number, screenX: number, screenY: number, ctrlKey: boolean = false) => {
    if (!cave || (!isMeasuringMode && !ctrlKey)) return // Klik na terén berieme IBA v režime merania alebo s CTRL
    const now = Date.now()
    if (now - lastClickRef.current.time < 300 && lastClickRef.current.idx === -1) return
    lastClickRef.current = { time: now, idx: -1 }

    let gps: { lat: number; lon: number; zone?: number; epsg?: string } | null = null;
    gps = tryUtmToWgs84(origX, origY);
    if (!gps) {
      gps = tryJtskToWgs84(origX, origY);
    }

    const depthInfo = calculateStationDepths(
      cave,
      { x: origX, y: origY, z: altitude },
      { caveCalibrationOffset: opts.caveCalibrationOffset, surfaceOffset: opts.surfaceOffset }
    )

    const sid = `Z${surfNextId.current++}`
    const surfPos = {
      x: origX - cave.centerOffset.x - opts.caveCalibrationOffset.x,
      y: origY - cave.centerOffset.y - opts.caveCalibrationOffset.y,
      z: altitude - cave.centerOffset.z - opts.caveCalibrationOffset.z
    }
    const newSt: SelStation = {
      idx: -1,
      name: sid,
      origX, origY, altitude,
      gps,
      distToSurf: 0,
      surfaceZ: altitude,
      closestSurfDist: 0,
      closestSurfPos: surfPos,
      closestSurfWorld: { x: origX, y: origY, z: altitude },
      closestSurfAltitude: altitude,
      closestHorizontalDist: 0,
      closestSurfGps: gps,
      denivEntrance: depthInfo.denivEntrance,
      refStationName: depthInfo.refStationName,
      refStationType: depthInfo.refStationType,
      entranceAlt: depthInfo.entranceAlt,
      screenX, screenY,
      pos: surfPos,
      centerX: cave.centerOffset?.x || 0, centerY: cave.centerOffset?.y || 0, centerZ: cave.centerOffset?.z || 0
    }
    
    setSurfPointCache(prev => ({ ...prev, [sid]: newSt }))

    setSelectedStations(prev => {
      if (measurementMode === 'off' && !ctrlKey) return [newSt]
      if (measurementMode === 'distance') {
        if (prev.length >= 2) return [prev[0], newSt]
        return [...prev, newSt]
      }
      if (measurementMode === 'polygon') {
        const isDuplicate = prev.some(p => Math.abs(p.origX - newSt.origX) < 0.001 && Math.abs(p.origY - newSt.origY) < 0.001 && Math.abs(p.altitude - newSt.altitude) < 0.001)
        if (isDuplicate) return prev
        return [...prev, newSt]
      }
      return [newSt]
    })
    if (measurementMode === 'off') {
      setShowStationCard(true)
    }
  }, [cave, isMeasuringMode, measurementMode, opts.caveCalibrationOffset, opts.surfaceOffset])

  useEffect(() => {
    if (selectedStations.length > 0) {
      setMan1(selectedStations[0].name)
      if (selectedStations.length > 1) setMan2(selectedStations[1].name)
      else setMan2('')
    } else {
      setMan1('')
      setMan2('')
    }
  }, [selectedStations])

  const handleUpdateGps = useCallback((stIdx: number, lat: number, lon: number, alt: number) => {
    if (!cave) return
    
    // 1. Získaj cieľovú polohu v JTSK
    const jtsk = wgs84ToJtsk(lat, lon)
    if (!jtsk) return
    const [tx, ty] = jtsk

    // Získaj referenčný bod (buď stanica, alebo klik na terén/PLY)
    let refPos: Vec3 | null = null
    if (stIdx >= 0 && cave.stationLabels[stIdx]) {
      refPos = cave.stationLabels[stIdx].pos
    } else {
      const sel = selectedStations.find(s => s.idx === stIdx)
      if (sel) refPos = sel.pos
    }
    if (!refPos) return

    // 2. Vypočítaj nový globálny offset modelu (georeferencovanie)
    // origX = pos.x + offset.x -> offset.x = targetX - pos.x
    // origY = pos.y + offset.y -> offset.y = targetY - pos.y
    // alt   = pos.z + offset.z -> offset.z = altitude - pos.z
    const newOffsetX = tx - refPos.x
    const newOffsetY = ty - refPos.y
    const newOffsetZ = alt - refPos.z
    const newCenterOffset = { x: newOffsetX, y: newOffsetY, z: newOffsetZ }

    // 3. Prepočítaj VŠETKY stationLabels (georeferencujeme celý model)
    const newStationLabels = cave.stationLabels.map(sl => {
      const ox = sl.pos.x + newOffsetX
      const oy = sl.pos.y + newOffsetY
      const newAlt = sl.pos.z + newOffsetZ
      const newGps = tryJtskToWgs84(ox, oy)
      return {
        ...sl,
        gps: newGps || null,
        altitude: newAlt
      }
    })

    // 4. Aktualizuj povrchy (surfaces)
    const newSurfaces = cave.surfaces.map(s => ({
      ...s,
      centerOffset: newCenterOffset
    }))

    const updatedCave: ParsedCave = { 
      ...cave, 
      centerOffset: newCenterOffset, 
      stationLabels: newStationLabels,
      surfaces: newSurfaces
    }

    setCave(updatedCave)
    
    // 5. Aktualizácia vybraných staníc pre okamžitú odozvu v UI
    setSelectedStations(prev => prev.map(s => {
      const ox = s.pos.x + newOffsetX
      const oy = s.pos.y + newOffsetY
      const altNew = s.pos.z + newOffsetZ
      const gpsNew = tryJtskToWgs84(ox, oy) || tryUtmToWgs84(ox, oy)
      
      const depthInfo = calculateStationDepths(
        updatedCave,
        { x: ox, y: oy, z: altNew },
        { caveCalibrationOffset: opts.caveCalibrationOffset, surfaceOffset: opts.surfaceOffset }
      )

      const closestPosCentered = depthInfo.closestSurfWorld ? {
        x: depthInfo.closestSurfWorld.x - newOffsetX,
        y: depthInfo.closestSurfWorld.y - newOffsetY,
        z: depthInfo.closestSurfWorld.z - newOffsetZ,
      } : null

      const closestGps = depthInfo.closestSurfWorld ? (
        worldToWgs84(depthInfo.closestSurfWorld.x, depthInfo.closestSurfWorld.y, { x: ox, y: oy, gps: gpsNew || undefined })
      ) : null

      return { 
        ...s, 
        origX: ox, 
        origY: oy, 
        altitude: altNew, 
        gps: gpsNew || null,
        distToSurf: depthInfo.distToSurf,
        surfaceZ: depthInfo.surfaceZ,
        closestSurfDist: depthInfo.closestSurfDist,
        closestSurfPos: closestPosCentered,
        closestSurfWorld: depthInfo.closestSurfWorld,
        closestSurfAltitude: depthInfo.closestSurfAltitude,
        closestHorizontalDist: depthInfo.closestHorizontalDist,
        closestSurfGps: closestGps,
        denivEntrance: depthInfo.denivEntrance,
        refStationName: depthInfo.refStationName,
        refStationType: depthInfo.refStationType,
        entranceAlt: depthInfo.entranceAlt,
        centerX: newOffsetX,
        centerY: newOffsetY,
        centerZ: newOffsetZ
      }
    }))
  }, [cave, selectedStations, opts.caveCalibrationOffset, opts.surfaceOffset])

  const stationMeta = new Map<number, { name: string; z: number; isEntrance?: boolean }>()
  const findStationByName = (name: string): SelStation | null => {
    if (!name) return null
    if (surfPointCache[name]) return surfPointCache[name]
    if (!cave) return null
    const idx = cave.stationLabels.findIndex((sl: StationLabel) => sl.name.toLowerCase() === name.toLowerCase())
    if (idx === -1) return null

    const sl = cave.stationLabels[idx]
    const origX = sl.pos.x + (cave.centerOffset?.x || 0)
    const origY = sl.pos.y + (cave.centerOffset?.y || 0)
    const altitude = sl.altitude

    const gps = tryUtmToWgs84(origX, origY) || tryJtskToWgs84(origX, origY) || null

    const depthInfo = calculateStationDepths(
      cave,
      { x: origX, y: origY, z: altitude },
      { caveCalibrationOffset: opts.caveCalibrationOffset, surfaceOffset: opts.surfaceOffset }
    )

    const closestPosCentered = depthInfo.closestSurfWorld ? {
      x: depthInfo.closestSurfWorld.x - (cave.centerOffset?.x || 0),
      y: depthInfo.closestSurfWorld.y - (cave.centerOffset?.y || 0),
      z: depthInfo.closestSurfWorld.z - (cave.centerOffset?.z || 0),
    } : null

    const closestGps = depthInfo.closestSurfWorld ? (
      worldToWgs84(depthInfo.closestSurfWorld.x, depthInfo.closestSurfWorld.y, { x: origX, y: origY, gps: gps || undefined })
    ) : null

    return { 
      idx, name: sl.name, origX, origY, altitude, gps,
      distToSurf: depthInfo.distToSurf,
      surfaceZ: depthInfo.surfaceZ,
      closestSurfDist: depthInfo.closestSurfDist,
      closestSurfPos: closestPosCentered,
      closestSurfWorld: depthInfo.closestSurfWorld,
      closestSurfAltitude: depthInfo.closestSurfAltitude,
      closestHorizontalDist: depthInfo.closestHorizontalDist,
      closestSurfGps: closestGps,
      denivEntrance: depthInfo.denivEntrance,
      refStationName: depthInfo.refStationName,
      refStationType: depthInfo.refStationType,
      entranceAlt: depthInfo.entranceAlt,
      screenX: window.innerWidth/2 - 140, screenY: window.innerHeight/2 - 150,
      pos: sl.pos,
      centerX: cave.centerOffset?.x || 0, centerY: cave.centerOffset?.y || 0, centerZ: cave.centerOffset?.z || 0
    }
  }

  const execManualMeasure = () => {
    const s1 = findStationByName(man1.trim())
    const s2 = findStationByName(man2.trim())
    if (!s1 || !s2) {
      setErrorMsg(t('errors.pointsNotFound'))
      setTimeout(() => setErrorMsg(null), 3500)
    } else {
      setSelectedStations([s1, s2])
      setShowStationCard(true)
    }
  }

  // particle background
  useEffect(() => {
    if ((appState !== 'welcome' && appState !== 'error') || !showStart) return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const resize = () => { const box = instanceSize(canvas); canvas.width = box.width; canvas.height = box.height }
    resize()
    window.addEventListener('resize', resize)

    type P = { x: number; y: number; vx: number; vy: number; r: number; a: number }
    const pts: P[] = Array.from({ length: 55 }, () => ({
      x: Math.random() * canvas.width, y: Math.random() * canvas.height,
      vx: (Math.random() - 0.5) * 0.25, vy: (Math.random() - 0.5) * 0.25,
      r: Math.random() * 1.4 + 0.4, a: Math.random() * 0.4 + 0.08,
    }))

    let id: number
    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      pts.forEach(p => {
        p.x += p.vx; p.y += p.vy
        if (p.x < 0) p.x = canvas.width; if (p.x > canvas.width) p.x = 0
        if (p.y < 0) p.y = canvas.height; if (p.y > canvas.height) p.y = 0
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(99,179,237,${p.a})`; ctx.fill()
      })
      id = requestAnimationFrame(draw)
    }
    draw()
    return () => {
      cancelAnimationFrame(id); window.removeEventListener('resize', resize)
      // A driven instance may go on showing this canvas with nothing over it.
      if (link) ctx.clearRect(0, 0, canvas.width, canvas.height)
    }
  }, [appState, showStart])

  const getExt = (name: string) => '.' + name.split('.').pop()!.toLowerCase()

  // One model is read at a time: a newer one, or the instance going away, ends the reading of the
  // one before.
  const parserWorkerRef = useRef<Worker | null>(null)
  useEffect(() => () => { parserWorkerRef.current?.terminate(); parserWorkerRef.current = null }, [])
  const runParserWorker = useCallback((buffer: ArrayBuffer, ext: string, onProgress: (msg: string, fraction?: number) => void, onFraction?: (fraction: number) => void): Promise<ParsedCave> => {
    return new Promise((resolve, reject) => {
      parserWorkerRef.current?.terminate()
      let worker: Worker
      try {
        worker = startWorker(anchorRef.current, 'parser');
      } catch (err) {
        reject(new LoadFailure('worker_failed', err instanceof Error ? err.message : String(err)));
        return;
      }
      parserWorkerRef.current = worker
      const end = () => {
        worker.terminate();
        if (parserWorkerRef.current === worker) parserWorkerRef.current = null;
      };
      worker.onmessage = (e) => {
        if (e.data.type === 'done') resolve(e.data.cave);
        else if (e.data.type === 'progress') { if (e.data.message) onProgress(e.data.message, e.data.fraction); else onFraction?.(e.data.fraction) }
        // The reader gave up on the bytes: the file's fault.
        else reject(new LoadFailure('unreadable', e.data.error || 'Worker parsing failed'));
        if (e.data.type === 'done' || e.data.type === 'error') end();
      };
      // The worker did not start, or broke outside the reader: not the file's fault.
      worker.onerror = (err) => {
        reject(new LoadFailure('worker_failed', (err as ErrorEvent).message || 'The reader could not be started'));
        end();
      };
      worker.postMessage({ buffer, ext }, [buffer]);
    });
  }, []);

  // What a viewer drops the moment it is hosted: a map source or Mapbox terrain chosen while it was
  // the standalone application, and a terrain download still in flight. Its texture download is
  // stopped by the source going back to the model's own image.
  const leaveMapServices = useCallback(() => {
    dmrDownloadRef.current?.abort()
    dmrDownloadRef.current = null
    setOpts(prev => prev.surfaceTextureSource === 'custom' && !prev.showMapboxTerrain
      ? prev
      : { ...prev, surfaceTextureSource: 'custom', showMapboxTerrain: false })
  }, [])

  const processCaveData = useCallback((parsed: ParsedCave, buffer?: ArrayBuffer, fileExt?: string) => {
    if (isHosted()) leaveMapServices()
    let hasBitmap = false
    if (parsed.surfaces) {
      parsed.surfaces.forEach((s: CaveSurface) => {
        if (s.bitmapData && s.bitmapMimeType) {
          const blob = new Blob([s.bitmapData as any], { type: s.bitmapMimeType })
          s.bitmapUrl = trackObjectUrl(URL.createObjectURL(blob))
          hasBitmap = true
        }
      })
    }

    revokeCaveObjectUrls(lidarOriginalCaveRef.current)
    const effectiveExt = (fileExt || loadedFile?.ext || '').toLowerCase()
    const isLox = effectiveExt === '.lox'
    const isPLY = isPlyLidarData(effectiveExt || undefined, parsed)
    lidarUndoCaveRef.current = null
    lidarKeepMaskRef.current = null
    setLidarKeepSelectionCount(0)
    setLidarEditRemovedCount(0)
    setLidarEditMode('off')

    // NextGen support: Create Blob URL for point cloud data for PLY files
    if (isPLY && buffer) {
      const blob = new Blob([buffer], { type: 'application/octet-stream' });
      parsed.pointCloudUrl = trackObjectUrl(URL.createObjectURL(blob));
    }
    lidarOriginalCaveRef.current = isPLY ? cloneLidarEditSnapshot(parsed) : null

    setCave(prev => {
      revokeCaveObjectUrls(prev)
      return parsed
    })
    setOpts(prev => {
      const hasBit = !!(hasBitmap)
      const hasSurface = !!(parsed.hasSurface || (parsed.surfaces && parsed.surfaces.length > 0))
      clearSurfaceTextureUrl(prev.surfaceTextureUrl)
      // A driven instance keeps the options its host gave it, whatever the format of the next model.
      if (isLox && !link) {
        return {
          ...prev,
          engine: 'v1',
          clippingHeight: parsed.bounds.max.z + (parsed.centerOffset?.z || 0),
          // LOX fast-load defaults: only cave walls + polygon traverse + surface (texture if embedded, else shaded)
          showScraps: true,
          scrapsSolid: true,
          showCenterline: true,
          showTraverse: true,
          showSurfaceMesh: hasSurface && !hasBit,
          showSurfaceTexture: hasBit,
          ...(hasBit ? { surfaceTextureSource: 'custom' as const } : {}),
          // Disable all secondary overlays by default
          showSurfaceNetwork: false,
          showSurfaceMeshWire: false,
          showContours: false,
          showContourLabels: false,
          showSurfaceClippingEdges: false,
          showStations: false,
          showFixedStations: false,
          showStationNames: false,
          showStationAlt: false,
          showSplay: false,
          showEntrances: false,
          showEntranceLabels: false,
          showGrid: false,
          showGizmo: false,
          showBoundingBox: false,
          scrapsWireframe: false,
          scrapsAltitude: false,
          smoothScraps: false,
          accurateScraps: false,
          showRenderCave: false,
          enableSplayWalls: false,
          enableEDL: false,
          showClipping: false,
          showProfileClipping: false,
          showClippingEdges: false,
          showMapboxTerrain: false,
          useSurfaceNet: false,
          autoRotate: false,
          surfaceTextureUrl: null,
          surfaceTextureCalibration: null,
          surfaceTextureOffset: { x: 0, y: 0 },
        }
      }
      return { 
        ...prev, 
        engine: isPLY ? prev.engine : 'v1',
        clippingHeight: parsed.bounds.max.z + (parsed.centerOffset?.z || 0),
        // Pre PLY zapneme steny a vypneme stanice/merania
        showScraps: isPLY ? true : prev.showScraps,
        showStations: isPLY ? false : prev.showStations,
        showTraverse: isPLY ? false : prev.showTraverse,
        showSplay: isPLY ? false : prev.showSplay,
        scrapsSolid: true,
        scrapsAltitude: false,
        scrapsWireframe: false,
        // Necháme zapnutý mesh (tieňovaný model) ako podklad, kým sa načíta textúra
        showSurfaceMesh: true,
        showSurfaceTexture: hasBit,
        showSurfaceNetwork: false,
        surfaceTextureUrl: null,
        surfaceTextureCalibration: null,
        surfaceTextureOffset: { x: 0, y: 0 }
      }
    })
  }, [clearSurfaceTextureUrl, revokeCaveObjectUrls, trackObjectUrl, leaveMapServices])

  // Each load takes the next number. A load that is no longer the latest stops where it stands
  // and changes nothing more, so that of two models asked for in a row the second is the one shown.
  const loadSeqRef = useRef(0)
  // The load the driving code is told the outcome of: one it asked for (with its number), or one
  // the reader started with the application's own controls.
  const hostOpenRef = useRef<{ seq: number; openId?: number; report?: ReturnType<typeof describeModel> } | null>(null)
  // A load of the driving code's that another one takes the place of is answered, not left waiting.
  const startReportedLoad = useCallback((seq: number, openId?: number) => {
    const before = hostOpenRef.current
    hostOpenRef.current = link ? { seq, openId } : null
    if (before?.openId !== undefined && openId === undefined) link?.reports.overtaken?.(before.openId)
  }, [link])
  const [shownLoad, setShownLoad] = useState(0)
  // What the code driving the instance reads back at once: whether a model is shown, and which.
  const appStateRef = useRef(appState)
  appStateRef.current = appState
  const shownModelRef = useRef<ShownModel | null>(null)
  // Driven by a host: the layers a point cloud or a mesh turns off, as the host had them, to be
  // given back with the next survey model.
  const surveyLayersRef = useRef<Partial<ViewerOptions> | null>(null)

  const handleFile = useCallback(async (file: File, openId?: number) => {
    const ext = getExt(file.name)
    if (!['.lox', '.3d', '.plt', '.ply', '.stl', '.tif', '.tiff'].includes(ext)) {
      setErrorMsg(fmt(t('errors.unsupportedFormat'), ext))
      return
    }

    clearLoadMarks()
    markLoad('file-selected')

    if (ext === '.tif' || ext === '.tiff') {
      handleTiffFile(file);
      return;
    }

    // PLY is a point-cloud workflow; STL is a mesh/scrap workflow and belongs to v1 wall rendering.
    setSelectedStations([])
    setMeasurementMode('off')
    if (link) {
      if (ext === '.ply' || ext === '.stl') {
        if (!surveyLayersRef.current) {
          const { showStations, showTraverse, showSplay, showScraps } = optsRef.current
          surveyLayersRef.current = { showStations, showTraverse, showSplay, showScraps }
        }
      } else if (surveyLayersRef.current) {
        const layers = surveyLayersRef.current
        surveyLayersRef.current = null
        setOpts(prev => ({ ...prev, ...layers }))
      }
    }
    if (ext === '.ply' || ext === '.stl') {
      const isStl = ext === '.stl';
      setOpts(prev => ({ 
        ...prev, 
        engine: getPreferredEngineForFile(ext),
        pointCloudSize: getDefaultPointCloudSize(ext, file.size),
        pointCloudBrightness: 1.2,
        ...(isStl ? {
          showScraps: true,
          scrapsSolid: true,
          scrapsWireframe: false,
          scrapsAltitude: false,
          scrapsRelief: 0.55,
          scrapsViewMode: 'all',
          scrapsHeightThreshold: 0.1,
          scrapsAngleThreshold: 0.0,
          scrapsSectionWidth: 0.08,
          scrapsOpacity: 1.0,
          showRenderCave: false,
          smoothScraps: false,
          accurateScraps: false,
          showStations: false,
          showTraverse: false,
          showSplay: false,
        } : {})
      }))
    } else {
      setOpts(prev => ({ ...prev, engine: 'v1' }))
    }

    const seq = ++loadSeqRef.current
    const latest = () => seq === loadSeqRef.current
    startReportedLoad(seq, openId)
    // The model on screen goes as the next one starts loading.
    if (appStateRef.current === 'viewer') link?.reports.closed?.()
    shownModelRef.current = null
    // Which part of a load the driving code asked for is under way.
    const phase = (name: 'reading' | 'parsing' | 'building', fraction?: number) => {
      if (openId !== undefined && latest()) link?.reports.progress?.(openId, name, fraction)
    }

    setErrorMsg(null)
    setLoadedFile({ name: file.name, size: file.size, ext })
    setAppState('loading')
    setProgress(10)

    try {
      setLoadingStatus('loading_file')
      phase('reading')

      markLoad('file-read-start')
      const buf = await file.arrayBuffer()
      if (!latest()) return
      markLoad('file-read-end')
      setLastLoadedBuffer(buf)
      setProgress(50)
      phase('parsing')

      // We use a clone for the worker because it will be transferred
      markLoad('buffer-copy-start')
      const workerBuf = buf.slice(0)
      markLoad('buffer-copy-end')
      markLoad('parse-start')
      const parsed = await runParserWorker(workerBuf, ext, setLoadingStatus, fraction => phase('parsing', fraction))
      if (!latest()) return
      markLoad('parse-end')
      phase('building')

      setLoadingStatus('finalizing')
      setProgress(95)

      if (parsed.segments.length === 0 && parsed.stations.length === 0 && parsed.pointCount === 0) {
        throw new LoadFailure('empty_model', t('errors.emptyModel'), 'the file holds no leg, station or point')
      }

      processCaveData(parsed, buf, ext)
      shownModelRef.current = { openId, name: file.name, format: ext, cave: parsed }
      if (hostOpenRef.current?.seq === seq) hostOpenRef.current.report = describeModel(file.name, ext, parsed)
      setTimeout(() => {
        if (!latest()) return
        setProgress(100)
        setTimeout(() => { if (latest()) { setAppState('viewer'); setShownLoad(seq) } }, 200)
      }, 100)
    } catch (e: any) {
      if (!latest()) return
      console.error(e)
      setErrorMsg(fmt(t('errors.loadFailed'), e?.message || String(e)))
      setAppState('error')
      const hostOpen = hostOpenRef.current
      if (hostOpen?.seq === seq) {
        hostOpenRef.current = null
        const code = e instanceof LoadFailure ? e.code : 'internal'
        const detail = e instanceof LoadFailure ? e.detail : e?.message || String(e)
        if (hostOpen.openId === undefined) link?.reports.readerFailed?.(code, detail)
        else link?.reports.failed?.(hostOpen.openId, code, detail)
      }
    }
  }, [])

  // The driving code is told a model is loaded once the application shows it, not when its bytes
  // were read.
  useEffect(() => {
    const hostOpen = hostOpenRef.current
    if (!hostOpen || hostOpen.seq !== shownLoad || !hostOpen.report) return
    hostOpenRef.current = null
    if (hostOpen.openId === undefined) link?.reports.readerLoaded?.(hostOpen.report)
    else link?.reports.loaded?.(hostOpen.openId, hostOpen.report)
  }, [shownLoad])

  // What the driving code has asked to be marked and hidden on the model shown. Both start afresh
  // with each model.
  const [markedStation, setMarkedStation] = useState<number | null>(null)
  const [hiddenSurveys, setHiddenSurveys] = useState<ReadonlySet<number>>(() => new Set())
  useEffect(() => {
    setMarkedStation(null)
    setHiddenSurveys(new Set())
  }, [cave])
  const sectionHidden = useMemo(() => cave && hiddenSurveys.size > 0 ? sectionMask(cave, hiddenSurveys) : null, [cave, hiddenSurveys])

  // The camera of the model drawn, while there is one.
  const cameraDriverRef = useRef<CameraDriver | null>(null)
  const cameraLink = useMemo<CameraLink | undefined>(() => link ? {
    register: driver => { cameraDriverRef.current = driver },
    rested: (pose, reason) => link.reports.view?.(pose, reason),
    readerMoved: () => {
      // The slow turn stops when the reader moves the model.
      if (optsRef.current.autoRotate) {
        optsRef.current = { ...optsRef.current, autoRotate: false }
        setOpts(prev => ({ ...prev, autoRotate: false }))
      }
    },
    drawn: () => link.reports.drawn?.(shownModelRef.current?.openId),
  } : undefined, [link])
  const reportLeg = useMemo(() => link ? (segment: number, pointer: string) => {
    const shownCave = shownModelRef.current?.cave
    if (shownCave?.segments[segment]) link.reports.leg?.(describeLeg(shownCave, shownCave.segments[segment], pointer))
  } : undefined, [link])
  const reportEntrance = useMemo(() => link ? (station: number, label: string, pointer: string) => {
    const shownCave = shownModelRef.current?.cave
    const sl = shownCave?.stationLabels[station]
    if (!shownCave || !sl) return
    const c = shownCave.centerOffset
    link.reports.entrance?.(describeStation(sl, { x: sl.pos.x + c.x, y: sl.pos.y + c.y, z: sl.pos.z + c.z }, pointer), label)
  } : undefined, [link])

  // The options, whenever they change, so that the driving code can tell what the reader changed.
  useEffect(() => { link?.reports.options?.(opts) }, [link, opts])

  // The mount element in the whole screen: asked for, and followed when it changes by any way.
  const hostElement = useCallback(() => {
    const root = instanceRoot(anchorRef.current)
    return root instanceof ShadowRoot ? root.host as HTMLElement : null
  }, [])
  // The mount element, or an element of the host's it lies in, fills the screen.
  const isHostFullscreen = useCallback(() => {
    const element = hostElement()
    return element ? inFullscreen(element) : false
  }, [hostElement])
  const setHostFullscreen = useCallback(async (on: boolean): Promise<boolean> => {
    const element = hostElement()
    if (!element) return false
    if (isHostFullscreen() === on) return true
    try {
      if (on) await element.requestFullscreen()
      else await document.exitFullscreen()
    } catch {
      return false
    }
    return isHostFullscreen() === on
  }, [hostElement, isHostFullscreen])
  const [fullscreenOn, setFullscreenOn] = useState(false)
  // The host opens the whole interface in a window of its own; the viewer only asks.
  const reportFullInterface = useCallback(() => link?.reports.fullInterface?.(), [link])
  const switchCompactToolbar = useCallback((toolbar: CompactToolbar) => {
    link?.update({ compactToolbar: toolbar })
    link?.reports.compactToolbar?.(toolbar)
  }, [link])
  useEffect(() => {
    if (!link) return
    let on = isHostFullscreen()
    const follow = () => {
      const now = isHostFullscreen()
      if (now === on) return
      on = now
      setFullscreenOn(now)
      link.reports.fullscreen?.(now)
    }
    document.addEventListener('fullscreenchange', follow)
    return () => document.removeEventListener('fullscreenchange', follow)
  }, [link, isHostFullscreen])

  // Takes the model off, and ends a load under way.
  const closeModelRef = useRef<() => void>(() => {})

  // What the driving code may ask of this instance, for as long as it runs.
  useEffect(() => {
    if (!link) return
    return link.attach({
      open: (openId, file) => { void handleFile(file, openId) },
      resize: () => { for (const surface of drawingSurfaces(instanceRoot(anchorRef.current))) surface.resize() },
      close: () => closeModelRef.current(),
      model: () => appStateRef.current === 'viewer' ? shownModelRef.current : null,
      options: () => optsRef.current,
      setOptions: change => {
        optsRef.current = { ...optsRef.current, ...change }
        setOpts(prev => ({ ...prev, ...change }))
        // What the host sets itself is what it has, not what a point cloud took away.
        const kept = surveyLayersRef.current
        if (kept) for (const key of Object.keys(change) as (keyof ViewerOptions)[]) delete kept[key]
      },
      camera: () => cameraDriverRef.current,
      mark: station => setMarkedStation(station),
      hide: surveys => setHiddenSurveys(new Set(surveys)),
      fullscreen: setHostFullscreen,
    })
  }, [link, handleFile, setHostFullscreen])

  // A page embedding the viewer may hand it a file's bytes rather than an address
  // (see shared/embed/embedMessages.ts), and is told how the model it sent fared. From the host's
  // first model on the viewer is hosted: whatever map source or terrain download was started
  // before is dropped at once, not only when the model has been read.
  const openFromHost = useCallback((file: File) => {
    leaveMapServices()
    return handleFile(file)
  }, [leaveMapServices, handleFile])
  // The library build talks to no window but the page that mounts it, which drives it directly.
  useEmbedHost(openFromHost, !__LV_LIBRARY__ && !mounted)
  useEffect(() => {
    if (__LV_LIBRARY__) return
    if (appState === 'viewer' && cave && loadedFile) {
      postToHost({ type: 'lochviewer:loaded', name: loadedFile.name, stations: cave.stationCount, segments: cave.segmentCount })
    } else if (appState === 'error') {
      postToHost({ type: 'lochviewer:error', message: errorMsg ?? '' })
    }
  }, [appState]) // once per outcome, not again for every later change to the model


  // Load from URL (for demo/test models served from public/). The library build fetches no model:
  // its host hands over the bytes.
  const loadFromUrl = useCallback(async (rawUrl: string, label: string) => {
    if (__LV_LIBRARY__) return
    // Ak URL začína na /http, odrežeme úvodnú lomku (stáva sa pri zlom kódovaní parametrov)
    let url = rawUrl
    if (url.startsWith('/http')) url = url.substring(1)
    
    // Extrakcia prípony (.lox, .3d, .plt)
    let extString = url
    try {
      const u = new URL(url, mounted ? document.baseURI : window.location.href)
      if (u.searchParams.has('name')) extString = u.searchParams.get('name')!
      else extString = u.pathname
    } catch(e) {}
    
    const ext = '.' + extString.split('.').pop()!.toLowerCase()
    
    const seq = ++loadSeqRef.current
    const latest = () => seq === loadSeqRef.current
    // A model fetched by its address takes the place of a load the driving code asked for, and is
    // not one it is told about.
    startReportedLoad(seq)
    hostOpenRef.current = null

    setErrorMsg(null)
    setLoadedFile({ name: label, size: 0, ext })
    setAppState('loading')
    setProgress(10)
    try {
      const resp = await fetch(url)
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
      const contentLength = Number(resp.headers.get('content-length') || 0)
      let buf: ArrayBuffer
      if (resp.body && contentLength > 0) {
        const reader = resp.body.getReader()
        const combined = new Uint8Array(contentLength)
        const overflowChunks: Uint8Array[] = []
        let received = 0
        let overflowed = false
        let lastProgressUpdate = 0
        while (true) {
          const { done, value } = await reader.read()
          if (!latest()) { void reader.cancel(); return }
          if (done) break
          if (!value) continue
          if (!overflowed && received + value.byteLength <= combined.byteLength) {
            combined.set(value, received)
          } else {
            if (!overflowed) {
              overflowed = true
              if (received > 0) overflowChunks.push(combined.slice(0, received))
            }
            overflowChunks.push(value)
          }
          received += value.byteLength
          const now = performance.now()
          if (now - lastProgressUpdate >= 80) {
            lastProgressUpdate = now
            const pct = Math.min(59, 10 + Math.round((received / contentLength) * 50))
            setProgress(pct)
          }
        }
        if (overflowed) {
          const merged = new Uint8Array(received)
          let offset = 0
          for (const chunk of overflowChunks) {
            merged.set(chunk, offset)
            offset += chunk.byteLength
          }
          buf = merged.buffer
        } else {
          buf = received === combined.byteLength ? combined.buffer : combined.slice(0, received).buffer
        }
      } else {
        setProgress(40)
        buf = await resp.arrayBuffer()
      }
      if (!latest()) return
      setLastLoadedBuffer(buf) 
      setProgress(60)
      setLoadedFile({ name: label, size: buf.byteLength, ext })

      // PLY is a point-cloud workflow; STL is a mesh/scrap workflow and belongs to v1 wall rendering.
      if (ext === '.ply' || ext === '.stl') {
        const isStl = ext === '.stl';
        setOpts(prev => ({ 
          ...prev, 
          engine: getPreferredEngineForFile(ext),
          pointCloudSize: getDefaultPointCloudSize(ext, buf.byteLength),
          pointCloudBrightness: 1.2,
          ...(isStl ? {
            showScraps: true,
            scrapsSolid: true,
            scrapsWireframe: false,
            scrapsAltitude: false,
            scrapsRelief: 0.55,
            scrapsViewMode: 'all',
            scrapsHeightThreshold: 0.1,
            scrapsAngleThreshold: 0.0,
            scrapsSectionWidth: 0.08,
            scrapsOpacity: 1.0,
            showRenderCave: false,
            smoothScraps: false,
            accurateScraps: false,
            showStations: false,
            showTraverse: false,
            showSplay: false,
          } : {})
        }))
      } else {
        setOpts(prev => ({ ...prev, engine: 'v1' }))
      }
      
      if (ext === '.tif' || ext === '.tiff') {
        let tfwText: string | null = null;
        // Try to fetch .tfw sidecar for any TIFF
        try {
          const tfwUrl = url.replace(/\.tiff?$/i, '.tfw');
          const tfwResp = await fetch(tfwUrl);
          if (tfwResp.ok) tfwText = await tfwResp.text();
        } catch(e) {}
        const surf = await parseGeoTiffLazy(buf, tfwText);
        const sjtskBounds = getSjtskBoundsFromDtm(surf.dtm);
        if (sjtskBounds) {
          surf.sjtskBbox = sjtskBounds.bbox;
          surf.sjtskBboxSource = sjtskBounds.sourceCrs;
          surf.sjtskAspect = sjtskBounds.aspect;
        }
        const b = surf.bounds!;
        const midZ = (b.minZ + b.maxZ) / 2;
        const halfW = b.width / 2;
        const halfH = b.height / 2;
        const centerOffset = { 
          x: surf.dtm.calib.xOrigin + halfW, 
          y: surf.dtm.calib.yOrigin - halfH,
          z: midZ
        };
        surf.centerOffset = centerOffset;
        const emptyCave: ParsedCave = {
          segments: [], stations: [], stationLabels: [], scraps: [],
          surfaces: [surf],
          bounds: { 
            min: { x: -halfW, y: -halfH, z: b.minZ - midZ },
            max: { x: halfW, y: halfH, z: b.maxZ - midZ },
            center: { x: 0, y: 0, z: 0 },
            size: { x: b.width, y: b.height, z: b.maxZ - b.minZ }
          },
          centerOffset,
          stationCount: 0, segmentCount: 0, scrapCount: 0, pointCount: 0,
          hasSurface: true
        };
        processCaveData(emptyCave, buf, '.tif');
        setAppState('viewer');
        return;
      }

      // We use a clone for the worker because it will be transferred
      const workerBuf = buf.slice(0)
      const parsed = await runParserWorker(workerBuf, ext, setLoadingStatus)
      if (!latest()) return

      if (parsed.segments.length === 0 && parsed.stations.length === 0 && parsed.pointCount === 0)
        throw new Error(t('errors.noData'))
      
      processCaveData(parsed, buf, ext)
      setLoadingStatus('done')
      setProgress(100)
      setTimeout(() => { if (latest()) setAppState('viewer') }, 150)
    } catch (e: any) {
      if (!latest()) return
      console.error(e)
      setErrorMsg(fmt(t('errors.demoFailed'), e?.message || String(e)))
      setAppState('error')
    }
  }, [])

  const handleTiffFile = async (tifFile: File, tfwFile?: File) => {
    try {
      setAppState('loading');
      setLoadingStatus('parsing_tiff');
      const tifBuf = await tifFile.arrayBuffer();
      let tfwText: string | null = null;
      if (tfwFile) {
        tfwText = await tfwFile.text();
      }
      
      const cx = cave ? cave.centerOffset : { x: 0, y: 0, z: 0 };
      const newSurface = await parseGeoTiffLazy(tifBuf, tfwText, cx);
      
      console.log('[TIFF] Parsed surface:', {
        samples: newSurface.dtm.samples,
        lines: newSurface.dtm.lines,
        calib: newSurface.dtm.calib,
        bounds: newSurface.bounds,
        centerOffset: newSurface.centerOffset
      });

      // Add map texture support if the raster is calibrated in S-JTSK coordinates.
      const sjtskBounds = getSjtskBoundsFromDtm(newSurface.dtm);
      if (sjtskBounds) {
        newSurface.sjtskBbox = sjtskBounds.bbox;
        newSurface.sjtskBboxSource = sjtskBounds.sourceCrs;
        newSurface.sjtskAspect = sjtskBounds.aspect;
        
        // Default initially to orthophoto
        // We no longer attach WMS here. The user must select WMS in the UI.
        newSurface.bitmapUrl = null;
      }

      if (!cave) {
        const b = newSurface.bounds!;
        const midZ = (b.minZ + b.maxZ) / 2;
        const halfW = b.width / 2;
        const halfH = b.height / 2;
        const centerOffset = { 
          x: newSurface.dtm.calib.xOrigin + halfW, 
          y: newSurface.dtm.calib.yOrigin - halfH,
          z: midZ
        };
        newSurface.centerOffset = centerOffset;
        const emptyCave: ParsedCave = {
          segments: [], stations: [], stationLabels: [], scraps: [],
          surfaces: [newSurface],
          bounds: { 
            min: { x: -halfW, y: -halfH, z: b.minZ - midZ },
            max: { x: halfW, y: halfH, z: b.maxZ - midZ },
            center: { x: 0, y: 0, z: 0 },
            size: { x: b.width, y: b.height, z: b.maxZ - b.minZ }
          },
          centerOffset,
          stationCount: 0, segmentCount: 0, scrapCount: 0, pointCount: 0,
          hasSurface: true
        };
        processCaveData(emptyCave, tifBuf, '.tif');
        setAppState('viewer');
      } else {
        // Automatic Reprojection (S-JTSK -> Cave CRS)
        const cal = newSurface.dtm.calib;
        const isSjtsk = cal.xOrigin > -950000 && cal.xOrigin < -150000 && cal.yOrigin > -1350000 && cal.yOrigin < -900000;
        
        let caveProj = getProjectProjection();
        
        // Fallback: If cave projection is unknown but cave is centered at UTM-like coordinates
        if (!caveProj) {
          const { x, y } = cave.centerOffset;
          if (x > 100000 && x < 800000 && y > 4000000 && y < 6000000) {
            // Assume UTM zone 34N
            caveProj = "+proj=utm +zone=34 +ellps=WGS84 +datum=WGS84 +units=m +no_defs";
            console.log('[TIFF] Guessed Cave CRS as UTM 34N');
          }
        }

        if (isSjtsk && caveProj) {
          try {
            console.log('[TIFF] Reprojecting surface from S-JTSK to Cave CRS', caveProj);
            
            // Reproject origin and vectors
            const oWgs = proj4(SJTSK_DEF, "WGS84", [cal.xOrigin, cal.yOrigin]);
            const oTarget = proj4("WGS84", caveProj, oWgs);
            
            const xWgs = proj4(SJTSK_DEF, "WGS84", [cal.xOrigin + cal.xx, cal.yOrigin + cal.yx]);
            const xTarget = proj4("WGS84", caveProj, xWgs);
            
            const yWgs = proj4(SJTSK_DEF, "WGS84", [cal.xOrigin + cal.xy, cal.yOrigin + cal.yy]);
            const yTarget = proj4("WGS84", caveProj, yWgs);

            newSurface.dtm.calib = {
              xOrigin: oTarget[0],
              yOrigin: oTarget[1],
              xx: xTarget[0] - oTarget[0],
              yx: xTarget[1] - oTarget[1],
              xy: yTarget[0] - oTarget[0],
              yy: yTarget[1] - oTarget[1]
            };
            const utmZone = caveProj.match(/\+zone=(\d+)/)?.[1];
            newSurface.epsg = caveProj === SJTSK_DEF ? 5514 : utmZone ? 32600 + Number(utmZone) : undefined;
            console.log('[TIFF] Reprojection successful:', newSurface.dtm.calib);
          } catch(e) {
            console.error('[TIFF] Failed to reproject:', e);
          }
        }

        // Add to existing cave
        setCave((prev: ParsedCave | null) => {
          if (!prev) return prev;
          return {
            ...prev,
            surfaces: [...prev.surfaces, newSurface],
            hasSurface: true
          };
        });
        setOpts(prev => ({
          ...prev,
          showSurfaceMesh: true,
          showSurfaceNetwork: false,
        }));
        setAppState('viewer');
      }

    } catch (e: any) {
      console.error(e);
      setErrorMsg(fmt(t('errors.tiffFailed'), String(e)));
      setAppState('error');
    }
  };

  const handleDownloadDmr5 = useCallback(async (lat: number, lon: number, extentMeters = 500, heightSystem: 'bpv' | 'etrs89' = 'bpv') => {
    dmrDownloadRef.current?.abort()
    const download = new AbortController()
    dmrDownloadRef.current = download
    try {
      setIsDmrDownloading(true);
      const bounds = calculateDmr5Bounds(lat, lon, extentMeters);
      setAppStatus({ msg: fmt(t('status.dmr5Downloading'), bounds.width, bounds.height), type: 'progress' });

      const tifBuffer = await fetchDmr5GeoTiff(bounds.minE, bounds.maxE, bounds.minN, bounds.maxN, download.signal);

      setAppStatus({ msg: t('status.dmr5Processing'), type: 'progress' });
      const { surface, tfwText, quasigeoidUndulation } = await createDmr5Surface(tifBuffer, bounds.minE, bounds.maxN, cave, { heightSystem });
      // Stopped meanwhile (another model, or the viewer became hosted): the terrain is not added.
      if (download.signal.aborted) return;

      setCave((prev: ParsedCave | null) => {
        if (!prev) return prev;
        return {
          ...prev,
          surfaces: [surface],
          hasSurface: true,
        };
      });

      setOpts(prev => ({
        ...prev,
        showSurfaceMesh: true,
        showSurfaceNetwork: false,
      }));

      const sysSuffix = heightSystem === 'bpv' ? 'bpv' : 'etrs89';
      const filename = `dmr5_${lat.toFixed(4)}_${lon.toFixed(4)}_${extentMeters}m_${sysSuffix}`;
      setLastDownloadedDmr({
        tifBuffer,
        tfwText,
        filename,
        minZ: surface.bounds?.minZ || 0,
        maxZ: surface.bounds?.maxZ || 0,
        width: bounds.width,
        height: bounds.height,
        heightSystem,
        quasigeoidUndulation,
      });

      const sysText = heightSystem === 'bpv'
        ? fmt(t('status.dmr5Bpv'), quasigeoidUndulation.toFixed(1))
        : t('status.dmr5Etrs');
      setAppStatus({
        msg: fmt(t('status.dmr5Loaded'), bounds.width, bounds.height, (surface.bounds?.minZ || 0).toFixed(1), (surface.bounds?.maxZ || 0).toFixed(1), sysText),
        type: 'success',
      });
    } catch (err: any) {
      if (download.signal.aborted) {
        setAppStatus(null);
        return;
      }
      console.error('[DMR5] Download error:', err);
      setAppStatus({
        msg: fmt(t('status.dmr5Failed'), err?.message || String(err)),
        type: 'error',
      });
    } finally {
      if (dmrDownloadRef.current === download) dmrDownloadRef.current = null;
      setIsDmrDownloading(false);
    }
  }, [cave]);

  const handleSaveDmrFiles = useCallback(() => {
    if (!lastDownloadedDmr) return;
    downloadDmrFiles(lastDownloadedDmr.tifBuffer, lastDownloadedDmr.tfwText, lastDownloadedDmr.filename);
  }, [lastDownloadedDmr]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault(); setIsDragging(false)
    const files = Array.from(e.dataTransfer.files)
    if (files.length > 1) {
      const tif = files.find(f => f.name.toLowerCase().endsWith('.tif') || f.name.toLowerCase().endsWith('.tiff'));
      const tfw = files.find(f => f.name.toLowerCase().endsWith('.tfw'));
      if (tif) {
        handleTiffFile(tif, tfw);
        return;
      }
    }
    if (files[0]) handleFile(files[0])
  }, [handleFile, cave])

  closeModelRef.current = () => {
    // A load under way ends, and is not reported.
    loadSeqRef.current++
    parserWorkerRef.current?.terminate()
    parserWorkerRef.current = null
    hostOpenRef.current = null
    const wasShown = appStateRef.current === 'viewer'
    shownModelRef.current = null
    setSelectedStations([])
    setMeasurementMode('off')
    handleReset()
    if (wasShown) link?.reports.closed?.()
  }

  const handleReset = () => {
    cameraStore.publish(null)
    setAppState('welcome'); setLoadedFile(null)
    revokeCaveObjectUrls(lidarOriginalCaveRef.current)
    lidarOriginalCaveRef.current = null
    lidarUndoCaveRef.current = null
    lidarKeepMaskRef.current = null
    setLidarKeepSelectionCount(0)
    setLidarEditRemovedCount(0)
    setLidarEditMode('off')
    setLidarEditStroke([])
    setLidarEditCursor(null)
    setCave(prev => {
      revokeCaveObjectUrls(prev)
      return null
    })
    setLastLoadedBuffer(null)
    setOpts(prev => {
      clearSurfaceTextureUrl(prev.surfaceTextureUrl)
      return { ...prev, surfaceTextureUrl: null, showSurfaceTexture: false }
    })
    setProgress(0); setErrorMsg(null)
  }

  // ── Auto-load model from URL params (embed & share links) ──────────────────────
  useEffect(() => {
    if (__LV_LIBRARY__ || mounted) {
      const model = mounted?.model
      if (model instanceof File) handleFile(model)
      else if (model && !__LV_LIBRARY__) loadFromUrl(model.url, model.name ?? (model.url.split(/[?#]/)[0].split('/').pop() || model.url))
      return
    }
    const params = new URLSearchParams(window.location.search)
    const modelUrl = params.get('model')
    if (modelUrl) {
      let label = modelUrl.split('/').pop() || modelUrl
      try {
        const u = new URL(modelUrl, window.location.href)
        if (u.searchParams.has('name')) label = u.searchParams.get('name')!
      } catch (e) { /* ignore */ }
      loadFromUrl(modelUrl, label)
    }
  }, [])

  // ── Apply URL state after model loads ────────────────────────────────────────
  useEffect(() => {
    if (__LV_LIBRARY__ || appState !== 'viewer' || mounted) return
    const p = new URLSearchParams(window.location.search)
    if (!p.has('terrain') && !p.has('theme') && !p.has('sdf') && !p.has('scraps')) return // no state encoded, skip

    const terrain = p.get('terrain')
    const labelMode = p.get('labels')
    const stationLabelMode = labelMode === 'off' || labelMode === 'short' || labelMode === 'full' || labelMode === 'altitude' || labelMode === 'gps' ? labelMode : undefined
    setOpts(prev => ({
      ...prev,
      // Engine & Projection
      engine:              (p.get('eng') === 'v2' && loadedFile?.ext?.toLowerCase() === '.ply') ? 'v2' : (loadedFile?.ext?.toLowerCase() === '.ply' ? prev.engine : 'v1'),
      cameraProjection:    p.get('proj') === 'ortho' ? 'orthographic' : prev.cameraProjection,
      // Advanced toggles
      enableScrapsBatching: p.has('batch') ? p.get('batch') !== '0' : prev.enableScrapsBatching,
      enableEDL:           p.has('edl') ? p.get('edl') !== '0' : prev.enableEDL,
      // Splay SDF Walls (2D) & parameters
      enableSplayWalls:    p.get('sdf') === '1',
      splaySmoothK:        p.has('smin') ? parseFloat(p.get('smin')!) : prev.splaySmoothK,
      splayCapsuleRadius:  p.has('srad') ? parseFloat(p.get('srad')!) : prev.splayCapsuleRadius,
      splayVoxelSize:      p.has('svox') ? parseFloat(p.get('svox')!) : prev.splayVoxelSize,
      splayAltitude:       p.has('salt') ? p.get('salt') === '1' : (prev.splayAltitude ?? true),
      // Theme
      ...(p.get('theme') ? (() => { const th = p.get('theme') as keyof typeof THEMES; return THEMES[th] ?? {} })() : {}),
      // Terrain surface
      showSurfaceMesh:     terrain === 'shaded',
      showSurfaceNetwork:  terrain === 'network',
      showSurfaceTexture:  terrain === 'texture',
      // A hosted viewer takes no map source from its address: each one is a map service.
      surfaceTextureSource: isHosted() ? prev.surfaceTextureSource : (p.get('tsrc') as any) || prev.surfaceTextureSource,
      showSurfaceMeshWire: p.get('wire') === '1',
      surfaceOpacity:      p.has('surfop') ? parseFloat(p.get('surfop')!) : prev.surfaceOpacity,
      surfaceColor:        p.get('surfcol') ? '#' + p.get('surfcol') : prev.surfaceColor,
      colorTerrainWire:    p.get('twire') ? '#' + p.get('twire') : prev.colorTerrainWire,
      // Cave walls
      showScraps:          p.get('scraps') !== '0',
      smoothScraps:        p.get('smooth') === '1',
      accurateScraps:      p.get('acc') === '1',
      scrapsSolid:         p.get('solid') !== '0',
      scrapsWireframe:     p.get('swire') === '1',
      scrapsAltitude:      p.get('salt') === '1',
      showRenderCave:      p.get('cave3d') === '1',
      caveTexture:         (p.get('ctex') as any) ?? prev.caveTexture,
      scrapsOpacity:       p.has('scrop') ? parseFloat(p.get('scrop')!) : prev.scrapsOpacity,
      scrapsRelief:        p.has('srelief') ? parseFloat(p.get('srelief')!) : prev.scrapsRelief,
      scrapsViewMode:      (p.get('sview') as any) ?? prev.scrapsViewMode,
      scrapsHeightThreshold: p.has('sth') ? parseFloat(p.get('sth')!) : prev.scrapsHeightThreshold,
      scrapsAngleThreshold: p.has('sang') ? parseFloat(p.get('sang')!) : prev.scrapsAngleThreshold,
      scrapsSectionWidth:  p.has('swidth') ? parseFloat(p.get('swidth')!) : prev.scrapsSectionWidth,
      renderOpacity:       p.has('rop') ? parseFloat(p.get('rop')!) : prev.renderOpacity,
      colorScraps:         p.get('cscraps') ? '#' + p.get('cscraps') : prev.colorScraps,
      colorScrapsWire:     p.get('cswire') ? '#' + p.get('cswire') : prev.colorScrapsWire,
      // Survey
      showCenterline:      p.get('cline') !== '0',
      showTraverse:        p.get('trvrs') !== '0',
      traverseAltitude:    p.get('talt') === '1',
      traverseRadius:      p.has('tradius') ? parseFloat(p.get('tradius')!) : prev.traverseRadius,
      showSplay:           p.get('splay') === '1',
      colorTraverse:       p.get('ctrvrs') ? '#' + p.get('ctrvrs') : prev.colorTraverse,
      colorSplay:          p.get('csplay') ? '#' + p.get('csplay') : prev.colorSplay,
      // Stations
      showFixedStations:   p.get('fixed') === '1',
      stationLabelMode,
      showStations:        p.get('stations') !== '0',
      showStationNames:    p.get('snames') === '1',
      showStationAlt:      p.get('salta') === '1',
      showEntrances:       p.get('entrances') !== '0',
      showEntranceLabels:  p.get('elabels') === '1',
      colorStations:       p.get('cst') ? '#' + p.get('cst') : prev.colorStations,
      colorStationNames:   p.get('cstn') ? '#' + p.get('cstn') : prev.colorStationNames,
      colorStationAlt:     p.get('csta') ? '#' + p.get('csta') : prev.colorStationAlt,
      // Grid / BBox
      showGrid:            p.get('grid') !== '0',
      showBoundingBox:     p.get('bbox') === '1',
      colorGrid:           p.get('cgrid') ? '#' + p.get('cgrid') : prev.colorGrid,
      // Colors
      colorBackground:     p.get('bg') ? '#' + p.get('bg') : prev.colorBackground,
      // Clipping / Rezy
      showClipping:        p.get('clip') === '1',
      clippingHeight:      p.has('cliph') ? parseFloat(p.get('cliph')!) : prev.clippingHeight,
      showProfileClipping: p.get('pclip') === '1',
      profileClipFlip:     p.get('pflip') === '1',
      profileClipOffset:   p.has('poff') ? parseFloat(p.get('poff')!) : prev.profileClipOffset,
      excludeModelFromClipping: p.get('excl') === '1',
      // Auto-rotation
      autoRotate:          p.get('rot') === '1',
      autoRotateSpeed:     p.has('rotspd') ? parseFloat(p.get('rotspd')!) : prev.autoRotateSpeed,
    }))
  }, [appState, loadedFile?.ext])

  // ── State → URL encoder ──────────────────────────────────────────────────────
  const encodeState = (o: ViewerOptions, modelParam: string): URLSearchParams => {
    const p = new URLSearchParams()
    p.set('model', modelParam)
    p.set('embed', 'true')
    // Engine & Projection
    if (o.engine === 'v2' && isPlyLidar) p.set('eng', 'v2')
    if (o.cameraProjection === 'orthographic') p.set('proj', 'ortho')
    // Advanced rendering
    if (o.enableScrapsBatching === false) p.set('batch', '0')
    if (o.enableEDL === false) p.set('edl', '0')
    // Splay SDF Walls (2D) & Parameters
    if (o.enableSplayWalls) {
      p.set('sdf', '1')
      if (o.splayAltitude === false) p.set('salt', '0')
      if (o.splaySmoothK !== undefined && o.splaySmoothK !== 0.06) p.set('smin', String(o.splaySmoothK))
      if (o.splayCapsuleRadius !== undefined && o.splayCapsuleRadius !== 0.10) p.set('srad', String(o.splayCapsuleRadius))
      if (o.splayVoxelSize !== undefined && o.splayVoxelSize !== 0.22) p.set('svox', String(o.splayVoxelSize))
    }
    // Theme
    p.set('theme', currentTheme)
    // Terrain
    const terrain = o.showSurfaceTexture ? 'texture' : o.showSurfaceNetwork ? 'network' : 'shaded'
    p.set('terrain', terrain)
    if (o.surfaceTextureSource && o.surfaceTextureSource !== 'custom') p.set('tsrc', o.surfaceTextureSource)
    if (o.showSurfaceMeshWire) p.set('wire', '1')
    if (o.surfaceOpacity !== 0.8) p.set('surfop', String(o.surfaceOpacity))
    const defSurfCol = '#e2e8f0'
    if (o.surfaceColor !== defSurfCol) p.set('surfcol', o.surfaceColor.replace('#', ''))
    if (o.colorTerrainWire !== '#6ab04c') p.set('twire', o.colorTerrainWire.replace('#', ''))
    // Cave walls
    if (!o.showScraps) p.set('scraps', '0')
    if (o.smoothScraps) p.set('smooth', '1')
    if (o.accurateScraps) p.set('acc', '1')
    if (!o.scrapsSolid) p.set('solid', '0')
    if (o.scrapsWireframe) p.set('swire', '1')
    if (o.scrapsAltitude) p.set('salt', '1')
    if (o.showRenderCave) p.set('cave3d', '1')
    if (o.caveTexture !== 'limestone') p.set('ctex', o.caveTexture)
    if (o.scrapsOpacity !== 1.0) p.set('scrop', String(o.scrapsOpacity))
    if (o.scrapsRelief !== 0.35) p.set('srelief', String(o.scrapsRelief))
    if (o.scrapsViewMode !== 'all') p.set('sview', o.scrapsViewMode)
    if (o.scrapsHeightThreshold !== 0.1) p.set('sth', String(o.scrapsHeightThreshold))
    if (o.scrapsAngleThreshold !== 0.0) p.set('sang', String(o.scrapsAngleThreshold))
    if (o.scrapsSectionWidth !== 0.08) p.set('swidth', String(o.scrapsSectionWidth))
    if (o.renderOpacity !== 1.0) p.set('rop', String(o.renderOpacity))
    if (o.colorScraps !== '#2a5585') p.set('cscraps', o.colorScraps.replace('#', ''))
    if (o.colorScrapsWire !== '#6a9fd8') p.set('cswire', o.colorScrapsWire.replace('#', ''))
    // Survey
    if (o.showCenterline === false) p.set('cline', '0')
    if (!o.showTraverse) p.set('trvrs', '0')
    if (o.traverseAltitude) p.set('talt', '1')
    if (o.traverseRadius !== 0.3) p.set('tradius', String(o.traverseRadius))
    if (o.showSplay) p.set('splay', '1')
    if (o.colorTraverse !== '#ffffff') p.set('ctrvrs', o.colorTraverse.replace('#', ''))
    if (o.colorSplay !== '#78909c') p.set('csplay', o.colorSplay.replace('#', ''))
    // Stations
    if (o.showFixedStations) p.set('fixed', '1')
    if (o.stationLabelMode) p.set('labels', o.stationLabelMode)
    if (!o.showStations) p.set('stations', '0')
    if (o.showStationNames) p.set('snames', '1')
    if (o.showStationAlt) p.set('salta', '1')
    if (!o.showEntrances) p.set('entrances', '0')
    if (o.showEntranceLabels) p.set('elabels', '1')
    if (o.colorStations !== '#fbbf24') p.set('cst', o.colorStations.replace('#', ''))
    if (o.colorStationNames !== '#fbbf24') p.set('cstn', o.colorStationNames.replace('#', ''))
    if (o.colorStationAlt !== '#a5f3fc') p.set('csta', o.colorStationAlt.replace('#', ''))
    // Grid
    if (!o.showGrid) p.set('grid', '0')
    if (o.showBoundingBox) p.set('bbox', '1')
    if (o.colorGrid !== '#224422') p.set('cgrid', o.colorGrid.replace('#', ''))
    // Colors
    if (o.colorBackground !== '#103258') p.set('bg', o.colorBackground.replace('#', ''))
    // Clipping / Rezy
    if (o.showClipping) p.set('clip', '1')
    if (o.showClipping) p.set('cliph', String(o.clippingHeight))
    if (o.showProfileClipping) p.set('pclip', '1')
    if (o.profileClipFlip) p.set('pflip', '1')
    if (o.profileClipOffset !== 0) p.set('poff', String(o.profileClipOffset))
    if (o.excludeModelFromClipping) p.set('excl', '1')
    // Auto-rotate
    if (o.autoRotate) p.set('rot', '1')
    if (o.autoRotateSpeed !== 2.0) p.set('rotspd', String(o.autoRotateSpeed))
    // Sidebar access for embed visitors
    if (allowSidebarInEmbed) p.set('sidebar', '1')
    return p
  }

  // ── Share iframe generator ────────────────────────────────────────────────────
  const validateUrl = async (url: string) => {
    if (!url) return
    setUrlValidationStatus('checking')
    setUrlValidationError(null)
    try {
      // Skúsime HEAD request (rýchlejší, len hlavičky)
      const resp = await fetch(url, { method: 'HEAD' })
      if (resp.ok) {
        setUrlValidationStatus('valid')
      } else {
        setUrlValidationStatus('invalid')
        setUrlValidationError(fmt(t('share.serverStatus'), resp.status))
      }
    } catch (err: any) {
      setUrlValidationStatus('invalid')
      setUrlValidationError(t('share.notAccessible'))
    }
  }

  const getShareUrl = (withEmbed = true) => {
    const base = window.location.origin + window.location.pathname
    const params = new URLSearchParams(mounted ? '' : window.location.search)
    
    // Použijeme buď custom zadanú URL, alebo pôvodnú z parametrov/názvu
    const modelParam = customShareUrl || params.get('model') || `/${loadedFile?.name ?? ''}`
    
    if (!withEmbed) {
      return `${base}?model=${encodeURIComponent(modelParam)}`
    }
    const encoded = encodeState(opts, modelParam)
    return `${base}?${encoded.toString()}`
  }

  const getIframeCode = () => {
    const url = escapeHtmlAttribute(getShareUrl(true))
    const title = escapeHtmlAttribute(`LochViewer - ${loadedFile?.name ?? 'Cave Model'}`)
    const width = clampEmbedDimension(iframeWidth)
    const height = clampEmbedDimension(iframeHeight)
    return `<iframe src="${url}" width="${width}" height="${height}" style="border:0;border-radius:12px;box-shadow:0 4px 24px rgba(0,0,0,0.4);" allowfullscreen loading="lazy" title="${title}"></iframe>`
  }

  const handleCopyShare = () => {
    if (urlValidationStatus === 'invalid') {
      if (!askReader(anchorRef.current, t('share.unverifiedCopyAnyway'))) {
        return
      }
    }
    navigator.clipboard.writeText(getIframeCode()).then(() => {
      setShareCopied(true)
      setTimeout(() => setShareCopied(false), 2500)
    })
  }

  const handleGDriveUpload = __LV_LIBRARY__ ? async () => {} : async () => {
    if (!lastLoadedBuffer || !loadedFile) return
    setGdriveStatus('uploading')
    
    try {
      await loadGoogleIdentity()
      const client = (window as any).google.accounts.oauth2.initTokenClient({
        client_id: GOOGLE_CLIENT_ID,
        scope: 'https://www.googleapis.com/auth/drive.file',
        callback: async (response: any) => {
          if (response.error) {
            setGdriveStatus('error')
            return
          }
          
          const accessToken = response.access_token
          
          const metadata = {
            name: loadedFile.name,
            mimeType: 'application/octet-stream'
          }
          
          const boundary = '-------314159265358979323846'
          const delimiter = "\r\n--" + boundary + "\r\n"
          const close_delim = "\r\n--" + boundary + "--"

          const metadataPart = delimiter + 'Content-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify(metadata)
          const mediaPart = delimiter + 'Content-Type: application/octet-stream\r\n\r\n'
          
          const body = new Blob([
            metadataPart,
            mediaPart,
            lastLoadedBuffer,
            close_delim
          ], { type: `multipart/related; boundary=${boundary}` })

          const uploadResp = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', {
            method: 'POST',
            headers: { Authorization: `Bearer ${accessToken}` },
            body: body
          })
          
          if (!uploadResp.ok) {
            const errText = await uploadResp.text()
            throw new Error(`Upload failed: ${uploadResp.status} ${errText}`)
          }
          
          const fileData = await uploadResp.json()
          const fileId = fileData.id

          // 2. Set permissions to public
          await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}/permissions`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ role: 'reader', type: 'anyone' })
          })
          
          // 3. Construct URL that works with CORS (requires API key)
          const gdriveUrl = `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media&key=${GOOGLE_API_KEY}&name=${encodeURIComponent(loadedFile.name)}`
          setCustomShareUrl(gdriveUrl)
          setGdriveStatus('success')
          setUrlValidationStatus('valid')
        }
      })
      client.requestAccessToken()
    } catch (err) {
      console.error('GDrive error:', err)
      setGdriveStatus('error')
    }
  }

  const openShareDialog = () => {
    if (__LV_LIBRARY__) return
    // Started here, not on the upload click: see loadGoogleIdentity.
    if (GOOGLE_CLIENT_ID) loadGoogleIdentity().catch(() => { /* reported when the upload is tried */ })
    const params = new URLSearchParams(mounted ? '' : window.location.search)
    const currentModel = params.get('model') || `/${loadedFile?.name ?? ''}`
    setCustomShareUrl(currentModel)
    setUrlValidationStatus('idle')
    setUrlValidationError(null)
    setShareDialogOpen(true)
  }

  const toggleOpt = (key: keyof ViewerOptions) =>
    setOpts(prev => ({ ...prev, [key]: !prev[key], ...(['showStationNames', 'showStationAlt'].includes(key) ? { stationLabelMode: undefined } : {}) }))

  // Compute stats for Legend
  const legsByHeight = legShadingOf(opts) === 'height'
  const legendCave = useMemo(() => {
    if (!cave || (!opts.scrapsAltitude && !legsByHeight && !(opts.splayAltitude && opts.enableSplayWalls))) return null
    let minZ = Infinity, maxZ = -Infinity
    if (cave.prebuiltScrapBuffers && cave.prebuiltScrapBuffers.vertexCount > 0) {
      minZ = cave.prebuiltScrapBuffers.minZ
      maxZ = cave.prebuiltScrapBuffers.maxZ
    } else if (cave.scraps?.length) {
      for (const sc of cave.scraps) {
        for (const v of sc.vertices) {
          if (v.z < minZ) minZ = v.z
          if (v.z > maxZ) maxZ = v.z
        }
      }
    } else {
      minZ = cave.bounds.min.z
      maxZ = cave.bounds.max.z
    }
    if (minZ === Infinity) return null
    return {
      minAlt: minZ + (cave.centerOffset?.z || 0),
      maxAlt: maxZ + (cave.centerOffset?.z || 0)
    }
  }, [cave, opts.scrapsAltitude, legsByHeight])

  // The scale of a colouring of the legs that runs along one, other than height.
  const legShading = legShadingOf(opts)
  const shadingLegend = useMemo(() => {
    if (!cave || !['depth', 'length', 'inclination'].includes(legShading)) return null
    const range = legPalette(cave, cave.segments.filter(s => s.type === 'cave'), legShading)?.range
    return range ? { ...range, title: t(`compact.shading_${legShading}`) } : null
  }, [cave, legShading, t])
  const modelLayersShown = useMemo(() => cave ? modelLayers(cave) : [], [cave])
  // What lies at the bottom of the view sits above a strip laid out there.
  const legendBottom = compactChrome && hostSettings?.toolbarPlacement === 'bottom' ? stripHeight() + 8 : 12

  const legendSurf = useMemo(() => {
    if (!cave || (!opts.showSurfaceNetwork && !(opts.showSurfaceMesh && !opts.showSurfaceTexture))) return null
    let minZ = Infinity, maxZ = -Infinity
    if (cave.surfaces?.length > 0) {
      const d = cave.surfaces[0].dtm.data
      for(let i=0; i<d.length; i++){
        if (d[i] < minZ) minZ = d[i]
        if (d[i] > maxZ) maxZ = d[i]
      }
    }
    if (minZ === Infinity) return null
    return {
      minAlt: minZ,
      maxAlt: maxZ
    }
  }, [cave, opts.showSurfaceNetwork])

  const setOpacity = (key: 'scrapsOpacity' | 'surfaceOpacity' | 'floorMapOpacity', v: number) =>
    setOpts(prev => ({ ...prev, [key]: v }))

  const formatSize = (bytes: number) =>
    bytes > 1024 * 1024 ? (bytes / 1024 / 1024).toFixed(2) + ' MB' : (bytes / 1024).toFixed(1) + ' KB'

  const handleProcessingEnd = useCallback(() => setProcessingInfo(null), [])
  const handleTextureReady = useCallback((texture: DownloadedSurfaceTexture) => setDownloadableTexture(texture), [])
  const handleSurfaceOffsetChange = useCallback((offset: Vec3) => setOpts(prev => ({ ...prev, surfaceOffset: offset })), [])
  const manualConnectionMemo = useMemo(() => {
    if (selectedStations.length !== 2 || !selectedStations[0] || !selectedStations[1] || !cave) return null
    return {
      p1: selectedStations[0].pos,
      p2: selectedStations[1].pos,
    }
  }, [selectedStations, cave])

  // ── RENDER ──────────────────────────────────────────────────────────────────
  const navigationBindings = cave ? {
    t,
    lang,
    isPlyLidar,
    loadedFile,
    cave,
    handleExportScreenshot,
    isEmbedMode,
    fileControls,
    sampleModels: fileControls && !link,
    openShareDialog,
    opts,
    toggleOpt,
    setOpts,
    isRecording,
    setIsRecording,
    setActiveViewPreset,
    activeViewPreset,
    setFitTrigger,
    splayCount,
    appStatus,
    setAppStatus,
    lidarEditMode,
    setLidarEditMode,
    lidarEditBusy,
    lidarBrushSize,
    setLidarBrushSize,
    lidarKeepSelectionCount,
    applyLidarKeepSelection,
    clearLidarKeepSelection,
    undoLidarEdit,
    lidarUndoCaveRef,
    resetLidarEdits,
    lidarOriginalCaveRef,
    lidarEditRemovedCount,
    contourLevels,
    trackObjectUrl,
    clearSurfaceTextureUrl,
    textureDownloadInfo,
    handleClearTileCache,
    textureFileInputRef,
    shiftTexture,
    calibFileInputRef,
    shiftCave,
    tiffFileInputRef,
    handleTiffFile,
    tfwFileInputRef,
    activeProfilePoints,
    profilePicking,
    startProfilePick,
    setProfileClipping,
    measurementMode,
    cycleMeasurementMode,
    selectedStations,
    setSelectedStations,
    isLiDARAnalyzing,
    cancelLiDARAnalysis,
    runLiDARAnalysis,
    isLidarMapGenerating,
    cancelLidarPlanMap,
    generateLidarPlanMap,
    anomalies,
    setActiveAnomalyId,
    activeAnomalyId,
    selectedSegmentProfile,
    toggleFullscreen: fullscreenMode === 'off' ? undefined : toggleFullscreen,
    fullControls,
    applyTheme,
    currentTheme,
    setLang,
    setHelpDialogOpen,
    setAboutDialogOpen,
    handleFile,
    loadFromUrl,
    // Driven by a host, the reader's own close is the same close as the host's, and is told as one.
    handleReset: link ? () => closeModelRef.current() : handleReset,
    downloadableTexture,
    downloadGeneratedTexture,
    handleDownloadDmr5,
    isDmrDownloading,
    lastDownloadedDmr,
    handleSaveDmrFiles,
  } satisfies NavigationBindings : null

  return (
    <>
      {/* The first element, always there: the instance is found from it. Its rules are in the
          application's stylesheet, which whoever mounts the application puts where it renders. */}
      <template ref={anchorRef} />
      {/* A keyboard reader's way past the start screen's controls, on the application's own page
          only: inside a host's page the link would point into a shadow root, and the host has its own. */}
      {!__LV_LIBRARY__ && !mounted && !isEmbedMode && (
        <a className="skip-main" href="#main-content">{t('app.skipToMain')}</a>
      )}

      {/* The start screen sizes this canvas as it draws on it. A driven instance may show no start
          screen and still shows the background, so there the canvas is stretched over the instance. */}
      {(link || appState === 'welcome' || appState === 'error') && <canvas ref={canvasRef} className="bg-canvas" style={{ backgroundColor: opts.colorBackground, backgroundImage: opts.colorBackground2 ? `linear-gradient(to bottom, ${opts.colorBackground}, ${opts.colorBackground2})` : undefined, ...(link ? { width: '100%', height: '100%' } : {}) }} />}

      <div className="app">

        {/* ── WELCOME ── */}
        {showStart && (appState === 'welcome' || appState === 'error') && (
          <div className="welcome">
            <Landmark className="welcome-main" id="main-content" tabIndex={-1}>
              <div style={{ textAlign: 'center' }}>
                <div className="logo-icon">🏔️</div>
                <h1 className="logo-title" style={{ marginBottom: '3.2px' }}>LochViewer v{APP_VERSION}</h1>
                <div style={{ fontSize: '11.2px', color: '#94a3b8', marginBottom: '8px', fontWeight: 600, letterSpacing: '0.05em' }}>by DankeZ</div>
                <div className="welcome-version">{t('welcomeScreen.currentVersion')}{APP_VERSION}{GIT_COMMIT ? ` (${GIT_COMMIT})` : ''}</div>
                <p className="logo-sub" style={{ marginTop: '19.2px' }}>{t('welcome.sub')}</p>
              </div>

              <div
                className={`dropzone${isDragging ? ' over' : ''}`}
                onDrop={handleDrop}
                onDragOver={e => { e.preventDefault(); setIsDragging(true) }}
                onDragLeave={e => { e.preventDefault(); setIsDragging(false) }}
                onClick={() => fileInputRef.current?.click()}
              >
                <span className="dz-icon">📂</span>
                <p className="dz-title">{t('welcome.dzTitle')}</p>
                <p className="dz-sub">{t('welcome.dzSub')}</p>
                <div className="dz-or">{t('welcomeScreen.or')}</div>
                <button
                  className="btn-open"
                  onClick={e => { e.stopPropagation(); fileInputRef.current?.click() }}
                  type="button"
                >
                  📁 {t('welcome.selectFile')}
                </button>
                <input ref={fileInputRef} type="file" aria-label={t('welcome.selectFile')} accept=".lox,.3d,.plt,.ply,.stl,.tif,.tiff" onChange={e => {
                  const f = e.target.files?.[0]; if (f) handleFile(f); e.target.value = ''
                }} />
              </div>

              {errorMsg && (
                <div className="err-msg" role="alert">⚠️ {errorMsg}</div>
              )}

              {/* Demo models: published with the application itself, so a driven instance has none. */}
              {!__LV_LIBRARY__ && !link && <div className="welcome-samples">
                <div>
                  <div className="demo-title">{t('welcome.demoTitle')}</div>
                  <div className="demo-grid">
                    <button className="btn-demo" onClick={() => loadFromUrl(`${import.meta.env.BASE_URL}test_simple.lox`, 'model-simple.lox')} type="button">
                      🗺️ Simple
                    </button>
                    <button className="btn-demo" onClick={() => loadFromUrl(`${import.meta.env.BASE_URL}test_model2.lox`, 'model2.lox')} type="button">
                      🗺️ Scraps
                    </button>
                    <button className="btn-demo" onClick={() => loadFromUrl(`${import.meta.env.BASE_URL}vetrna_dira.ply`, 'Vetrna_dira_merge.ply')} type="button">
                      ☁️ LiDAR
                    </button>
                    <button className="btn-demo" style={{ borderColor: '#818cf8', color: '#a5b4fc', background: 'rgba(99,102,241,0.05)' }} 
                      onClick={() => loadFromUrl(`${import.meta.env.BASE_URL}dmr5.tif`, 'dmr5.tif')} type="button">
                      🌍 TIFF
                    </button>
                  </div>
                </div>
                <div>
                  <div className="demo-title danger">{t('welcome.stressTitle')}</div>
                  <div className="demo-grid demo-grid-stress">
                    <button className="btn-demo" style={{ borderColor: 'rgba(245,101,101,0.4)', color: '#feb2b2', background: 'rgba(245,101,101,0.05)' }} 
                      onClick={() => loadFromUrl(`${import.meta.env.BASE_URL}zlomiskovo.lox`, 'zlomiskovo-lid2022.lox')} type="button">
                      🏔️ {t('welcome.bigModel')}
                    </button>
                  </div>
                </div>

                {/* User Guide / Help button on welcome screen */}
                <div style={{ marginTop: '16px', textAlign: 'center' }}>
                  <button
                    onClick={() => setHelpDialogOpen(true)}
                    style={{
                      background: 'rgba(59, 130, 246, 0.1)',
                      border: '1px solid rgba(59, 130, 246, 0.3)',
                      borderRadius: '8px',
                      color: '#60a5fa',
                      padding: '8px 16px',
                      fontSize: '12px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      transition: 'all 0.2s'
                    }}
                    type="button"
                  >
                    <span>📖</span>
                    <span>{t('welcomeScreen.openGuide')}</span>
                  </button>
                </div>
              </div>}
            </Landmark>

            {/* Scrollable Changelog Sidebar */}
            <div className="welcome-sidebar">
              <div className="changelog-title">
                <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>history</span>
                {t('welcomeScreen.history')}
              </div>

              {WELCOME_CHANGELOG.map(entry => (
                <React.Fragment key={entry.version}>
                  <div className="changelog-ver">
                    <span>v{entry.version}</span>
                    {entry.current && <span className="changelog-badge">{t('changelog.badgeCurrent')}</span>}
                  </div>
                  <div className="changelog-group">{t(`changelog.${entry.key}`)}</div>
                  <ul className="changelog-list">
                    {Array.from({ length: entry.items }, (_, i) => (
                      <li className="changelog-item" key={i}>{t(`changelog.${entry.key}_${i + 1}`)}</li>
                    ))}
                  </ul>
                </React.Fragment>
              ))}
            </div>
          </div>
        )}

        {/* ── LOADING ── */}
        {appState === 'loading' && showChrome && (
          <Landmark className="loading-screen" id="main-content" tabIndex={-1} aria-live="polite">
            <div className="load-icon">⛏️</div>
            <div>
              <div className="load-title">
                {loadingStatus ? t(`ui.${loadingStatus}` as any) : t('ui.parsing')}
              </div>
              <div className="load-file">{loadedFile?.name}</div>
            </div>
            <div className="prog-wrap">
              <div className="prog-bar" style={{ width: `${progress}%` }} />
            </div>
            <div className="prog-pct">{progress}%</div>
          </Landmark>
        )}

        {/* ── VIEWER ── */}
        {appState === 'viewer' && cave && (
          <div className={`viewer-shell theme-${currentTheme}${link && currentTheme === 'light' ? ' lv-light-hud' : ''}`}>
            {/* Top bar — hidden in embed mode, and when a host shows the 3D view alone */}
            {!isEmbedMode && showChrome && (
            <div className="topbar" style={{ position: 'relative', zIndex: 110 }}>
              {/* Brand Logo LOCH 3D with radar icon */}
              <div 
                style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}
                title={lang === 'sk' ? 'LochViewer 3D' : 'LochViewer 3D'}
              >
                <span className="material-symbols-outlined" style={{ fontSize: '20px', color: 'var(--cv-primary)' }}>radar</span>
                <span className="tb-logo" style={{ fontSize: '13px', fontWeight: 800, letterSpacing: '-0.02em' }}>LOCH 3D</span>
              </div>

              {/* Active Dataset Pill */}
              <div className="hide-mobile-flex" style={{
                alignItems: 'center',
                gap: '6px',
                background: 'var(--cv-surface-low)',
                padding: '3px 8px',
                borderRadius: '6px',
                border: '1px solid var(--cv-border)',
                flexShrink: 0
              }}>
                <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#10b981', display: 'inline-block', boxShadow: '0 0 6px rgba(16,185,129,0.7)' }} />
                <span style={{ fontSize: '11px', fontFamily: 'var(--cv-font-mono)', fontWeight: 600, color: 'var(--cv-text)', maxWidth: '180px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={loadedFile?.name}>
                  {loadedFile?.name}
                </span>
                <span style={{ fontSize: '9px', fontFamily: 'var(--cv-font-mono)', fontWeight: 700, padding: '1px 5px', borderRadius: '4px', background: 'rgba(0,210,255,0.12)', color: 'var(--cv-primary)' }}>
                  {loadedFile?.ext?.replace('.', '')?.toUpperCase()}
                </span>
                <MemoizedStatusBadge isMoving={isModelMoving} />
              </div>

              {navigationBindings && <ViewerToolbar bindings={navigationBindings}
                onOpen={fileControls ? () => fileInputRef.current?.click() : undefined}
                canReload={Boolean(lastLoadedBuffer && loadedFile)}
                onReload={() => {
                  if (lastLoadedBuffer && loadedFile) void handleFile(new File([lastLoadedBuffer], loadedFile.name))
                }} />}
              {fileControls && <input hidden ref={fileInputRef} type="file" accept=".lox,.3d,.plt,.ply,.stl"
                onChange={e => {
                  const file = e.target.files?.[0]
                  if (file) void handleFile(file)
                  e.target.value = ''
                }} />}
              {/* Hairline divider */}
              <div className="hide-mobile" style={{ width: '1px', height: '18px', background: 'var(--cv-border)', margin: '0 2px', flexShrink: 0 }} />

              {/* Status / Message Center */}
              <div className="tb-space" style={{ position: 'absolute', top: 54, right: 12, maxWidth: 'min(500px, 80cqw)', zIndex: 110 }}>
                {appStatus && (
                  <div className={`status-bar status-${appStatus.type} hide-mobile`}>
                    <div className="status-msg">
                      {appStatus.type === 'error' && <span className="material-symbols-outlined" style={{ color: '#ef4444' }}>error</span>}
                      {appStatus.type === 'progress' && <span className="material-symbols-outlined" style={{ animation: 'spin 2s linear infinite' }}>sync</span>}
                      {appStatus.type === 'success' && <span className="material-symbols-outlined" style={{ color: '#10b981' }}>check_circle</span>}
                      {appStatus.type === 'info' && <span className="material-symbols-outlined">info</span>}
                      {appStatus.msg}
                    </div>
                    {appStatus.progress !== undefined && (
                      <div className="status-progress-bg">
                        <div className="status-progress-fill" style={{ width: `${appStatus.progress}%` }} />
                      </div>
                    )}
                    {appStatus.type !== 'progress' && (
                      <button onClick={() => setAppStatus(null)} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: '14px', padding: '0 4px', display: 'flex', alignItems: 'center' }}>
                        <span className="material-symbols-outlined" style={{ fontSize: '16px' }}>close</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {isRecording && (
                <div className="recording-status hide-mobile" style={{ display: 'flex', alignItems: 'center', gap: '10px', background: 'rgba(239, 68, 68, 0.15)', padding: '4px 12px', borderRadius: '20px', border: '1px solid rgba(239, 68, 68, 0.3)', marginRight: '8px' }}>
                  <div className="record-dot" />
                  <span style={{ fontSize: '11px', fontWeight: 600, color: '#fca5a5' }}>
                    {t('main.recording')}
                  </span>
                  <button 
                    onClick={event => activeRecorders.get(instanceRoot(event.currentTarget))?.stop()}
                    style={{ 
                      background: '#ef4444', color: '#fff', border: 'none', borderRadius: '4px', 
                      padding: '2px 8px', fontSize: '10px', fontWeight: 700, cursor: 'pointer' 
                    }}
                  >
                    STOP
                  </button>
                </div>
              )}

            </div>
            )}

            <Landmark className="viewer-body" id="main-content" tabIndex={-1} aria-label={t('app.mainRegion')}>
              <div className="canvas-wrap" style={isEmbedMode ? { paddingTop: 36 } : undefined}>
                <Suspense fallback={
                  <div className="loading-overlay">
                    <span className="loading-3d">{t('ui.init3d')}</span>
                  </div>
                }>
                  <ErrorBoundary onError={reportDrawingError} lang={lang}>
                    {opts.engine === 'v1' || !isPlyLidar ? (
                      <CaveViewer3D
                        cave={cave}
                        options={opts}
                        onStationClick={handleStationClick}
                        cameraStore={cameraStore}
                        onSurfaceClick={handleSurfaceClick}
                        onMoveStateChange={setIsModelMoving}
                        contourInterval={contourLevels.major}
                        minorInterval={contourLevels.minor}
                        onProcessingStart={setProcessingInfo}
                        onProcessingEnd={handleProcessingEnd}
                        onStatusChange={setAppStatus}
                        onTextureReady={handleTextureReady}
                        onTextureDownloadInfo={setTextureDownloadInfo}
                        fitTrigger={fitTrigger}
                        selectedStations={selectedStations}
                        activeProfilePoints={activeProfilePoints}
                        isMeasuringMode={isMeasuringMode}
                        manualConnection={manualConnectionMemo}
                        lang={lang}
                        preserveDrawingBuffer={preserveDrawingBuffer}
                        onContextLost={reportContextLost}
                        pixelRatioCap={hostSettings?.pixelRatioCap}
                        powerPreference={hostSettings?.powerPreference}
                        hidden={sectionHidden}
                        markedStation={markedStation}
                        onLegClick={reportLeg}
                        onEntranceClick={reportEntrance}
                        cameraLink={cameraLink}
                        gizmoLift={legendBottom - 12}
                      />
                    ) : (
                      <CaveViewerNextGen
                        cave={cave}
                        options={opts}
                        onStationClick={handleStationClick}
                        cameraStore={cameraStore}
                        onStatusChange={setAppStatus}
                        fitTrigger={fitTrigger}
                        selectedStations={selectedStations}
                        activeProfilePoints={activeProfilePoints}
                        isMeasuringMode={isMeasuringMode}
                        anomalies={anomalies}
                        activeAnomalyId={activeAnomalyId}
                        onSurfaceOffsetChange={handleSurfaceOffsetChange}
                        lang={lang}
                        preserveDrawingBuffer={preserveDrawingBuffer}
                        onContextLost={reportContextLost}
                        cameraLink={cameraLink}
                        pixelRatioCap={hostSettings?.pixelRatioCap}
                        powerPreference={hostSettings?.powerPreference}
                      />
                    )}
	                  </ErrorBoundary>
	                </Suspense>

                {lidarEditMode !== 'off' && isPlyLidar && cave.pointCount > 0 && (
                  <div
                    className={`lidar-edit-overlay mode-${lidarEditMode}${lidarEditBusy ? ' busy' : ''}`}
                    onPointerDown={beginLidarEditStroke}
                    onPointerMove={moveLidarEditStroke}
                    onPointerUp={endLidarEditStroke}
                    onPointerCancel={endLidarEditStroke}
                    onPointerLeave={() => {
                      if (lidarActiveStrokeRef.current.length === 0) setLidarEditCursor(null);
                    }}
                  >
                    <svg className="lidar-edit-svg" aria-hidden="true">
                      {lidarEditStroke.length > 1 && (
                        <polyline
                          points={lidarEditStroke.map(point => `${point.x},${point.y}`).join(' ')}
                          className="lidar-edit-trail"
                        />
                      )}
                      {lidarEditCursor && (
                        <circle
                          cx={lidarEditCursor.x}
                          cy={lidarEditCursor.y}
                          r={lidarBrushSize}
                          className="lidar-edit-brush"
                        />
                      )}
                    </svg>
                    <div className="lidar-edit-floating">
                      {lidarEditMode === 'erase'
                        ? (t('layers.erase'))
                        : (t('layers.keep'))}
                      {lidarEditMode === 'keep' && lidarKeepSelectionCount > 0 && (
                        <span>{lidarKeepSelectionCount.toLocaleString()}</span>
                      )}
                    </div>
                  </div>
                )}

                {/* Dedicated Measurement Panel (Distance or Polygon Mode) */}
                {measurementMode !== 'off' && (showChrome || compactChrome) && (
                  <MeasurementPanel
                    mode={measurementMode}
                    stations={selectedStations}
                    onDeletePoint={(idx) => setSelectedStations(prev => prev.filter((_, i) => i !== idx))}
                    onClear={() => setSelectedStations([])}
                    onSwap={() => setSelectedStations(prev => [...prev].reverse())}
                    onModeChange={mode => { setMeasurementMode(mode); setSelectedStations([]); setOpts(p => ({ ...p, autoRotate: false })) }}
                    onClose={() => {
                      setMeasurementMode('off')
                      setSelectedStations([])
                    }}
                    onSetProfile={(sts) => {
                      setActiveProfilePoints([...sts])
                      setOpts(p => ({ ...p, showProfileClipping: true, profileClipOffset: 0 }))
                    }}
                    lang={lang}
                    baseAltitude={baseAltitude}
                    altitudeMode={opts.altitudeMode}
                  />
                )}

                {/* Station detail card overlay (Single Station Inspection) */}
                {measurementMode === 'off' && selectedStations.length > 0 && showStationCard && stationPopup && (
                    <StationDetailCard
                      stations={selectedStations}
                      onClose={() => setShowStationCard(false)}
                      onPlaceCaver={(pos, pose) => setOpts(p => ({ ...p, placedCaver: pos ? { pos, pose } : null }))}
                      onSetProfile={(sts) => {
                        setActiveProfilePoints([...sts])
                        setOpts(p => ({ ...p, showProfileClipping: true, profileClipOffset: 0 }))
                        setShowStationCard(false)
                      }}
                      onUpdateGps={handleUpdateGps}
                      onDownloadDmr={handleDownloadDmr5}
                      t={t}
                      lang={lang}
                      baseAltitude={baseAltitude}
                      altitudeMode={opts.altitudeMode}
                    />
                )}

                {/* ─── Speleo Compass Rose (Severka & Azimuth) ─── */}
                {opts.showHud !== false && <div style={{ position: 'absolute', top: isEmbedMode ? '50px' : compactChrome && hostSettings?.toolbarPlacement !== 'bottom' ? `${stripHeight() + 10}px` : '18px', left: '18px', zIndex: 30, transition: 'top 0.25s ease, left 0.25s ease' }}>
                  <CompassRoseConnected
                    store={cameraStore}
                    lang={lang}
                    size={54}
                    onResetNorth={() => requestView(anchorRef.current, 'top')}
                  />
                </div>}

                {compactChrome && hostSettings && (
                  <CompactStrip
                    t={t}
                    opts={opts}
                    setOpts={setOpts}
                    layers={modelLayersShown}
                    controls={hostSettings.compactControls}
                    placement={hostSettings.toolbarPlacement}
                    fullscreen={hostSettings.fullscreen}
                    fullscreenOn={fullscreenOn}
                    onFullscreen={toggleFullscreen}
                    fullInterface={hostSettings.fullInterface}
                    onFullInterface={reportFullInterface}
                    onView={preset => { void cameraDriverRef.current?.goToView(preset, true).catch(() => {}) }}
                    toolbar={hostSettings.compactToolbar}
                    onToolbar={switchCompactToolbar}
                    onFit={() => requestView(anchorRef.current, 'fit')}
                    measuring={isMeasuringMode}
                    onMeasure={() => {
                      setOpts(p => ({ ...p, autoRotate: false }))
                      setMeasurementMode(prev => (prev === 'off' ? 'distance' : 'off'))
                      setSelectedStations([])
                    }}
                  />
                )}

                {/* ─── Floating Z-Slice Overlay Slider ─── */}
                {(showChrome || compactChrome) && <FloatingClippingSlider
                  cave={cave}
                  opts={opts}
                  setOpts={setOpts}
                  lang={lang}
                  onClose={() => setOpts(p => ({ ...p, showClipping: false }))}
                />}
              </div>

              {/* Floating reopen button on right edge when sidebar is closed */}
              {/* The surface picture and its calibration are chosen both from the quick tools' menu and
                  from the sidebar's texture panel, which is there only while the texture is shown: their
                  choosers stay here, so that the menu opens them whatever the sidebar shows. */}
              {showChrome && fullControls.surfaceImage && <>
                <input hidden ref={textureFileInputRef} type="file" accept="image/jpeg,image/png" aria-label={t('surfacePanel.surfaceTexture')}
                  onChange={e => { handleTextureFile(e); e.target.value = '' }} />
                <input hidden ref={calibFileInputRef} type="file" accept=".txt" aria-label={t('surfacePanel.calibrationFile')}
                  onChange={e => { handleCalibFile(e); e.target.value = '' }} />
              </>}

              {(!isEmbedMode || embedAllowSidebar) && showChrome && navigationBindings && (
    <NavigationSidebar lang={lang} sections={{
      project: <ProjectSection bindings={navigationBindings} />,
      view: <ViewSection bindings={navigationBindings} />,
      cave: <LayersSection bindings={navigationBindings} />,
      surface: <SurfaceSection bindings={navigationBindings} />,
      analysis: <AnalysisSection bindings={navigationBindings} />,
      system: <SystemSection bindings={navigationBindings} />,
    }} />
  )}
            {opts.showHud !== false && <>
            <ScaleBar store={cameraStore} bottom={legendBottom} />
            <ColorScaleLegend 
              caveLegend={legendCave} 
              surfLegend={legendSurf} 
              shadingLegend={shadingLegend}
              lang={lang} 
              baseAltitude={baseAltitude}
              altitudeMode={opts.altitudeMode}
              bottom={legendBottom}
            />
            </>}
            <ProcessingOverlay info={processingInfo} lang={lang} />
          </Landmark>
        </div>
      )}
    </div>

      {/* ── LIDAR PLAN MAP PREVIEW ── */}
      {lidarPlanMapPreview && showChrome && (
        <div className="share-overlay" onClick={() => setLidarPlanMapPreview(null)}>
          <div className="plan-map-dialog" onClick={e => e.stopPropagation()}>
            <div className="plan-map-title">
              <span>{t('planMap.title')}</span>
              <button className="share-close-btn" onClick={() => setLidarPlanMapPreview(null)}>✕</button>
            </div>
            <div className="plan-map-image-wrap">
              <img
                src={lidarPlanMapPreview.dataUrl}
                className="plan-map-image"
                alt={t('planMap.subtitle')}
              />
            </div>
            <div className="plan-map-meta">
              <span>{lidarPlanMapPreview.width} × {lidarPlanMapPreview.height}px</span>
              <span>{lidarPlanMapPreview.usedPoints.toLocaleString()} {t('planMap.points')}</span>
              <span>{lidarPlanMapPreview.occupiedCells.toLocaleString()} {t('planMap.cells')}</span>
              <span>{lidarPlanMapPreview.cellSize.toFixed(2)} m/px</span>
            </div>
            <div className="plan-map-actions">
              <button
                className="share-copy-btn"
                style={{ flex: 0, background: '#334155' }}
                onClick={() => setLidarPlanMapPreview(null)}
              >
                {t('ui.close')}
              </button>
              {fullControls.export && <button
                className="share-copy-btn"
                style={{ flex: 0 }}
                onClick={() => {
                  const link = document.createElement('a');
                  link.href = lidarPlanMapPreview.dataUrl;
                  link.download = `${loadedFile?.name?.replace(/\.[^.]+$/, '') || 'lidar-cave'}-2d-map.png`;
                  document.body.appendChild(link);
                  link.click();
                  document.body.removeChild(link);
                }}
              >
                {t('planMap.savePng')}
              </button>}
            </div>
          </div>
        </div>
      )}

      {/* ── SHARE DIALOG ── */}
      {/* Closed for good once the viewer is hosted, even if it was opened before. */}
      {shareDialogOpen && !__LV_LIBRARY__ && !isHosted() && (
        <div className="share-overlay" onClick={() => setShareDialogOpen(false)}>
          <div className="share-dialog" onClick={e => e.stopPropagation()}>
            <div className="share-title">🔗 {t('share.title')}</div>
            <div className="share-sub">
              {t('share.intro')}
            </div>
            <div className="share-preview-label">🌐 {t('share.publicUrl')}</div>
            <div className="share-input-row">
              <input 
                type="text" 
                className="share-url-input"
                // The scheme stays out of the catalogue: the library's files may name no address at all.
                placeholder={__LV_LIBRARY__ ? '' : `https://${t('share.urlPlaceholderHost')}`}
                value={customShareUrl}
                onChange={e => {
                  setCustomShareUrl(e.target.value)
                  setUrlValidationStatus('idle')
                  setUrlValidationError(null)
                }}
              />
              <button 
                className={`btn-verify ${urlValidationStatus}`}
                onClick={() => validateUrl(customShareUrl)}
                disabled={urlValidationStatus === 'checking' || !customShareUrl}
              >
                {urlValidationStatus === 'checking' ? '...' : (t('share.verify'))}
              </button>
            </div>
            {urlValidationStatus === 'checking' && <div className="validation-msg checking">⌛ {t('share.checking')}</div>}
            {urlValidationStatus === 'valid' && <div className="validation-msg valid">✅ {t('share.accessible')}</div>}
            {urlValidationStatus === 'invalid' && <div className="validation-msg invalid">❌ {urlValidationError}</div>}

            {/* ── GDrive Upload ── */}
            {!isHosted() && lastLoadedBuffer && (
              <div style={{ marginBottom: '19.2px', padding: '16px', background: 'rgba(59,130,246,0.1)', border: '1px solid rgba(59,130,246,0.2)', borderRadius: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                  <div style={{ fontSize: '11px', fontWeight: 600, color: '#60a5fa', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>add_to_drive</span>
                    {t('share.driveUpload')}
                  </div>
                  {gdriveStatus === 'success' && <span style={{ fontSize: '10px', color: '#10b981', fontWeight: 'bold' }}>{t('share.done')}</span>}
                </div>
                <div style={{ fontSize: '10px', color: '#94a3b8', marginBottom: '12.8px' }}>
                  {t('share.driveIntro')}
                </div>
                <button 
                  onClick={handleGDriveUpload}
                  disabled={gdriveStatus === 'uploading'}
                  style={{
                    width: '100%',
                    padding: '8px',
                    borderRadius: '8px',
                    background: gdriveStatus === 'uploading' ? '#1e293b' : '#2563eb',
                    color: 'white',
                    border: 'none',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: gdriveStatus === 'uploading' ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px'
                  }}
                >
                  {gdriveStatus === 'uploading' ? '...' : (t('share.uploadAndLink'))}
                </button>
                {gdriveStatus === 'error' && (
                  <div style={{ fontSize: '10px', color: '#ef4444', marginTop: '6px', textAlign: 'center' }}>
                    {t('share.uploadError')}
                  </div>
                )}
              </div>
            )}

            {/* ── Rozmery iframu ── */}
            <div className="share-preview-label">📐 {t('share.windowSize')}</div>
            <div className="share-size-row">
              {([{w:400,h:300},{w:600,h:400},{w:800,h:500},{w:1200,h:700}] as const).map(({w,h}) => (
                <button key={w}
                  className={`share-size-preset${iframeWidth===w && iframeHeight===h ? ' active' : ''}`}
                  onClick={() => { setIframeWidth(w); setIframeHeight(h) }}
                >{w}×{h}</button>
              ))}
              <span style={{ color: '#475569', fontSize: 10, margin: '0 4px' }}>|</span>
              <input type="number" className="share-size-input" value={iframeWidth} min={200} max={3840}
                onChange={e => setIframeWidth(+e.target.value)} title={t('share.width')} />
              <span style={{ color: '#475569', fontSize: 11 }}>×</span>
              <input type="number" className="share-size-input" value={iframeHeight} min={150} max={2160}
                onChange={e => setIframeHeight(+e.target.value)} title={t('share.height')} />
              <span style={{ color: '#475569', fontSize: 10 }}>px</span>
            </div>

            {/* ── Sidebar povolenie pre návštevníkov ── */}
            <div className="share-toggle-row">
              <div className="share-toggle-label">
                {t('share.showSidebar')}
                <small>{t('share.showSidebarHint')}</small>
              </div>
              <button type="button" className={`switch${allowSidebarInEmbed ? ' on' : ''}`}
                onClick={() => setAllowSidebarInEmbed(p => !p)} role="switch"
                aria-checked={allowSidebarInEmbed} aria-label={t('share.showSidebar')} />
            </div>

            <div className="share-preview-label">{t('share.iframeCode')}</div>
            <div className="share-code">{getIframeCode()}</div>
            
            <div style={{ fontSize: '10px', color: '#475569', marginBottom: '12.8px', lineHeight: 1.5 }}>
              💡 {t('share.corsTip')}
            </div>
            <button className="share-close-btn" onClick={() => setShareDialogOpen(false)}>✕</button>

            <div className="share-actions">
              <button className="share-copy-btn" onClick={handleCopyShare}>
                {shareCopied ? t('share.codeCopied') : t('share.copyCode')}
              </button>
              <button
                className="share-copy-btn"
                style={{ background: '#334155', flex: 0, padding: '9.6px 12.8px' }}
                onClick={() => navigator.clipboard.writeText(getShareUrl(true)).then(() => { setShareCopied(true); setTimeout(() => setShareCopied(false), 2500) })}
                title={t('share.copyLink')}
              >🔗</button>
            </div>
            <a href={getShareUrl(true)} target="_blank" rel="noopener noreferrer" className="share-open-link">
              ↗ {t('share.openPreview')}
            </a>
          </div>
        </div>
      )}

      {/* ── HELP / USER GUIDE MODAL ── */}
      {helpDialogOpen && showChrome && (
        <Suspense fallback={null}>
          <HelpModal
            isOpen={helpDialogOpen}
            onClose={() => setHelpDialogOpen(false)}
            initialLang={lang}
          />
        </Suspense>
      )}

      {aboutDialogOpen && showChrome && <AboutDialog t={t} onClose={() => setAboutDialogOpen(false)} />}

      {/* ── EMBED MODE TOP BAR (minimal branding) ── */}
      {!__LV_LIBRARY__ && isEmbedMode && appState === 'viewer' && (() => {
        const fullUrl = `${window.location.origin}${window.location.pathname}?model=${encodeURIComponent(new URLSearchParams(window.location.search).get('model') ?? '')}`
        return (
          <div className="embed-topbar">
            <span className="embed-logo">🏔️</span>
            <span className="embed-name">{loadedFile?.name}</span>
            <span className="embed-spacer" />
            {/* Fullscreen — otvoriť v novom okne */}
            <a href={fullUrl} target="_blank" rel="noopener noreferrer"
              className="embed-fullscreen-btn"
              title={t('share.openFullscreen')}
            >
              <span className="material-symbols-outlined" style={{ fontSize: 18, display: 'block' }}>open_in_full</span>
            </a>
            <a href={fullUrl} target="_blank" rel="noopener noreferrer" className="embed-btn">
              LV
            </a>
          </div>
        )
      })()}
      {/* A mounted viewer has no privacy page of its own to link to: the host page has its own. */}
      {!__LV_LIBRARY__ && !isEmbedMode && !mounted && (
        <div style={{ position: 'fixed', bottom: '10px', right: '12px', fontSize: '10px', opacity: 0.75, zIndex: 1000, pointerEvents: 'auto' }}>
          <a href={`${import.meta.env.BASE_URL}privacy.html${window.location.search}`} style={{ color: '#e2e8f0', textDecoration: 'none' }}>{t('welcomeScreen.privacy')}</a>
        </div>
      )}
    </>
  )
}
