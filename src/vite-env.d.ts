/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_GOOGLE_CLIENT_ID: string
  readonly VITE_GOOGLE_API_KEY: string
  readonly VITE_MAP_PROXY_MODE?: 'vite' | 'php'
  readonly VITE_TILE_PROXY_BASE?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

declare const __GIT_COMMIT__: string
/** The day the commit a build is made from was made, YYYY-MM-DD; empty outside a git checkout. */
declare const __GIT_COMMIT_DATE__: string
declare const __BUILD_DATE__: string
/** True only in the library build, which holds no code that talks to a map service, a public proxy or Google. */
declare const __LV_LIBRARY__: boolean
