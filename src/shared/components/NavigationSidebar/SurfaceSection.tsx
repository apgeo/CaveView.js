

import type { NavigationBindings } from './types';
import type { ViewerOptions } from '@shared/types';
import { SidebarAccordion } from './SidebarAccordion';
import { ColorPicker, isRemoteTextureSource, TextureDownloadInspectorPanel } from './controls';
import { Dmr5DownloadPanel } from './Dmr5DownloadPanel';
import { isHosted } from '@shared/utils/hosted';
import { tellReader } from '@shared/utils/pageDialogs';
import { TerrainExportPanel } from './TerrainExportPanel';

export function SurfaceSection({ bindings }: { bindings: Pick<NavigationBindings, 't' | 'cave' | 'lang' | 'opts' | 'setOpts' | 'toggleOpt' | 'contourLevels' | 'trackObjectUrl' | 'clearSurfaceTextureUrl' | 'textureDownloadInfo' | 'handleClearTileCache' | 'textureFileInputRef' | 'shiftTexture' | 'calibFileInputRef' | 'handleCalibFile' | 'handleTextureFile' | 'shiftCave' | 'tiffFileInputRef' | 'handleTiffFile' | 'tfwFileInputRef' | 'handleDownloadDmr5' | 'isDmrDownloading' | 'lastDownloadedDmr' | 'handleSaveDmrFiles' | 'fullControls' | 'downloadableTexture'> }) {
  // A hosted viewer requests nothing from map services: no downloaded textures, terrain or Mapbox.
  const hosted = __LV_LIBRARY__ || isHosted()
  const { t, cave, lang, opts, setOpts, toggleOpt, contourLevels, trackObjectUrl, clearSurfaceTextureUrl, textureDownloadInfo, handleClearTileCache, textureFileInputRef, shiftTexture, calibFileInputRef, handleCalibFile, handleTextureFile, shiftCave, tiffFileInputRef, handleTiffFile, tfwFileInputRef, handleDownloadDmr5, isDmrDownloading, lastDownloadedDmr, handleSaveDmrFiles, fullControls } = bindings
  // A host whose page hands a file chooser to no one leaves out every control that opens one.
  const chooseFiles = fullControls.surfaceImage
  return <>
      {/* Writes the surface out georeferenced: a hosted viewer offers no terrain download. */}
      {!hosted && cave.surfaces.length > 0 && <TerrainExportPanel t={t} surfaces={cave.surfaces} opts={opts} downloadableTexture={bindings.downloadableTexture} />}
      <SidebarAccordion navTarget="surface" infoTopic="surface" lang={lang} heading={<div className="cad-card-header">
                        <div className="cad-card-title">
                          <span className="material-symbols-outlined" aria-hidden="true">landscape</span>
                          <span>{t('terrain.title')}</span>
                        </div>
                        {!cave.hasSurface && (
                          <span style={{ fontSize: '9px', color: 'var(--cv-text-muted)', fontFamily: 'var(--cv-font-mono)' }}>
                            ({t('surfacePanel.none')})
                          </span>
                        )}
                      </div>} detailsLabel={t('navigation.details')} primary={cave.hasSurface ? <><div className="toggle-row">
                            <label className="toggle-label">
                              <div className="dot" style={{ backgroundColor: opts.surfaceColor }} />
                              {t('terrain.shaded')}

                            </label>
                            <button type="button" className={`switch${opts.showSurfaceMesh ? ' on' : ''}`}
                              onClick={() => setOpts(p => ({
                                ...p,
                                showSurfaceMesh: !p.showSurfaceMesh,
                                showSurfaceNetwork: false,
                                showSurfaceTexture: false
                              }))} role="switch"
                              aria-checked={opts.showSurfaceMesh} aria-label={t('terrain.shaded')} />
                          </div>
<div className="toggle-row">
                            <label className="toggle-label">
                              <div className="dot" style={{ backgroundColor: opts.colorTerrainWire, border: '1px solid #4a7c3f' }} />
                              {t('terrain.wire')}

                            </label>
                            <button type="button" className={`switch${opts.showSurfaceMeshWire ? ' on' : ''}`}
                              onClick={() => toggleOpt('showSurfaceMeshWire')} role="switch"
                              aria-checked={opts.showSurfaceMeshWire} aria-label={t('terrain.wire')} />
                          </div>
<div className="toggle-row">
                            <label className="toggle-label">
                              <div className="dot" style={{ backgroundColor: 'linear-gradient(180deg,#e53935 0%,#f9a825 33%,#43a047 66%,#1565c0 100%)', border: 'none' }} />
                              {t('terrain.network')}
                            </label>
                            <button type="button" className={`switch${opts.showSurfaceNetwork ? ' on' : ''}`}
                              onClick={() => setOpts(p => ({
                                ...p,
                                showSurfaceMesh: false,
                                showSurfaceNetwork: !p.showSurfaceNetwork,
                                showSurfaceTexture: false
                              }))} role="switch"
                              aria-checked={opts.showSurfaceNetwork} aria-label={t('terrain.network')} />
                          </div>
<div className="toggle-row">
                            <div className="toggle-label" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <div className="dot" style={{ backgroundColor: opts.contourColor, border: '1px solid #4a7c3f' }} />
                              <span>{t('terrain.contours')}</span>
                              <span style={{ fontSize: '9px', color: 'var(--cv-text-muted)', fontFamily: 'var(--cv-font-mono)' }}>
                                ({contourLevels.major}m)
                              </span>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '2px' }} title={`${t('terrain.contourBase')} (${t('surfacePanel.thinLines')})`}>
                                <span style={{ fontSize: '9px', color: 'var(--cv-text-muted)' }}>{t('surfacePanel.thin')}</span>
                                <ColorPicker
                                  t={t}
                                  style={{ marginLeft: 2 }}
                                  label={`${t('terrain.contourBase')} (${t('surfacePanel.thinShort')})`}
                                  value={opts.contourColor}
                                  onChange={(c) => setOpts(p => ({ ...p, contourColor: c }))}
                                />
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '2px' }} title={`${t('terrain.contourMajor')} (${t('surfacePanel.thickLines')})`}>
                                <span style={{ fontSize: '9px', color: 'var(--cv-text-muted)' }}>{t('surfacePanel.thick')}</span>
                                <ColorPicker
                                  t={t}
                                  style={{ marginLeft: 2 }}
                                  label={`${t('terrain.contourMajor')} (${t('surfacePanel.thickShort')})`}
                                  value={opts.contourColor10}
                                  onChange={(c) => setOpts(p => ({ ...p, contourColor10: c }))}
                                />
                              </div>
                              <button type="button" className={`switch${opts.showContours ? ' on' : ''}`}
                                onClick={() => toggleOpt('showContours')} role="switch"
                                aria-checked={opts.showContours} aria-label={t('terrain.contours')} />
                            </div>
                          </div>
