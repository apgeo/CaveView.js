// One mounted application lives either in the page itself or inside a shadow root.
// These helpers answer "which one, and where" from any node of the instance, so that
// lookups, keyboard handling and view events stay inside the instance they belong to.

/** The shadow root the node lives in, or the document when the application is the page. */
export function instanceRoot(node: Node | null | undefined): Document | ShadowRoot {
  const root = node?.getRootNode()
  return root instanceof ShadowRoot ? root : document
}

/** Where the instance's own events are sent and heard: its shadow root, or the window. */
export function instanceEvents(node: Node | null | undefined): EventTarget {
  const root = node?.getRootNode()
  return root instanceof ShadowRoot ? root : window
}

/** The element an event really started on. Outside a shadow root, `event.target` is the host. */
export function eventOrigin(event: Event): Element | null {
  const first = event.composedPath()[0]
  return first instanceof Element ? first : event.target instanceof Element ? event.target : null
}
