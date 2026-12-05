import { act, cleanup, fireEvent, render, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ParsedCave } from '@shared/types'
import { ErrorBoundary } from '../ErrorBoundary'
import { ColorPicker } from '../NavigationSidebar/controls'
import { CalibrationModal } from '../CalibrationModal'

// Parts of the application that behave differently once a host page has mounted it in a shadow
// root: each is rendered both ways, as the page itself and inside a shadow root.

/** A container inside a shadow root, as a host page's mounted instance has. */
function mountedContainer() {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const shadow = host.attachShadow({ mode: 'open' })
  const root = document.createElement('div')
  shadow.appendChild(root)
  return { host, shadow, root }
}

afterEach(() => {
  cleanup()
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('the error boundary', () => {
  const failing = { current: true }
  function Drawing() {
    if (failing.current) throw new Error('drawing failed')
    return <p>drawn</p>
  }
  // React reports the error it caught, once to the console and once as the window's error event;
  // the boundary is what is under test.
  const quiet = (event: ErrorEvent) => event.preventDefault()
  beforeEach(() => {
    failing.current = true
    vi.spyOn(console, 'error').mockImplementation(() => {})
    window.addEventListener('error', quiet)
  })
  afterEach(() => window.removeEventListener('error', quiet))

  it('mounted in a host page, draws its content again rather than reloading the host page', () => {
    const reload = vi.fn()
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, reload } as Location)
    const { root } = mountedContainer()
    render(<ErrorBoundary><Drawing /></ErrorBoundary>, { container: root })
    expect(within(root).getByText('drawing failed')).toBeTruthy()
    failing.current = false
    fireEvent.click(within(root).getByRole('button'))
    expect(reload).not.toHaveBeenCalled()
    expect(within(root).getByText('drawn')).toBeTruthy()
  })

  it('as the page itself, reloads the page', () => {
    const reload = vi.fn()
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, reload } as Location)
    const { container } = render(<ErrorBoundary><Drawing /></ErrorBoundary>)
    failing.current = false
    fireEvent.click(within(container).getByRole('button'))
    expect(reload).toHaveBeenCalledTimes(1)
  })
})

describe('the colour picker', () => {
  const t = (key: string) => key

  it('mounted in a host page, stays open for a press inside it and closes for a press outside the viewer', () => {
    const { root } = mountedContainer()
    render(<ColorPicker value="#ffffff" onChange={vi.fn()} label="Colour" t={t} />, { container: root })
    const view = within(root)
    fireEvent.click(view.getAllByRole('button', { name: 'Colour' })[0])
    // A press on one of its own swatches, inside the shadow root: the document sees the host.
    fireEvent.mouseDown(view.getByRole('button', { name: '#ef4444' }), { composed: true })
    expect(view.getByRole('button', { name: '#ef4444' })).toBeTruthy()
    fireEvent.mouseDown(document.body)
    expect(view.queryByRole('button', { name: '#ef4444' })).toBeNull()
  })

  it('as the page itself, does the same', () => {
    const { container } = render(<ColorPicker value="#ffffff" onChange={vi.fn()} label="Colour" t={t} />)
    const view = within(container)
    fireEvent.click(view.getAllByRole('button', { name: 'Colour' })[0])
    fireEvent.mouseDown(view.getByRole('button', { name: '#ef4444' }))
    expect(view.getByRole('button', { name: '#ef4444' })).toBeTruthy()
    fireEvent.mouseDown(document.body)
    expect(view.queryByRole('button', { name: '#ef4444' })).toBeNull()
  })
})

describe('the calibration loupe', () => {
  const cave = { stationLabels: [] } as unknown as ParsedCave
  const svgText = 'data:image/png;base64,iVBORw0KGgo='
  const props = { svgText, cave, onCalibrate: vi.fn(), onClose: vi.fn() }
  // jsdom draws nothing; the loupe's place is what is under test.
  beforeEach(() => { vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null) })

  it('mounted in a host page, is placed against the viewer\'s box, not the browser window', () => {
    const { root } = mountedContainer()
    // The viewer's box starts 100 pixels right and 50 down in the browser window.
    vi.spyOn(root, 'getBoundingClientRect').mockReturnValue({ left: 100, top: 50, right: 900, bottom: 650, width: 800, height: 600, x: 100, y: 50, toJSON: () => ({}) })
    render(<CalibrationModal {...props} />, { container: root })
    act(() => { fireEvent.mouseMove(root.querySelector('.svg-container')!, { clientX: 300, clientY: 400 }) })
    const loupe = root.querySelector<HTMLCanvasElement>('canvas')!
    expect([loupe.style.left, loupe.style.top]).toEqual([`${300 - 100 + 20}px`, `${400 - 50 - 160}px`])
  })

  it('as the page itself, is placed against the browser window', () => {
    const { container } = render(<CalibrationModal {...props} />)
    act(() => { fireEvent.mouseMove(container.querySelector('.svg-container')!, { clientX: 300, clientY: 400 }) })
    const loupe = container.querySelector<HTMLCanvasElement>('canvas')!
    expect([loupe.style.left, loupe.style.top]).toEqual(['320px', '240px'])
  })
})
