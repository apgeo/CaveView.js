# Embedding: `mount()` and its options

```js
import { mount, API_VERSION, ControllerError } from './lib/lochviewer.js'
const viewer = mount(element, options)   // returns a Controller
```

The module exports exactly three names: `mount`, `API_VERSION` (currently `1`; raised only when the
interface changes in a way a host must react to, never for additions) and `ControllerError`. Its types are
in `lib/lochviewer.d.ts` beside it.

`mount(el, options)` checks its arguments at once and throws a `ControllerError` with the code
`invalid_argument` when:

- `el` is not an element of the page, already holds a viewer, or has a shadow root closed to the page;
- `options` is not an object, or any option has a value of the wrong kind or out of range (each option
  below says what it takes);
- `assetBase` is not a usable folder, or the library file itself was loaded from another origin than the
  page's (see [Serving the files](#serving-the-files)).

When the browser gives out no WebGL 2 context, `mount` still returns a controller: `whenReady()` rejects
and an `error` event is raised with `webgl_unavailable`, a moment after `mount` returns.

The `ready` event is never raised inside `mount()`; it comes in a later task, so a listener added right
after `mount()` always hears it. An `open` made before `ready` is held and started then; options, theme,
interface level and language set before `ready` apply. See [controller-api.md](controller-api.md).

## Mount options

Every option may be left out.

