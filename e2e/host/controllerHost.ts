import { expect, type Locator, type Page } from '@playwright/test'

// Helpers for the host test page that drives viewers through the library's public entry
// (e2e/host/controller.html): the page mounts and calls, a check reads what came back.

export const CONTROLLER_PAGE = '/e2e/host/controller.html'

/** What a failed call comes back as: the error's code, as plain data. */
export interface Failure { failed: true; name: string; code: string | null; detail: string | null; message: string }
export type Outcome<T> = { failed: false; value: T } | Failure

export interface LoadedInfo {
  openId: number; name: string; format: string; stations: number; segments: number
  stationRefs: boolean; surveyTree: boolean; layers: string[]
  bounds: { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } }
}
export interface StationPick { ref: string | null; path: string[] | null; name: string; qualifiedName?: string; x: number; y: number; z: number; pointer: string }
export interface ErrorInfo { code: string; openId?: number; detail?: string }
export interface ReadyInfo {
  api: number; viewer: string; version: string; capabilities: string[]
  formats: Record<string, { stations: boolean; stationRefs: boolean; surveyTree: boolean }>
  languages: string[]; shadings: string[]; options: string[]
}
export interface EventTypes {
  ready: ReadyInfo; loaded: LoadedInfo; error: ErrorInfo; station: StationPick
  progress: { openId: number; phase: string; fraction?: number }; closed: Record<string, never>; drawn: { openId: number }
  leg: Record<string, unknown>; entrance: Record<string, unknown>; view: { pose: unknown; reason: string }
  options: { changed: Record<string, unknown> }; fullscreen: { on: boolean; requested?: boolean }
  fullInterface: { camera: { azimuth: number; polar: number; zoom: number; target: { x: number; y: number; z: number }; projection: string } | null
    mark: string | null; options: Record<string, unknown>; shading: string }
  compactToolbar: { toolbar: 'strip' | 'slim' }
}

interface HostPage {
  __lv: {
    library: Record<string, unknown>
    mount(id: string, options?: unknown): { failed: boolean }
    events(id: string, type?: string): unknown[]
    call(id: string, name: string, ...args: unknown[]): Outcome<unknown>
    later(id: string, name: string, ...args: unknown[]): Promise<Outcome<unknown>>
    open(id: string, address: string, name?: string): Promise<Outcome<LoadedInfo>>
    bytes(address: string): Promise<ArrayBuffer>
    destroy(id: string): void
    controller(id: string): Record<string, (...args: unknown[]) => unknown>
    plain(error: unknown): Failure
  }
  __kept: { contexts(): number; contextsMade(): number; drawsOn(canvas: Element): boolean; workers(): string[]; observers(): string[]; listeners(): string[]; dialogs(): string[]; addresses(): number }
}
export const host = (window: unknown) => window as HostPage

/** Opens the host page and waits for it to have loaded the library. `query` goes into its address. */
export async function openControllerPage(page: Page, query = '') {
  await page.goto(`${CONTROLLER_PAGE}${query ? `?${query}` : ''}`)
  await expect(page.locator('body')).toHaveAttribute('data-library', 'loaded', { timeout: 60_000 })
}

/** Mounts a viewer in the element with this id; the failure, if mounting was refused. */
export function mountViewer(page: Page, id: string, options: Record<string, unknown> = {}) {
  return page.evaluate(({ id, options }) => {
    const result = (window as unknown as HostPage).__lv.mount(id, options)
    return result.failed ? result as unknown as Failure : null
  }, { id, options })
}

export const box = (page: Page, id: string): Locator => page.locator(`#${id}`)
export const canvas = (page: Page, id: string): Locator => page.locator(`#${id} #main-cave-canvas canvas, #${id} #nextgen-cave-canvas canvas`)

export function events<K extends keyof EventTypes>(page: Page, id: string, type: K): Promise<EventTypes[K][]> {
  return page.evaluate(({ id, type }) => (window as unknown as HostPage).__lv.events(id, type), { id, type }) as Promise<EventTypes[K][]>
}

/** The kinds of every event a viewer has raised, in order. */
export function eventKinds(page: Page, id: string): Promise<string[]> {
  return page.evaluate(id => ((window as unknown as HostPage).__lv.events(id) as { type: string }[]).map(entry => entry.type), id)
}

/** A call that answers at once. */
export function call<T = unknown>(page: Page, id: string, name: string, ...args: unknown[]): Promise<Outcome<T>> {
  return page.evaluate(({ id, name, args }) => (window as unknown as HostPage).__lv.call(id, name, ...args), { id, name, args }) as Promise<Outcome<T>>
}

/** A call that returns a promise. */
export function later<T = unknown>(page: Page, id: string, name: string, ...args: unknown[]): Promise<Outcome<T>> {
  return page.evaluate(({ id, name, args }) => (window as unknown as HostPage).__lv.later(id, name, ...args), { id, name, args }) as Promise<Outcome<T>>
}

