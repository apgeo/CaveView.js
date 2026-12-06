import React from 'react'
import { isInShadowRoot } from '@shared/utils/instanceRoot'

// ─── Error Boundary ───────────────────────────────────────────────────────────
export class ErrorBoundary extends React.Component<{ children: React.ReactNode; onError?: (error: Error) => void }, { hasError: boolean; error: Error | null }> {
  constructor(props: any) { super(props); this.state = { hasError: false, error: null }; }
  static getDerivedStateFromError(error: Error) { return { hasError: true, error }; }
  componentDidCatch(error: Error) { this.props.onError?.(error); }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: '32px', background: '#0f172a', color: '#f8fafc', borderRadius: '12px', border: '1px solid #334155', margin: '32px', textAlign: 'center' }}>
          <h2 style={{ color: '#f56565' }}>Ups! Niečo sa pokazilo pri vykresľovaní.</h2>
          <p style={{ opacity: 0.8 }}>{this.state.error?.message}</p>
          {/* Mounted in a host page, a reload would reload the host's page: the content is drawn again instead. */}
          <button onClick={event => { if (__LV_LIBRARY__ || isInShadowRoot(event.currentTarget)) this.setState({ hasError: false, error: null }); else window.location.reload() }} style={{ padding: '8px 16px', background: '#3b82f6', color: 'white', border: 'none', borderRadius: '6px', cursor: 'pointer', marginTop: '16px' }}>
            Obnoviť aplikáciu
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
