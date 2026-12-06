// Checks a built library folder: that it holds what a host needs, and nothing a host must not
// get. The viewer in a host page keeps to the server it was served from, and the library build is
// made without the code that would do otherwise, so none of the following may be found in it:
// - the address of a map, terrain or tile service, of a public proxy, or of Google;
// - the application's own map-forwarding routes;
// - the browser's storage, or a message box of the browser.
// Any address at all must be on a short list of ones that are never requested.
//
//   node scripts/check-library.mjs [<folder>]      (default: dist-library)
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const folder = path.resolve(process.argv[2] ?? path.join(root, 'dist-library'))
const problems = []

// Never part of a library build, whatever the context: each is a place the application as the
// page sends requests to, or a way it stores or interrupts.
const FORBIDDEN = [
  // public proxies
  'allorigins', 'corsproxy', 'codetabs', 'thingproxy',
  // map, terrain and tile services
  'skgeodesy', 'freemap.sk', 'geology.sk', 'mapbox.com', 'api.mapbox', 'tiles.mapbox', 'inspirews',
  // Google: sign-in, Drive, Maps, fonts
  'accounts.google', 'googleapis', 'maps.google', 'gsi/client', 'gstatic',
  // the application's map-forwarding routes
  'map-proxy.php', '/wms-proxy/', '/xyz-proxy/', '/wcs-proxy/',
  // storage
  'indexedDB', 'localStorage', 'sessionStorage', 'caveview-map-tile-cache', 'cv-language',
]
// A call of a message box of the browser, however it is reached.
const DIALOG_CALL = /(?<![\w$.])(?:window\.|globalThis\.|self\.)?(alert|confirm|prompt)\s*\(/g

// Addresses that may stand in the build, each with why: none is ever requested by the viewer.
const ALLOWED_HOSTS = {
  'www.w3.org': 'XML namespace names (SVG, XHTML, MathML), which are identifiers',
  'reactjs.org': "the address React's error messages point a developer to",
  'react.dev': "the address React's error messages point a developer to",
  'github.com': "addresses in the bundled libraries' error and deprecation messages",
  'discourse.threejs.org': "an address in a three.js warning",
  'docs.pmnd.rs': "an address in a react-three-fiber message",
  'loch.sss.sk': "the help window's credit line, opened only by a person; it names the published application, nothing about the model",
}

function listFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory() ? listFiles(path.join(dir, entry.name)) : [path.join(dir, entry.name)])
}

if (!fs.existsSync(folder)) {
  console.error(`${folder}: no such folder`)
  process.exit(1)
}
const files = listFiles(folder)
const relative = file => path.relative(folder, file).split(path.sep).join('/')
const names = files.map(relative)

// ── what must be there ─────────────────────────────────────────────────────────
const required = [
  [/^lochviewer\.js$/, 'the module a host imports'],
  [/^lochviewer\.d\.ts$/, 'its type declarations'],
  [/^assets\/viewer-[\w-]+\.js$/, 'the viewer itself'],
  [/^assets\/parser\.worker-[\w-]+\.js$/, 'the worker that reads a model'],
  [/^assets\/splayWall\.worker-[\w-]+\.js$/, 'the worker that builds passage walls'],
  [/^assets\/InterVariable-[\w-]+\.woff2$/, 'the text font'],
  [/^assets\/JetBrainsMono-[\w-]+\.woff2$/, 'the figures font'],
  [/^assets\/MaterialSymbolsOutlined-subset-[\w-]+\.woff2$/, 'the icon font'],
  [/^assets\/cave_limestone\.png$/, 'the wall texture'],
  [/^licenses\/LICENSE-LochViewer\.txt$/, "the viewer's licence"],
]
for (const [pattern, what] of required) {
  if (!names.some(name => pattern.test(name))) problems.push(`missing: ${what} (${pattern})`)
}
// A published build splits the libraries it is made of into chunks of their own; a build made
// through a linked node_modules silently does not.
const vendors = ['vendor-react', 'vendor-r3f', 'vendor-three', 'vendor-geo']
const missingVendors = vendors.filter(vendor => !names.some(name => new RegExp(`^assets/${vendor}-[\\w-]+\\.js$`).test(name) && fs.statSync(path.join(folder, name)).size > 1000))
if (missingVendors.length && !process.argv.includes('--allow-unsplit')) {
  problems.push(`not split off: ${missingVendors.join(', ')} — build from a clean clone with its own npm ci (or pass --allow-unsplit for a build that is only tried out)`)
}
// Terrain from Mapbox comes with a library of its own, which has no place here.
if (names.some(name => /vendor-mapbox-terrain|three-geo|MapboxTerrain/.test(name))) problems.push('holds the Mapbox terrain part')

