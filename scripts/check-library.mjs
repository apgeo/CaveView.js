// Checks a built library folder: that it holds what a host needs, and nothing a host must not
// get. The viewer in a host page keeps to the server it was served from, and the library build is
// made without the code that would do otherwise, so none of the following may be found in it:
// - the address of a map, terrain or tile service, of a public proxy, or of Google, or a tile
//   address template;
// - the application's own map-forwarding routes;
// - the browser's storage, a message box of the browser, or a way to send data off the page that
//   is not an ordinary request (a beacon, a socket, an event stream, a broadcast, a cookie);
// - the application's ways of talking to the page around it as a page of its own: messages to the
//   window that framed or opened it, its own address, the browser's history, a reload, its
//   privacy page;
// - the globals three sets and reads on the page when it is loaded;
// - a style element made by script (the viewer's styles are its own stylesheets, which a page's
//   policy can name), the reader's position, or a request made by setting an image's or the page's
//   address.
// Any address at all must be one of a short list of exact addresses that are never requested, and
// an address whose server is put together while the viewer runs, or is left to the page's
// protocol, cannot be on it.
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
// page sends requests to, or a way it stores, interrupts or reaches beyond the element it is
// mounted in.
const FORBIDDEN = [
  // public proxies
  'allorigins', 'corsproxy', 'codetabs', 'thingproxy',
  // map, terrain and tile services
  'skgeodesy', 'freemap.sk', 'geology.sk', 'mapbox.com', 'api.mapbox', 'tiles.mapbox', 'inspirews', 'opentopomap', 'arcgis', 'openstreetmap',
  'TileMatrix', '{quadkey}', '{bbox-epsg', 'GetMap', 'GetCoverage', 'GetCapabilities',
  // Google: sign-in, Drive, Maps, fonts
  'accounts.google', 'googleapis', 'maps.google', 'gsi/client', 'gstatic',
  // the application's map-forwarding routes
  'map-proxy.php', '/wms-proxy/', '/xyz-proxy/', '/wcs-proxy/',
  // storage
  'indexedDB', 'localStorage', 'sessionStorage', 'caveview-map-tile-cache', 'cv-language', 'document.cookie',
  // ways out that are not an ordinary request
  'sendBeacon', 'WebSocket', 'EventSource', 'BroadcastChannel', 'SharedWorker', 'serviceWorker', 'RTCPeerConnection',
  // the page around the viewer, as the application talks to it when it is the page
  'lochviewer:', 'window.parent', 'window.top', '.opener', 'window.open(', 'location.search', 'location.hash', 'location.reload',
  'location.assign', 'location.replace', 'pushState', 'replaceState', 'document.domain', 'privacy.html',
  // page globals of three, which a host page with a three of its own would see set or read
  '__THREE__', '__THREE_DEVTOOLS__',
]
// A call of a message box of the browser, however it is reached.
const DIALOG_CALL = /(?<![\w$.])(?:window\.|globalThis\.|self\.)?(alert|confirm|prompt)\s*\(/g
// A tile address template: two of the place holders a tile service fills in, close together.
// A template literal's own `${x}` is not one.
const TILE_TEMPLATE = /(?<!\$)\{-?[sxyz]\}[^\n]{0,60}?(?<!\$)\{-?[xyz]\}/g
// The start of an address, its slashes written plainly or escaped as in a JSON text.
const ADDRESS = /\b(?:https?|wss?):(?:\/\/|\\\/\\\/)/gi
// An address that keeps the page's protocol (`"//host/…"`), in a quoted text.
const PROTOCOL_RELATIVE = /["'`]\s*(?:\/\/|\\\/\\\/)/g
// What is found by its shape rather than by one word, each with what it is.
const SHAPES = [
  // `url(//host/…)` in a stylesheet's text, unquoted or quoted, an `@font-face` source included.
  [/\burl\(\s*\\?["']?\s*(?:\/\/|\\\/\\\/)/g, "names an address that keeps the page's protocol in a stylesheet"],
  // A message to the window around the page, by any name for it.
  [/(?<![\w$.])(?:parent|top|opener|frames)\b[^;]{0,20}postMessage/g, 'sends a message to a window around the page'],
  [/\b(?:self|window|globalThis)\.(?:parent|top|opener|frames)\b/g, 'reaches a window around the page'],
  // A style element made by script: the policy of a host page that allows only stylesheets of
  // its own server refuses it.
  [/\bcreateElement\(\s*["'`]style["'`]\s*[,)]/g, 'makes a style element'],
  [/\bcreateElementNS\([^,()]{0,80},\s*["'`]style["'`]\s*[,)]/g, 'makes a style element'],
  [/\bgeolocation\b/g, "asks for the reader's position"],
  // Requests that are not made by the viewer's ordinary means: an image fetched for its address
  // alone, the page sent to another address, the page's name read or set.
  [/\bnew Image\s*(?:\(\s*\))?\s*\)?\.src\s*=(?!=)/g, "sends a request by an image's address"],
  [/\blocation\.href\s*=(?!=)/g, 'sends the page to another address'],
  [/\bwindow\.name\b/g, "uses the page's name"],
]

// Addresses that may stand in the build, exactly, each with why: none is ever requested by the
// viewer. Each runs at least to the slash after its server, so nothing can be added to the server.
const ALLOWED_ADDRESSES = {
  'http://www.w3.org/1999/xhtml': 'an XML namespace name, which is an identifier',
  'http://www.w3.org/2000/svg': 'an XML namespace name, which is an identifier',
  'http://www.w3.org/1999/xlink': 'an XML namespace name, which is an identifier',
  'http://www.w3.org/XML/1998/namespace': 'an XML namespace name, which is an identifier',
  'http://www.w3.org/1998/Math/MathML': 'an XML namespace name, which is an identifier',
  'https://reactjs.org/docs/error-decoder.html?invariant=': "the address React's error messages point a developer to",
  'https://github.com/geotiffjs/geotiff.js/issues': "the address in the TIFF reader's error messages",
  'https://github.com/react-spring/react-use-measure/#resize-observer-polyfills': 'the address in a message of the element-size helper',
  'https://discourse.threejs.org/t/updates-to-lighting-in-three-js-r155/53733': 'an address in a three.js warning',
  'https://docs.pmnd.rs/react-three-fiber/api/objects#using-3rd-party-objects-declaratively': 'an address in a react-three-fiber message',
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
  [/^assets\/terrainShading\.worker-[\w-]+\.js$/, 'the worker that shades a terrain surface'],
  [/^assets\/InterVariable-[\w-]+\.woff2$/, 'the text font'],
  [/^assets\/JetBrainsMono-[\w-]+\.woff2$/, 'the figures font'],
  [/^assets\/MaterialSymbolsOutlined-subset-[\w-]+\.woff2$/, 'the icon font'],
  [/^assets\/cave_limestone\.webp$/, 'the wall texture'],
  [/^licenses\/LICENSE-LochViewer\.txt$/, "the viewer's licence"],
  [/^licenses\/THIRD-PARTY-NOTICES\.txt$/, 'the licence notices of the libraries compiled into it'],
  [/^licenses\/LICENSE-Apache-2\.0\.txt$/, 'the Apache licence text, which a bundled package ships no copy of'],
]
for (const [pattern, what] of required) {
  if (!names.some(name => pattern.test(name))) problems.push(`missing: ${what} (${pattern})`)
}
// The notices are written from the modules the bundler put into the build. A build that lost the
// plugin writing them, or one that saw none of the libraries, would not name these.
const noticesFile = path.join(folder, 'licenses', 'THIRD-PARTY-NOTICES.txt')
if (fs.existsSync(noticesFile)) {
  const notices = fs.readFileSync(noticesFile, 'utf8')
  const named = new Set(Array.from(notices.matchAll(/^={80}\n(\S+) \S+\nLicense: \S/gm), match => match[1]))
  const absent = ['react', 'react-dom', 'scheduler', 'three', '@react-three/fiber', '@react-three/drei'].filter(name => !named.has(name))
  if (absent.length) problems.push(`licenses/THIRD-PARTY-NOTICES.txt does not name ${absent.join(', ')}`)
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
// Nor has the surface export, which writes a surface out georeferenced, or its worker.
if (names.some(name => /terrainExport/i.test(name))) problems.push('holds the surface export')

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
  const around = at => text.slice(Math.max(0, at - 40), at + 80).replace(/\s+/g, ' ')
  for (const match of text.matchAll(ADDRESS)) {
    if (!Object.keys(ALLOWED_ADDRESSES).some(address => text.startsWith(address, match.index))) {
      problems.push(`${name}: names an address that is not on the list of addresses that are never requested (…${around(match.index)}…)`)
    }
  }
  for (const match of text.matchAll(PROTOCOL_RELATIVE)) {
    problems.push(`${name}: names an address that keeps the page's protocol (…${around(match.index)}…)`)
  }
  for (const match of text.matchAll(TILE_TEMPLATE)) {
    problems.push(`${name}: holds a tile address template (…${around(match.index)}…)`)
  }
  for (const [shape, what] of SHAPES) {
    for (const match of text.matchAll(shape)) problems.push(`${name}: ${what} (…${around(match.index)}…)`)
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
