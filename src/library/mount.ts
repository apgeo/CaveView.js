import packageJson from '../../package.json'
import { renderInShadowRoot } from '../shadowInstance'
import { HostLink, hostSettings } from '@shared/host/hostLink'
import { drawingSurfaces, scriptAddressFolder } from '@shared/utils/instanceRoot'
import { ControllerError, type Controller, type MountOptions } from './api'
import { checkScriptFolder, readAssetBase } from './assetBase'
import { createController, readChrome, readLanguage, STARTING_OPTIONS } from './controller'
import { fromViewOptions, HOSTED_DEFAULTS, readDisplayOptions, readViewOptions } from './viewOptions'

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
  const chrome = readChrome(options.chrome ?? 'none')
  const display = readDisplayOptions(options)
  // The options the viewer starts with: a hosted viewer's own, then the host's.
  const view = options.view === undefined ? { change: {} } : readViewOptions(options.view)
  const link = new HostLink(hostSettings({
    chrome,
    language: options.language === undefined ? 'en' : readLanguage(options.language),
    fileControls: options.fileControls ?? false,
    preserveDrawingBuffer: options.preserveDrawingBuffer ?? false,
    compactControls: display.compactControls,
    toolbarPlacement: display.toolbarPlacement,
    compactToolbar: display.compactToolbar,
    fullscreen: display.fullscreen,
    fullInterface: display.fullInterface,
    fullControls: display.fullControls,
    stationPopup: display.stationPopup ?? chrome !== 'none',
    pixelRatioCap: display.pixelRatioCap,
    powerPreference: display.powerPreference,
    theme: display.theme,
    initialOptions: { ...HOSTED_DEFAULTS, ...fromViewOptions(view.change) },
  }))
  const assetBase = readAssetBase(options.assetBase)
  checkScriptFolder(scriptAddressFolder())
  const drawing = canDraw()

  let teardown = () => {}
  const controller = createController({
    link,
    element: el,
    drawing,
    version: GIT_COMMIT ? `${packageJson.version}+${GIT_COMMIT}` : packageJson.version,
    teardown: () => { occupied.delete(el); teardown() },
    startingOptions: { ...STARTING_OPTIONS, ...view.change },
    stationPopupGiven: display.stationPopup !== undefined,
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
