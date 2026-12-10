import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { getTranslation } from '@shared/i18n'
import { AboutViewer } from '../AboutViewer'
import type { BuildInfo } from '@shared/version'

const info: BuildInfo = {
  release: 'v2.5.15-slx.10', version: '2.5.15', commit: 'abcdef12', commitDate: '2026-12-10',
  repository: 'github.com/apgeo/CaveView.js', branch: 'modernized/component',
  upstream: { name: 'LochViewer', repository: 'github.com/dankez/CaveView.js', branch: 'main', version: '2.5.15', commit: '96601a9f', date: '2026-10-27' },
  origin: { name: 'CaveView.js', repository: 'github.com/aardgoose/CaveView.js' },
}
const t = (key: string) => getTranslation('en', key)

describe('AboutViewer', () => {
  it('says the name, version and release, and the rest only on a press', () => {
    render(<AboutViewer t={t} info={info} />)
    expect(screen.getByTestId('lv-about-summary').textContent).toBe('LochViewer 2.5.15 · release slx.10')
    expect(screen.queryByTestId('lv-about-details')).toBeNull()
    const toggle = screen.getByRole('button', { name: 'Version details' })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(toggle)
    const details = screen.getByTestId('lv-about-details').textContent ?? ''
    expect(details).toContain('v2.5.15-slx.10')
    expect(details).toContain('2026-12-10 · commit abcdef12')
    expect(details).toContain('github.com/apgeo/CaveView.js · modernized/component')
    expect(details).toContain('github.com/dankez/CaveView.js · main')
    expect(details).toContain('commit 96601a9f of 2026-10-27')
    expect(details).toContain('github.com/aardgoose/CaveView.js')
    expect(screen.getByRole('button', { name: 'Hide details' }).getAttribute('aria-expanded')).toBe('true')
  })

  it('shows addresses as text, never as links', () => {
    render(<AboutViewer t={t} info={info} detailsOpen />)
    expect(screen.queryAllByRole('link')).toHaveLength(0)
  })

  it('says what it can of a build made outside a git checkout', () => {
    render(<AboutViewer t={t} info={{ ...info, commit: null, commitDate: null }} detailsOpen />)
    expect(screen.getByTestId('lv-about-details').textContent).toContain('Fork updated—')
  })
})