| Option | Type | Default | Meaning |
|---|---|---|---|
| `chrome` | `'full' \| 'compact' \| 'none'` | `'none'` | How much of the viewer's own interface is shown. See [Interface levels](#interface-levels) and [interface-levels.md](interface-levels.md). |
| `language` | `string` | `'en'` | A language code. Case and a region are ignored (`ro-RO` is `ro`). A code with no catalogue falls back to `'en'`. The browser's language and any stored choice are never consulted. Catalogues: `sk`, `en`, `fr`, `de`, `ro` (`ready.languages`). |
| `assetBase` | `string` | the folder `lochviewer.js` was loaded from | The folder the viewer fetches its workers, fonts and wall texture from. An `http:` or `https:` address on the page's own origin, with no query and no fragment; relative addresses are read against the page; the trailing slash is optional. |
| `preserveDrawingBuffer` | `boolean` | `false` | Keep the canvas's pixels after a frame. Needed only by a host that reads the canvas back itself. |
| `fileControls` | `boolean` | `false` | Whether the full interface offers its own ways of opening a model (file chooser, drop) and of closing the one on screen. In a host the model on screen is normally the host's. A model the reader opens this way is reported as `loaded`/`error` under the next `openId`, and a host `open` it overtook rejects `superseded`. |
| `pixelRatioCap` | `number`, 0.5 to 4 | `1.5` | Upper limit of the drawing pixel ratio. The viewer draws at the screen's ratio up to this, at 1 on a screen of 1.5 or less, and at no more than 1 for a large model. |
| `powerPreference` | `'default' \| 'high-performance' \| 'low-power'` | `'default'` | Passed to the WebGL context. |
| `theme` | `Theme` | `'dark'` | `'dark'`, `'light'`, or `{ base, colors }`. See [Theme](#theme). |
| `view` | `Partial<ViewOptions>` | the viewer's starting options | The options the viewer starts with and the first model is shown with. A key the build does not honour is dropped; a value of the wrong kind throws. Without `shading` a hosted viewer starts in one colour (`'single'`). See [controller-api.md](controller-api.md#view-options). |
| `compactControls` | `CompactControl[]` | the strip chooses | Which controls the compact strip holds, in order. An unknown name or a name given twice throws. A control the model has nothing behind is left out. See [interface-levels.md](interface-levels.md#the-compact-strip). |
| `toolbarPlacement` | `'top' \| 'bottom'` | `'top'` | Where the compact strip lies: top right or bottom right. |
| `compactToolbar` | `'strip' \| 'slim'` | `'strip'` | Which row the compact interface starts with: the small strip or the [slim toolbar](interface-levels.md#the-slim-toolbar). |
| `fullscreen` | `'self' \| 'host' \| 'off'` | `'self'` | What the viewer's fullscreen control and `setFullscreen()` do. See [interface-levels.md](interface-levels.md#fullscreen). |
| `fullInterface` | `'host' \| 'off'` | `'off'` | `'host'` puts "Open the full viewer" on the compact strip; pressing it raises a `fullInterface` event and the host opens the window. The viewer never opens a window. See [interface-levels.md](interface-levels.md#the-full-viewer-in-a-host-window). |
| `fullControls` | `{ export?, surfaceImage?, languages? }` (booleans) | every group offered | Groups of full-interface controls a host leaves out (`false`). Read at every level, acted on in `'full'`. An unknown key or a non-boolean value throws. See [interface-levels.md](interface-levels.md#leaving-out-full-interface-controls). |
| `stationPopup` | `boolean` | `true` for `'full'` and `'compact'`, `false` for `'none'` | Whether a click on a station also opens the viewer's own small station card. Left out, it follows the interface level, also after `setChrome()`. |
| `fetcher` | function | none | Declared for features that may one day need a network; no feature of the current build calls it, and the option is not read. |
| `stationMediaPopup` | `'viewer' \| 'host'` | none | Declared for station pictures, which this build does not have; the option is not read. |

## Serving the files

Copy the whole `lib/` folder of a release and serve it unchanged from the page's own origin. Every file
name inside `assets/` carries a content hash, so the whole folder changes between releases: replace it
whole, never file by file. A release ships `lib.SHA256SUMS` to check the copy with
`sha256sum -c lib.SHA256SUMS` from inside the folder.

| Path | What it is |
|---|---|
| `lochviewer.js` | The module a host imports. It holds only the exports and knows its own address. |
| `lochviewer.d.ts` | TypeScript declarations of the public surface. |
| `assets/viewer-*.js` | The viewer itself. |
| `assets/vendor-*.js` | React, react-three-fiber, three.js and the geodata libraries, split into chunks. |
| `assets/*.worker-*.js` | Workers: reading a model, building passage walls, point clouds and more. |
| `assets/*-*.js` | Parts loaded when first needed (the help window, the point-cloud engine and others). |
| `assets/*.woff2` | The text font (Inter), the figures font (JetBrains Mono) and a subset of the icon font (Material Symbols). |
| `assets/cave_limestone.webp` | The wall texture. |
| `licenses/` | The viewer's licence, the fonts' licences, the third-party notices and the Apache licence text. |

Rules a host's server must keep:

- **Same origin.** `lochviewer.js` must be loaded from the page's origin: workers can start only from
  there, and a file fetched from anywhere else would tell that server what the page shows. `mount()`
  throws `invalid_argument` when the script came from another origin, whatever `assetBase` says. Parts
  loaded later always come from beside `lochviewer.js`; `assetBase` moves only the workers, fonts and
  texture.
- **MIME types.** `.js` as JavaScript (module scripts and workers refuse anything else), `.woff2` as
  `font/woff2`, `.webp` as `image/webp` (the wall texture; it was a `.png` up to `v2.5.19-slx.12`).
- **Native module, by address.** Import `lochviewer.js` with a static `import` in a module script or with
  `await import('/path/lochviewer.js')`. Do not pass it through your own bundler. (On a development server
  that rewrites bare `/…` imports, import it by a full `http(s)://` address.)
- **Over http(s).** Module workers do not start from `file://`.

The build puts nothing into the page's `<head>` (no preload links), and React and three.js are inside the
bundle: a page's own React or three.js is not touched.

A worker that cannot be started from the folder (a wrong `assetBase`, a blocked file) makes `open` fail
with `worker_failed`, which is the viewer's fault, not the file's.

## The element, the shadow root and styles

The viewer fills the element it is mounted in. **The element needs a definite height**: a displayed
element with a width but no height shows nothing, and the viewer logs one `console.warn` saying so.

`mount` attaches an open shadow root to the element (or reuses one already there) and renders inside it:

- The viewer's rules are one constructed stylesheet adopted by the shadow root. The host page's rules do
  not reach the viewer, and the viewer's rules (its global ones included) do not reach the page.
- The viewer's root resets inherited text styles (`all: initial`), so a page's font, size or colour does
  not leak in through the element. Sizes are in pixels, not `rem`, so a page's root font size cannot
  rescale the viewer.
- The viewer lays itself out against its own box (a CSS size container), not the browser window: its
  narrow layout follows the element's width. Its overlays and windows stay inside the box.
- Keyboard shortcuts are heard only while the focus is inside the viewer. A key typed into an editable
  element, the page's or the viewer's, is typing, not a shortcut.
- It changes nothing of the page: not the document's language, not the document's fullscreen, not the
  page's address or history, and it never reloads the page or opens a modal window over it.
- A host that hides the element (`hidden`) keeps it hidden.

See [privacy-and-security.md](privacy-and-security.md#shadow-root-isolation) for the full list.

## Theme

```js
mount(el, { theme: 'light' })
mount(el, { theme: { base: 'dark', colors: { background: '#202428', legs: 'orange' } } })
viewer.setTheme('dark')
```

| Key of `colors` | What it colours |
|---|---|
| `background` | The view's background (replaces the gradient). |
| `legs` | Passage legs in the one-colour colouring (lines and tubes). |
| `splays` | Splay shots. |
| `stations` | Station squares. |
| `stationLabels` | Station names. |
| `scraps` | Drawn walls a `.lox` carries. |
| `box` | The bounding box. |

- A colour is `#rgb`, `#rrggbb`, a numeric `rgb()`, `rgba()`, `hsl()`, `hsla()` or a CSS colour name. Any
  alpha is dropped. Anything else (`var()`, `currentColor`, `transparent`, `color-mix()`, `oklch()`,
  `#rgba`) fails with `invalid_argument`, at mount or at `setTheme()`. A colour is passed on as `#rrggbb`,
  so nothing a host gives as a colour can make the viewer fetch anything.
- `dark` is the viewer's dark look; `light` is the application's light look. `base` also decides the
  colour of the compass, scale bar and legend text: a custom dark background on a `light` base is hard to
  read.
- A theme changes colours only. Each `setTheme()` starts from the base look; a theme equal to the current
  one changes nothing.

## Interface levels

| Level | Draws |
|---|---|
| `none` | The 3D view, compass, scale bar, colour legend (for the colourings that have one), axis gizmo and the attribution line. Keyboard shortcuts while focused. No toolbar, no loading screen, no error text: the host shows its own from the `error` event. The `hud` option switches the compass, scale bar, legend and gizmo. |
| `compact` | All of `none`, plus one strip of icon buttons in the top-right or bottom-right corner. With the strip at the bottom the axis gizmo is lifted above it. |
| `full` | The application's own interface: quick tools, side panel (a drawer below 768 px of viewer width), measurement, sections, settings and help. File controls only with `fileControls: true`. |

Details, live switching and the strip's controls are in [interface-levels.md](interface-levels.md).

## Several viewers on a page

Each element takes one viewer at a time; mounting a second viewer on the same element throws
`invalid_argument` until the first is destroyed. Any number of elements may hold viewers at once. Each
viewer has its own controller, events, options, camera, keyboard focus and drawing context; nothing one
does reaches another.

The capability list, the formats table and the other answers a controller gives are frozen objects shared
by every controller of the page; none of them can be changed by a host.

The bundled fonts are added to the document as `FontFace` objects under family names of the viewer's own,
so they cannot replace a page's fonts; they are removed when the last viewer is destroyed.

## Destroying a viewer

```js
viewer.destroy()
```

`destroy()` ends the workers, gives the drawing context back at once, removes everything the viewer put
into the element's shadow root (its content and its stylesheet) and every listener it added. An open under
way rejects `cancelled`. It is safe to call twice; afterwards every other call fails with `destroyed`
(thrown, or a rejected promise).

The shadow root itself cannot be removed (the platform offers no way); a later `mount()` on the same
element reuses it. The one thing that outlives every viewer is React's single `selectionchange` listener on
the document, added once per page.