<div className="toggle-row" style={{ borderBottom: opts.showSurfaceTexture ? 'none' : '1px solid var(--cv-border)' }}>
                            <label className="toggle-label">
                              <div className="dot" style={{ backgroundColor: '#8fbc8f', border: '1px solid #4a7c3f' }} />
                              {t('terrain.texture')}
                            </label>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              {chooseFiles && <button
                                onClick={() => {
                                  const inp = document.createElement('input');
                                  inp.type = 'file';
                                  inp.accept = 'image/jpeg,image/png';
                                  inp.onchange = () => {
                                    const file = inp.files?.[0];
                                    if (file) {
                                      const url = trackObjectUrl(URL.createObjectURL(file));
                                      setOpts(p => {
                                        clearSurfaceTextureUrl(p.surfaceTextureUrl)
                                        return {
                                          ...p,
                                          surfaceTextureUrl: url,
                                          showSurfaceTexture: true,
                                          showSurfaceMesh: false,
                                          showSurfaceNetwork: false
                                        }
                                      });
                                    }
                                  };
                                  inp.click();
                                }}
                                className="btn-mini"
                              >
                                {t('surfacePanel.upload')}
                              </button>}
                              {opts.surfaceTextureUrl && (
                                <button
                                  onClick={() => setOpts(p => {
                                    clearSurfaceTextureUrl(p.surfaceTextureUrl)
                                    return { ...p, surfaceTextureUrl: null }
                                  })}
                                  style={{ background: 'none', border: 'none', color: '#f87171', cursor: 'pointer', fontSize: '10px', padding: '0 4px' }}
                                >✕</button>
                              )}
                              <button type="button" className={`switch${opts.showSurfaceTexture ? ' on' : ''}`}
                                onClick={() => setOpts(p => ({
                                  ...p,
                                  showSurfaceMesh: false,
                                  showSurfaceNetwork: false,
                                  showSurfaceTexture: !p.showSurfaceTexture
                                }))} role="switch"
                                aria-checked={opts.showSurfaceTexture} aria-label={t('terrain.texture')} />
                            </div>
                          </div></> : null}>
{opts.showSurfaceMesh && <div className="toggle-row"><span>{t('terrain.shaded')}</span><ColorPicker t={t} value={opts.surfaceColor} onChange={(c) => setOpts(p => ({ ...p, surfaceColor: c }))} /></div>}

