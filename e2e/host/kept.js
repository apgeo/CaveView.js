// What the page's code takes from the browser and has not given back, so that a check can
// tell what a viewer left behind once it was destroyed: drawing contexts, workers, observers,
// and listeners on the window and the document. Runs before any module.
;(() => {
  const kept = { contexts: [], workers: new Set(), observers: new Map(), listeners: new Map(), dialogs: [], addresses: new Set() }
  // Whether the caller is code of this page (a file it loaded) rather than a test runner's own
  // script, which comes from no file and whose observers and listeners are not the page's.
  const fromPage = () => (new Error().stack || '').split('\n').slice(2).some(frame => /https?:\/\//.test(frame) && !frame.includes('/kept.js'))

  const getContext = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
    const context = getContext.call(this, kind, ...rest)
    if (context && /webgl/.test(kind) && !kept.contexts.some(entry => entry.context === context)) kept.contexts.push({ context, canvas: this })
    return context
  }

  const NativeWorker = window.Worker
  window.Worker = class extends NativeWorker {
    constructor(address, options) { super(address, options); kept.workers.add(this); this.__address = String(address) }
    terminate() { kept.workers.delete(this); return super.terminate() }
  }

  for (const name of ['ResizeObserver', 'MutationObserver', 'IntersectionObserver']) {
    const Native = window[name]
    if (!Native) continue
    window[name] = class extends Native {
      observe(...args) { if (fromPage()) kept.observers.set(this, name); return super.observe(...args) }
      disconnect() { kept.observers.delete(this); return super.disconnect() }
    }
  }

  for (const [name, target] of [['window', window], ['document', document]]) {
    const add = target.addEventListener.bind(target)
    const remove = target.removeEventListener.bind(target)
    const id = (type, options) => `${name}|${type}|${typeof options === 'boolean' ? options : Boolean(options && options.capture)}`
    target.addEventListener = (type, listener, options) => {
      if (!fromPage()) return add(type, listener, options)
      if (!kept.listeners.has(id(type, options))) kept.listeners.set(id(type, options), new Set())
      kept.listeners.get(id(type, options)).add(listener)
      return add(type, listener, options)
    }
    target.removeEventListener = (type, listener, options) => {
      kept.listeners.get(id(type, options))?.delete(listener)
      return remove(type, listener, options)
    }
  }

  // An address made for bytes held in the page keeps those bytes until it is given up.
  const createObjectURL = URL.createObjectURL.bind(URL)
  const revokeObjectURL = URL.revokeObjectURL.bind(URL)
  URL.createObjectURL = object => { const address = createObjectURL(object); kept.addresses.add(address); return address }
  URL.revokeObjectURL = address => { kept.addresses.delete(address); return revokeObjectURL(address) }

  // A message box of the browser would stop the page: each call is recorded and answered at once.
  for (const name of ['alert', 'confirm', 'prompt']) window[name] = (...args) => { kept.dialogs.push(`${name}: ${args[0]}`); return name === 'confirm' ? false : null }

  window.__kept = {
    /** Drawing contexts the browser has not been given back. */
    contexts: () => kept.contexts.filter(entry => !entry.context.isContextLost()).length,
    contextsMade: () => kept.contexts.length,
    /** Whether a drawing context has been made for this canvas. */
    drawsOn: canvas => kept.contexts.some(entry => entry.canvas === canvas),
    workers: () => Array.from(kept.workers).map(worker => worker.__address),
    observers: () => Array.from(kept.observers.values()),
    listeners: () => Array.from(kept.listeners.entries()).flatMap(([id, set]) => Array.from(set).map(() => id)),
    dialogs: () => kept.dialogs.slice(),
    /** Addresses of bytes held in the page that have not been given up. */
    addresses: () => kept.addresses.size,
  }
})()
