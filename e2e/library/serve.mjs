// A plain file server for the checks of the built library: no bundler, no transforms, so what a
// check sees is what a host's own server would hand out.
//
//   node e2e/library/serve.mjs [--port 5306] [--library dist-library]
//
//   /lib/…           the built library folder
//   /files/…         the same folder under a second address, for a host that keeps the viewer's
//                    files apart from its script (the `assetBase` option)
//   /e2e/host/…      the host test page
//   /…               the application's sample models (public/)
//
// A page asked for with `?csp=1` comes with the content security policy a careful host would set,
// under which the library has to work: everything from the page's own server only.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const flag = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`)
  return at > 0 ? process.argv[at + 1] : fallback
}
const port = Number(flag('port', process.env.LOCHVIEWER_E2E_PORT || 5306))
const library = path.resolve(root, flag('library', process.env.LOCHVIEWER_LIBRARY_DIR || 'dist-library'))

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.ts': 'text/plain; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.lox': 'application/octet-stream', '.3d': 'application/octet-stream', '.ply': 'application/octet-stream', '.tif': 'image/tiff',
}

export const CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  // The viewer's own rules are put into its shadow root by script, as an adopted stylesheet, and
  // its inline layout is set through the style object: neither needs 'unsafe-inline'.
  "style-src 'self'",
  "font-src 'self'",
  // Pictures a model carries are shown from the bytes already in the page.
  "img-src 'self' blob: data:",
  "worker-src 'self'",
  "connect-src 'self' blob:",
].join('; ')

const MOUNTS = [
  ['/lib/', library],
  ['/files/', library],
  ['/e2e/host/', path.join(root, 'e2e', 'host')],
  ['/', path.join(root, 'public')],
]

const server = http.createServer((request, response) => {
  const url = new URL(request.url, `http://${request.headers.host}`)
  const pathname = decodeURIComponent(url.pathname)
  const mount = MOUNTS.find(([prefix]) => pathname.startsWith(prefix))
  const file = path.normalize(path.join(mount[1], pathname.slice(mount[0].length)))
  if (!file.startsWith(mount[1]) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    response.writeHead(404, { 'Content-Type': 'text/plain' })
    response.end('not found')
    return
  }
  const headers = { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' }
  // The library may be imported by a page of another origin (the same server under another name),
  // as from a shared server of scripts: a module script from elsewhere loads only when its server
  // allows it.
  if (mount[0] === '/lib/') headers['Access-Control-Allow-Origin'] = '*'
  if (path.extname(file) === '.html' && url.searchParams.get('csp') === '1') headers['Content-Security-Policy'] = CONTENT_SECURITY_POLICY
  response.writeHead(200, headers)
  fs.createReadStream(file).pipe(response)
})
server.listen(port, '127.0.0.1', () => console.log(`serving ${library} at http://127.0.0.1:${port}/lib/`))
