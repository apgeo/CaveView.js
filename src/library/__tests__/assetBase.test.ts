import { describe, expect, it } from 'vitest'
import { checkScriptFolder, readAssetBase, type PageAddress } from '../assetBase'
import type { ControllerError } from '../api'

// Where the viewer may take its own files from: a folder of the page's own server, named by a
// plain web address and nothing more.

const PAGE: PageAddress = { baseURI: 'http://127.0.0.1:5306/e2e/host/controller.html?lib=x#top', origin: 'http://127.0.0.1:5306' }
// A page with an opaque origin: a sandboxed frame, or a page opened from a `data:` address.
const OPAQUE: PageAddress = { baseURI: 'http://127.0.0.1:5306/host.html', origin: 'null' }

function refusal(run: () => unknown): string {
  try {
    run()
  } catch (error) {
    const { code, detail } = error as ControllerError
    return `${code}: ${detail}`
  }
  return 'accepted'
}

describe('assetBase', () => {
  it('is left to the default when not given', () => {
    expect(readAssetBase(undefined, PAGE)).toBeUndefined()
  })

  it('names a folder of the page\'s own server, with or without its closing slash, relative or not', () => {
    expect(readAssetBase('/files', PAGE)).toBe('http://127.0.0.1:5306/files/')
    expect(readAssetBase('/files/', PAGE)).toBe('http://127.0.0.1:5306/files/')
    expect(readAssetBase('assets', PAGE)).toBe('http://127.0.0.1:5306/e2e/host/assets/')
    expect(readAssetBase('HTTP://127.0.0.1:5306/files', PAGE)).toBe('http://127.0.0.1:5306/files/')
  })

  it('is refused on another origin', () => {
    for (const value of ['//elsewhere.example/x', 'https://elsewhere.example/', 'http://localhost:5306/lib/', 'https://127.0.0.1:5306/files', 'http://127.0.0.1:5306@elsewhere.example/']) {
      expect(refusal(() => readAssetBase(value, PAGE)), value).toMatch(/^invalid_argument: /)
    }
  })

  it('is refused with a query or a fragment, which would end up inside every file\'s address', () => {
    for (const value of ['/files?x=', '/files?x=/', '/files/?', '/files#frag', '/files/#', '/files/?#', 'http://127.0.0.1:5306/files?v=2/']) {
      expect(refusal(() => readAssetBase(value, PAGE)), value).toBe('invalid_argument: assetBase holds a query or a fragment')
    }
  })

  it('is refused when it is not an http or https address, even where its origin compares equal to the page\'s', () => {
    for (const value of ['blob:http://127.0.0.1:5306/0b2c3c4e-1111-2222-3333-444455556666', 'filesystem:http://127.0.0.1:5306/temporary/x', 'ws://127.0.0.1:5306/', 'data:text/javascript,', 'javascript:void 0', 'about:blank']) {
      expect(refusal(() => readAssetBase(value, PAGE)), value).toBe('invalid_argument: assetBase is not an http or https address')
    }
    // On a page with an opaque origin, another opaque address has the same origin, "null".
    expect(refusal(() => readAssetBase('data:text/plain,', OPAQUE))).toBe('invalid_argument: assetBase is not an http or https address')
    expect(refusal(() => readAssetBase('/files', OPAQUE))).toBe('invalid_argument: assetBase is not on the page\'s own origin')
  })

  it('is refused when not a non-empty text, or not an address at all', () => {
    expect(refusal(() => readAssetBase('', PAGE))).toBe('invalid_argument: assetBase is the address of a folder')
    expect(refusal(() => readAssetBase(7, PAGE))).toBe('invalid_argument: assetBase is the address of a folder')
    expect(refusal(() => readAssetBase('http://127.0.0.1:5306:80/', PAGE))).toBe('invalid_argument: assetBase is not an address')
  })
})

describe('the folder the viewer\'s script was loaded from', () => {
  it('is accepted on the page\'s own origin', () => {
    expect(refusal(() => checkScriptFolder('http://127.0.0.1:5306/lib/', PAGE))).toBe('accepted')
  })

  it('is not checked when the viewer was not loaded as the library', () => {
    expect(refusal(() => checkScriptFolder(null, PAGE))).toBe('accepted')
  })

  it('is refused on another origin, whether or not the host named a folder for the files', () => {
    for (const folder of ['http://localhost:5306/lib/', 'https://cdn.example/lochviewer/', 'https://127.0.0.1:5306/lib/']) {
      expect(refusal(() => checkScriptFolder(folder, PAGE)), folder).toMatch(/^invalid_argument: the folder the viewer's script was loaded from is not on the page's own origin/)
    }
  })

  it('is refused when not an http or https address, as on a page with an opaque origin', () => {
    expect(refusal(() => checkScriptFolder('blob:null/0b2c3c4e-1111-2222-3333-444455556666/', OPAQUE))).toMatch(/^invalid_argument: .* is not an http or https address/)
    expect(refusal(() => checkScriptFolder('http://127.0.0.1:5306/lib/', OPAQUE))).toMatch(/^invalid_argument: .* is not on the page's own origin/)
  })
})
