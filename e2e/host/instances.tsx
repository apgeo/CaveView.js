// Host test page: the application mounted in shadow roots on a page written to break it, beside
// host content whose layout, styles, language, focus and scroll must not change.
//
// Address parameters:
//   instances=1|2 (2)     how many viewers
//   keyboard=focused|page where the viewers hear their keys (focused)
//   hostile=0             switches the hostile stylesheet off
//   defer=1               mounts nothing until `__host.mountAll()` is called
//   model=…               read by the viewers themselves, as by the standalone page
import { _roots } from '@react-three/fiber'
import { renderInShadowRoot, type ShadowInstance } from '../../src/shadowInstance'

const params = new URLSearchParams(window.location.search)
const count = Number(params.get('instances') ?? 2)
const keyboard = params.get('keyboard') === 'page' ? 'page' : 'focused'
if (params.get('hostile') === '0') (document.getElementById('hostile-sheet') as HTMLStyleElement).media = 'not all'
if (params.get('size') === 'narrow') document.body.classList.add('narrow')

const text = document.getElementById('host-text')!
for (let i = 1; i <= 40; i++) {
  const p = document.createElement('p')
  p.textContent = `Host paragraph ${i}. This column scrolls by itself and must keep its size.`
  text.appendChild(p)
}

const hostIds = ['viewer-a', 'viewer-b'].slice(0, count)
const instances: ShadowInstance[] = []

function mountAll() {
  for (const id of hostIds) instances.push(renderInShadowRoot(document.getElementById(id)!, { keyboard }))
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

if (params.get('defer') !== '1') mountAll()