{opts.showSurfaceMeshWire && <div className="toggle-row"><span>{t('terrain.wire')}</span><ColorPicker t={t} value={opts.colorTerrainWire} onChange={(c) => setOpts(p => ({ ...p, colorTerrainWire: c }))} /></div>}

                      {cave.hasSurface ? (
                        <>

                          {(opts.showSurfaceMesh || opts.showSurfaceNetwork) && (
                            <div className="cad-subcard" style={{ marginTop: '6px', marginBottom: '6px' }}>
                              <div className="cad-control-row">
                                <span className="cad-control-label">
                                  <span className="material-symbols-outlined" style={{ fontSize: '14px', color: 'var(--cv-primary)' }} aria-hidden="true">opacity</span>
                                  <span>{t('surfacePanel.opacity')}</span>
                                </span>
                                <span className="cad-control-value">{Math.round(opts.surfaceOpacity * 100)}%</span>
                              </div>
                              <input
                                type="range" min="0.05" max="1" step="0.05"
                                value={opts.surfaceOpacity}
                                onChange={(e) => setOpts(p => ({ ...p, surfaceOpacity: parseFloat(e.target.value) }))}
                                className="cad-slider w-full"
                                title={t('surfacePanel.opacityTitle')}
                              />
                            </div>
                          )}

                          {opts.showContours && (
                            <div className="toggle-row" style={{ paddingLeft: '16px', borderTop: 'none', opacity: 0.85 }}>
                              <label className="toggle-label" style={{ fontSize: '10px', color: 'var(--cv-text-muted)' }}>
                                <span className="material-symbols-outlined" style={{ fontSize: '14px' }} aria-hidden="true">label</span>
                                {t('surfacePanel.showAltitudes')}
                              </label>
                              <button type="button" className={`switch${opts.showContourLabels ? ' on' : ''}`}
                                onClick={() => toggleOpt('showContourLabels')} role="switch"
                                aria-checked={opts.showContourLabels} aria-label={t('surfacePanel.showAltitudes')} />
                            </div>
                          )}

                          {opts.showSurfaceTexture && (
                            <div className="cad-subcard" style={{ marginTop: '6px' }}>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '10px' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                  <div className="cad-control-label">
                                    <span className="material-symbols-outlined" style={{ fontSize: '14px', color: 'var(--cv-primary)' }} aria-hidden="true">map</span>
                                    <span>{t('surfacePanel.textureSource')}</span>
                                  </div>
                                  <select
                                    value={opts.surfaceTextureSource}
                                    onChange={(e) => setOpts(p => ({ ...p, surfaceTextureSource: e.target.value as ViewerOptions['surfaceTextureSource'] }))}
                                    className="cad-select"
                                    style={{ maxWidth: '175px' }}
                                  >
                                    <option value="custom">{t('surfacePanel.customFile')}</option>
                                    {!hosted && <>
                                    <option value="wms-orto">{t('surfacePanel.srcZbgisOrtho')}</option>
                                    <option value="wms-orto-freemap">{t('surfacePanel.srcFreemapOrtho')}</option>
                                    <option value="wms-shadow">{t('surfacePanel.srcZbgisShade')}</option>
                                    <option value="wms-geology">{t('surfacePanel.srcGeology')}</option>
                                    </>}
                                    <option value="none">{t('surfacePanel.sourceOff')}</option>
                                  </select>
                                </div>

                                <div className="cad-control-row">
                                  <span>{t('surfacePanel.textureOpacity')}</span>
                                  <span className="cad-control-value">{Math.round(opts.surfaceTextureOpacity * 100)}%</span>
                                </div>
                                <input
                                  type="range" min="0" max="1" step="0.05"
                                  value={opts.surfaceTextureOpacity}
                                  onChange={(e) => setOpts(p => ({ ...p, surfaceTextureOpacity: parseFloat(e.target.value) }))}
                                  className="cad-slider w-full"
                                />

                                {isRemoteTextureSource(opts.surfaceTextureSource) && (
                                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                    <span style={{ fontSize: '10px', color: 'var(--cv-text-muted)' }}>{t('surfacePanel.resolution')}</span>
                                    <select
                                      value={opts.surfaceWmsResolution}
                                      onChange={(e) => setOpts(p => ({ ...p, surfaceWmsResolution: parseInt(e.target.value) }))}
                                      className="cad-select"
                                    >
                                      <option value="512">{t('surfacePanel.autoLow')}</option>
                                      <option value="1024">{t('surfacePanel.autoMedium')}</option>
                                      <option value="2048">{t('surfacePanel.autoHigh')}</option>
                                      <option value="4096">{t('surfacePanel.autoMax')}</option>
                                    </select>
                                  </div>
                                )}

                                {isRemoteTextureSource(opts.surfaceTextureSource) && (
                                  <TextureDownloadInspectorPanel
                                    info={textureDownloadInfo}
                                    lang={lang}
                                    onClearCache={handleClearTileCache}
                                  />
                                )}

                                {opts.surfaceTextureSource === 'custom' && (
                                  <div style={{ display: 'flex', gap: '4px' }}>
                                    {chooseFiles && <button
                                      onClick={() => textureFileInputRef.current?.click()}
                                      className="btn-mini"
                                      style={{ flex: 1 }}
                                    >
                                      <span className="material-symbols-outlined" style={{ fontSize: '12px' }} aria-hidden="true">upload</span>
                                      <span>{t('surfacePanel.uploadImage')}</span>
                                    </button>}
                                    {opts.surfaceTextureUrl && (
                                      <button
                                        onClick={() => setOpts(p => {
                                          clearSurfaceTextureUrl(p.surfaceTextureUrl)
                                          return { ...p, surfaceTextureUrl: null }
                                        })}
                                        className="btn-mini" style={{ color: '#f87171' }}
                                      >✕</button>
                                    )}
                                  </div>
                                )}
                              </div>

                              <div style={{ paddingTop: '8px', borderTop: '1px solid var(--cv-border)' }}>
                                <div className="cad-control-label" style={{ marginBottom: '6px' }}>
                                  <span className="material-symbols-outlined" style={{ fontSize: '14px', color: 'var(--cv-primary)' }} aria-hidden="true">tune</span>
                                  <span>{t('surfacePanel.textureCalibration')}</span>
                                </div>

                                <div style={{ display: 'flex', gap: '4px', marginBottom: '8px', alignItems: 'center' }}>
                                  <button onClick={() => shiftTexture(-0.5, 0)} className="btn-mini" title={t('surfacePanel.left')}>←</button>
                                  <div style={{ flex: 1, textAlign: 'center', fontSize: '10.5px', color: 'var(--cv-primary)', fontFamily: 'var(--cv-font-mono)', fontWeight: 700 }}>
                                    {opts.surfaceTextureOffset.x > 0 ? '+' : ''}{opts.surfaceTextureOffset.x.toFixed(1)} / {opts.surfaceTextureOffset.y > 0 ? '+' : ''}{opts.surfaceTextureOffset.y.toFixed(1)}m
                                  </div>
                                  <button onClick={() => shiftTexture(0.5, 0)} className="btn-mini" title={t('surfacePanel.right')}>→</button>
                                  <button onClick={() => shiftTexture(0, 0.5)} className="btn-mini" title={t('surfacePanel.up')}>↑</button>
                                  <button onClick={() => shiftTexture(0, -0.5)} className="btn-mini" title={t('surfacePanel.down')}>↓</button>
                                </div>

                                <button
                                  onClick={() => setOpts(p => ({ ...p, surfaceTextureOffset: { x: 0, y: 0 } }))}
                                  className="btn-mini"
                                  style={{ width: '100%', marginBottom: '8px' }}
                                >
                                  {t('surfacePanel.resetTextureOffset')}
                                </button>

                                {chooseFiles && <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                  <span style={{ fontSize: '10px', color: 'var(--cv-text-muted)' }}>{t('surfacePanel.calibTxt')}</span>
                                  <button onClick={() => calibFileInputRef.current?.click()} className="btn-mini" style={{ color: '#fbbf24', borderColor: 'rgba(251,191,36,0.3)' }}>
                                    {t('surfacePanel.load')}
                                  </button>
                                </div>}
                                {opts.surfaceTextureCalibration && (
                                  <div style={{ fontSize: '9px', color: '#10b981', marginTop: '6px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                    <span className="material-symbols-outlined" style={{ fontSize: '12px' }} aria-hidden="true">check_circle</span>
                                    {t('surfacePanel.calibrationActive')}
                                    <button onClick={() => setOpts(p => ({ ...p, surfaceTextureCalibration: null }))} style={{ marginLeft: 'auto', background: 'none', border: 'none', color: '#f87171', padding: 0, cursor: 'pointer' }}>✕</button>
                                  </div>
                                )}
                                {chooseFiles && <>
                                <input type="file" ref={calibFileInputRef} onChange={handleCalibFile} accept=".txt" style={{ display: 'none' }} aria-label={t('surfacePanel.calibrationFile')} />
                                <input type="file" ref={textureFileInputRef} onChange={handleTextureFile} accept="image/*" style={{ display: 'none' }} aria-label={t('surfacePanel.surfaceTexture')} />
                                </>}
                              </div>
                            </div>
                          )}
                        </>
                      ) : !hosted && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                          <Dmr5DownloadPanel
                            cave={cave}
                            lang={lang}
                            onDownload={handleDownloadDmr5}
                            isDownloading={isDmrDownloading}
                            lastDownloadedDmr={lastDownloadedDmr}
                            onSaveFiles={handleSaveDmrFiles}
                          />
                        </div>
                      )}

</SidebarAccordion><SidebarAccordion infoTopic="calibration" lang={lang} heading={<div className="cad-card-header">
                          <div className="cad-card-title">
                            <span className="material-symbols-outlined" aria-hidden="true">location_on</span>
                            <span>{t('surfacePanel.caveCalibration')}</span>
                          </div>
                        </div>} detailsLabel={t('navigation.details')}>

                        <div className="cad-subcard">
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '6px' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', textAlign: 'center' }}>
                              <span style={{ fontSize: '9px', color: 'var(--cv-text-muted)', fontFamily: 'var(--cv-font-mono)' }}>X</span>
                              <div style={{ display: 'flex', gap: '2px', justifyContent: 'center' }}>
                                <button onClick={() => shiftCave(-0.5, 0, 0)} className="btn-mini" style={{ flex: 1 }} title="-0.5m">-</button>
                                <button onClick={() => shiftCave(0.5, 0, 0)} className="btn-mini" style={{ flex: 1 }} title="+0.5m">+</button>
                              </div>
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', textAlign: 'center' }}>
                              <span style={{ fontSize: '9px', color: 'var(--cv-text-muted)', fontFamily: 'var(--cv-font-mono)' }}>Y</span>
                              <div style={{ display: 'flex', gap: '2px', justifyContent: 'center' }}>
                                <button onClick={() => shiftCave(0, -0.5, 0)} className="btn-mini" style={{ flex: 1 }} title="-0.5m">-</button>
                                <button onClick={() => shiftCave(0, 0.5, 0)} className="btn-mini" style={{ flex: 1 }} title="+0.5m">+</button>
                              </div>
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', textAlign: 'center' }}>
                              <span style={{ fontSize: '9px', color: 'var(--cv-text-muted)', fontFamily: 'var(--cv-font-mono)' }}>Z (alt)</span>
                              <div style={{ display: 'flex', gap: '2px', justifyContent: 'center' }}>
                                <button onClick={() => shiftCave(0, 0, -0.5)} className="btn-mini" style={{ flex: 1 }} title="-0.5m">-</button>
                                <button onClick={() => shiftCave(0, 0, 0.5)} className="btn-mini" style={{ flex: 1 }} title="+0.5m">+</button>
                              </div>
                            </div>
                          </div>

                          <div style={{ marginTop: '8px', textAlign: 'center', fontSize: '10.5px', color: 'var(--cv-primary)', fontFamily: 'var(--cv-font-mono)', fontWeight: 700 }}>
                            [{opts.caveCalibrationOffset.x > 0 ? '+' : ''}{opts.caveCalibrationOffset.x.toFixed(1)},
                             {opts.caveCalibrationOffset.y > 0 ? '+' : ''}{opts.caveCalibrationOffset.y.toFixed(1)},
                             {opts.caveCalibrationOffset.z > 0 ? '+' : ''}{opts.caveCalibrationOffset.z.toFixed(1)}] m
                          </div>

                          <button
                            onClick={() => setOpts(p => ({ ...p, caveCalibrationOffset: { x: 0, y: 0, z: 0 } }))}
                            className="btn-mini"
                            style={{ width: '100%', marginTop: '8px' }}
                          >
                            {t('surfacePanel.resetPosition')}
                          </button>
                        </div>

</SidebarAccordion><SidebarAccordion infoTopic="calibration" lang={lang} heading={<div className="cad-card-header">
                          <div className="cad-card-title">
                            <span className="material-symbols-outlined" aria-hidden="true">terrain</span>
                            <span>{t('surfacePanel.surfaceCalibration')}</span>
                          </div>
                        </div>} detailsLabel={t('navigation.details')}>

                        <div className="cad-subcard">
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '6px' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', textAlign: 'center' }}>
                              <span style={{ fontSize: '9px', color: 'var(--cv-text-muted)', fontFamily: 'var(--cv-font-mono)' }}>X</span>
                              <div style={{ display: 'flex', gap: '2px', justifyContent: 'center' }}>
                                <button onClick={() => setOpts(p => ({ ...p, surfaceOffset: { ...p.surfaceOffset, x: p.surfaceOffset.x - 0.5 } }))} className="btn-mini" style={{ flex: 1 }}>-</button>
                                <button onClick={() => setOpts(p => ({ ...p, surfaceOffset: { ...p.surfaceOffset, x: p.surfaceOffset.x + 0.5 } }))} className="btn-mini" style={{ flex: 1 }}>+</button>
                              </div>
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', textAlign: 'center' }}>
                              <span style={{ fontSize: '9px', color: 'var(--cv-text-muted)', fontFamily: 'var(--cv-font-mono)' }}>Y</span>
                              <div style={{ display: 'flex', gap: '2px', justifyContent: 'center' }}>
                                <button onClick={() => setOpts(p => ({ ...p, surfaceOffset: { ...p.surfaceOffset, y: p.surfaceOffset.y - 0.5 } }))} className="btn-mini" style={{ flex: 1 }}>-</button>
                                <button onClick={() => setOpts(p => ({ ...p, surfaceOffset: { ...p.surfaceOffset, y: p.surfaceOffset.y + 0.5 } }))} className="btn-mini" style={{ flex: 1 }}>+</button>
                              </div>
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', textAlign: 'center' }}>
                              <span style={{ fontSize: '9px', color: 'var(--cv-text-muted)', fontFamily: 'var(--cv-font-mono)' }}>Z (alt)</span>
                              <div style={{ display: 'flex', gap: '2px', justifyContent: 'center' }}>
                                <button onClick={() => setOpts(p => ({ ...p, surfaceOffset: { ...p.surfaceOffset, z: p.surfaceOffset.z - 0.5 } }))} className="btn-mini" style={{ flex: 1 }}>-</button>
                                <button onClick={() => setOpts(p => ({ ...p, surfaceOffset: { ...p.surfaceOffset, z: p.surfaceOffset.z + 0.5 } }))} className="btn-mini" style={{ flex: 1 }}>+</button>
                              </div>
                            </div>
                          </div>

                          <div style={{ marginTop: '8px', textAlign: 'center', fontSize: '10.5px', color: 'var(--cv-primary)', fontFamily: 'var(--cv-font-mono)', fontWeight: 700 }}>
                            {opts.surfaceOffset.x.toFixed(1)}, {opts.surfaceOffset.y.toFixed(1)}, {opts.surfaceOffset.z.toFixed(1)} m
                          </div>

                          <button
                            onClick={() => setOpts(p => ({ ...p, surfaceOffset: { x: 0, y: 0, z: 0 } }))}
                            className="btn-mini"
                            style={{ width: '100%', marginTop: '8px' }}
                          >
                            {t('surfacePanel.resetSurfaceCalibration')}
                          </button>
                        </div>

</SidebarAccordion><SidebarAccordion infoTopic="calibration" lang={lang} heading={<div className="cad-card-header">
                        <div className="cad-card-title">
                          <span className="material-symbols-outlined" aria-hidden="true">open_with</span>
                          {t('surfacePanel.terrainGizmo')}
                        </div>
                        <button type="button" className={`switch${opts.terrainCalibrationMode ? ' on' : ''}`}
                          onClick={() => setOpts(p => ({ ...p, terrainCalibrationMode: !p.terrainCalibrationMode }))}
                          role="switch"
                          aria-checked={opts.terrainCalibrationMode}
                          aria-label={t('surfacePanel.terrainGizmo')}
                        />
                      </div>} detailsLabel={t('navigation.details')}>

                      <p style={{ fontSize: '9px', color: 'var(--cv-text-muted)', margin: '0 0 8px 0', lineHeight: '1.3' }}>
                        {t('surfacePanel.terrainGizmoHint')}
                      </p>
                      {opts.surfaceOffset && (
                        <div className="cad-subcard" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '9px', color: 'var(--cv-text-muted)', fontFamily: 'var(--cv-font-mono)' }}>
                          <span>{t('surfacePanel.offset')}</span>
                          <span style={{ color: 'var(--cv-text)', fontWeight: 600 }}>X: {opts.surfaceOffset.x} | Y: {opts.surfaceOffset.y} | Z: {opts.surfaceOffset.z}m</span>
                        </div>
                      )}

