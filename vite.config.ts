/// <reference types="vitest" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

import { execSync } from 'child_process'

let gitCommit = 'dev'
try {
  gitCommit = execSync('git rev-parse --short HEAD').toString().trim()
} catch {
  gitCommit = 'dev'
}
// The day the commit a build is made from was made: for this fork, the day it was last updated.
let gitCommitDate = ''
try {
  gitCommitDate = execSync('git log -1 --format=%cs').toString().trim()
} catch {
  gitCommitDate = ''
}

// https://vitejs.dev/config/
export default defineConfig({
  // The dependency cache lives in the checkout, not in node_modules: several checkouts may share
  // one node_modules through a link, and each would rewrite the others' cache.
  cacheDir: path.resolve(__dirname, '.vite'),
  define: {
    __GIT_COMMIT__: JSON.stringify(gitCommit),
    __GIT_COMMIT_DATE__: JSON.stringify(gitCommitDate),
    __BUILD_DATE__: JSON.stringify(new Date().toISOString().slice(0, 10)),
    // True only in the library build (vite.library.config.ts), which leaves out everything that
    // talks to a map service, a public proxy or Google.
    __LV_LIBRARY__: 'false',
  },
  plugins: [react()],
  worker: { format: 'es' },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@shared': path.resolve(__dirname, './src/shared'),
      '@v1': path.resolve(__dirname, './src/v1'),
      '@v2': path.resolve(__dirname, './src/v2'),
      'THREE': 'three',
    },
    dedupe: ['three'],
  },
  optimizeDeps: {
    // Imported only by a worker, so the dev server finds it when the first model is read and
    // reloads the page to take it in: named here, it is there from the start.
    include: ['three/examples/jsm/loaders/STLLoader'],
    esbuildOptions: {
      define: {
        global: 'globalThis',
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('commonjsHelpers') || id.includes('vite/preload-helper')) return 'vendor-runtime';
          if (!id.includes('node_modules')) return;
          const normalized = id.replace(/\\/g, '/');
          if (normalized.includes('/node_modules/react/') || normalized.includes('/node_modules/react-dom/')) {
            return 'vendor-react';
          }
          if (normalized.includes('/node_modules/@react-three/')) {
            return 'vendor-r3f';
          }
          if (normalized.includes('/node_modules/three/') || normalized.includes('/node_modules/three-mesh-bvh/')) {
            return 'vendor-three';
          }
          if (normalized.includes('/node_modules/three-geo/')) {
            return 'vendor-mapbox-terrain';
          }
          if (normalized.includes('/node_modules/geotiff/')) {
            return 'vendor-geotiff';
          }
          if (normalized.includes('/node_modules/proj4/')) {
            return 'vendor-geo';
          }
        },
      },
    },
  },
  server: {
    proxy: {
      // ZBGIS Ortofoto — GKÚ
      '/wms-proxy/orto': {
        target: 'https://zbgisws.skgeodesy.sk',
        changeOrigin: true,
        rewrite: path => path.replace(/^\/wms-proxy\/orto/, '/zbgis_ortofoto_wms/service.svc/get'),
      },
      // INSPIRE WCS DMR 5.0 (GKÚ SR)
      '/wcs-proxy/el': {
        target: 'https://inspirews.skgeodesy.sk',
        changeOrigin: true,
        rewrite: path => path.replace(/^\/wcs-proxy\/el/, '/geoserver/el/ows'),
      },
      // Geologická mapa — ags.geology.sk (WMS 1.1.1 ArcGIS)
      '/wms-proxy/geology': {
        target: 'https://ags.geology.sk',
        changeOrigin: true,
        rewrite: path => path.replace(/^\/wms-proxy\/geology/, '/arcgis/services/WebServices/GM50/MapServer/WMSServer'),
      },
      // ZBGIS DMR (Digital Terrain Model) — includes Hillshade
      '/wms-proxy/shadow': {
        target: 'https://zbgisws.skgeodesy.sk',
        changeOrigin: true,
        rewrite: path => path.replace(/^\/wms-proxy\/shadow/, '/zbgis_dmr_wms/service.svc/get'),
      },
      // XYZ Tile Proxies for scraping
      '/xyz-proxy/zbgis': {
        target: 'https://zbgis.skgeodesy.sk',
        changeOrigin: true,
        rewrite: path => path.replace(/^\/xyz-proxy\/zbgis/, '/zbgis/rest/services'),
      },
      '/xyz-proxy/freemap-orto': {
        target: 'https://ortofoto.tiles.freemap.sk',
        changeOrigin: true,
        rewrite: path => path.replace(/^\/xyz-proxy\/freemap-orto/, ''),
      },
      '/xyz-proxy/freemap-shading': {
        target: 'https://dmr5-shading.tiles.freemap.sk',
        changeOrigin: true,
        rewrite: path => path.replace(/^\/xyz-proxy\/freemap-shading/, ''),
      },
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    exclude: ['**/node_modules/**', '**/dist/**', '**/e2e/**'],
  },
})
