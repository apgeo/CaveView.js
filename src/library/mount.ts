import packageJson from '../../package.json'
import { renderInShadowRoot } from '../shadowInstance'
import { HostLink } from '@shared/host/hostLink'
import { drawingSurfaces } from '@shared/utils/instanceRoot'
import { ControllerError, type Controller, type MountOptions } from './api'
import { createController, readChrome, readLanguage } from './controller'

// Elements that hold a viewer at this moment: one element takes one viewer at a time.
const occupied = new WeakSet<HTMLElement>()

const GIT_COMMIT = typeof __GIT_COMMIT__ !== 'undefined' ? __GIT_COMMIT__ : ''

/**
 * Whether the browser gives out the kind of drawing context the viewer draws with. The context
 * that answers the question is handed back at once.
 */
function canDraw(): boolean {
  try {
    const context = document.createElement('canvas').getContext('webgl2')
    if (!context) return false
    context.getExtension('WEBGL_lose_context')?.loseContext()
    return true
  } catch {
    return false
  }
}

/** The folder a host named for the viewer's files, as an absolute address ending in a slash. */
function readAssetBase(value: unknown): string | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'string' || value === '') throw new ControllerError('invalid_argument', 'assetBase is the address of a folder')
  let address: URL
  try {
    address = new URL(value.endsWith('/') ? value : `${value}/`, document.baseURI)
  } catch {
    throw new ControllerError('invalid_argument', 'assetBase is not an address')
  }
  // A worker can only be started from the page's own origin.
  if (address.origin !== window.location.origin) throw new ControllerError('invalid_argument', 'assetBase must be on the page\'s own origin')
  return address.href
}

/**
 * Mounts a viewer in an element of the host page and answers the controller the page drives it
 * with. The viewer fills the element, which the page gives a size; it lives in a shadow root on
 * the element, so the page's styles and the viewer's do not meet.
 */
export function mount(el: HTMLElement, options: MountOptions = {}): Controller {
  if (!el || el.nodeType !== 1 || typeof el.attachShadow !== 'function') throw new ControllerError('invalid_argument', 'mount takes an element of the page')
  if (occupied.has(el)) throw new ControllerError('invalid_argument', 'the element already holds a viewer')
  if (options === null || typeof options !== 'object') throw new ControllerError('invalid_argument', 'the options are an object')
  for (const flag of ['preserveDrawingBuffer', 'fileControls'] as const) {
    if (options[flag] !== undefined && typeof options[flag] !== 'boolean') throw new ControllerError('invalid_argument', `${flag} is true or false`)
  }
  const link = new HostLink({
    chrome: readChrome(options.chrome ?? 'none'),
    language: options.language === undefined ? 'en' : readLanguage(options.language),
    fileControls: options.fileControls ?? false,
    preserveDrawingBuffer: options.preserveDrawingBuffer ?? false,
  })
  const assetBase = readAssetBase(options.assetBase)
  const drawing = canDraw()

  let teardown = () => {}
  const controller = createController({
    link,
    element: el,
    drawing,
    version: GIT_COMMIT ? `${packageJson.version}+${GIT_COMMIT}` : packageJson.version,
    teardown: () => { occupied.delete(el); teardown() },
  })
  if (drawing) {
    let instance
    try {
      instance = renderInShadowRoot(el, { keyboard: 'focused', link, assetBase })
    } catch (error) {
      // An element that cannot take a shadow root, or has one that is closed to the page.
      throw new ControllerError('invalid_argument', error instanceof Error ? error.message : String(error))
    }
    teardown = () => {
      // The drawing contexts are given back now, not when the scene's own clean-up gets to it.
      const surfaces = drawingSurfaces(instance.shadow)
      instance.unmount()
      for (const surface of surfaces) surface.release()
    }
  }
  occupied.add(el)
  return controller
}
