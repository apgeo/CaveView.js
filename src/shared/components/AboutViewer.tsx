import { useId, useState } from 'react'
import { fmt } from '@shared/i18n'
import { BUILD_INFO, releaseTag, type BuildInfo } from '@shared/version'

// What the viewer says about itself: one line with its name, version and release, and on a press
// the whole story of the build — the fork's release, when the fork was last updated and from which
// commit, the upstream release it is based on and the project that grew into. The addresses are
// shown as text, not as links: a viewer inside a host's page, a desktop application's view or a
// phone's web view leaves navigating elsewhere to the reader.

export interface AboutViewerProps {
  t: (key: string) => string
  /** Open with the details shown. */
  detailsOpen?: boolean
  info?: BuildInfo
}

export function AboutViewer({ t, detailsOpen = false, info = BUILD_INFO }: AboutViewerProps) {
  const [open, setOpen] = useState(detailsOpen)
  const detailsId = useId()
  const forkUpdated = info.commitDate
    ? `${info.commitDate} · ${fmt(t('about.commit'), info.commit)}`
    : info.commit ? fmt(t('about.commit'), info.commit) : '—'
  return (
    <div className="lv-about">
      <p className="lv-about-summary" data-testid="lv-about-summary">
        {fmt(t('about.summary'), info.upstream.name, info.version, releaseTag(info.release))}
      </p>
      <button type="button" className="lv-about-toggle" aria-expanded={open} aria-controls={detailsId}
        onClick={() => setOpen(!open)}>
        {t(open ? 'about.hideDetails' : 'about.details')}
      </button>
      {open && (
        <dl className="lv-about-details" id={detailsId} data-testid="lv-about-details">
          <dt>{t('about.release')}</dt>
          <dd>{info.release}</dd>
          <dt>{t('about.forkUpdated')}</dt>
          <dd>{forkUpdated}</dd>
          <dt>{t('about.fork')}</dt>
          <dd>{info.repository} · {info.branch}</dd>
          <dt>{t('about.basedOn')}</dt>
          <dd>
            {info.upstream.name} {info.upstream.version} · {info.upstream.repository} · {info.upstream.branch}
            <br />
            {fmt(t('about.basedOnCommit'), info.upstream.commit, info.upstream.date)}
          </dd>
          <dt>{t('about.origin')}</dt>
          <dd>{info.origin.name} · {info.origin.repository}</dd>
        </dl>
      )}
    </div>
  )
}

/** The same, in a window of its own over the full interface. */
export function AboutDialog({ t, onClose }: { t: (key: string) => string; onClose: () => void }) {
  const titleId = useId()
  return (
    <div className="share-overlay lv-about-overlay" onClick={onClose}
      onKeyDown={event => { if (event.key === 'Escape') onClose() }}>
      <div className="lv-about-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}
        data-testid="lv-about-dialog" onClick={event => event.stopPropagation()}>
        <div className="lv-about-head">
          <h2 id={titleId}>{t('about.title')}</h2>
          <button type="button" className="lv-about-close" aria-label={t('about.close')} title={t('about.close')}
            onClick={onClose} autoFocus>✕</button>
        </div>
        <AboutViewer t={t} />
      </div>
    </div>
  )
}
