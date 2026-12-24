import React, { useState, useMemo, useEffect, useRef, useId } from 'react'
import packageJson from '../../../package.json'
import { fmt, getTranslation, type Language } from '@shared/i18n'
import { isHosted } from '@shared/utils/hosted'

export interface HelpModalProps {
  isOpen: boolean
  onClose: () => void
  initialLang?: Language
}

/** The guide is written in these languages; any other interface language opens it in English. */
const HELP_LANGUAGES = [['sk', '🇸🇰 SK'], ['en', '🇬🇧 EN'], ['ro', '🇷🇴 RO']] as const
type HelpLanguage = typeof HELP_LANGUAGES[number][0]

type TabKey = 'basics' | 'nav' | 'splays' | 'measuring' | 'clipping' | 'lidar' | 'terrain' | 'share'

export const HelpModal: React.FC<HelpModalProps> = ({
  isOpen,
  onClose,
  initialLang = 'sk'
}) => {
  const [lang, setLang] = useState<HelpLanguage>(initialLang === 'sk' || initialLang === 'ro' ? initialLang : 'en')
  const [activeTab, setActiveTab] = useState<TabKey>('basics')
  const [searchQuery, setSearchQuery] = useState('')
  const dialogRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const titleId = useId()

  // The guide is drawn where the viewer is — inside a host's shadow root when a page mounts the
  // viewer, sized to the viewer — so it is neither moved to the page's body nor raised to the
  // browser's top layer by showModal(), either of which would put it outside the viewer's styles and
  // over the host's page. It is a dialog by its role, and does what one does: the close button takes
  // the focus on opening, Tab stays inside it, Escape closes it and the focus goes back to its opener.
  useEffect(() => {
    if (!isOpen) return
    const root = dialogRef.current?.getRootNode() as Document | ShadowRoot | undefined
    const active = root?.activeElement ?? document.activeElement
    const opener = active instanceof HTMLElement ? active : null
    closeRef.current?.focus()
    return () => {
      if (opener?.isConnected) opener.focus()
    }
  }, [isOpen])

  if (!isOpen) return null

  const t = (key: string) => getTranslation(lang, key)
  // The layers a hosted viewer starts with are its host's choice, whatever the file.
  const hosted = __LV_LIBRARY__ || isHosted()

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      data-lv-modal=""
      aria-labelledby={titleId}
      lang={lang}
      className="share-overlay"
      style={{ zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
      onKeyDown={e => {
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          onClose()
          return
        }
        if (e.key !== 'Tab') return
        const controls = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [tabindex="0"]'))
          .filter(node => !node.hasAttribute('disabled') && node.getClientRects().length > 0)
        const first = controls[0]
        const last = controls[controls.length - 1]
        const active = (e.currentTarget.getRootNode() as Document | ShadowRoot).activeElement
        if (e.shiftKey && active === first) {
          e.preventDefault()
          last?.focus()
        } else if (!e.shiftKey && active === last) {
          e.preventDefault()
          first?.focus()
        }
      }}
      onClick={onClose}
    >
      <div 
        className="plan-map-dialog"
        style={{ 
          maxWidth: '850px', 
          width: '94cqw', 
          maxHeight: '90cqh', 
          display: 'flex', 
          flexDirection: 'column',
          padding: '0',
          overflow: 'hidden',
          background: '#0f172a',
          border: '1px solid rgba(59, 130, 246, 0.3)',
          borderRadius: '16px',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.7), 0 0 20px rgba(59, 130, 246, 0.15)'
        }}
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{
          padding: '16px 20px',
          flexShrink: 0,
          background: 'rgba(15, 23, 42, 0.95)',
          borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span style={{ fontSize: '20px' }}>📖</span>
            <div>
              <h2 id={titleId} style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: '#f8fafc', letterSpacing: '0.02em' }}>
                {t('help.title')}
              </h2>
              <span style={{ fontSize: '11px', color: '#94a3b8' }}>
                {fmt(t('help.subtitle'), packageJson.version)}
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            {/* Language Switcher */}
            <div style={{ display: 'flex', background: 'rgba(30, 41, 59, 0.7)', padding: '2px', borderRadius: '6px', border: '1px solid rgba(255,255,255,0.1)' }}>
              {HELP_LANGUAGES.map(([code, label]) => (
                <button
                  key={code}
                  onClick={() => setLang(code)}
                  style={{
                    padding: '4px 8px',
                    fontSize: '11px',
                    fontWeight: 700,
                    borderRadius: '4px',
                    border: 'none',
                    cursor: 'pointer',
                    background: lang === code ? '#3b82f6' : 'transparent',
                    color: lang === code ? '#fff' : '#94a3b8'
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Close Button */}
            <button
              ref={closeRef}
              type="button"
              aria-label={t('help.closeGuide')}
              onClick={onClose}
              style={{
                background: 'rgba(239, 68, 68, 0.15)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                color: '#f87171',
                borderRadius: '8px',
                width: '30px',
                height: '30px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                fontSize: '14px',
                fontWeight: 'bold',
                transition: 'all 0.15s'
              }}
            >
              ✕
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div style={{
          display: 'flex',
          flexWrap: 'wrap',
          flexShrink: 0,
          overflowX: 'auto',
          background: 'rgba(30, 41, 59, 0.4)',
          borderBottom: '1px solid rgba(255, 255, 255, 0.06)',
          padding: '4px 12px',
          gap: '4px'
        }}>
          {[
            { id: 'basics', icon: '📁', label: t('help.tabBasics') },
            { id: 'nav', icon: '🧭', label: t('help.tabNav') },
            { id: 'splays', icon: '🕳️', label: t('help.tabSplays') },
            { id: 'measuring', icon: '📐', label: t('help.tabMeasuring') },
            { id: 'clipping', icon: '✂️', label: t('help.tabClipping') },
            { id: 'lidar', icon: '☁️', label: 'LiDAR NextGen' },
            { id: 'terrain', icon: '🏔️', label: t('help.tabTerrain') },
            { id: 'share', icon: '🔗', label: t('help.tabShare') },
          ].map(tab => {
            const active = activeTab === tab.id
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as TabKey)}
                style={{
                  padding: '8px 12px',
                  borderRadius: '6px',
                  border: 'none',
                  background: active ? '#3b82f6' : 'transparent',
                  color: active ? '#fff' : '#94a3b8',
                  fontSize: '11px',
                  fontWeight: active ? 700 : 500,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                  transition: 'all 0.15s'
                }}
              >
                <span>{tab.icon}</span>
                <span>{tab.label}</span>
              </button>
            )
          })}
        </div>

        {/* Content Body */}
        <div style={{
          padding: '24px',
          overflowY: 'auto',
          flex: 1,
          minHeight: 0,
          color: '#e2e8f0',
          fontSize: '13px',
          lineHeight: '1.6'
        }}>
          {activeTab === 'basics' && (
            <div>
              <h3 style={{ color: '#60a5fa', marginTop: 0 }}>📁 {t('help.formatsTitle')}</h3>
              <p>{t('help.keyboardAccess')}</p>
              <p>
                {t('help.formatsIntro')}
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px', marginTop: '14px' }}>
                {[
                  { ext: '.lox', name: 'Therion / Loch', desc: t('help.fmtLox') },
                  { ext: '.3d', name: 'Survex', desc: t('help.fmt3d') },
                  { ext: '.plt', name: 'Compass', desc: t('help.fmtPlt') },
                  { ext: '.ply', name: 'LiDAR Point Cloud', desc: t('help.fmtPly') },
                  { ext: '.stl', name: '3D Mesh', desc: t('help.fmtStl') },
                  { ext: '.tif/.tfw', name: 'GeoTIFF / DMR5', desc: t('help.fmtTif') },
                ].map(f => (
                  <div key={f.ext} style={{ background: 'rgba(30, 41, 59, 0.6)', padding: '10px 14px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.06)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                      <span style={{ background: '#1d4ed8', color: '#fff', fontSize: '10px', fontWeight: 800, padding: '2px 6px', borderRadius: '4px' }}>{f.ext}</span>
                      <strong style={{ fontSize: '12px', color: '#f8fafc' }}>{f.name}</strong>
                    </div>
                    <div style={{ fontSize: '11px', color: '#94a3b8' }}>{f.desc}</div>
                  </div>
                ))}
              </div>

              <h4 style={{ color: '#38bdf8', marginTop: '20px' }}>🧭 {t('help.sidebarTitle')}</h4>
              <p>
                {t('help.sidebarIntro')}
              </p>
              <p>{t('help.sidebarCategories')}</p>
              <p>{t('help.infoButton')}</p>
              <p>{t('help.languageBar')}</p>
              <p>{t('help.collapse')}</p>
              <p>{t('help.toolbar')}</p>
              <p>{t('help.labels')}</p>
              <ul style={{ paddingLeft: '20px', color: '#cbd5e1', fontSize: '12px' }}>
                <li><strong>{t('help.kPng')}</strong> — {t('help.kPngDesc')}</li>
                <li><strong>{t('help.kProjection')}</strong> — {t('help.kProjectionDesc')}</li>
                <li><strong>{t('help.kFit')}</strong> — {t('help.kFitDesc')}</li>
                <li><strong>{t('help.kCenterline')}</strong> — {t('help.kCenterlineDesc')}</li>
                <li><strong>⚡ {t('help.kSplays')}</strong> — {t('help.kSplaysDesc')}</li>
                <li><strong>{t('help.kWalls')}</strong> — {t('help.kWallsDesc')}</li>
                <li><strong>{t('help.kTerrain')}</strong> — {t('help.kTerrainDesc')}</li>
                <li><strong>{t('help.kZclip')}</strong> — {t('help.kZclipDesc')}</li>
                <li><strong>{t('help.kMeasure')}</strong> — {t('help.kMeasureDesc')}</li>
              </ul>
            </div>
          )}

          {activeTab === 'nav' && (
            <div>
              <h3 style={{ color: '#60a5fa', marginTop: 0 }}>🧭 {t('help.navTitle')}</h3>
              <p>
                {t('help.navIntro')}
              </p>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginTop: '14px' }}>
                <div style={{ background: 'rgba(30, 41, 59, 0.5)', padding: '12px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.06)' }}>
                  <h4 style={{ margin: '0 0 8px 0', color: '#38bdf8' }}>🖱️ {t('help.mouse')}</h4>
                  <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '12px', color: '#cbd5e1' }}>
                    <li><strong>{t('help.leftClick')}</strong>: {t('help.orbit')}</li>
                    <li><strong>{t('help.rightClick')}</strong>: {t('help.pan')}</li>
                    <li><strong>{t('help.wheel')}</strong>: {t('help.zoom')}</li>
                    <li><strong>{t('help.doubleClick')}</strong>: {t('help.flyTo')}</li>
                    <li><strong>{t('help.compassClick')}</strong>: {t('help.snapNorth')}</li>
                  </ul>
                </div>

                <div style={{ background: 'rgba(30, 41, 59, 0.5)', padding: '12px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.06)' }}>
                  <h4 style={{ margin: '0 0 8px 0', color: '#38bdf8' }}>⌨️ {t('help.keyboard')}</h4>
                  <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '12px', color: '#cbd5e1' }}>
                    <li><kbd style={{ background: '#1e293b', padding: '1px 5px', borderRadius: '3px', border: '1px solid #475569' }}>1</kbd> — {t('help.keyPlan')}</li>
                    <li><kbd style={{ background: '#1e293b', padding: '1px 5px', borderRadius: '3px', border: '1px solid #475569' }}>2</kbd> — {t('help.keyProfile')}</li>
                    <li><kbd style={{ background: '#1e293b', padding: '1px 5px', borderRadius: '3px', border: '1px solid #475569' }}>3</kbd> — {t('help.keySection')}</li>
                    <li><kbd style={{ background: '#1e293b', padding: '1px 5px', borderRadius: '3px', border: '1px solid #475569' }}>4</kbd> — {t('help.keyIso')}</li>
                    <li>{t('help.toolbarViews')}</li>
                    <li>{t('help.scissors')}</li>
                    <li><kbd style={{ background: '#1e293b', padding: '1px 5px', borderRadius: '3px', border: '1px solid #475569' }}>O</kbd> — {t('help.keyOrtho')}</li>
                    <li><kbd style={{ background: '#1e293b', padding: '1px 5px', borderRadius: '3px', border: '1px solid #475569' }}>Ctrl+Z</kbd> — {t('help.keyUndo')}</li>
                    <li>{t('help.switches')}</li>
                  </ul>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'splays' && (
            <div>
              <h3 style={{ color: '#60a5fa', marginTop: 0 }}>🕳️ {t('help.splaysTitle')}</h3>
              <p>
                {t('help.splaysIntro')}
              </p>
              <div style={{ background: 'rgba(59, 130, 246, 0.1)', padding: '12px 16px', borderRadius: '8px', borderLeft: '4px solid #3b82f6', marginTop: '12px' }}>
                <strong style={{ color: '#93c5fd' }}>{t('help.highlights')}</strong>
                <ul style={{ margin: '6px 0 0 0', paddingLeft: '18px', fontSize: '12px' }}>
                  <li><strong>{t('help.hCard')}</strong>: {t('help.hCardDesc')}</li>
                  <li><strong>{t('help.hSharp')}</strong>: {t('help.hSharpDesc')}</li>
                  <li><strong>{t('help.hMesh')}</strong>: {t('help.hMeshDesc')}</li>
                  <li><strong>{t('help.hBisector')}</strong>: {t('help.hBisectorDesc')}</li>
                  <li><strong>{t('help.hSplat')}</strong>: {t('help.hSplatDesc')}</li>
                  <li><strong>{t('help.hRedEdge')}</strong>: {t('help.hRedEdgeDesc')}</li>
                  <li><strong>{t('help.hCache')}</strong>: {t('help.hCacheDesc')}</li>
                  <li><strong>{t('help.hHeight')}</strong>: {t('help.hHeightDesc')}</li>
                </ul>
              </div>
            </div>
          )}

          {activeTab === 'measuring' && (
            <div>
              <h3 style={{ color: '#60a5fa', marginTop: 0 }}>📐 {t('help.measureTitle')}</h3>
              <p>
                {t('help.measureIntro')}
              </p>
              <p>{t('help.measureSnap')}</p>
              <p>{t('help.measureArea')}</p>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', marginTop: '12px' }}>
                <div style={{ background: 'rgba(30, 41, 59, 0.5)', padding: '12px', borderRadius: '8px' }}>
                  <h4 style={{ margin: '0 0 6px 0', color: '#a5b4fc' }}>📏 {t('help.distTitle')}</h4>
                  <p style={{ fontSize: '11px', color: '#94a3b8', margin: 0 }}>
                    {t('help.distDesc')}
                  </p>
                </div>
                <div style={{ background: 'rgba(30, 41, 59, 0.5)', padding: '12px', borderRadius: '8px' }}>
                  <h4 style={{ margin: '0 0 6px 0', color: '#c084fc' }}>⛏️ {t('help.tectTitle')}</h4>
                  <p style={{ fontSize: '11px', color: '#94a3b8', margin: 0 }}>
                    {t('help.tectDesc')}
                  </p>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'clipping' && (
            <div>
              <h3 style={{ color: '#60a5fa', marginTop: 0 }}>✂️ {t('help.clipTitle')}</h3>
              <p>
                {t('help.clipDesc')}
              </p>
            </div>
          )}

          {activeTab === 'lidar' && (
            <div>
              <h3 style={{ color: '#60a5fa', marginTop: 0 }}>☁️ {t('helpExtra.lidarTitle')}</h3>
              <p>
                {t('help.lidarDesc')}
              </p>
              <ul style={{ paddingLeft: '18px', fontSize: '12px', color: '#cbd5e1' }}>
                <li><strong>{t('help.lPly')}</strong>: {t('help.lPlyDesc')}</li>
                <li><strong>{t('help.lBrush')}</strong>: {t('help.lBrushDesc')}</li>
                <li><strong>{t('help.lPlan')}</strong>: {t('help.lPlanDesc')}</li>
                <li><strong>{t('help.lCancel')}</strong>: {t('help.lCancelDesc')}</li>
              </ul>
            </div>
          )}

          {activeTab === 'terrain' && (
            <div>
              <h3 style={{ color: '#60a5fa', marginTop: 0 }}>🏔️ {t('help.terrainTitle')}</h3>
              <p>
                {t('help.terrainIntro')}
              </p>
              <ul style={{ paddingLeft: '18px', fontSize: '12px', color: '#cbd5e1' }}>
                <li>{t('help.tExportHint')}</li>
                <li><strong>{t('help.tDmr5')}</strong>: {t('help.tDmr5Desc')}</li>
                <li><strong>{t('help.tBackground')}</strong>: {t('help.tBackgroundDesc')}</li>
                {!hosted && <li><strong>{t('help.tFastLox')}</strong>: {t('help.tFastLoxDesc')}</li>}
                <li><strong>{t('help.tContoursOff')}</strong>: {t('help.tContoursOffDesc')}</li>
                <li><strong>{t('help.tTexture')}</strong>: {t('help.tTextureDesc')}</li>
                <li><strong>{t('help.tShading')}</strong>: {t('help.tShadingDesc')}</li>
                <li><strong>{t('help.tExport')}</strong>: {t('help.tExportDesc')}</li>
                <li><strong>{t('help.tBpv')}</strong>: {t('help.tBpvDesc')}</li>
                <li><strong>{t('help.tCrs')}</strong>: {t('help.tCrsDesc')}</li>
                <li><strong>{t('help.tContours')}</strong>: {t('help.tContoursDesc')}</li>
                <li><strong>{t('help.tOpacity')}</strong>: {t('help.tOpacityDesc')}</li>
                <li><strong>{t('help.tLabels')}</strong>: {t('help.tLabelsDesc')}</li>
                <li>{t('help.tExportButtons')}</li>
                <li><strong>{t('help.tTransparency')}</strong>: {t('help.tTransparencyDesc')}</li>
                <li><strong>{t('help.tInstant')}</strong>: {t('help.tInstantDesc')}</li>
              </ul>
            </div>
          )}

          {activeTab === 'share' && (
            <div>
              <h3 style={{ color: '#60a5fa', marginTop: 0 }}>🔗 {t('help.shareTitle')}</h3>
              <p>
                {t('help.shareDesc')}
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div style={{
          padding: '12px 20px',
          flexShrink: 0,
          background: 'rgba(15, 23, 42, 0.95)',
          borderTop: '1px solid rgba(255, 255, 255, 0.08)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontSize: '11px',
          color: '#94a3b8'
        }}>
          <div>
            {/* The library build names the application without linking to it: inside another
                application's web view a link that opens a new window can take the view itself away. */}
            LochViewer • {t('helpExtra.society')} • {__LV_LIBRARY__
              ? <span style={{ color: '#38bdf8' }}>loch.sss.sk</span>
              : <a href="https://loch.sss.sk" target="_blank" rel="noreferrer" style={{ color: '#38bdf8', textDecoration: 'none' }}>loch.sss.sk</a>}
          </div>
          <button
            onClick={onClose}
            className="share-copy-btn"
            style={{ flex: 0, padding: '6px 16px', background: '#3b82f6', color: '#fff', borderRadius: '6px', border: 'none', cursor: 'pointer', fontWeight: 700 }}
          >
            {t('help.close')}
          </button>
        </div>
      </div>
    </div>
  )
}
