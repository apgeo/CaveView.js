// Host test page: viewers mounted and driven through the library's public entry only, the way a
// host page does it. Plain JavaScript, so the same page serves the source (through the dev server)
// and the built library (through any static server).
//
// Settings, read by this page from its address:
//   lib=…   the address of the library module (default: the source entry)
// Everything else is done by a check through `window.__lv`.
const params = new URLSearchParams(window.location.search)
const library = await import(/* @vite-ignore */ params.get('lib') ?? '/src/library/index.ts')

/** What each mounted viewer told the page, by the id of its element. */
const viewers = new Map()
const EVENTS = ['ready', 'loaded', 'error', 'station', 'progress', 'closed', 'drawn', 'leg', 'entrance', 'view', 'options', 'fullscreen', 'fullInterface', 'compactToolbar']

/** An error as plain data, so that a check can read it across the page boundary. */
const plain = error => ({ failed: true, name: error?.name, code: error?.code ?? null, detail: error?.detail ?? null, message: String(error?.message ?? error) })

const lv = {
  library,
  viewers,
  plain,

  /** Mounts a viewer in the element with this id; answers an error as plain data instead of throwing. */
  mount(id, options) {
    try {
      const controller = library.mount(typeof id === 'string' ? document.getElementById(id) : id, options)
      const entry = { controller, events: [], offs: [] }
      for (const type of EVENTS) entry.offs.push(controller.on(type, event => entry.events.push({ type, event })))
      if (typeof id === 'string') viewers.set(id, entry)
      return { failed: false, entry }
    } catch (error) {
      return plain(error)
    }
  },

  controller: id => viewers.get(id).controller,
  events: (id, type) => viewers.get(id).events.filter(entry => !type || entry.type === type).map(entry => (type ? entry.event : entry)),

  /** Runs a call that answers at once; an error comes back as plain data. */
  call(id, name, ...args) {
    try {
      return { failed: false, value: viewers.get(id).controller[name](...args) }
    } catch (error) {
      return plain(error)
    }
  },

  /** Runs a call that returns a promise; a rejection comes back as plain data. */
  async later(id, name, ...args) {
    try {
      return { failed: false, value: await viewers.get(id).controller[name](...args) }
    } catch (error) {
      return plain(error)
    }
  },

  /** The bytes of a file of this server, as the host page would have fetched them. */
  async bytes(address) {
    const response = await fetch(address)
    if (!response.ok) throw new Error(`${address}: HTTP ${response.status}`)
    return response.arrayBuffer()
  },

  /** Fetches a model from this server and opens it; the outcome as plain data. */
  async open(id, address, name) {
    const bytes = await lv.bytes(address)
    return lv.later(id, 'open', { name: name ?? address.split('/').pop(), bytes })
  },

  destroy(id) {
    viewers.get(id)?.controller.destroy()
    viewers.delete(id)
  },
}

window.__lv = lv
document.getElementById('host-status').textContent = 'library loaded'
document.body.dataset.library = 'loaded'
