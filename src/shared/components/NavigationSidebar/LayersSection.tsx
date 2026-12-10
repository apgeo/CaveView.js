

import { useId } from 'react';
import type { NavigationBindings } from './types';
import { SidebarAccordion } from './SidebarAccordion';
import { ColorPicker, POINT_CLOUD_SHAPE_ICONS } from './controls';
import { CheckCircle2 as CheckCircleIcon, Eraser as EraserIcon, MousePointer2 as MousePointerIcon, X as XIcon, Undo2 as UndoIcon, RotateCcw as RotateCcwIcon } from 'lucide-react';
import { DEFAULT_POINT_CLOUD_SHAPE, POINT_CLOUD_SHAPE_OPTIONS } from '@v2/components/pointCloudShape';
import { LEG_SHADINGS, legShadingOf } from '@shared/utils/legShading';

export function LayersSection({ bindings }: { bindings: NavigationBindings }) {
  const { t, opts, setOpts, toggleOpt, cave, splayCount, lang, appStatus, setAppStatus, isPlyLidar, lidarEditMode, setLidarEditMode, lidarEditBusy, lidarBrushSize, setLidarBrushSize, lidarKeepSelectionCount, applyLidarKeepSelection, clearLidarKeepSelection, undoLidarEdit, lidarUndoCaveRef, resetLidarEdits, lidarOriginalCaveRef, lidarEditRemovedCount, loadedFile } = bindings
  // LOX: legacy accurateScraps (e.g. from shared URL) renders the same wire overlay.
  const wireOn = opts.scrapsWireframe || (!isPlyLidar && opts.accurateScraps)
  const shading = legShadingOf(opts)
  const shadingLabel = useId()
  return <>
<SidebarAccordion navTarget="survey" infoTopic="survey" lang={lang} heading={<div className="cad-card-header">
                    <div className="cad-card-title">
                      <span className="material-symbols-outlined" aria-hidden="true">polyline</span>
                      <span>{t('survey.title')}</span>
                    </div>
                  </div>} detailsLabel={t('navigation.details')} primary={<>
                  <div className="toggle-row">
                    <span className="toggle-label">{t('toolbar.centerline')}</span>
                    <button type="button" className={`switch${opts.showCenterline !== false ? ' on' : ''}`} role="switch"
                      aria-checked={opts.showCenterline !== false} aria-label={t('toolbar.centerline')} data-nav-target="centerline"
                      onClick={() => setOpts(p => ({ ...p, showCenterline: p.showCenterline === false }))} />
                  </div>
                  {splayCount > 0 && (<div className="toggle-row">
                    <label className="toggle-label">
                      <div className="dot" style={{ backgroundColor: opts.colorSplay }} />
                      {t('survey.splay')}

                    </label>
                    <button type="button" className={`switch${opts.showSplay ? ' on' : ''}`}
                      onClick={() => toggleOpt('showSplay')} role="switch" data-nav-target="splays"
                      aria-checked={opts.showSplay} aria-label={t('survey.splay')} />
                  </div>)}
<div className="toggle-row">
                    <label className="toggle-label">
                      <div className="dot" style={{ backgroundColor: opts.colorTraverse }} />
                      {t('survey.tubes')}

                    </label>
                    <button type="button" className={`switch${opts.showTraverse ? ' on' : ''}`}
                      onClick={() => toggleOpt('showTraverse')} role="switch"
                      aria-checked={opts.showTraverse} aria-label={t('survey.tubes')} />
                  </div>
<div className="toggle-row">
                    <label className="toggle-label">
                      <div className="dot" style={{ backgroundColor: opts.colorGrid }} />
                      {t('survey.grid')}

                    </label>
                    <button type="button" className={`switch${opts.showGrid ? ' on' : ''}`}
                      onClick={() => toggleOpt('showGrid')} role="switch"
                      aria-checked={opts.showGrid} aria-label={t('survey.grid')} />
                  </div>
<div className="toggle-row">
                    <label className="toggle-label">{t('survey.gizmo')}</label>
                    <button type="button" className={`switch${opts.showGizmo ? ' on' : ''}`}
                      onClick={() => toggleOpt('showGizmo')} role="switch"
                      aria-checked={opts.showGizmo} aria-label={t('survey.gizmo')} />
                  </div>
<div className="toggle-row">
                    <label className="toggle-label">{t('survey.bbox')}</label>
                    <button type="button" className={`switch${opts.showBoundingBox ? ' on' : ''}`}
                      onClick={() => toggleOpt('showBoundingBox')} role="switch"
                      aria-checked={opts.showBoundingBox} aria-label={t('survey.bbox')} />
                  </div>
                  <div className="nav-shading">
                    <span className="toggle-label" id={shadingLabel}>{t('compact.shading')}</span>
                    {/* The same colourings as the compact strip's menu, so that a reader who switches
                        to this interface keeps the one they chose. */}
                    <div className="nav-shading-choices" role="radiogroup" aria-labelledby={shadingLabel}>
                      {LEG_SHADINGS.map(s => (
                        <button type="button" key={s} role="radio" aria-checked={shading === s} className="nav-shading-choice"
                          onClick={() => setOpts(p => ({ ...p, legShading: s, traverseAltitude: s === 'height' }))}>
                          {t(`compact.shading_${s}`)}
                        </button>
                      ))}
                    </div>
                  </div></>}>
{opts.showGrid && <div className="toggle-row"><span>{t('survey.grid')}</span><ColorPicker t={t} value={opts.colorGrid} onChange={(c) => setOpts(p => ({ ...p, colorGrid: c }))} /></div>}

{opts.showTraverse && <div className="toggle-row"><span>{t('survey.tubes')}</span><ColorPicker t={t} value={opts.colorTraverse} onChange={(c) => setOpts(p => ({ ...p, colorTraverse: c }))} /></div>}

{opts.showSplay && <div className="toggle-row"><span>{t('survey.splay')}</span><ColorPicker t={t} value={opts.colorSplay} onChange={(c) => setOpts(p => ({ ...p, colorSplay: c }))} /></div>}

                  {opts.showTraverse && (
                    <div className="cad-subcard">
                      <div className="cad-control-row">
                        <span>{t('survey.tubes')} - {t('terrain.wire').toLowerCase()}</span>
                        <span className="cad-control-value">{(opts.traverseRadius * 100).toFixed(0)} cm</span>
                      </div>
                      <input type="range" min={0.01} max={1.5} step={0.01}
                        value={opts.traverseRadius}
                        onChange={e => setOpts(p => ({ ...p, traverseRadius: Number(e.target.value) }))}
                        className="cad-slider w-full" />
                    </div>
                  )}

</SidebarAccordion>{cave && splayCount > 0 && (
                  <SidebarAccordion infoTopic="splay_walls" lang={lang} heading={<div className="cad-card-header">
                      <div className="cad-card-title">
                        <span className="material-symbols-outlined" aria-hidden="true">polyline</span>
                        <span>{t('layers.sdfTitle')}</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        {appStatus?.type === 'progress' && appStatus.msg.includes('Splay SDF') && (
                          <span className="material-symbols-outlined text-cyan-400" style={{ fontSize: '13px', animation: 'spin 1.5s linear infinite' }} title={appStatus.msg} aria-hidden="true">
                            sync
                          </span>
                        )}
                        <span style={{ fontSize: '9px', padding: '1px 5px', borderRadius: '4px', background: splayCount > 0 ? 'rgba(0,210,255,0.15)' : 'var(--cv-surface-high)', color: splayCount > 0 ? 'var(--cv-primary)' : 'var(--cv-text-muted)', fontFamily: 'var(--cv-font-mono)' }}>
                          {splayCount > 0 ? `${splayCount} ${t('layers.rays')}` : (t('layers.noSplays'))}
                        </span>
                        <button type="button" className={`switch${opts.enableSplayWalls ? ' on' : ''}`}
                          onClick={() => {
                            if (!opts.enableSplayWalls && splayCount === 0) {
                              setAppStatus({
                                msg: t('layers.noSplaysMsg'),
                                type: 'info'
                              });
                              setTimeout(() => setAppStatus(null), 4000);
                            }
                            toggleOpt('enableSplayWalls');
                          }} role="switch"
                          aria-checked={opts.enableSplayWalls} aria-label={t('layers.sdfAria')} />
                      </div>
                    </div>} detailsLabel={t('navigation.details')} enabled={opts.enableSplayWalls}
                    primary={
                      <div className="toggle-row">
                        <label className="toggle-label">{t('cave.altitude')}</label>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          {!(opts.splayAltitude ?? true) && (
                            <ColorPicker t={t} value={opts.colorScraps} onChange={c => setOpts(p => ({ ...p, colorScraps: c }))} />
                          )}
                          <button
                            type="button"
                            className={`switch${(opts.splayAltitude ?? true) ? ' on' : ''}`}
                            onClick={() => toggleOpt('splayAltitude')}
                            role="switch"
                            aria-checked={opts.splayAltitude ?? true}
                            aria-label={t('cave.altitude')}
                          />
                        </div>
                      </div>
                    }>

                    {/* Prominently visible Hranatosť / Ostré steny */}
                    <div className="cad-subcard">
                      <div className="cad-control-row">
                        <span className="cad-control-label">
                          <span className="material-symbols-outlined" style={{ fontSize: '15px', color: 'var(--cv-primary)' }} aria-hidden="true">square_foot</span>
                          {t('layers.sharpness')}
                        </span>
                        <span className="cad-control-value">{opts.splaySmoothK ?? 0.06}</span>
                      </div>
                      <input
                        type="range"
                        min="0.02"
                        max="0.25"
                        step="0.01"
                        value={opts.splaySmoothK ?? 0.06}
                        onChange={e => {
                          const val = Number(e.target.value);
                          setOpts(p => ({ ...p, splaySmoothK: val, enableSplayWalls: true }));
                        }}
                        className="cad-slider w-full"
                        title={t('layers.sharpnessTitle')}
                      />
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '8.5px', color: 'var(--cv-text-muted)', marginTop: '4px' }}>
                        <span>{t('layers.sharp')}</span>
                        <span>{t('layers.smooth')}</span>
                      </div>

                      {opts.enableSplayWalls && (
                        <div style={{ marginTop: '8px', paddingTop: '8px', borderTop: '1px solid var(--cv-border)' }}>
                          <div className="cad-control-row">
                            <span>{t('layers.radius')}</span>
                            <span className="cad-control-value">{(opts.splayCapsuleRadius ?? 0.10).toFixed(2)}m</span>
                          </div>
                          <input
                            type="range"
                            min="0.04"
                            max="0.30"
                            step="0.01"
                            value={opts.splayCapsuleRadius ?? 0.10}
                            onChange={e => setOpts(p => ({ ...p, splayCapsuleRadius: Number(e.target.value) }))}
                            className="cad-slider w-full"
                            title={t('layers.radiusTitle')}
                          />

                          <div className="cad-control-row" style={{ marginTop: '8px' }}>
                            <span>{t('layers.voxel')}</span>
                            <span className="cad-control-value">{(opts.splayVoxelSize ?? 0.22).toFixed(2)}m</span>
                          </div>
                          <input
                            type="range"
                            min="0.10"
                            max="0.45"
                            step="0.02"
                            value={opts.splayVoxelSize ?? 0.22}
                            onChange={e => setOpts(p => ({ ...p, splayVoxelSize: Number(e.target.value) }))}
                            className="cad-slider w-full"
                            title={t('layers.voxelTitle')}
                          />
                        </div>
                      )}
                    </div>

</SidebarAccordion>
                )}{(cave.scrapCount > 0 || isPlyLidar) && (
                  <SidebarAccordion navTarget="walls" infoTopic={isPlyLidar ? 'lidar' : 'walls'} lang={lang} heading={<div className="cad-card-header">
                      <div className="cad-card-title">
                        <div className="dot" style={{ backgroundColor: opts.colorScraps }} />
                        <span>{isPlyLidar ? 'LiDAR' : t('cave.title')}</span>
                      </div>
                    </div>} detailsLabel={t('navigation.details')} enabled={isPlyLidar || opts.showScraps || opts.smoothScraps || opts.accurateScraps || opts.showRenderCave || opts.scrapsWireframe || opts.scrapsAltitude} primary={<>{!(isPlyLidar && opts.engine === 'v2') && <><div className="toggle-row">
                          <label className="toggle-label">{t('cave.show')}</label>
                          <button type="button" className={`switch${opts.showScraps ? ' on' : ''}`}
                            onClick={() => toggleOpt('showScraps')} role="switch"
                            aria-checked={opts.showScraps} aria-label={t('cave.show')} />
                        </div>
<div className="toggle-row">
                          <label className="toggle-label">{t('cave.organic')}</label>
                          <button type="button" className={`switch${opts.smoothScraps ? ' on' : ''}`}
                            onClick={() => {
                              const newVal = !opts.smoothScraps;
                              setOpts(p => ({ ...p, smoothScraps: newVal, accurateScraps: newVal ? false : p.accurateScraps }));
                            }} role="switch"
                            aria-checked={opts.smoothScraps} aria-label={t('cave.organic')} />
                        </div>
{/* On LOX the triangle mesh only drew the same wire overlay; it changes reconstruction only for LiDAR. */}
{isPlyLidar && <div className="toggle-row">
                          <label className="toggle-label">{t('cave.accurateMesh')}</label>
                          <button type="button" className={`switch${opts.accurateScraps ? ' on' : ''}`}
                            onClick={() => {
                              const newVal = !opts.accurateScraps;
                              setOpts(p => ({ ...p, accurateScraps: newVal, smoothScraps: newVal ? false : p.smoothScraps }));
                            }} role="switch"
                            aria-checked={opts.accurateScraps} aria-label={t('cave.accurateMesh')} />
                        </div>}
<div className="toggle-row">
                          <label className="toggle-label">{t('cave.render3d')}</label>
                          <button type="button" className={`switch${opts.showRenderCave ? ' on' : ''}`}
                            onClick={() => toggleOpt('showRenderCave')} role="switch"
                            aria-checked={opts.showRenderCave} aria-label={t('cave.render3d')} />
                        </div>
<div className="toggle-row">
                          <label className="toggle-label">{t('cave.wire') || 'Drôtený model'}</label>
                          <button type="button" className={`switch${wireOn ? ' on' : ''}`}
                            onClick={() => isPlyLidar ? toggleOpt('scrapsWireframe') : setOpts(p => ({ ...p, scrapsWireframe: !wireOn, accurateScraps: false }))} role="switch"
                            aria-checked={wireOn} aria-label={t('cave.wire')} />
                        </div>
                        <div className="toggle-row">
                          <label className="toggle-label">{t('cave.altitude')}</label>
                          <button type="button" className={`switch${opts.scrapsAltitude ? ' on' : ''}`}
                            onClick={() => toggleOpt('scrapsAltitude')} role="switch"
                            aria-checked={opts.scrapsAltitude} aria-label={t('cave.altitude')} />
                        </div></>}</>}>

                    <div className="toggle-row">
                      <span>{t('cave.title')}</span>
                      <ColorPicker t={t} value={opts.colorScraps} onChange={colorScraps => setOpts(p => ({ ...p, colorScraps }))} />
                    </div>
                    {/* MAIN NEXTGEN SWITCH - only for point-cloud models */}
                    {isPlyLidar && (
                      <div className="toggle-row" style={{ background: 'rgba(0,210,255,0.08)', padding: '6px 8px', borderRadius: '6px', marginBottom: '10px', border: '1px solid rgba(0,210,255,0.2)' }}>
                        <label className="toggle-label" style={{ color: 'var(--cv-primary)', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span className="material-symbols-outlined" style={{ fontSize: '18px' }} aria-hidden="true">blur_on</span>
                          {t('layers.nextgen')}
                        </label>
                        <button type="button" className={`switch${opts.engine === 'v2' ? ' on' : ''}`}
                          onClick={() => setOpts(p => ({ ...p, engine: p.engine === 'v2' ? 'v1' : 'v2' }))} role="switch"
                          aria-checked={opts.engine === 'v2'} aria-label={lang === 'sk' ? 'LiDAR NextGen' : 'LiDAR NextGen'} />
                      </div>
                    )}

                    {isPlyLidar && (
                      <div className={`lidar-edit-panel${lidarEditMode !== 'off' ? ' active' : ''}`} style={{ background: 'var(--cv-surface-low)', borderColor: 'var(--cv-border)' }}>
                        <div className="lidar-edit-header">
                          <span className="lidar-edit-title">
                            <EraserIcon aria-hidden="true" />
                            {t('layers.lidarEditing')}
                          </span>
                          <span className="lidar-edit-count">{cave.pointCount.toLocaleString()}</span>
                        </div>

                        <div className="lidar-edit-toolbar">
                          <button
                            type="button"
                            className={`lidar-edit-btn danger${lidarEditMode === 'erase' ? ' active' : ''}`}
                            onClick={() => setLidarEditMode(mode => mode === 'erase' ? 'off' : 'erase')}
                            disabled={lidarEditBusy}
                            title={t('layers.eraser')}
                          >
                            <EraserIcon aria-hidden="true" />
                            <span>{t('layers.erase')}</span>
                          </button>
                          <button
                            type="button"
                            className={`lidar-edit-btn keep${lidarEditMode === 'keep' ? ' active' : ''}`}
                            onClick={() => setLidarEditMode(mode => mode === 'keep' ? 'off' : 'keep')}
                            disabled={lidarEditBusy}
                            title={t('layers.keepMarked')}
                          >
                            <MousePointerIcon aria-hidden="true" />
                            <span>{t('layers.keep')}</span>
                          </button>
                        </div>

                        <div className="lidar-brush-row">
                          <label>{t('layers.brush')}</label>
                          <input
                            type="range"
                            min={16}
                            max={120}
                            step={2}
                            value={lidarBrushSize}
                            onChange={event => setLidarBrushSize(Number(event.target.value))}
                            disabled={lidarEditBusy}
                            className="cad-slider flex-1"
                          />
                          <span>{lidarBrushSize}px</span>
                        </div>

                        {lidarEditMode === 'keep' && (
                          <div className="lidar-keep-row">
                            <span>{lidarKeepSelectionCount.toLocaleString()}</span>
                            <button
                              type="button"
                              className="lidar-edit-btn keep"
                              onClick={applyLidarKeepSelection}
                              disabled={lidarEditBusy || lidarKeepSelectionCount === 0}
                              title={t('layers.applySelection')}
                            >
                              <CheckCircleIcon aria-hidden="true" />
                              <span>{t('layers.apply')}</span>
                            </button>
                            <button
                              type="button"
                              className="lidar-icon-btn"
                              onClick={clearLidarKeepSelection}
                              disabled={lidarEditBusy || lidarKeepSelectionCount === 0}
                              title={t('layers.clearSelection')}
                              aria-label={t('layers.clearSelection')}
                            >
                              <XIcon aria-hidden="true" />
                            </button>
                          </div>
                        )}

                        <div className="lidar-edit-toolbar secondary">
                          <button
                            type="button"
                            className="lidar-edit-btn"
                            onClick={undoLidarEdit}
                            disabled={lidarEditBusy || !lidarUndoCaveRef.current}
                            title={t('layers.undoEdit')}
                          >
                            <UndoIcon aria-hidden="true" />
                            <span>{t('layers.undo')}</span>
                          </button>
                          <button
                            type="button"
                            className="lidar-edit-btn"
                            onClick={resetLidarEdits}
                            disabled={lidarEditBusy || !lidarOriginalCaveRef.current || lidarEditRemovedCount === 0}
                            title={t('layers.restoreLidar')}
                          >
                            <RotateCcwIcon aria-hidden="true" />
                            <span>{t('layers.reset')}</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* CASE A: NEXTGEN IS ON (v2 Engine) */}
                    {opts.engine === 'v2' && isPlyLidar ? (
                      <div className="cad-subcard">
                        <div style={{ marginBottom: 10 }}>
                          <div className="cad-control-row">
                            <span>{t('layers.pointSize')}</span>
                            <span className="cad-control-value">{opts.pointCloudSize.toFixed(2)}</span>
                          </div>
                          <input type="range" min={0.0} max={2.0} step={0.05}
                            value={opts.pointCloudSize}
                            onChange={e => setOpts(p => ({ ...p, pointCloudSize: Number(e.target.value) }))}
                            className="cad-slider w-full" />
                        </div>

                        <div style={{ marginBottom: 10 }}>
                          <div className="cad-control-row">
                            <span>{t('layers.brightness')}</span>
                            <span className="cad-control-value">{opts.pointCloudBrightness.toFixed(2)}</span>
                          </div>
                          <input type="range" min={0.1} max={3.0} step={0.1}
                            value={opts.pointCloudBrightness}
                            onChange={e => setOpts(p => ({ ...p, pointCloudBrightness: Number(e.target.value) }))}
                            className="cad-slider w-full" />
                        </div>

                        <div style={{ marginBottom: 10 }}>
                          <div className="cad-control-row">
                            <span>{t('layers.plasticity')}</span>
                            <span className="cad-control-value">{opts.pointCloudPlasticity.toFixed(1)}</span>
                          </div>
                          <input type="range" min={0.5} max={2.5} step={0.1}
                            value={opts.pointCloudPlasticity}
                            onChange={e => setOpts(p => ({ ...p, pointCloudPlasticity: Number(e.target.value) }))}
                            className="cad-slider w-full" />
                        </div>

                        <div style={{ marginBottom: 10 }}>
                          <label className="cad-control-label" style={{ marginBottom: 6 }}>
                            {t('layers.pointShape')}
                          </label>
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px' }}>
                            {POINT_CLOUD_SHAPE_OPTIONS.map(option => {
                              const shape = option.id;
                              const ShapeIcon = POINT_CLOUD_SHAPE_ICONS[shape];
                              const active = (opts.pointCloudShape ?? DEFAULT_POINT_CLOUD_SHAPE) === shape;
                              const label = t(`pointShape.${shape}`);
                              return (
                                <button key={shape} onClick={() => setOpts(p => ({ ...p, pointCloudShape: shape }))}
                                  title={label}
                                  className={`cad-tool-btn ${active ? 'active' : ''}`}>
                                  <ShapeIcon size={13} strokeWidth={2.2} aria-hidden="true" />
                                  <span>{label}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div style={{ marginBottom: 10 }}>
                          <label className="cad-control-label" style={{ marginBottom: 6 }}>
                            {t('layers.colorMode')}
                          </label>
                          <div style={{ display: 'flex', gap: '4px' }}>
                            {([
                              { id: 'original',  label: t('layers.colorOriginal') },
                              { id: 'elevation', label: t('layers.colorElevation') },
                              { id: 'natural',   label: t('layers.colorCustom') },
                            ] as const).map(mode => (
                              <button key={mode.id} onClick={() => setOpts(p => ({ ...p, pointCloudColorMode: mode.id }))}
                                className={`cad-tool-btn flex-1 ${opts.pointCloudColorMode === mode.id ? 'active' : ''}`}>
                                {mode.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {opts.pointCloudColorMode === 'natural' && (
                          <div style={{ marginBottom: 10 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <div className="dot" style={{ backgroundColor: opts.pointCloudCustomColor, width: '12px', height: '12px' }} />
                              <label className="cad-control-label">{t('layers.caveColor')}</label>
                              <div style={{ marginLeft: 'auto' }}>
                                <ColorPicker t={t} value={opts.pointCloudCustomColor} onChange={(c) => setOpts(p => ({ ...p, pointCloudCustomColor: c }))} />
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Selektívne zobrazenie LiDAR Point Cloudu */}
                        <div style={{ marginBottom: 10 }}>
                          <label className="cad-control-label" style={{ marginBottom: 6 }}>
                            {t('layers.selective')}
                          </label>
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '4px' }}>
                            {([
                              { id: 'all',     label: t('layers.all') },
                              { id: 'floor',   label: t('layers.floor') },
                              { id: 'ceiling', label: t('layers.ceiling') },
                              { id: 'contour', label: t('layers.contours') },
                              { id: 'heatmap', label: t('layers.heatmap') },
                            ] as const).map(mode => (
                              <button key={mode.id} onClick={() => setOpts(p => ({ ...p, pointCloudViewMode: mode.id }))}
                                className={`cad-tool-btn ${opts.pointCloudViewMode === mode.id ? 'active' : ''}`}>
                                {mode.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Interaktívne posuvníky prahových hodnôt segmentácie */}
                        {opts.pointCloudViewMode !== 'all' && (
                          <div style={{ marginTop: '8px', paddingTop: '8px', borderTop: '1px solid var(--cv-border)' }}>
                            <div style={{ marginBottom: 8 }}>
                              <div className="cad-control-row">
                                <span>{t('layers.heightThreshold')}</span>
                                <span className="cad-control-value">{(opts.pointCloudHeightThreshold ?? 0.1).toFixed(2)}</span>
                              </div>
                              <input type="range" min="-0.8" max="0.8" step="0.05"
                                value={opts.pointCloudHeightThreshold ?? 0.1}
                                onChange={e => setOpts(p => ({ ...p, pointCloudHeightThreshold: Number(e.target.value) }))}
                                className="cad-slider w-full" />
                            </div>

                            <div style={{ marginBottom: 8 }}>
                              <div className="cad-control-row">
                                <span>{t('layers.angleThreshold')}</span>
                                <span className="cad-control-value">{(opts.pointCloudAngleThreshold ?? 0.3).toFixed(2)}</span>
                              </div>
                              <input type="range" min="0.0" max="0.9" step="0.05"
                                value={opts.pointCloudAngleThreshold ?? 0.3}
                                onChange={e => setOpts(p => ({ ...p, pointCloudAngleThreshold: Number(e.target.value) }))}
                                className="cad-slider w-full" />
                            </div>
                          </div>
                        )}

                        {/* Eye-Dome Lighting (EDL) Toggle */}
                        <div className="toggle-row" style={{ borderBottom: 'none', paddingTop: '6px' }}>
                          <label className="toggle-label">{t('layers.edl')}</label>
                          <button type="button" className={`switch${opts.enableEDL !== false ? ' on' : ''}`}
                            onClick={() => toggleOpt('enableEDL')} role="switch"
                            aria-checked={opts.enableEDL !== false} aria-label={t('layers.edl')} />
                        </div>
                      </div>
                    ) : (
                      /* CASE B: NEXTGEN IS OFF (Standard Mesh - v1) */
                      <>

                        {/* Zlúčenie stien (Scrap Batching) */}
                        <div className="toggle-row">
                          <label className="toggle-label">{t('layers.mergeScraps')}</label>
                          <button type="button" className={`switch${opts.enableScrapsBatching !== false ? ' on' : ''}`}
                            onClick={() => toggleOpt('enableScrapsBatching')} role="switch"
                            aria-checked={opts.enableScrapsBatching !== false} aria-label={t('layers.mergeScraps')} />
                        </div>

                        <div className="cad-subcard" style={{ marginTop: '8px' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '9px', color: 'var(--cv-text-muted)', marginBottom: '6px' }}>
                            <span>{t('layers.wallMaterial')}</span>
                            <span style={{ color: 'var(--cv-primary)' }}>{opts.showRenderCave ? (t('layers.active3d')) : (t('layers.enables3d'))}</span>
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '4px' }}>
                            {([
                              { id: 'limestone', label: t('layers.limestone'), swatch: '#d8d2bf' },
                              { id: 'dolomite', label: 'Dolomit', swatch: '#e8dccb' },
                              { id: 'grey_limestone', label: t('layers.grey'), swatch: '#dbeafe' },
                              { id: 'technical', label: lang === 'sk' ? 'Tech' : 'Tech', swatch: '#7dd3fc' },
                            ] as const).map(preset => (
                              <button
                                key={preset.id}
                                onClick={() => setOpts(p => ({ ...p, caveTexture: preset.id, showRenderCave: true }))}
                                className={`cad-tool-btn ${opts.caveTexture === preset.id ? 'active' : ''}`}
                                style={{
                                  minHeight: '34px',
                                  flexDirection: 'column',
                                  gap: '3px',
                                  fontSize: '8px',
                                  padding: '5px 2px',
                                }}
                              >
                                <span style={{ width: 13, height: 13, borderRadius: '50%', background: preset.swatch, boxShadow: '0 0 0 1px rgba(255,255,255,0.18) inset' }} />
                                <span>{preset.label}</span>
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="cad-subcard" style={{ marginTop: '8px' }}>
                          <div className="cad-control-row">
                            <span>{t('cave.opacity')}</span>
                            <span className="cad-control-value">{Math.round(opts.scrapsOpacity * 100)}%</span>
                          </div>
                          <input
                            type="range" min="0.1" max="1" step="0.05"
                            value={opts.scrapsOpacity}
                            onChange={(e) => setOpts(p => ({ ...p, scrapsOpacity: parseFloat(e.target.value) }))}
                            className="cad-slider w-full"
                            title={t('layers.wallOpacity')}
                          />
                        </div>

                        {loadedFile?.ext === '.stl' && (
                          <div className="cad-subcard" style={{ marginTop: '8px' }}>
                            <label className="cad-control-label" style={{ marginBottom: 6 }}>
                              {t('layers.stlSelective')}
                            </label>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '4px' }}>
                              {([
                                { id: 'all', label: t('layers.all') },
                                { id: 'floor', label: t('layers.floor') },
                                { id: 'ceiling', label: t('layers.ceiling') },
                                { id: 'section', label: t('layers.cut') },
                              ] as const).map(mode => (
                                <button key={mode.id} onClick={() => setOpts(p => ({ ...p, scrapsViewMode: mode.id }))}
                                  className={`cad-tool-btn ${opts.scrapsViewMode === mode.id ? 'active' : ''}`}>
                                  {mode.label}
                                </button>
                              ))}
                            </div>

                            {opts.scrapsViewMode !== 'all' && (
                              <div style={{ marginTop: '8px', paddingTop: '8px', borderTop: '1px solid var(--cv-border)' }}>
                                <div style={{ marginBottom: 8 }}>
                                  <div className="cad-control-row">
                                    <span>{t('layers.cutThreshold')}</span>
                                    <span className="cad-control-value">{opts.scrapsHeightThreshold.toFixed(2)}</span>
                                  </div>
                                  <input type="range" min={-0.8} max={0.8} step={0.05}
                                    value={opts.scrapsHeightThreshold}
                                    onChange={e => setOpts(p => ({ ...p, scrapsHeightThreshold: Number(e.target.value) }))}
                                    className="cad-slider w-full" />
                                </div>

                                {opts.scrapsViewMode !== 'section' && (
                                  <div style={{ marginBottom: 8 }}>
                                    <div className="cad-control-row">
                                      <span>{t('layers.flatness')}</span>
                                      <span className="cad-control-value">{opts.scrapsAngleThreshold.toFixed(2)}</span>
                                    </div>
                                    <input type="range" min={0} max={0.9} step={0.05}
                                      value={opts.scrapsAngleThreshold}
                                      onChange={e => setOpts(p => ({ ...p, scrapsAngleThreshold: Number(e.target.value) }))}
                                      className="cad-slider w-full" />
                                  </div>
                                )}

                                {opts.scrapsViewMode === 'section' && (
                                  <div style={{ marginBottom: 8 }}>
                                    <div className="cad-control-row">
                                      <span>{t('layers.cutThickness')}</span>
                                      <span className="cad-control-value">{opts.scrapsSectionWidth.toFixed(2)}</span>
                                    </div>
                                    <input type="range" min={0.02} max={0.3} step={0.01}
                                      value={opts.scrapsSectionWidth}
                                      onChange={e => setOpts(p => ({ ...p, scrapsSectionWidth: Number(e.target.value) }))}
                                      className="cad-slider w-full" />
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        )}

                        <div className="cad-subcard" style={{ marginTop: '8px' }}>
                          <div className="cad-control-row">
                            <span>{t('layers.wallRelief')}</span>
                            <span className="cad-control-value">{opts.scrapsRelief.toFixed(2)}</span>
                          </div>
                          <input type="range" min={0} max={1} step={0.05}
                            value={opts.scrapsRelief}
                            onChange={e => setOpts(p => ({ ...p, scrapsRelief: Number(e.target.value) }))}
                            className="cad-slider w-full" />
                        </div>
                      </>
                    )}

</SidebarAccordion>
                )}<SidebarAccordion navTarget="stations" infoTopic="stations" lang={lang} heading={<div className="cad-card-header">
                        <div className="cad-card-title">
                          <span className="material-symbols-outlined" aria-hidden="true">radio_button_checked</span>
                          {t('stations.title')}
                        </div>
                      </div>} detailsLabel={t('navigation.details')} primary={<><div className="toggle-row">
                        <label className="toggle-label">
                          <div className="dot" style={{ backgroundColor: opts.colorStations, border: '1px solid rgba(255,255,255,.2)' }} />
                          {t('stations.show')}

                        </label>
                        <button type="button" className={`switch${opts.showStations ? ' on' : ''}`}
                          onClick={() => toggleOpt('showStations')} role="switch"
                          aria-checked={opts.showStations} aria-label={t('stations.show')} />
                      </div></>}>
{opts.showStations && <div className="toggle-row"><span>{t('stations.show')}</span><ColorPicker t={t} value={opts.colorStations} onChange={(c) => setOpts(p => ({ ...p, colorStations: c }))} /></div>}

                      <div className="toggle-row">
                        <label className="toggle-label">
                          <div className="dot" style={{ backgroundColor: opts.colorStationNames }} />
                          {t('stations.names')}
                          <ColorPicker t={t} value={opts.colorStationNames} onChange={(c) => setOpts(p => ({ ...p, colorStationNames: c }))} />
                        </label>
                        <button type="button" className={`switch${opts.showStationNames ? ' on' : ''}`}
                          onClick={() => toggleOpt('showStationNames')} role="switch"
                          aria-checked={opts.showStationNames} aria-label={t('stations.names')} />
                      </div>
                      <div className="toggle-row">
                        <label className="toggle-label">
                          <div className="dot" style={{ backgroundColor: opts.colorStationAlt }} />
                          {t('stations.altitude')}
                          <ColorPicker t={t} value={opts.colorStationAlt} onChange={(c) => setOpts(p => ({ ...p, colorStationAlt: c }))} />
                        </label>
                        <button type="button" className={`switch${opts.showStationAlt ? ' on' : ''}`}
                          onClick={() => toggleOpt('showStationAlt')} role="switch"
                          aria-checked={opts.showStationAlt} aria-label={t('stations.altitude')} />
                      </div>
                      <div className="toggle-row">
                        <label className="toggle-label">
                          <div className="dot" style={{ backgroundColor: '#fb8c00', border: '1px solid white' }} />
                          {t('stations.entrances')}
                        </label>
                        <button type="button" className={`switch${opts.showEntrances ? ' on' : ''}`}
                          onClick={() => toggleOpt('showEntrances')} role="switch"
                          aria-checked={opts.showEntrances} aria-label={t('stations.entrances')} />
                      </div>
                      <div className="toggle-row" style={{ borderBottom: 'none' }}>
                        <label className="toggle-label">{t('stations.entranceLabels')}</label>
                        <button type="button" className={`switch${opts.showEntranceLabels ? ' on' : ''}`}
                          onClick={() => toggleOpt('showEntranceLabels')} role="switch"
                          aria-checked={opts.showEntranceLabels} aria-label={t('stations.entranceLabels')} />
                      </div>

</SidebarAccordion>
  </>
}

export { LayersSection as CaveSection };
