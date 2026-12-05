import { afterEach, describe, expect, it, vi } from 'vitest'
import { modelFromHost, readOpenMessage, resetEmbedHost } from '@shared/embed/embedMessages'
import { HostedRequestRefused, isHosted } from '../hosted'
import { buildMapProxyUrlCandidates } from '../mapProxyUrls'
import { IndexedDbTileCache } from '../tileCache'
import { loadGoogleIdentity } from '../googleIdentity'
import { downloadTiledXyz, downloadWmsImage } from '../XyzTileDownloader'
import { fetchDmr5GeoTiff } from '../dmrDownloader'
import { fetchAltitudeFromZbgis } from '../geoUtils'

function at(search: string) {
  window.history.replaceState(null, '', `/${search}`)
}

/** As if another page had framed the viewer. */
function framed() {
  vi.spyOn(window, 'parent', 'get').mockReturnValue({ postMessage: vi.fn() } as unknown as Window)
}

/** As if another page had opened the viewer in a window. */
function opened() {
  vi.stubGlobal('opener', { postMessage: vi.fn() })
}

afterEach(() => {
  at('')
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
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

  it('stays true once the page that framed the viewer hands it a model', () => {
    const parent = { postMessage: vi.fn() }
    vi.spyOn(window, 'parent', 'get').mockReturnValue(parent as unknown as Window)
    at('')
    expect(modelFromHost()).toBe(false)
    expect(isHosted()).toBe(true)
    const open = new MessageEvent('message', {
      data: { type: 'lochviewer:open', name: 'cave.3d', data: new ArrayBuffer(4) },
      origin: 'https://host.example',
      source: parent as unknown as MessageEventSource,
    })
    expect(readOpenMessage(open)).not.toBeNull()
    expect(modelFromHost()).toBe(true)
    expect(isHosted()).toBe(true)
  })

  it('is true in a frame, with nothing in the address, before any model is handed over', () => {
    framed()
    at('')
    expect(isHosted()).toBe(true)
  })

  it('is true in a window another page opened, with nothing in the address', () => {
    opened()
    at('')
    expect(isHosted()).toBe(true)
  })

  it('takes any spelling of embed but 0 and false as hosted, a bare one included', () => {
    for (const search of ['?embed', '?embed=', '?embed=TRUE', '?embed=1', '?embed=yes', '?embed=tru', '?embed=%20true']) {
      at(search)
      expect(isHosted(), search).toBe(true)
    }
    for (const search of ['?embed=0', '?embed=false', '?embed=FALSE', '?embed=False']) {
      at(search)
      expect(isHosted(), search).toBe(false)
    }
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

  it('is given no address for a map service in a frame either, asked at the time of the call', () => {
    at('')
    expect(candidates().length).toBeGreaterThan(2)
    framed()
    expect(candidates()).toEqual([])
  })

  it('refuses every request for map images, tiles, terrain or terrain heights, and sends none', async () => {
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    framed()
    const bbox = '-500100,-1200100,-500000,-1200000'
    await expect(downloadWmsImage(['https://example.org/wms?bbox={bbox}'], bbox, 64, 64)).rejects.toThrow(HostedRequestRefused)
    await expect(downloadTiledXyz(['https://example.org/{z}/{x}/{y}.jpg'], bbox, 'image/jpeg', undefined, 15, { cache: null })).rejects.toThrow(HostedRequestRefused)
    await expect(fetchDmr5GeoTiff(1, 2, 3, 4)).rejects.toThrow(HostedRequestRefused)
    await expect(fetchAltitudeFromZbgis(48.7, 19.5)).rejects.toThrow(HostedRequestRefused)
    expect(fetchSpy).not.toHaveBeenCalled()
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
