import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { languages, fmt, getTranslation, LANGUAGE_NAMES, type Language } from '../index'

// Every catalogue is a complete copy of the English one: the same keys, each with a text. A key one
// catalogue lacks shows its own name on screen in that language, and nothing else would notice.

type Tree = { [key: string]: string | Tree }

function flatten(tree: Tree, prefix = ''): Map<string, string> {
  const out = new Map<string, string>()
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (typeof value === 'string') out.set(path, value)
    else for (const [k, v] of flatten(value, path)) out.set(k, v)
  }
  return out
}

const english = flatten(languages.en as unknown as Tree)
const codes = Object.keys(languages) as Language[]

describe('catalogues', () => {
  it('offers Romanian beside the first four languages, each with its own name', () => {
    expect(codes).toEqual(['sk', 'en', 'fr', 'de', 'ro'])
    for (const code of codes) expect(LANGUAGE_NAMES[code]).toBeTruthy()
  })

  for (const code of codes) {
    it(`${code} has exactly the English keys, none of them empty`, () => {
      const own = flatten(languages[code] as unknown as Tree)
      expect([...own.keys()].filter(k => !english.has(k))).toEqual([])
      expect([...english.keys()].filter(k => !own.has(k))).toEqual([])
      expect([...own].filter(([, text]) => text.trim() === '').map(([k]) => k)).toEqual([])
    })

    it(`${code} keeps the placeholders of every English text`, () => {
      const own = flatten(languages[code] as unknown as Tree)
      const marks = (text: string) => (text.match(/\{\d+\}/g) ?? []).sort().join()
      expect([...english].filter(([key, text]) => marks(text) !== marks(own.get(key) ?? '')).map(([k]) => k)).toEqual([])
    })
  }

  it('Romanian reads like English only where the word is the same in both: names, units, codes', () => {
    // The browser walk cannot see an English text left in the Romanian catalogue (it is the
    // Romanian text by definition), so the catalogue itself is held to this list.
    const sameOnPurpose = ['compact.viewPlan', 'toolbar.gps', 'app.title', 'file.format', 'layers.nextgen',
      'layers.colorOriginal', 'compass.north', 'help.kPng', 'analysis.lrud', 'project.manual', 'tiles.cache', 'crs.utm', 'about.commit', 'terrainExport.therion']
    const romanian = flatten(languages.ro as unknown as Tree)
    expect([...english].filter(([key, text]) => romanian.get(key) === text && !sameOnPurpose.includes(key)).map(([k]) => k)).toEqual([])
  })

  it('writes Romanian with the comma-below letters, never the cedilla ones', () => {
    const texts = [...flatten(languages.ro as unknown as Tree).values()].join('\n')
    expect(texts).not.toMatch(/[şţŞŢ]/)
  })

  it('every key the source asks for by name is in the catalogue', () => {
    const missing: string[] = []
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name)
        if (statSync(path).isDirectory()) { if (name !== '__tests__') walk(path) } else if (/\.tsx?$/.test(name)) {
          const source = readFileSync(path, 'utf8')
          for (const m of source.matchAll(/\b(?:t|tr|getTranslation\([^,]+,)\s*\(?\s*'([a-zA-Z0-9_]+\.[a-zA-Z0-9_]+)'/g)) {
            if (!english.has(m[1])) missing.push(`${path}: ${m[1]}`)
          }
        }
      }
    }
    walk(join(__dirname, '..', '..', '..'))
    expect(missing).toEqual([])
  })
})

describe('fmt', () => {
  it('puts values in place of numbered marks and leaves unknown marks alone', () => {
    expect(fmt('{0} of {1}, {2}', 3, 'ten')).toBe('3 of ten, {2}')
    expect(fmt(getTranslation('ro', 'status.lidarEraserRemoved'), 12)).toBe('Guma a șters 12 puncte')
  })
})
