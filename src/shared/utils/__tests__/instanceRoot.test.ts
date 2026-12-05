import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  instanceElement, instanceEvents, instanceRoot, isInShadowRoot, isTyping, keyboardEvents,
  registerInstance, requestView, SET_VIEW_EVENT, unregisterInstance,
} from '../instanceRoot'
import { isHosted, markMountedByHost } from '../hosted'

// An instance as a host page mounts it: a shadow root on a host element, with the application's
// root element inside and some content in it.
function mounted(keyboard?: 'focused' | 'page') {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const shadow = host.attachShadow({ mode: 'open' })
  const style = document.createElement('style')
  const root = document.createElement('div')
  const field = document.createElement('input')
  shadow.append(style, root)
  root.appendChild(field)
  if (keyboard) registerInstance(shadow, { keyboard })
  return { host, shadow, root, field }
}

afterEach(() => { document.body.innerHTML = '' })

describe('the instance a node belongs to', () => {
  it('is the document and the window when the application is the page', () => {
    const node = document.createElement('span')
    document.body.appendChild(node)
    expect(instanceRoot(node)).toBe(document)
    expect(isInShadowRoot(node)).toBe(false)
    expect(instanceEvents(node)).toBe(window)
    expect(keyboardEvents(node)).toBe(window)
    expect(instanceElement(node)).toBe(document.documentElement)
    expect(instanceEvents(null)).toBe(window)
  })

  it('is its shadow root when mounted in one, with the root element after any style element', () => {
    const { shadow, root, field } = mounted('focused')
    expect(instanceRoot(field)).toBe(shadow)
    expect(isInShadowRoot(field)).toBe(true)
    expect(instanceEvents(field)).toBe(shadow)
    expect(instanceElement(field)).toBe(root)
  })

  it('hears its keys on its shadow root unless the host asked for page-wide keys', () => {
    const focused = mounted('focused')
    const page = mounted('page')
    expect(keyboardEvents(focused.field)).toBe(focused.shadow)
    expect(keyboardEvents(page.field)).toBe(window)
    unregisterInstance(page.shadow)
    // An instance nobody registered keeps its keys to itself.
    expect(keyboardEvents(page.field)).toBe(page.shadow)
  })
})

describe('a view request', () => {
  it('reaches the instance it came from and no other', () => {
    const a = mounted('focused')
    const b = mounted('focused')
    const heardA = vi.fn(), heardB = vi.fn(), heardWindow = vi.fn()
    a.shadow.addEventListener(SET_VIEW_EVENT, heardA)
    b.shadow.addEventListener(SET_VIEW_EVENT, heardB)
    window.addEventListener(SET_VIEW_EVENT, heardWindow)
    requestView(a.field, 'top')
    expect(heardA).toHaveBeenCalledTimes(1)
    expect((heardA.mock.calls[0][0] as CustomEvent).detail).toEqual({ view: 'top' })
    expect(heardB).not.toHaveBeenCalled()
    expect(heardWindow).not.toHaveBeenCalled()
    window.removeEventListener(SET_VIEW_EVENT, heardWindow)
  })

  it('goes to the window when the application is the page', () => {
    const heard = vi.fn()
    window.addEventListener(SET_VIEW_EVENT, heard)
    requestView(document.body, 'fit')
    expect(heard).toHaveBeenCalledTimes(1)
    window.removeEventListener(SET_VIEW_EVENT, heard)
  })
})

it('tells typing into a field inside a shadow root, which the window sees as its host, from a key pressed elsewhere', () => {
  const { host, root, field } = mounted('page')
  let seen: { target: EventTarget | null; typing: boolean }[] = []
  const listener = (event: Event) => { seen.push({ target: event.target, typing: isTyping(event) }) }
  window.addEventListener('keydown', listener)
  field.dispatchEvent(new KeyboardEvent('keydown', { key: '1', bubbles: true, composed: true }))
  root.dispatchEvent(new KeyboardEvent('keydown', { key: '1', bubbles: true, composed: true }))
  window.removeEventListener('keydown', listener)
  expect(seen).toEqual([{ target: host, typing: true }, { target: host, typing: false }])
  seen = []
})

it('counts a key pressed inside an edited element of the page, a child of it included, as typing', () => {
  const editor = document.createElement('div')
  editor.contentEditable = 'true'
  const line = document.createElement('p')
  editor.appendChild(line)
  document.body.appendChild(editor)
  // jsdom does not work out `isContentEditable`; a browser does, from the attribute and its ancestors.
  for (const node of [editor, line]) Object.defineProperty(node, 'isContentEditable', { value: true })
  let typing: boolean | null = null
  const listener = (event: Event) => { typing = isTyping(event) }
  window.addEventListener('keydown', listener)
  line.dispatchEvent(new KeyboardEvent('keydown', { key: '1', bubbles: true, composed: true }))
  window.removeEventListener('keydown', listener)
  expect(typing).toBe(true)
})

it('counts a page that mounts the viewer as its host from then on', () => {
  expect(isHosted()).toBe(false)
  markMountedByHost()
  expect(isHosted()).toBe(true)
})
