import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
// A font face declared inside a shadow root is ignored: the faces go into the document.
import './shared/fonts/fonts.css'
import { applicationStyles } from './applicationStyles'
import { markMountedByHost } from '@shared/utils/hosted'
import { registerInstance, unregisterInstance, type HandedModel, type KeyboardScope } from '@shared/utils/instanceRoot'

// Renders the whole application into a shadow root on an element of a host page. The shadow root
// keeps the application's rules (its global ones included) off the host page and the host page's
// rules off the application; several instances on one page each get their own.

// The element the application renders into, styled from inside the shadow root:
// - `all: initial` stops what the host page's text styles would hand down through the host element;
// - `contain: layout` makes it the containing block of the application's fixed overlays, which
//   would otherwise cover the whole browser window;
// - `container: lv / size` lets the application size itself, and switch to its phone layout,
//   against this box instead of the browser window;
// - `clip-path: inset(0)` keeps everything, the fixed overlays included, inside the box. It is not
//   `overflow: hidden`, which leaves a box that a focus or a scroll into view can still scroll (the
//   overlays would move with it), nor `overflow: clip`: under either, WebKit tests presses inside
//   the fixed overlays against a clip in the wrong place when the box sits far down a long page
//   (seen with a viewer about a window's height down), and a window's buttons stop answering.
// It stands in for the document's body, whose rules match nothing inside a shadow root.
const rootStyles = `
  :host { display: block; }
  .lv-root {
    all: initial;
    display: block; position: relative; width: 100%; height: 100%;
    contain: layout; container: lv / size; clip-path: inset(0);
    font-family: var(--cv-font-sans); background: var(--cv-bg); color: var(--cv-text);
  }
  .lv-root:focus { outline: none; }
`

let sheet: CSSStyleSheet | null = null
function styleSheet() {
  if (!sheet) {
    sheet = new CSSStyleSheet()
    sheet.replaceSync(rootStyles + applicationStyles)
  }
  return sheet
}

export interface ShadowInstanceOptions {
  /** Where keyboard shortcuts are heard; by default only while the focus is in this instance. */
  keyboard?: KeyboardScope
  /**
   * The model the instance opens. A mounted instance reads nothing from the page's address, which
   * is the host page's: without this it opens on its welcome screen.
   */
  model?: HandedModel
}

export interface ShadowInstance {
  shadow: ShadowRoot
  /** The element the application renders into. */
  root: HTMLElement
  unmount(): void
}

export function renderInShadowRoot(host: HTMLElement, options: ShadowInstanceOptions = {}): ShadowInstance {
  const keyboard = options.keyboard ?? 'focused'
  markMountedByHost()
  const shadow = host.shadowRoot ?? host.attachShadow({ mode: 'open' })
  shadow.adoptedStyleSheets = [styleSheet()]
  registerInstance(shadow, { keyboard })

  const root = document.createElement('div')
  root.className = 'lv-root'
  shadow.appendChild(root)

  const cleanups: (() => void)[] = []
  if (keyboard === 'focused') {
    // The shortcuts belong to the instance that holds the focus. A press on something that cannot
    // take the focus itself (the 3D view, a panel's background) gives it to the instance's root,
    // so a click anywhere in the viewer is enough to make its keys work.
    root.tabIndex = -1
    const focusRoot = (event: PointerEvent) => {
      const origin = event.composedPath()[0]
      const control = origin instanceof Element && origin.closest('input, textarea, select, button, a[href], [tabindex], [contenteditable="true"]')
      if (!control || control === root) root.focus({ preventScroll: true })
    }
    root.addEventListener('pointerdown', focusRoot, true)
    cleanups.push(() => root.removeEventListener('pointerdown', focusRoot, true))
  }

  const reactRoot = createRoot(root)
  reactRoot.render(<StrictMode><App mounted={{ model: options.model }} /></StrictMode>)

  return {
    shadow,
    root,
    unmount() {
      reactRoot.unmount()
      for (const cleanup of cleanups) cleanup()
      root.remove()
      shadow.adoptedStyleSheets = []
      unregisterInstance(shadow)
    },
  }
}
