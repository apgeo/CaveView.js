import { defineConfig, mergeConfig } from 'vite'
import base from './vite.config'

// The library build: the viewer as a module a host page imports (`mount`), beside the files it
// fetches by itself (workers, fonts, lazily loaded parts). It differs from the application build in
// three ways:
// - it holds no code that talks to a map service, a terrain service, a public proxy or Google
//   (`__LV_LIBRARY__` switches that code off, and the bundler then leaves it out);
// - every address in it is relative, so the folder can be served from anywhere (`base: './'`);
// - nothing of `public/` goes into it: the sample models and the map proxy are the application's.
//   The one published file the viewer draws with (`assets/cave_limestone.png`) is copied in by
//   scripts/build-library.mjs.
type ManualChunks = (id: string) => string | undefined
const baseOutput = base.build?.rollupOptions?.output
const vendorChunks = (Array.isArray(baseOutput) ? undefined : baseOutput?.manualChunks) as ManualChunks

export default mergeConfig(base, defineConfig({
  base: './',
  publicDir: false,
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
