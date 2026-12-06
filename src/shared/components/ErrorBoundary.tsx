import React from 'react'
import { isInShadowRoot } from '@shared/utils/instanceRoot'
import { getTranslation, type Language } from '@shared/i18n'

// ─── Error Boundary ───────────────────────────────────────────────────────────
export class ErrorBoundary extends React.Component<{ children: React.ReactNode; onError?: (error: Error) => void; lang?: Language }, { hasError: boolean; error: Error | null }> {
  constructor(props: any) { super(props); this.state = { hasError: false, error: null }; }
  static getDerivedStateFromError(error: Error) { return { hasError: true, error }; }
  componentDidCatch(error: Error) { this.props.onError?.(error); }
  render() {
    if (this.state.hasError) {
      const t = (key: string) => getTranslation(this.props.lang ?? 'sk', key);
      return (
        <div style={{ padding: '32px', background: '#0f172a', color: '#f8fafc', borderRadius: '12px', border: '1px solid #334155', margin: '32px', textAlign: 'center' }}>
          <h2 style={{ color: '#f56565' }}>{t('crash.message')}</h2>
          <p style={{ opacity: 0.8 }}>{this.state.error?.message}</p>
          {/* Mounted in a host page, a reload would reload the host's page: the content is drawn again instead. */}
          <button onClick={event => { if (__LV_LIBRARY__ || isInShadowRoot(event.currentTarget)) this.setState({ hasError: false, error: null }); else window.location.reload() }} style={{ padding: '8px 16px', background: '#3b82f6', color: 'white', border: 'none', borderRadius: '6px', cursor: 'pointer', marginTop: '16px' }}>
            {t('crash.reload')}
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