</SidebarAccordion>{chooseFiles && <SidebarAccordion infoTopic="surface" lang={lang} heading={<div className="cad-card-header">
                        <div className="cad-card-title">
                          <span className="material-symbols-outlined" aria-hidden="true">upload_file</span>
                          <span>{t('surfacePanel.addTiff')}</span>
                        </div>
                        <button
                          onClick={() => tiffFileInputRef.current?.click()}
                          className="btn-mini"
                        >
                          {t('surfacePanel.selectTif')}
                        </button>
                        <input
                          type="file" ref={tiffFileInputRef} accept=".tif,.tiff" style={{ display: 'none' }}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) handleTiffFile(file);
                          }}
                        />
                      </div>} detailsLabel={t('navigation.details')}>

                      <div className="cad-subcard" style={{ fontSize: '9px', color: 'var(--cv-text-muted)', lineHeight: '1.4' }}>
                        {t('surfacePanel.tfwTip')}
                        <button
                          onClick={() => tfwFileInputRef.current?.click()}
                          className="btn-mini"
                          style={{ display: 'block', marginTop: '6px', color: 'var(--cv-primary)' }}
                        >
                          {t('surfacePanel.loadTfw')}
                        </button>
                        <input
                          type="file" ref={tfwFileInputRef} accept=".tfw" style={{ display: 'none' }}
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (file && cave) {
                              tellReader(e.target, t('surfacePanel.dropBoth'));
                            }
                          }}
                        />
                      </div>

