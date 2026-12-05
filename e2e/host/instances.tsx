// Host test page: the application mounted in shadow roots on a page written to break it, beside
// host content whose layout, styles, language, focus and scroll must not change.
//
// Settings, read by this page (never by the viewers, which read nothing from the page's address),
// from its address or, for a check that needs the address bare, from `window.__hostOptions` set
// before the page loads:
//   instances=1|2 (2)     how many viewers
//   keyboard=focused|page where the viewers hear their keys (focused)
//   hostile=0             switches the hostile stylesheet off
//   defer=1               mounts nothing until `__host.mountAll()` is called
//   size=narrow           viewers 420 pixels wide
//   load=…                the address of the model this page hands to every viewer
import { _roots } from '@react-three/fiber'
import { renderInShadowRoot, type ShadowInstance } from '../../src/shadowInstance'

const params = new URLSearchParams(window.location.search)
const preset = (window as unknown as { __hostOptions?: Record<string, string> }).__hostOptions
const setting = (name: string) => preset?.[name] ?? params.get(name)
const count = Number(setting('instances') ?? 2)
const keyboard = setting('keyboard') === 'page' ? 'page' : 'focused'
const load = setting('load')
if (setting('hostile') === '0') (document.getElementById('hostile-sheet') as HTMLStyleElement).media = 'not all'
if (setting('size') === 'narrow') document.body.classList.add('narrow')

const text = document.getElementById('host-text')!
for (let i = 1; i <= 40; i++) {
  const p = document.createElement('p')
  p.textContent = `Host paragraph ${i}. This column scrolls by itself and must keep its size.`
  text.appendChild(p)
}

// Found once, so that a check may move them (into another element's shadow root) before mounting.
const hostElements = ['viewer-a', 'viewer-b'].slice(0, count).map(id => document.getElementById(id)!)
const instances: ShadowInstance[] = []

function mountAll() {
  for (const element of hostElements) instances.push(renderInShadowRoot(element, { keyboard, model: load ? { url: load } : undefined }))
  // Told without changing the host's text, whose size the host-page check compares.
  document.body.dataset.viewers = 'mounted'
}

function unmountAll() {
  while (instances.length) instances.pop()!.unmount()
  document.body.dataset.viewers = 'unmounted'
}

/** The camera of one viewer, read from react-three-fiber's own store. */
function camera(index: number) {
  const canvas = instances[index]?.shadow.querySelector('#main-cave-canvas canvas, #nextgen-cave-canvas canvas')
  const state = canvas ? _roots.get(canvas as HTMLCanvasElement)?.store.getState() : null
  if (!state?.controls) return null
  const controls = state.controls as unknown as { target: { toArray(): number[] } }
  return {
    type: state.camera.type,
    position: state.camera.position.toArray(),
    target: controls.target.toArray(),
    zoom: state.camera.zoom,
  }
}

const host = { mountAll, unmountAll, instances, camera, mounted: () => instances.length }
;(window as unknown as { __host: typeof host }).__host = host

if (setting('defer') !== '1') mountAll()
