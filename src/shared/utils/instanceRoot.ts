import type { ViewPreset } from '@shared/types'

// The application runs either as the page itself or inside a shadow root that a host page gave it,
// and a host page may hold several of them. These helpers answer "which instance, and where" from
// any node of it, so that lookups, events, keyboard shortcuts and page-wide effects stay inside the
// instance they belong to. As the page itself, every answer is the one the application always had:
// the document, the window and the browser's viewport.

/** Where an instance in a shadow root hears its keyboard shortcuts. */
export type KeyboardScope =
  /** Only while the focus is inside the instance: what a page with several viewers needs. */
  | 'focused'
  /** Anywhere on the page, as the standalone application does. */
  | 'page'

export interface InstanceSettings {
  keyboard: KeyboardScope
  /**
   * The folder the instance fetches the viewer's own files from (workers, fonts, textures), ending
   * in a slash. Left out, they come from where the viewer's own script was loaded.
   */
  assetBase?: string
}

const instances = new WeakMap<ShadowRoot, InstanceSettings>()

/** Records how an instance mounted in this shadow root was asked to behave. */
export function registerInstance(shadow: ShadowRoot, settings: InstanceSettings) {
  instances.set(shadow, settings)
}

export function unregisterInstance(shadow: ShadowRoot) {
  instances.delete(shadow)
}

/** How the instance the node belongs to was asked to behave; nothing for the application as the page. */
export function instanceSettings(node: Node | null | undefined): InstanceSettings | undefined {
  const root = node?.getRootNode()
  return root instanceof ShadowRoot ? instances.get(root) : undefined
}

// The folder the viewer's script was loaded from, set by the library's entry module. The files a
// build puts beside the script (workers, fonts) are addressed relative to it.
let scriptFolder: string | null = null

/** Told once by the library's entry module: the address it was loaded from. */
export function setScriptAddress(address: string) {
  scriptFolder = new URL('./', address).href
}

/** The folder the viewer's script was loaded from, when it runs as a library. */
export function scriptAddressFolder(): string | null {
  return scriptFolder
}

/**
 * The address of one of the viewer's own built files (a worker, a font) for the instance the node
 * belongs to. The build addresses them beside the viewer's script; an instance given another folder
 * for its files gets the same file under that folder instead.
 */
export function builtFileAddress(node: Node | null | undefined, address: string): string {
  return rebaseBuiltFile(instanceSettings(node)?.assetBase, address)
}

export function rebaseBuiltFile(assetBase: string | undefined, address: string): string {
  if (!assetBase || !scriptFolder) return address
  const absolute = new URL(address, document.baseURI).href
  return absolute.startsWith(scriptFolder) ? assetBase + absolute.slice(scriptFolder.length) : address
}

/**
 * The address of a file the application is published with (`assets/…`): under the application's
 * own base address as the page, and for a mounted instance under the folder it was given for its
 * files, or else beside the viewer's script.
 */
export function publishedFileAddress(node: Node | null | undefined, path: string): string {
  const settings = instanceSettings(node)
  if (settings) {
    const folder = settings.assetBase ?? scriptFolder
    if (folder) return folder + path
  }
  return `${import.meta.env.BASE_URL}${path}`
}

/** The shadow root the node lives in, or the document when the application is the page. */
export function instanceRoot(node: Node | null | undefined): Document | ShadowRoot {
  const root = node?.getRootNode()
  return root instanceof ShadowRoot ? root : document
}

/** Whether the node belongs to an instance mounted inside a shadow root. */
export function isInShadowRoot(node: Node | null | undefined): boolean {
  return node?.getRootNode() instanceof ShadowRoot
}

/**
 * Where the instance's own events (a view preset, a sidebar reveal) are sent and heard: its shadow
 * root, or the window when the application is the page. An event sent to a shadow root neither
 * bubbles out of it nor reaches another instance.
 */
export function instanceEvents(node: Node | null | undefined): EventTarget {
  const root = node?.getRootNode()
  return root instanceof ShadowRoot ? root : window
}

/** Where the instance hears its keyboard shortcuts: see `KeyboardScope`. */
export function keyboardEvents(node: Node | null | undefined): EventTarget {
  const root = node?.getRootNode()
  if (root instanceof ShadowRoot && instances.get(root)?.keyboard !== 'page') return root
  return window
}

/**
 * Whether a key press is typing: it started in a text field, a list box or an element a person
 * edits (`contenteditable`), the application's own or, with page-wide keys, the host page's. The
 * whole composed path is read, so a field inside a shadow root counts as one, and so does a
 * child of an edited element.
 */
