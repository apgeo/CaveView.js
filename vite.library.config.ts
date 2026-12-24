import { defineConfig, mergeConfig, type Plugin } from 'vite'
import base from './vite.config'
import { thirdPartyNotices } from './scripts/third-party-notices.mjs'

// The library build: the viewer as a module a host page imports (`mount`), beside the files it
// fetches by itself (workers, fonts, lazily loaded parts). It differs from the application build in
// three ways:
// - it holds no code that talks to a map service, a terrain service, a public proxy or Google
//   (`__LV_LIBRARY__` switches that code off, and the bundler then leaves it out);
// - every address in it is relative, so the folder can be served from anywhere (`base: './'`);
// - nothing of `public/` goes into it: the sample models and the map proxy are the application's.
//   The one published file the viewer draws with (`assets/cave_limestone.webp`) is copied in by
//   scripts/build-library.mjs.
// - three keeps to itself: as published, it records its version in a global of the page
//   (`window.__THREE__`) and warns in the console when another copy has set it first, which a host
//   page with a three of its own (or a second viewer library) sees on every mount. The library's
//   copy is built without those lines and without the call to the browser's three.js developer
//   tools; nothing else of three reads that global.
type ManualChunks = (id: string) => string | undefined

// The lines that set and read the global, and every test for the developer tools' global, which is
// then never true.
const THREE_GLOBAL = /if\s*\(\s*typeof window !== 'undefined'\s*\)\s*\{\s*if\s*\(\s*window\.__THREE__\s*\)\s*\{[^]*?\}\s*else\s*\{[^]*?\}\s*\}/
const THREE_DEVTOOLS = /typeof __THREE_DEVTOOLS__ !== 'undefined'/g

function threeKeepsToItself(): Plugin {
  return {
    name: 'lochviewer:three-keeps-to-itself',
    transform(code, id) {
      if (!/[\\/]three[\\/]build[\\/]three\.module\.js$/.test(id)) return null
      // A three whose lines read otherwise stops the build rather than slipping through.
      if (!THREE_GLOBAL.test(code)) this.error(`three's lines that set window.__THREE__ were not found in ${id}`)
      if (!THREE_DEVTOOLS.test(code)) this.error(`three's tests for __THREE_DEVTOOLS__ were not found in ${id}`)
      return { code: code.replace(THREE_GLOBAL, '').replace(THREE_DEVTOOLS, 'false'), map: null }
    },
  }
}
// The surface export writes a surface out georeferenced, a terrain download the library never
// offers; the sidebar leaves it out under `__LV_LIBRARY__`. That alone does not keep it out of the
// folder: the bundler builds and emits a worker as soon as it reads the code that starts one, before
// it learns that nothing calls that code. So the library reads an empty panel in its place.
function leaveOutSurfaceExport(): Plugin {
  return {
    name: 'lochviewer:leave-out-surface-export',
    enforce: 'pre',
    load(id) {
      if (!/[\\/]NavigationSidebar[\\/]TerrainExportPanel\.tsx$/.test(id)) return null
      return 'export function TerrainExportPanel(_props: unknown) { return null }\n'
    },
  }
}
// The licence notices of every library compiled into the folder, the workers' included, in
// licenses/THIRD-PARTY-NOTICES.txt.
const notices = thirdPartyNotices({ root: __dirname, title: 'LochViewer library: third-party notices' })

const baseOutput = base.build?.rollupOptions?.output
const vendorChunks = (Array.isArray(baseOutput) ? undefined : baseOutput?.manualChunks) as ManualChunks

export default mergeConfig(base, defineConfig({
  base: './',
  publicDir: false,
  plugins: [leaveOutSurfaceExport(), threeKeepsToItself(), notices.main],
  worker: { plugins: () => [threeKeepsToItself(), notices.worker] },
  define: {
    __LV_LIBRARY__: 'true',
  },
  build: {
    outDir: 'dist-library',
    emptyOutDir: true,
    // A part that is loaded later is simply imported when it is needed. The bundler's own way of
    // fetching such parts ahead puts link elements into the document's head, which is the host's.
    modulePreload: false,
    rollupOptions: {
      input: { lochviewer: 'src/library/index.ts' },
      // The entry is a module others import from: its exports are what the build is for.
      preserveEntrySignatures: 'exports-only',
      output: {
        entryFileNames: '[name].js',
        // The viewer itself goes into a chunk of its own, so that the entry file holds nothing but
        // the library's exports and knows its own address: the files built beside it are found
        // from there.
        manualChunks(id: string) {
          const vendor = vendorChunks(id)
          if (vendor) return vendor
          if (id.replace(/\\/g, '/').endsWith('/src/library/mount.ts')) return 'viewer'
        },
      },
    },
  },
}))
