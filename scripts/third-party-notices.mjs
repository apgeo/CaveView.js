// Writes the licence notices of every library whose code is compiled into a build, into one text
// file of that build. MIT, ISC and their like ask that a library's copyright and permission notice
// travel with every copy of it, and a minified chunk keeps none of the comments that carried them;
// the notices are therefore gathered from what the bundler actually put into the output, rather than
// from a list kept by hand, which would drift from the dependencies.
//
// The workers are bundled apart from the page's chunks, each by a bundler run of its own, and the
// modules they hold are not seen from the page's bundle. `thirdPartyNotices()` therefore returns two
// plugins sharing one record: `worker` goes into the worker builds and only records, `main` goes into
// the page's build, records its own chunks and writes the file. The workers are bundled while the
// page's modules are loaded, so they have all been recorded by the time the page's build is written.
import fs from 'node:fs'
import path from 'node:path'

const BUNDLER_HELPER = /^\0(?:vite\/|commonjsHelpers)/
const LICENCE_FILE = /^(licen[cs]e|copying|notice)(?:$|[.\-_])/i

function slashes(file) {
  return file.replace(/\\/g, '/')
}

// The folder of the package a module belongs to, or null for a module that belongs to none. The
// package is the one directly under the last `node_modules` of the module's path (a dependency of a
// dependency may sit in a `node_modules` of its own inside the first), one level further for a
// scoped name. `nodeModulesDirs` names further folders that stand for a `node_modules`: a checkout
// whose `node_modules` is a link sees its modules under the link's target, whatever that is called.
export function packageDirOf(id, nodeModulesDirs = []) {
  const file = slashes(id.replace(/^\0/, '').replace(/\?.*$/, ''))
  let base = null
  const at = file.lastIndexOf('/node_modules/')
  if (at >= 0) base = file.slice(0, at + '/node_modules/'.length)
  for (const dir of nodeModulesDirs) {
    const prefix = `${slashes(dir).replace(/\/$/, '')}/`
    if (file.startsWith(prefix) && (base === null || prefix.length > base.length)) base = prefix
  }
  if (base === null) return null
  const parts = file.slice(base.length).split('/')
  const name = parts[0].startsWith('@') ? parts.slice(0, 2).join('/') : parts[0]
  if (!name || (parts[0].startsWith('@') && parts.length < 2)) return null
  return base + name
}

function licenceId(manifest) {
  const { license, licenses } = manifest
  if (typeof license === 'string' && license.trim()) return license.trim()
  if (license && typeof license === 'object' && typeof license.type === 'string') return license.type
  if (Array.isArray(licenses) && licenses.length) {
    const ids = licenses.map(entry => (typeof entry === 'string' ? entry : entry?.type)).filter(Boolean)
    if (ids.length) return ids.length === 1 ? ids[0] : `(${ids.join(' OR ')})`
  }
  return null
}

function person(author) {
  if (!author) return null
  if (typeof author === 'string') return author
  return [author.name, author.email && `<${author.email}>`].filter(Boolean).join(' ') || null
}

// The licence section of a package's readme, for a package that ships no licence file: it is where
// such a package states its copyright and the terms it is under, if anywhere.
export function readmeLicenceSection(text) {
  const heading = /^(#{1,6})\s*licen[cs](?:e|ing)\b.*$/im.exec(text)
  if (!heading) return null
  const rest = text.slice(heading.index + heading[0].length)
  const next = new RegExp(`^#{1,${heading[1].length}}\\s`, 'm').exec(rest)
  const body = (next ? rest.slice(0, next.index) : rest).trim()
  return body ? `${heading[0].trim()}\n\n${body}` : null
}

// What the notices file says of one package folder.
export function describePackage(dir) {
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'))
  const files = fs.readdirSync(dir, { withFileTypes: true })
    .filter(entry => entry.isFile() && LICENCE_FILE.test(entry.name))
    .map(entry => entry.name)
    .sort()
  const readme = files.length ? undefined : fs.readdirSync(dir).find(name => /^readme(\.md|\.markdown|\.txt)?$/i.test(name))
  return {
    readmeLicence: readme ? readmeLicenceSection(fs.readFileSync(path.join(dir, readme), 'utf8')) : null,
    name: manifest.name,
    version: manifest.version,
    licence: licenceId(manifest),
    author: person(manifest.author),
    files: files.map(name => ({ name, text: fs.readFileSync(path.join(dir, name), 'utf8') })),
  }
}

const RULE = '='.repeat(80)
const THIN = '-'.repeat(80)

export function noticesText(packages, title) {
  const blocks = packages.map(p => {
    const head = [`${p.name} ${p.version}`, `License: ${p.licence}`]
    if (p.files.length === 0) {
      head.push(`Author: ${p.author ?? '(not stated)'}`)
      head.push('The package ships no licence file; the licence named above applies to it.')
      if (p.readmeLicence) head.push(`${THIN}\nFrom the package's readme:\n\n${p.readmeLicence}`)
    }
    const texts = p.files.map(f => (p.files.length > 1 ? `[${f.name}]\n` : '') + f.text.trimEnd())
    return [RULE, ...head, ...(texts.length ? [THIN, texts.join(`\n\n${THIN}\n`)] : [])].join('\n')
  })
  return `${title}\n\nThis file names every third-party package whose code is compiled into this build,\n` +
    `with its version, its licence and the licence text it is published with.\n` +
    `${packages.length} packages.\n\n${blocks.join('\n\n')}\n${RULE}\n`
}

export function thirdPartyNotices({ root, fileName = 'licenses/THIRD-PARTY-NOTICES.txt', title }) {
  const linked = []
  try {
    const real = fs.realpathSync(path.join(root, 'node_modules'))
    if (slashes(real) !== slashes(path.join(root, 'node_modules'))) linked.push(real)
  } catch { /* no node_modules: nothing is linked */ }

  const dirs = new Set()
  function record(bundle) {
    for (const output of Object.values(bundle)) {
      if (output.type !== 'chunk') continue
      for (const [id, info] of Object.entries(output.modules)) {
        // A module of which nothing was kept contributes no code.
        if (info.renderedLength === 0) continue
        const dir = packageDirOf(id, linked)
        if (dir) dirs.add(dir)
        // The bundler's own helpers, which it writes into the output under names of no file: Vite's,
        // and the module-format helpers of the Rollup plugin that Vite ships inside itself (Vite's
        // licence file carries the licences of what it ships).
        else if (BUNDLER_HELPER.test(id)) dirs.add(path.join(root, 'node_modules', 'vite'))
      }
    }
  }

  return {
    worker: {
      name: 'lochviewer:third-party-notices-worker',
      apply: 'build',
      generateBundle(_options, bundle) { record(bundle) },
    },
    main: {
      name: 'lochviewer:third-party-notices',
      apply: 'build',
      buildStart() { dirs.clear() },
      generateBundle(_options, bundle) {
        record(bundle)
        const byKey = new Map()
        for (const dir of dirs) {
          const p = describePackage(dir)
          if (!p.licence) this.error(`${p.name ?? dir} is compiled into the build but its package.json names no licence (${dir})`)
          byKey.set(`${p.name}@${p.version}`, p)
        }
        const packages = [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name, 'en') || a.version.localeCompare(b.version, 'en'))
        if (packages.length === 0) this.error('no third-party package was found in the build, which cannot be right')
        this.emitFile({ type: 'asset', fileName, source: noticesText(packages, title) })
      },
    },
  }
}