</SidebarAccordion>}{!hosted && <SidebarAccordion navTarget="dmr5" infoTopic="dmr5" lang={lang} heading={<div className="cad-card-header">
                        <div className="cad-card-title">
                          <span className="material-symbols-outlined" style={{ color: '#f59e0b' }} aria-hidden="true">cloud_download</span>
                          <span>{t('surfacePanel.downloadDmr5')}</span>
                        </div>
                      </div>} detailsLabel={t('navigation.details')}>
                        <Dmr5DownloadPanel
                          cave={cave}
                          lang={lang}
                          onDownload={handleDownloadDmr5}
                          isDownloading={isDmrDownloading}
                          lastDownloadedDmr={lastDownloadedDmr}
                          onSaveFiles={handleSaveDmrFiles}
                        />
</SidebarAccordion>}
      {opts.engine === 'v2' && !hosted && (
        <SidebarAccordion infoTopic="mapbox" lang={lang} heading={<div className="cad-card-header">
          <div className="cad-card-title">
            <span className="material-symbols-outlined" aria-hidden="true">public</span>
            <span>{t('navigation.mapbox')}</span>
          </div>
          <button type="button" className={`switch${opts.showMapboxTerrain ? ' on' : ''}`} role="switch" aria-label={t('navigation.mapbox')} aria-checked={opts.showMapboxTerrain} onClick={() => toggleOpt('showMapboxTerrain')} />
        </div>} detailsLabel={t('navigation.details')}>
          <div className="cad-subcard" style={{ fontSize: '9px', color: 'var(--cv-text-muted)', lineHeight: '1.4' }}>
            {t('surfacePanel.mapboxHint')}
          </div>
        </SidebarAccordion>
      )}
  </>
}