export function isTyping(event: Event): boolean {
  return event.composedPath().some(node => node instanceof HTMLElement
    && (node.tagName === 'INPUT' || node.tagName === 'TEXTAREA' || node.tagName === 'SELECT' || node.isContentEditable))
}

/**
 * The element the instance draws into: the root element of its shadow root, or the document's
 * root element. Its box is what the instance's fixed overlays are placed against.
 */
export function instanceElement(node: Node | null | undefined): HTMLElement {
  const root = node?.getRootNode()
  if (root instanceof ShadowRoot) {
    const first = Array.from(root.children).find((child): child is HTMLElement => child instanceof HTMLElement && child.tagName !== 'STYLE')
    if (first) return first
  }
  return document.documentElement
}

/**
 * Where the instance's box starts in the browser's viewport. Pointer coordinates are given in the
 * viewport; an overlay placed with them inside a mounted instance is placed against the instance.
 */
export function instanceOffset(node: Node | null | undefined): { left: number; top: number } {
  if (!isInShadowRoot(node)) return { left: 0, top: 0 }
  const box = instanceElement(node).getBoundingClientRect()
  return { left: box.left, top: box.top }
}

/** The size of the instance's box: the browser's viewport when the application is the page. */
export function instanceSize(node: Node | null | undefined): { width: number; height: number } {
  if (!isInShadowRoot(node)) return { width: window.innerWidth, height: window.innerHeight }
  const box = instanceElement(node)
  return { width: box.clientWidth, height: box.clientHeight }
}

/**
 * A model a host page hands to an instance it mounts: an address to fetch it from (resolved
 * against the host page, `name` picking the reader by its extension when the address does not
 * end in one), or the file itself.
 */
export type HandedModel = { url: string; name?: string } | File

/** The event that moves the camera to a view preset, or fits the model when the view is 'fit'. */
export const SET_VIEW_EVENT = 'cave-set-view'
export interface SetViewDetail { view: ViewPreset | 'fit' }

/**
 * Whether an element is in the whole screen: itself, or an element it lies in. Each tree names its
 * own element in the whole screen (the document names only the outermost, which is a shadow root's
 * host when the element lies inside one), so every element on the way out is asked of its own tree.
 */
export function inFullscreen(element: Element): boolean {
  for (let node: Node | null = element; node; node = node instanceof ShadowRoot ? node.host : node.parentNode) {
    if (!(node instanceof Element)) continue
    const root = node.getRootNode() as Document | ShadowRoot
    if (root.fullscreenElement === node) return true
  }
  return false
}

/** The event that says a view preset's move has reached its end. */
export const VIEW_ARRIVED_EVENT = 'cave-view-arrived'

/** Asks the instance the node belongs to for a view preset. */
export function requestView(node: Node | null | undefined, view: ViewPreset | 'fit') {
  instanceEvents(node).dispatchEvent(new CustomEvent<SetViewDetail>(SET_VIEW_EVENT, { detail: { view } }))
}

/** The presentation being recorded by each instance, so its stop buttons stop their own. */
export const activeRecorders = new WeakMap<Document | ShadowRoot, MediaRecorder>()

/** A 3D drawing surface of an instance, as far as the application outside it needs to reach it. */
export interface DrawingSurface {
  canvas: HTMLCanvasElement
  /** Draws a frame now, in the calling task. */
  draw(): void
  /** Sizes the surface to its element as it is now, and draws. */
  resize(): void
  /** Gives the drawing context back to the browser at once; the surface draws nothing afterwards. */
  release(): void
}

const surfaces = new WeakMap<Document | ShadowRoot, Set<DrawingSurface>>()

/** Called by a drawing surface while it exists; the answer takes it off the list again. */
export function registerDrawingSurface(surface: DrawingSurface): () => void {
  const root = instanceRoot(surface.canvas)
  let set = surfaces.get(root)
  if (!set) surfaces.set(root, set = new Set())
  set.add(surface)
  return () => { set.delete(surface) }
}

/** The drawing surfaces an instance has at this moment. */
export function drawingSurfaces(root: Document | ShadowRoot): DrawingSurface[] {
  return Array.from(surfaces.get(root) ?? [])
}

/**
 * A dialog that is open and has the keys to itself: a native one, or the guide, which is drawn in the
 * viewer (marked `data-lv-modal`) rather than raised to the browser's top layer, so as to stay inside a
 * host's shadow root. While one is open the model's keyboard shortcuts and the drawer's keys wait.
 * The mobile drawer is a modal dialog too, but it is the one that waits, so it is not marked.
 */
export const OPEN_DIALOG = 'dialog[open], [data-lv-modal]'
