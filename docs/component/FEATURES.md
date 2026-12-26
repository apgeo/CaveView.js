# Features this fork adds

LochViewer ([github.com/dankez/CaveView.js](https://github.com/dankez/CaveView.js)) is a standalone web
application for viewing cave surveys in 3D. This fork (branches `modernized/*` in
[github.com/apgeo/CaveView.js](https://github.com/apgeo/CaveView.js)) adds a library build of it that any
page can embed, with an API, and closes every request the embedded viewer could make to another server.
The table of each group says what a feature does, why a host wants it, which release added it, and where it
is explained.

Release `slx.4` was the first library release (preceded by the preview `slx.4-preview.1`); earlier fork
releases were builds of the application only.

## Embedding and the controller

| Feature | What it does | Why a host wants it | Since | Docs |
|---|---|---|---|---|
| `mount(el, options)` | Puts a viewer in any element of the page, in a shadow root of that element; no iframe. | The viewer becomes part of the page's own layout, at any size, without a second document or a message protocol. | slx.4 | [embedding](embedding.md) |
| Controller | Calls for the model, options, camera, stations and surveys; plain data in and out; promises only for what takes time. | A host drives the viewer with its own controls and reacts to what the reader does. | slx.4 | [controller API](controller-api.md) |
| Events | `ready`, `loaded`, `error`, `progress`, `drawn`, `closed`, `station`, `leg`, `entrance`, `view`, `options`, `fullscreen`, `fullInterface`. | A host shows progress and errors in its own words, follows the reader's view and options, and links what was clicked. | slx.4 (`fullInterface` slx.8) | [controller API](controller-api.md#events) |
| Capability list | `ready.capabilities` names the groups of calls that work; every member exists in every build and fails `unsupported` where it cannot work. | A host greys out what a build lacks instead of testing versions, and its code compiles against every build. | slx.4 | [controller API](controller-api.md#capabilities) |
| Errors as codes | A fixed list of codes, with an English `detail` for logs. | A host maps each to its own message and language. | slx.4 | [controller API](controller-api.md#error-codes) |
| Bytes in | `open({ name, bytes })`; the viewer never fetches a model. | The host decides where models come from (its server, its storage, a file chooser) and the viewer never learns an address. | slx.4 | [controller API](controller-api.md#opening-a-model) |
| `whenDrawn()` and `drawn` | Answers when the first frame of a model is on screen. | A host sets a saved camera or takes a picture at the right moment. | slx.4 | [controller API](controller-api.md#whendrawn) |
| Camera pose | `getCamera()`, `setCamera()`, named views, `view` events with a reason. | Linked views, saved views, "look from here" links. | slx.4 | [controller API](controller-api.md#the-camera) |
| View kept on resize | A hosted viewer keeps the reader's view when its element is resized or the projection changes. | A page that resizes its panels does not throw the reader's view away. | slx.8 | [controller API](controller-api.md#the-camera) |
| Themes | `'dark'`, `'light'` or either with the host's colours; plain colour forms only. | The viewer matches the host page. | slx.4 | [embedding](embedding.md#theme) |
| Colourings | `single`, `height`, `depth`, `survey`, `length`, `inclination`; a hosted viewer starts in one colour. | Hosts already offered these colourings with CaveView.js; a host page sets its own look. | slx.4 | [controller API](controller-api.md#colourings-shading) |
| Several viewers per page | Each element holds its own viewer, fully independent. | Compare views, lists of models, a picker beside a main view. | slx.4 | [embedding](embedding.md#several-viewers-on-a-page) |
| `destroy()` | Gives back the drawing context, workers and listeners at once. | Pages that open and close viewers do not run out of WebGL contexts. | slx.4 | [embedding](embedding.md#destroying-a-viewer) |
| Type declarations | `lochviewer.d.ts` beside the module. | Type-checked host code. | slx.4 | [building](building-and-releasing.md) |

## Interface levels and switching

| Feature | What it does | Why a host wants it | Since | Docs |
|---|---|---|---|---|
| Three levels | `full` (the application's interface), `compact` (one strip of controls), `none` (the 3D view alone). | One viewer serves a full page, a small panel and a host that draws its own controls. | slx.4 | [interface levels](interface-levels.md) |
| Live switching | `setChrome()` changes the level on the same drawing surface, keeping the model, view, options and mark. | The whole interface in place on demand, without reloading. | slx.4 | [interface levels](interface-levels.md#switching-live) |
| A way back from the full interface | A documented pattern: the host draws its own toggle in the bottom-left corner, free at every level. | The full interface has no control of its own to return to the host's level. | slx.4 (`setChrome`) | [interface levels](interface-levels.md#the-full-interface-in-place-and-a-way-back) |
| Colouring in the full interface | The side panel's *Cave & Model → Survey* offers the same six colourings as the compact strip, in place of a height switch alone. | A reader who switches from the strip to the full interface keeps the colouring chosen there, and can change it. | slx.10 | [interface levels](interface-levels.md#switching-live) |
| Layout by the viewer's own box | Narrow layouts follow the element's width, not the window's; below 768 px the side panel is a drawer. | A viewer in a side panel of a wide page gets the layout that fits it. | slx.4 | [interface levels](interface-levels.md) |

## The full viewer in a host window

| Feature | What it does | Why a host wants it | Since | Docs |
|---|---|---|---|---|
| "Open the full viewer" | With `fullInterface: 'host'` the compact strip offers it; pressing raises `fullInterface` with the camera, mark and options, inside the reader's press. | A small viewer opens the whole interface in a window, at the same view. The viewer never opens windows itself, so the host keeps its window and routing rules. | slx.8 | [interface levels](interface-levels.md#the-full-viewer-in-a-host-window) |
| Resume recipe | Mount `full`, open the same bytes, set options and mark, then the camera after `whenDrawn()`. | The window continues exactly where the reader was. | slx.8 | [controller API](controller-api.md#the-full-interface-request) |

## Host controls

| Feature | What it does | Why a host wants it | Since | Docs |
|---|---|---|---|---|
| Compact strip | Layers the model has, plan and four elevations, projection, colouring menu, fullscreen; folds into menus by width; finger-sized on touch screens. | Ready-made controls that fit a small panel and read the same in any language. | slx.4 | [interface levels](interface-levels.md#the-compact-strip) |
| Slim toolbar | The strip's last control switches to a toolbar with every view, more layers, measuring between stations, a depth slice and a "More" panel (auto-rotate, label size and mode, gizmo); its last control switches back. Folds by width and pointer down to a phone. `compactToolbar`, `setCompactToolbar`, the `compactToolbar` event. | More of the viewer in a small panel without the full interface's side panel. | slx.14 | [interface levels](interface-levels.md#the-slim-toolbar) |
| `compactControls`, `toolbarPlacement` | The host picks the strip's controls and their order, top or bottom. | A strip that matches what the page offers elsewhere. | slx.4 | [interface levels](interface-levels.md#compactcontrols) |
| Fullscreen modes | `self`, `host` (the host is asked), `off`. | A desktop window, a page wrapper or a phone app that owns fullscreen itself. | slx.4 | [interface levels](interface-levels.md#fullscreen) |
| `fullControls` | Leaves out the full interface's export, surface-image and language controls. | A phone's web view cannot serve downloads or file choosers; a host that sets the language itself hides the buttons. | slx.9 | [interface levels](interface-levels.md#leaving-out-full-interface-controls) |
| `fileControls` | The full interface's own file opening and closing, off by default. | In a host the model on screen is the host's. | slx.4 | [embedding](embedding.md#mount-options) |
| `stationPopup` | The viewer's own station card on or off. | A host with its own station details turns the card off. | slx.4 | [stations](stations.md#the-station-card) |

## Stations

| Feature | What it does | Why a host wants it | Since | Docs |
|---|---|---|---|---|
| Station paths | Every station carries `ref` (dotted full path), `path`, `name` and Therion's `qualifiedName`; the readers keep each leg's survey and end stations. | A stable name to store, the one CaveView.js uses for the same file. | slx.4 | [stations](stations.md#the-name-a-host-stores-ref) |
| CaveView.js's station set | For `.lox` and `.3d` a host is given exactly the stations CaveView.js lists. | A name stored from either viewer names the same station in both. | slx.6 | [stations](stations.md#the-station-set) |
| Picking | `station`, `leg` (with its survey) and `entrance` events, on a finished click only. | Link documents, pins or notes to a station or leg. | slx.4 | [stations](stations.md#picking) |
| Picking with the squares off | A station is clicked whether or not the station squares are drawn. | Display-only pages hide the squares and still pick, as CaveView.js does. | slx.7 | [stations](stations.md#picking) |
| Click on a marked station | A press on the station the host marked is reported. | "Focus, then click it" works. | slx.5 | [stations](stations.md#picking) |
| Focus and mark | `focusStation` (close-up, span), `focusSurvey`, `markStation`, `clearMark`. | Follow a link to a place in the cave. | slx.4 | [stations](stations.md#marking-and-focusing) |
| Survey tree and sections | `getSurveyTree`, `getStations`, `setSectionVisible`, `showAllSections`, `getHiddenSections`. | Station lists, declared parts, showing one part of a system. | slx.4 | [stations](stations.md#hiding-surveys) |
| `resolveRef` | Reads a name somebody wrote (full path, `name@inner.outer`, a path against an inner or outer survey). | "Show in 3D" from a survey source file or a typed name. | slx.4 | [stations](stations.md#reading-a-written-name-resolveref) |
| Entrances by file flag | A hosted viewer marks only stations the file flags as entrances. | No guesses from station names. | slx.4 | [stations](stations.md#stationinfo) |
| Hosted station card | Shows the name, file coordinates and depth; no latitude or longitude, map links, terrain download, caver figure or profile cut. | Nothing on the card places the cave on the earth. | slx.4 (caver and profile actions removed slx.6) | [stations](stations.md#the-station-card) |

## Privacy and outbound requests

| Feature | What it does | Why a host wants it | Since | Docs |
|---|---|---|---|---|
| Nothing leaves the origin | The library build holds no map, terrain, tile, proxy or Google code; the viewer requests only its own files. | A map request would carry the cave's bounding box to another site. | slx.4 | [privacy and security](privacy-and-security.md) |
| Nothing stored | No tile cache, no remembered language, no storage of any kind. | The host's storage stays the host's; nothing outlives a sign-out. | slx.4 | [privacy and security](privacy-and-security.md#what-a-hosted-viewer-never-does) |
| Bundled fonts | Inter, JetBrains Mono and a subset of the Material Symbols icon font ship in the folder. | No request to a font service, in the library and in the standalone application. | slx.4 | [privacy and security](privacy-and-security.md#what-the-library-build-leaves-out) |
| Folder check | `check-library.mjs` refuses a build holding a forbidden address, storage, a way out of the page or a page global. | The guarantee is checked on every build, not promised. | slx.4 | [privacy and security](privacy-and-security.md#how-the-folder-check-proves-it) |
| Same-origin loading | `mount` refuses a library from another origin and an unsafe `assetBase`. | No file request can tell another server what the page shows. | slx.4 | [embedding](embedding.md#serving-the-files) |

## Security, CSP and the shadow root

| Feature | What it does | Why a host wants it | Since | Docs |
|---|---|---|---|---|
| Shadow-root isolation | The viewer's styles, layout, keys, overlays and fullscreen stay inside its element; the page's styles stay out. | Embedding does not break the page, and the page does not break the viewer. | slx.4 | [privacy and security](privacy-and-security.md#shadow-root-isolation) |
| `style-src 'self'` | No inline style blocks; the viewer runs under a strict policy without `'unsafe-inline'`. | Hosts with a Content-Security-Policy keep it strict. | slx.4 | [privacy and security](privacy-and-security.md#content-security-policy) |
| No page globals | three.js sets no `window.__THREE__`; fonts under the viewer's own names. | A page with its own three.js sees no warning and no conflict. | slx.4 | [privacy and security](privacy-and-security.md#no-globals) |
| No message boxes or modals | No `alert`/`confirm`/`prompt`, no modal over the page, no reload. | The page stays in control. | slx.4 | [privacy and security](privacy-and-security.md#what-a-hosted-viewer-never-does) |
| The guide inside the viewer | Upstream 2.5.19 made the help guide a keyboard-accessible dialog; the fork draws it over the viewer, inside the viewer's element. It takes focus, keeps Tab inside it, closes on Escape and gives focus back to the control that opened it. While it is open the viewer's own keys and the navigation drawer's Escape leave it alone. | The page's own modal stack and focus stay the page's; the guide works in any host. | slx.12 | [privacy and security](privacy-and-security.md#what-a-hosted-viewer-never-does) |
| One landmark per page | A mounted viewer draws its regions as plain blocks, not as `main`, and gives no "Skip to main content" link; the standalone application has both (upstream 2.5.19). | A page has one `main` landmark, its own. | slx.12 | |

## Languages

| Feature | What it does | Why a host wants it | Since | Docs |
|---|---|---|---|---|
| Host-chosen language | `language` option and `setLanguage()`; the browser's language and stored choices are never consulted. | The viewer speaks the page's language. | slx.4 | [embedding](embedding.md#mount-options) |
| Romanian | A Romanian catalogue for every visible text: full interface, strip, station card, help, errors. Texts once written inline in the application moved into the catalogues. | Romanian-speaking hosts. | slx.5 | [embedding](embedding.md#mount-options) |

The catalogues are `sk`, `en`, `fr`, `de` and `ro`. French and German show English where a text has no
translation yet.

## Notices and licences

| Feature | What it does | Why a host wants it | Since | Docs |
|---|---|---|---|---|
| Generated third-party notices | `licenses/THIRD-PARTY-NOTICES.txt`, written from the packages actually compiled into the folder, with the Apache licence text and the fonts' licences beside it. | A host that redistributes the folder (a plugin, an app) carries the notices the licences ask for. | slx.5 | [building](building-and-releasing.md#third-party-notices) |
| gsap replaced | Camera moves use a small tween helper of the viewer's own. | gsap's licence is not open source; the folder can now ship inside copyleft-licensed hosts. | slx.4 | [building](building-and-releasing.md#third-party-notices) |

## Testing

| Feature | What it does | Why a host wants it | Since | Docs |
|---|---|---|---|---|
| Characterisation suite | Records the standalone application's behaviour before it was changed. | Proof that the standalone application still works as it did. | slx.4 | [testing](testing.md#the-characterisation-suite) |
| Controller and host specs | A check per call, event and option; two viewers on a hostile page. | Proof that the contract holds and the page is left alone. | slx.4 | [testing](testing.md#host-and-controller-specs) |
| Library walk | The built folder on a plain server: every control pressed, every request watched, under a strict policy, in Chromium and WebKit. | Proof on the exact files a host ships. | slx.4 | [testing](testing.md#the-built-library) |
| Acceptance list | What a host page proves in its own tests. | A host knows when its integration is done. | slx.4 | [testing](testing.md#what-a-host-page-should-prove) |

## Versions and the About panel

| Feature | What it does | Why a host wants it | Since | Docs |
|---|---|---|---|---|
| About panel | "About this viewer" on the compact strip and in the full interface's *Settings & help*: name, version and release, and on a press the fork's commit and the day of it, the repository and branch, the upstream commit and day the fork is based on, and the project upstream grew out of. | A reader, or someone answering a reader's question, can tell exactly which viewer is on the page. | slx.10 | [versioning](versioning.md#the-about-panel) |
| `ready.build` | The same as data, with the capability `build`. | A host with `chrome: 'none'` shows it in its own "about" text. | slx.10 | [versioning](versioning.md#what-a-viewer-says-about-itself) |
| `fork.json` | Records the release name and the upstream base in the repository. | The base a release was made from is stated, not guessed from history. | slx.10 | [versioning](versioning.md#forkjson) |

## Build and release

| Feature | What it does | Why a host wants it | Since | Docs |
|---|---|---|---|---|
| Library build | `npm run build:library`: one relocatable folder (`base: './'`), lazily loaded parts, nothing put into the page's head. | Copy one folder, serve it anywhere on the page's origin. | slx.4 | [building](building-and-releasing.md) |
| Release folders | The library, checksums, changelog, acceptance list, contract, reference host pages and samples. | A host vendors a known, checkable copy and has a working example. | slx.4 | [building](building-and-releasing.md#what-a-release-folder-holds) |
| Release names | `v<upstream version>-slx.<n>`. | The base version and the fork's own count in one name. | slx.4 | [versioning](versioning.md) |

## Where it is used

### SilexGIS

A web GIS for cave and karst data. The viewer is its second 3D viewer beside CaveView.js, switchable per
place: the survey model window, the model pane beside the map, the result of a survey upload, and a station
picker. It mounts `none` or `compact` and draws its own controls around the viewer through the controller:
station picking and linking, focus and mark, survey tree and sections, views and colourings, themes. A
toggle in the bottom-left corner switches the viewer to the full interface in place and back
(`setChrome`), and "Open the full viewer" opens it in a window of its own (`fullInterface: 'host'`). Because
the station set matches CaveView.js's, station names it stores work with either viewer.

### ThIDE

A desktop IDE for Therion. A `lochviewer.html` page inside its WebKitGTK view defines twelve `cv*`
functions (load, clear, colouring, show a station or survey, clear the mark, views, reset, projection,
layer toggles, sidebar, resize, fullscreen), each answered through controller calls or, for fullscreen, by
the page itself. It mounts `none`, switches to `full`
for its menu toggle, uses `fullscreen: 'host'` so its own window goes fullscreen, turns the station card off
and forwards station clicks to the Therion source line they came from. "Show in 3D" goes through
`resolveRef` and `focusStation`/`focusSurvey`; commands are greyed out by the capability list. A full
viewer window resumes from `getCamera()`, `getOptions()` and the mark. Picking with the station squares
off was added for it.

### SpeleoLoc

A mobile app for cave locations. A host page in its WebView answers the app's own messages through a bridge
that turns each into a controller call, and answers `unsupported` where the build has no call. Its compact
page uses `fullInterface: 'host'` and `fullscreen: 'off'`; the full page it opens mounts `chrome: 'full'`
with `fullControls` turning off export, surface images and language buttons, which a phone's web view
cannot serve. It works offline: nothing beyond the page's own files is requested. `fullControls` was added
for it.

### WordPress plugin

A plugin that shows cave models in posts and pages lets each block or shortcode choose the viewer. With
this one it serves the library from the plugin's folder, mounts the compact strip with "Open the full
viewer", and opens a full-viewer page of its own, handing over the model by same-origin messages. Pages
that need features this build does not have stay on CaveView.js. The generated third-party notices were
added for it.

### Club web site

A caving club's model pages offer this viewer beside CaveView.js, with the compact strip, and the first
viewer keeps working. Reporting a click on a just-focused station was added for it.

## Examples on the web

Pages where the component, or what it is built on, can be seen or read about:

- **SilexGIS user guide, "Surveys and models"** —
  [speotopo.ro/silexgis/docs/en/features/surveys-and-models/](https://speotopo.ro/silexgis/docs/en/features/surveys-and-models/):
  the model window with its second 3D viewer beside CaveView.js. The whole guide:
  [speotopo.ro/silexgis/docs/](https://speotopo.ro/silexgis/docs/); the source is
  [github.com/apgeo/silexgis](https://github.com/apgeo/silexgis) (`client/src/caveview/secondViewerHost.ts` is its host
  seam).
- **ThIDE** — [speotopo.ro/thide/](https://speotopo.ro/thide/); its host page is
  [`ThIDE/Assets/lochviewer/lochviewer.html`](https://github.com/apgeo/ThIDE/blob/main/ThIDE/Assets/lochviewer/lochviewer.html)
  in [github.com/apgeo/ThIDE](https://github.com/apgeo/ThIDE).
- **SpeleoLoc** — [speotopo.ro/speleoloc/](https://speotopo.ro/speleoloc/), source
  [github.com/apgeo/SpeleoLoc](https://github.com/apgeo/SpeleoLoc) (its host page for this viewer is not on the main
  branch yet).
- **WordPress plugin** — [github.com/apgeo/silexgis-caveview-3d-wp-plugin](https://github.com/apgeo/silexgis-caveview-3d-wp-plugin):
  from release 0.2.0 a block or shortcode chooses this viewer with `viewer="lochviewer"`, and from 0.3.0 its strip
  opens the full viewer in a window of the plugin's own (`docs/plugin.md` in that repository).
- **A host page in this repository** — `e2e/host/controller.html` and `e2e/host/controller.js` mount viewers and call
  every member of the controller; `npm run dev` serves them at `/e2e/host/controller.html`.

The club web site's model pages that offer this viewer are not public yet; they will be listed here when they
are.

## Differences from upstream behaviour

**The standalone application keeps working**, built and served as before (`npm run build`, `npm run dev`),
with its map and terrain sources, sharing, Google Drive upload, welcome screen, sample models, remembered
language and keyboard shortcuts. The characterisation suite checks that it behaves as upstream's did. A few
changes reach it too:

- fonts are bundled instead of loaded from a font service, and Google sign-in loads only when a Drive upload
  is about to happen;
- camera moves use the viewer's own tween helper instead of gsap, with the same durations and easing;
- its narrow layout follows the width of its own box (the same as the window's when it is the whole page);
- the Survex `.3d` reader reads files item by item as the format defines them, and assets resolve against
  the configured base path;
- a Romanian catalogue, and texts once written inline moved into the catalogues;
- a click on a station opens its card with "All stations" off, as CaveView.js does;
- upstream 2.5.19's surface export, help guide, compass button and skip link are kept, with the export's
  texts moved into the catalogues (Romanian included) and the guide drawn in place, not as a page dialog;
- upstream 2.5.20–2.5.28's terrain styles, background colour, texture panel and faster `.lox` loading are kept,
  with their texts in the catalogues. Where the camera is, which upstream keeps once for the page, is kept
  for each viewer; the walls the reader now sends as buffers still know their survey, so hiding a section hides them.

**The library build leaves out**:

- map and terrain textures from map services, the public proxies they fell back on, and the tile cache;
- Google sign-in, Drive, Maps links and Fonts;
- browser storage of any kind, including the remembered language;
- the application's own embedding through its page address and frame messages, its share link and its
  privacy page;
- the sample models;
- the online texture sources, their resolution and the tile inspector of the texture panel;
- the layers upstream turns on by itself for a `.lox` file since 2.5.24: a host's options stay as it gave them;
- the surface export upstream added in 2.5.19 (a surface written out georeferenced, with its coordinates), as
  it leaves out every other terrain download.

A hosted viewer also differs in what it shows: it starts in one colour, marks only file-flagged entrances,
gives a host CaveView.js's station set, keeps the reader's view on resize, and its station card shows no
latitude, longitude or map links.

## Relation to upstream

The fork is based on dankez/CaveView.js `main` at version 2.5.28, commit `9e0db9ea` (2026-12-22), taken in at
`slx.13`; `slx.12` was based on 2.5.19, commit `9e976644` (2026-12-07), and `slx.4` to `slx.11` were based on 2.5.15, commit `96601a9f` (2026-10-27). `fork.json` and the About
panel always name the base a build was made from ([versioning](versioning.md)). That
repository is a React 18 and react-three-fiber rewrite that carries the history of aardgoose's CaveView.js
([github.com/aardgoose/CaveView.js](https://github.com/aardgoose/CaveView.js)).

The fork's changes are kept in a pull-request shape: topic branches named `modernized/*`, one concern
each, with conventional commit messages, so that any of them can be offered upstream. Several earlier
topics have been. The standalone application stays the fork's default entry; the library is an additional
entry and build beside it.

The MIT licence is kept, and the library folder carries it as `licenses/LICENSE-LochViewer.txt`.
