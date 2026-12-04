import { afterEach, describe, expect, it, vi } from 'vitest'
import { readOpenMessage, resetEmbedHost } from '@shared/embed/embedMessages'
import { isHosted } from '../hosted'
import { buildMapProxyUrlCandidates } from '../mapProxyUrls'
import { IndexedDbTileCache } from '../tileCache'
import { loadGoogleIdentity } from '../googleIdentity'

function at(search: string) {
  window.history.replaceState(null, '', `/${search}`)
}

afterEach(() => {
  at('')
  vi.restoreAllMocks()
  resetEmbedHost()
})

describe('isHosted', () => {
  it('is false for the standalone application', () => {
    at('')
    expect(isHosted()).toBe(false)
    at('?sidebar=1')
    expect(isHosted()).toBe(false)
    at('?embed=false')
    expect(isHosted()).toBe(false)
  })

  it('is true when embedded or handed a model by address', () => {
    at('?embed=true')
    expect(isHosted()).toBe(true)
    at('?model=/test_simple.lox')
    expect(isHosted()).toBe(true)
    at('?model=https%3A%2F%2Fexample.org%2Fcave.lox&embed=true&sidebar=1')
    expect(isHosted()).toBe(true)
  })

  it('becomes true once the page that framed the viewer hands it a model', () => {
    const parent = { postMessage: vi.fn() }
    vi.spyOn(window, 'parent', 'get').mockReturnValue(parent as unknown as Window)
    at('')
    expect(isHosted()).toBe(false)
    const open = new MessageEvent('message', {
      data: { type: 'lochviewer:open', name: 'cave.3d', data: new ArrayBuffer(4) },
      origin: 'https://host.example',
      source: parent as unknown as MessageEventSource,
    })
    expect(readOpenMessage(open)).not.toBeNull()
    expect(isHosted()).toBe(true)
  })
})

describe('a hosted viewer', () => {
  const candidates = () => buildMapProxyUrlCandidates(
    'zbgis', 'LLS_DMR5/MapServer/identify', { f: 'json' }, '/xyz-proxy/zbgis/x', 'https://zbgis.skgeodesy.sk/x')

  it('is given no address for a map service, direct, forwarded or through a public proxy', () => {
    at('')
    expect(candidates().length).toBeGreaterThan(2)
    at('?embed=true')
    expect(candidates()).toEqual([])
    at('?model=/test_simple.lox')
    expect(candidates()).toEqual([])
  })

  it('keeps no map-tile cache', () => {
    const cache = new IndexedDbTileCache()
    at('?model=/test_simple.lox')
    expect(cache.isAvailable()).toBe(false)
  })

  it('does not load Google sign-in', async () => {
    at('?embed=true')
    const before = document.querySelectorAll('script').length
    await expect(loadGoogleIdentity()).rejects.toThrow()
    expect(document.querySelectorAll('script').length).toBe(before)
  })
})