// ── what must not be there ─────────────────────────────────────────────────────
const TEXT = /\.(js|mjs|css|html|json|map|ts|txt|svg)$/
for (const file of files) {
  if (!TEXT.test(file)) continue
  const name = relative(file)
  if (name.startsWith('licenses/')) continue
  const text = fs.readFileSync(file, 'utf8')
  for (const word of FORBIDDEN) {
    const at = text.indexOf(word)
    if (at >= 0) problems.push(`${name}: holds '${word}' (…${text.slice(Math.max(0, at - 40), at + word.length + 40).replace(/\s+/g, ' ')}…)`)
  }
  if (name.endsWith('.d.ts')) continue
  for (const match of text.matchAll(DIALOG_CALL)) {
    problems.push(`${name}: calls ${match[1]}() (…${text.slice(Math.max(0, match.index - 40), match.index + 40).replace(/\s+/g, ' ')}…)`)
  }
  for (const match of text.matchAll(/\b(?:https?|wss?):\/\/([A-Za-z0-9.-]+)/g)) {
    if (!Object.prototype.hasOwnProperty.call(ALLOWED_HOSTS, match[1])) {
      problems.push(`${name}: names the address ${match[0]}, which is not on the list of addresses that are never requested`)
    }
  }
}

// ── the declarations describe what the module gives ────────────────────────────
const entry = fs.existsSync(path.join(folder, 'lochviewer.js')) ? fs.readFileSync(path.join(folder, 'lochviewer.js'), 'utf8') : ''
const exported = Array.from(entry.matchAll(/export\s*\{([^}]*)\}/g)).flatMap(match => match[1].split(',').map(part => part.trim().split(/\s+as\s+/).pop())).sort()
if (exported.join(',') !== 'API_VERSION,ControllerError,mount') problems.push(`lochviewer.js exports [${exported.join(', ')}], not API_VERSION, ControllerError and mount alone`)

const declarations = path.join(folder, 'lochviewer.d.ts')
if (fs.existsSync(declarations)) {
  // A host's code, written against the declarations alone, must compile; and a mistake in it must not.
  const consumer = path.join(folder, '.check-consumer.ts')
  const mistaken = path.join(folder, '.check-mistaken.ts')
  fs.writeFileSync(consumer, `
import { mount, API_VERSION, ControllerError, type Controller, type LoadedInfo, type StationPick, type ReadyInfo } from './lochviewer'
const controller: Controller = mount(document.body, { chrome: 'full', language: 'en', assetBase: '/viewer/', preserveDrawingBuffer: false, fileControls: false })
const off: () => void = controller.on('station', (pick: StationPick) => { const ref: string | null = pick.ref; void ref })
controller.on('error', event => { const code: string = event.code; void code })
export async function show(bytes: ArrayBuffer): Promise<LoadedInfo> {
  const ready: ReadyInfo = await controller.whenReady()
  if (ready.api !== API_VERSION) throw new ControllerError('unsupported')
  return controller.open({ name: 'cave.lox', bytes })
}
controller.setChrome('none'); controller.setLanguage('sk'); controller.resize(); off(); controller.destroy()
`)
  fs.writeFileSync(mistaken, `
import { mount } from './lochviewer'
mount(document.body, { chrome: 'everything' })
`)
  const compile = file => ts.getPreEmitDiagnostics(ts.createProgram([file], {
    strict: true, noEmit: true, target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, lib: ['lib.esnext.d.ts', 'lib.dom.d.ts'], skipLibCheck: false, types: [],
  })).map(d => ts.flattenDiagnosticMessageText(d.messageText, ' '))
  const errors = compile(consumer)
  if (errors.length) problems.push(`lochviewer.d.ts: a host's code does not compile against it: ${errors.slice(0, 5).join(' | ')}`)
  if (compile(mistaken).length === 0) problems.push('lochviewer.d.ts: a wrong option compiles against it, so it checks nothing')
  fs.rmSync(consumer)
  fs.rmSync(mistaken)
}

// ── the answer ─────────────────────────────────────────────────────────────────
const total = files.reduce((sum, file) => sum + fs.statSync(file).size, 0)
console.log(`${folder}: ${files.length} files, ${(total / 1024 / 1024).toFixed(2)} MB`)
if (problems.length) {
  console.error(`\nThe library build is not fit to publish (${problems.length}):`)
  for (const problem of problems) console.error(`  - ${problem}`)
  process.exit(1)
}
console.log('The library build holds what a host needs and nothing a host must not get.')
