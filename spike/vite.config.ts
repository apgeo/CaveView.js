import { defineConfig, mergeConfig } from 'vite'
import fs from 'fs'
import path from 'path'
import base from '../vite.config'

// The test page's dev server: a port and a dependency cache of its own, because
// node_modules is a link shared with other checkouts whose dev servers may be running.
const root = path.resolve(__dirname, '..')
const cacheDir = process.env.SPIKE_VITE_CACHE || path.join(root, 'spike', '.vite-cache')

export default mergeConfig(base, defineConfig({
  root,
  cacheDir,
  server: {
    host: '127.0.0.1',
    port: 5302,
    strictPort: true,
    fs: { allow: [root, fs.realpathSync(path.join(root, 'node_modules')), cacheDir] },
  },
}))
