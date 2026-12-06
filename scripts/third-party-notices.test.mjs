// @vitest-environment node
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { describePackage, noticesText, packageDirOf, readmeLicenceSection } from './third-party-notices.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

describe('the package a bundled module belongs to', () => {
  it('is the folder directly under node_modules', () => {
    expect(packageDirOf('/w/node_modules/react/cjs/react.production.min.js')).toBe('/w/node_modules/react')
  })
  it('takes two levels for a scoped name', () => {
    expect(packageDirOf('/w/node_modules/@react-three/fiber/dist/index.js')).toBe('/w/node_modules/@react-three/fiber')
  })
  it('is the innermost package when one sits in another package\'s node_modules', () => {
    expect(packageDirOf('/w/node_modules/@react-three/drei/node_modules/@scope/x/a.js')).toBe('/w/node_modules/@react-three/drei/node_modules/@scope/x')
    expect(packageDirOf('/w/node_modules/a/node_modules/b/lib/c.js')).toBe('/w/node_modules/a/node_modules/b')
  })
  it('is found through the bundler\'s virtual-module prefix, a query and Windows separators', () => {
    expect(packageDirOf('\0/w/node_modules/scheduler/index.js?commonjs-module')).toBe('/w/node_modules/scheduler')
    expect(packageDirOf('C:\\w\\node_modules\\three\\build\\three.module.js')).toBe('C:/w/node_modules/three')
  })
  it('is found under the target of a linked node_modules, whatever that folder is called', () => {
    expect(packageDirOf('/shared/modules-x/zustand/index.js', ['/shared/modules-x'])).toBe('/shared/modules-x/zustand')
    expect(packageDirOf('/shared/modules-x/@a/b/index.js', ['/shared/modules-x/'])).toBe('/shared/modules-x/@a/b')
  })
  it('is none for the application\'s own modules and the bundler\'s helpers', () => {
    expect(packageDirOf('/w/src/library/mount.ts')).toBeNull()
    expect(packageDirOf('\0commonjsHelpers.js')).toBeNull()
  })
})

describe('what is written of a package', () => {
  it('carries the name, version, licence and licence text of an installed package', () => {
    const react = describePackage(path.join(root, 'node_modules', 'react'))
    expect(react.name).toBe('react')
    expect(react.licence).toBe('MIT')
    expect(react.files.map(f => f.name)).toContain('LICENSE')
    expect(react.files[0].text).toMatch(/Permission is hereby granted/)
    const fiber = describePackage(path.join(root, 'node_modules', '@react-three', 'fiber'))
    expect(fiber.name).toBe('@react-three/fiber')
  })

  it('names the licence and author of a package that ships no licence file', () => {
    const text = noticesText([
      { name: 'a', version: '1.0.0', licence: 'MIT', author: 'Someone', files: [] },
      { name: 'b', version: '2.0.0', licence: 'ISC', author: null, files: [{ name: 'LICENSE', text: 'ISC text\n' }] },
    ], 'Title')
    expect(text).toMatch(/^Title\n/)
    expect(text).toMatch(/\na 1\.0\.0\nLicense: MIT\nAuthor: Someone\nThe package ships no licence file/)
    expect(text).toMatch(/\nb 2\.0\.0\nLicense: ISC\n-{80}\nISC text\n/)
    expect(text).toMatch(/2 packages\./)
  })
})

describe('the licence section of a readme', () => {
  it('runs from its heading to the next heading of the same level or higher', () => {
    const text = '# x\n\nintro\n\n## Licensing\n\nCopyright 2020 Someone\n\n### Details\n\nmore\n\n## Other\n\nnot this'
    expect(readmeLicenceSection(text)).toBe('## Licensing\n\nCopyright 2020 Someone\n\n### Details\n\nmore')
  })
  it('is none when the readme has no such heading', () => {
    expect(readmeLicenceSection('# x\n\nnothing about it')).toBeNull()
  })
})
