import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// The icon font is bundled as a subset holding only the icons the application uses (the whole font is
// about 4 MB). An icon is drawn by writing its name inside an element of class
// `material-symbols-outlined`, so a name the subset lacks shows as the bare word. This check reads
// every such element in the source and fails on a name the subset cannot draw — and on an element it
// cannot read, so a new way of writing an icon cannot slip past it.

const SRC = path.resolve(__dirname, '../..')
const CLASS = 'material-symbols-outlined'
const SUBSET_LIST = path.join(__dirname, 'material-symbols.txt')

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return sourceFiles(full)
    return /\.(tsx?|jsx?)$/.test(entry.name) && !/\.test\./.test(entry.name) ? [full] : []
  })
}

/** Index just past the `>` that closes the opening tag, skipping braces and quoted strings. */
function endOfOpeningTag(text: string, from: number): number {
  let depth = 0
  let quote: string | null = null
  for (let i = from; i < text.length; i++) {
    const c = text[i]
    if (quote) {
      if (c === quote && text[i - 1] !== '\\') quote = null
    } else if (c === '"' || c === "'" || c === '`') {
      quote = c
    } else if (c === '{') {
      depth++
    } else if (c === '}') {
      depth--
    } else if (c === '>' && depth === 0) {
      return i + 1
    }
  }
  return -1
}

interface Usage { file: string; names: string[]; problem?: string }

function usagesIn(file: string): Usage[] {
  const text = fs.readFileSync(file, 'utf8')
  const rel = path.relative(SRC, file)
  const usages: Usage[] = []
  const attribute = new RegExp(`className=(["'])[^"']*\\b${CLASS}\\b[^"']*\\1`, 'g')
  let match: RegExpExecArray | null
  let read = 0
  while ((match = attribute.exec(text))) {
    read++
    const open = endOfOpeningTag(text, match.index + match[0].length)
    const close = open < 0 ? -1 : text.indexOf('</', open)
    const content = close < 0 ? '' : text.slice(open, close).trim()
    if (/^[a-z0-9_]+$/.test(content)) {
      usages.push({ file: rel, names: [content] })
    } else if (/^\{[\s\S]*\}$/.test(content)) {
      // The names are the string literals the expression can yield; a literal it compares against
      // (`a.type === 'window' ? …`) is not one.
      const literals = [...content.matchAll(/(['"])([a-z0-9_]+)\1/g)]
        .filter(m => !/[!=]==?\s*$/.test(content.slice(0, m.index)))
        .map(m => m[2])
      const variable = /^\{\s*([A-Za-z_$][\w$]*)\s*\}$/.exec(content)?.[1]
      if (literals.length > 0) {
        usages.push({ file: rel, names: literals })
      } else if (variable) {
        // `{icon}`: the names are the `icon: '…'` entries of the list it is drawn from, in this file.
        const listed = [...text.matchAll(new RegExp(`\\b${variable}\\s*:\\s*(['"])([a-z0-9_]+)\\1`, 'g'))].map(m => m[2])
        usages.push(listed.length > 0
          ? { file: rel, names: listed }
          : { file: rel, names: [], problem: `icon taken from {${variable}}, and no "${variable}: '…'" entry in the file` })
      } else {
        usages.push({ file: rel, names: [], problem: `icon taken from an expression with no name in it: ${content}` })
      }
    } else {
      usages.push({ file: rel, names: [], problem: `unreadable icon content: ${content.slice(0, 80)}` })
    }
  }
  // Every mention of the class is either one read above or a style rule for it.
  const mentions = text.split(CLASS).length - 1
  const styleRules = (text.match(new RegExp(`\\.${CLASS}\\b`, 'g')) || []).length
  if (mentions !== read + styleRules) {
    usages.push({ file: rel, names: [], problem: `${mentions - read - styleRules} use(s) of the icon class in a form this check does not read` })
  }
  return usages
}

describe('bundled Material Symbols subset', () => {
  const usages = sourceFiles(SRC).flatMap(usagesIn)
  const subset = new Set(fs.readFileSync(SUBSET_LIST, 'utf8').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#')))

  it('finds the icons the application draws', () => {
    // A floor, so that a change that stops this check reading the source shows.
    expect(usages.length).toBeGreaterThan(70)
  })

  it('reads every icon the source draws', () => {
    expect(usages.filter(u => u.problem).map(u => `${u.file}: ${u.problem}`)).toEqual([])
  })

  it('has every icon name the source uses', () => {
    const used = new Set(usages.flatMap(u => u.names))
    const missing = [...used].filter(name => !subset.has(name)).sort()
    // To add one: python3 scripts/subset-material-symbols.py <source font> <name> … (see the script).
    expect(missing, 'icon names missing from src/shared/fonts/material-symbols.txt and the bundled font').toEqual([])
  })
})
