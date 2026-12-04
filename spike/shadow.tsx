// Host test page: the application rendered inside shadow roots on a page that is
// written to break it, next to host content whose layout must not move.
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { _roots } from '@react-three/fiber'
import App from '../src/App'
import toolbarCss from '../src/shared/components/ViewerToolbar.css?inline'
import measurementCss from '../src/shared/components/MeasurementPanel.css?inline'
import navigationCss from '../src/shared/components/NavigationSidebar/NavigationSidebar.css?inline'

const params = new URLSearchParams(window.location.search)
const mode = params.get('mode') || 'shadow'
const instanceCount = Number(params.get('instances') ?? 2)
const fonts = params.get('fonts') || 'doc'
const adopt = params.get('css') !== 'none'

if (params.get('hostile') === '0') (document.getElementById('hostile-sheet') as HTMLStyleElement).media = 'not all'
if (params.get('size') === 'narrow') document.body.classList.add('narrow')

// @font-face only registers from a document-level sheet; a rule inside a shadow tree is ignored.
if (fonts === 'doc') {
  for (const href of [
    'https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600;700&display=swap',
    'https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200',
  ]) {
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = href
    document.head.appendChild(link)
  }
}

const text = document.getElementById('host-text')!
for (let i = 1; i <= 40; i++) {
  const p = document.createElement('p')
  p.textContent = `Host paragraph ${i}. This column scrolls by itself and must keep its size.`
  text.appendChild(p)
}

// The element the application renders into. `all: initial` cuts what the host page's text
// styles would otherwise hand down through the host element; `contain: layout` makes it the
// containing block of the application's fixed overlays; `container-type: size` lets the
// application size itself against this box instead of the browser window. `overflow: clip`
// rather than `hidden`: a hidden box can still be scrolled by a focus or a scroll-into-view,
// and the fixed overlays would move with it.
const rootCss = `
  :host { display: block; }
  .lv-root {
    all: initial;
    display: block; position: relative; width: 100%; height: 100%;
    contain: layout; container-type: size; container-name: lv; overflow: clip;
    font-family: var(--cv-font-sans, system-ui, sans-serif);
    background: var(--cv-bg, #0b0f17); color: var(--cv-text, #dfe2ee);
  }
  .lv-root:focus { outline: none; }
`

const ids = ['host-header', 'host-title', 'host-status', 'host-text', 'host-para-a', 'viewer-a', 'host-para-b',
  'viewer-b', 'host-footer', 'probe-app', 'probe-welcome', 'probe-sidebar', 'host-input', 'host-file',
  'host-range', 'host-button', 'host-icon', 'host-para-c']
const styled = ['probe-app', 'probe-welcome', 'probe-sidebar', 'host-input', 'host-file', 'host-range',
  'host-button', 'host-title', 'host-para-c', 'host-text']

function fullStyle(el: Element) {
  const cs = getComputedStyle(el)
  const out: Record<string, string> = {}
  for (let i = 0; i < cs.length; i++) out[cs[i]] = cs.getPropertyValue(cs[i])
  return out
}

function snapshot() {
  const rects: Record<string, number[]> = {}
  for (const id of ids) {
    const r = document.getElementById(id)!.getBoundingClientRect()
    rects[id] = [r.left + window.scrollX, r.top + window.scrollY, r.width, r.height].map(v => Math.round(v * 100) / 100)
  }
  const styles: Record<string, Record<string, string>> = { html: fullStyle(document.documentElement), body: fullStyle(document.body) }
  for (const id of styled) styles[id] = fullStyle(document.getElementById(id)!)
  return {
    rects, styles,
    lang: document.documentElement.lang,
    scroll: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
    headStyles: document.head.querySelectorAll('style').length,
    viteStyles: Array.from(document.head.querySelectorAll('style[data-vite-dev-id]')).map(s => (s.getAttribute('data-vite-dev-id') || '').split('/').pop()),
    bodyChildren: document.body.children.length,
    rootVar: getComputedStyle(document.documentElement).getPropertyValue('--cv-surface'),
    inertCount: document.querySelectorAll('[inert]').length,
  }
}

type Instance = { host: HTMLElement; shadow: ShadowRoot | null; root: HTMLElement }
const instances: Instance[] = []

function mount(host: HTMLElement): Instance {
  let shadow: ShadowRoot | null = null
  let root: HTMLElement
  if (mode === 'light') {
    root = document.createElement('div')
    root.style.cssText = 'width:100%;height:100%'
    host.appendChild(root)
  } else {
    shadow = host.attachShadow({ mode: 'open' })
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(rootCss + (adopt ? toolbarCss + measurementCss + navigationCss : ''))
    shadow.adoptedStyleSheets = [sheet]
    root = document.createElement('div')
    root.className = 'lv-root'
    // Keyboard shortcuts belong to the instance that has the focus. The root takes the focus
    // itself when a press lands on something that cannot (the 3D canvas, a panel's background),
    // so a click anywhere in the viewer is enough to make its keys work.
    root.tabIndex = -1
    const scope = shadow
    const keepFocusInside = () => { if (!scope.activeElement) root.focus({ preventScroll: true }) }
    root.addEventListener('pointerdown', event => {
      const origin = event.composedPath()[0]
      const control = origin instanceof Element && origin.closest('input, textarea, select, button, a[href], [contenteditable="true"]')
      if (!control) root.focus({ preventScroll: true })
    }, true)
    root.addEventListener('pointerup', keepFocusInside, true)
    shadow.appendChild(root)
  }
  createRoot(root).render(<StrictMode><App /></StrictMode>)
  return { host, shadow, root }
}

const before = snapshot()
const spike = { before, snapshot, instances, r3f: _roots, mounted: false }
;(window as unknown as { __spike: typeof spike }).__spike = spike

const hosts = ['viewer-a', 'viewer-b'].slice(0, instanceCount).map(id => document.getElementById(id)!)
if (params.get('defer') === '1') {
  // Lets a script read the page first and mount by hand.
  ;(window as unknown as { __mountAll: () => void }).__mountAll = () => {
    for (const host of hosts) instances.push(mount(host))
    spike.mounted = true
    document.getElementById('host-status')!.textContent = 'mounted'
  }
} else {
  for (const host of hosts) instances.push(mount(host))
  spike.mounted = true
  document.getElementById('host-status')!.textContent = 'mounted'
}
