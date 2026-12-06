import { afterEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  builtFileAddress, publishedFileAddress, rebaseBuiltFile, registerInstance, scriptAddressFolder, setScriptAddress,
} from '../instanceRoot'
import { FONT_FACES } from '../../fonts/documentFonts'

// Where an instance fetches the viewer's own files from: beside the viewer's script, or in the
// folder its host named.

function instance(assetBase?: string) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const shadow = host.attachShadow({ mode: 'open' })
  const node = shadow.appendChild(document.createElement('div'))
  registerInstance(shadow, { keyboard: 'focused', assetBase })
  return node
}

afterEach(() => { document.body.innerHTML = '' })

describe('the address of one of the viewer\'s files', () => {
  it('is the one the build gave it until the script\'s own address is known', () => {
    expect(scriptAddressFolder()).toBeNull()
    expect(rebaseBuiltFile('https://host.example/files/', '/lib/assets/parser.js')).toBe('/lib/assets/parser.js')
    expect(publishedFileAddress(instance(), 'assets/rock.png')).toBe(`${import.meta.env.BASE_URL}assets/rock.png`)
  })

  it('moves to the folder an instance was given, keeping its place under the script\'s folder', () => {
    setScriptAddress('http://localhost:3000/lib/v1/lochviewer.js')
    expect(scriptAddressFolder()).toBe('http://localhost:3000/lib/v1/')
    const elsewhere = instance('http://localhost:3000/files/')
    expect(builtFileAddress(elsewhere, 'http://localhost:3000/lib/v1/assets/parser.worker-abc.js')).toBe('http://localhost:3000/files/assets/parser.worker-abc.js')
    expect(builtFileAddress(elsewhere, '/lib/v1/assets/parser.worker-abc.js')).toBe('http://localhost:3000/files/assets/parser.worker-abc.js')
    // A file that is not the build's own stays where it is.
    expect(builtFileAddress(elsewhere, 'http://localhost:3000/other/thing.js')).toBe('http://localhost:3000/other/thing.js')
    // No folder given: the build's own address, untouched.
    expect(builtFileAddress(instance(), '/lib/v1/assets/parser.worker-abc.js')).toBe('/lib/v1/assets/parser.worker-abc.js')
    // The application as the page has no instance settings at all.
    expect(builtFileAddress(document.body, '/lib/v1/assets/parser.worker-abc.js')).toBe('/lib/v1/assets/parser.worker-abc.js')
  })

  it('of a published file is under the instance\'s folder, else beside the script, and under the base address as the page', () => {
    expect(publishedFileAddress(instance('http://localhost:3000/files/'), 'assets/rock.png')).toBe('http://localhost:3000/files/assets/rock.png')
    expect(publishedFileAddress(instance(), 'assets/rock.png')).toBe('http://localhost:3000/lib/v1/assets/rock.png')
    expect(publishedFileAddress(document.body, 'assets/rock.png')).toBe(`${import.meta.env.BASE_URL}assets/rock.png`)
  })
})

describe('the font faces a mounted instance adds to the document', () => {
  it('are the faces the application as the page declares in its stylesheet', () => {
    const css = readFileSync(resolve(__dirname, '../../fonts/fonts.css'), 'utf8')
    const declared = Array.from(css.matchAll(/@font-face\s*\{([^}]*)\}/g)).map(match => {
      const value = (name: string) => new RegExp(`${name}:\\s*([^;]+);`).exec(match[1])?.[1].trim().replace(/^'|'$/g, '')
      return { family: value('font-family'), weight: value('font-weight'), display: value('font-display'), file: /url\('\.\/([^']+)'\)/.exec(match[1])?.[1] }
    })
    expect(declared).toHaveLength(3)
    expect(FONT_FACES.map(face => ({ family: face.family, weight: face.weight, display: face.display, file: face.file.split('/').pop()!.split('?')[0] }))).toEqual(declared)
  })
})