export function whenReady(page: Page, id: string) {
  return later<ReadyInfo>(page, id, 'whenReady')
}

/** Has the page fetch a model from the test server and open it in a viewer. */
export function openModel(page: Page, id: string, address: string, name?: string): Promise<Outcome<LoadedInfo>> {
  return page.evaluate(({ id, address, name }) => (window as unknown as HostPage).__lv.open(id, address, name), { id, address, name })
}

/**
 * Waits until a viewer draws: its canvas is in the page and has its drawing context. The canvas
 * element is there a moment before the scene is; a check that acted on it in that moment would act
 * on a viewer that is not yet one.
 */
export async function waitForDrawing(page: Page, id: string) {
  await expect(canvas(page, id)).toBeVisible({ timeout: 90_000 })
  await expect.poll(() => page.evaluate(id => {
    const surface = document.getElementById(id)!.shadowRoot!.querySelector('#main-cave-canvas canvas, #nextgen-cave-canvas canvas')
    return surface !== null && (window as unknown as HostPage).__kept.drawsOn(surface)
  }, id), { timeout: 90_000 }).toBe(true)
}

/** Opens a model and expects it shown: the loaded answer, and the viewer drawing in the page. */
export async function showModel(page: Page, id: string, address: string, name?: string): Promise<LoadedInfo> {
  const outcome = await openModel(page, id, address, name)
  expect(outcome, `open ${address}`).toMatchObject({ failed: false })
  await waitForDrawing(page, id)
  return (outcome as { value: LoadedInfo }).value
}

export function destroyViewer(page: Page, id: string) {
  return page.evaluate(id => (window as unknown as HostPage).__lv.destroy(id), id)
}

/** What the page has taken from the browser and not given back. */
export function kept(page: Page) {
  return page.evaluate(() => {
    const k = (window as unknown as HostPage).__kept
    return {
      contexts: k.contexts(), contextsMade: k.contextsMade(), workers: k.workers(), observers: k.observers().sort(), listeners: k.listeners().sort(), dialogs: k.dialogs(),
      addresses: k.addresses(),
      fonts: Array.from(document.fonts).map(face => face.family.replace(/"/g, '')).sort(),
      headChildren: document.head.childElementCount,
      bodyChildren: document.body.childElementCount,
    }
  })
}

type Kept = Awaited<ReturnType<typeof kept>>

/**
 * React listens for text selection changes on the document once, for every root it will ever
 * render there, and keeps that one listener for the life of the page: it belongs to the page's
 * copy of React, not to a viewer, and a second viewer does not add a second.
 */
export const REACT_PAGE_LISTENER = 'document|selectionchange|false'

/** What the page holds now that it did not hold at `before`. */
export function leftBehind(before: Kept, after: Kept) {
  const minus = (now: string[], then: string[]) => {
    const rest = [...now]
    for (const entry of then) {
      const at = rest.indexOf(entry)
      if (at >= 0) rest.splice(at, 1)
    }
    return rest
  }
  return {
    contexts: after.contexts - before.contexts,
    addresses: after.addresses - before.addresses,
    workers: minus(after.workers, before.workers),
    observers: minus(after.observers, before.observers),
    listeners: minus(after.listeners, before.listeners),
    fonts: minus(after.fonts, before.fonts),
    headChildren: after.headChildren - before.headChildren,
    bodyChildren: after.bodyChildren - before.bodyChildren,
    dialogs: after.dialogs,
  }
}

/** What a page that had viewers, and has none any more, holds beyond what it started with. */
export const NOTHING_LEFT = {
  contexts: 0, addresses: 0, workers: [], observers: [], listeners: [REACT_PAGE_LISTENER], fonts: [], headChildren: 0, bodyChildren: 0, dialogs: [],
}

/** What is left inside a mount element's shadow root. */
export function shadowContent(page: Page, id: string) {
  return page.evaluate(id => {
    const shadow = document.getElementById(id)!.shadowRoot
    return shadow ? { nodes: shadow.childNodes.length, sheets: shadow.adoptedStyleSheets.length } : null
  }, id)
}

/**
 * Waits until the picture of a viewer's box has not changed for `windowMs`: under software drawing
 * a model keeps arriving for a while after its canvas is there.
 */
export async function waitForStillBox(page: Page, id: string, windowMs = 1200, timeoutMs = 60_000) {
  const started = Date.now()
  let last = await box(page, id).screenshot({ animations: 'disabled' })
  let stillSince = Date.now()
  while (Date.now() - stillSince < windowMs) {
    if (Date.now() - started > timeoutMs) throw new Error(`#${id} did not come to rest within ${timeoutMs} ms`)
    await page.waitForTimeout(300)
    const now = await box(page, id).screenshot({ animations: 'disabled' })
    if (!now.equals(last)) { last = now; stillSince = Date.now() }
  }
  return last
}
