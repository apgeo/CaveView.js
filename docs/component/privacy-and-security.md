# Privacy and security

A cave's location is often something its surveyors protect. A page that embeds a viewer must be able to
show a model without telling any other site which cave it shows or where it lies. The library is built so
that this holds by construction, and a check refuses a build in which it does not.

## What a hosted viewer never does

- **No request off the page's origin.** It requests only its own files (workers, fonts, texture, parts
  loaded later), from the page's own server. No map tiles, no terrain or elevation service, no WMS, no
  public CORS proxy, no Google sign-in, Drive, Maps or Fonts, no CDN.
- **It never fetches a model and never learns a model's address.** The host hands over bytes.
- **No world coordinates.** Everything it reports (`station`, `leg`, `entrance`, `getStations()`,
  `loaded.bounds`, the camera's `target`) is in the file's own coordinates. Its station card shows no
  latitude or longitude and no map links.
- **Nothing stored.** It writes nothing to `localStorage`, `sessionStorage`, IndexedDB or cookies: no tile
  cache, no remembered language. It reads no stored choice either.
- **Nothing read from the page.** It does not read the page's address, query or fragment, and does not
  change the page's history.
- **No other way out.** No beacons, WebSockets, event streams, broadcast channels, shared or service
  workers, peer connections, geolocation, and no message to a window that framed or opened the page.
- **No browser message boxes** (`alert`, `confirm`, `prompt`), no reload, no modal window over the page.
- **A theme colour cannot carry an address.** Only plain colour forms are accepted and passed on as
  `#rrggbb` (see [embedding.md](embedding.md#theme)).

The `fetcher` mount option is declared as the one way a future feature might reach a network through the
host; no feature of the current build calls it.

## What the library build leaves out

The standalone application has features that talk to other servers: map and terrain textures from map
services (with public proxies as a fallback), a tile cache, Google sign-in and Drive for sharing, a share
link, its embedding through its own page address and frame messages, a privacy page, and the surface export
(a terrain surface written out georeferenced, which upstream added in 2.5.19). The library
build is made with a build flag (`__LV_LIBRARY__`) that switches all of that code off, and the bundler then
leaves it out of the files: it is not hidden, it is absent. A hosted viewer is hosted from the start; there
is no option of `mount()` that turns any of it back on.

The build also:

- bundles its fonts (Inter, JetBrains Mono and a subset of Material Symbols) instead of loading them from a
  font service;
- uses its own small animation helper for camera moves instead of gsap;
- builds three.js without the lines that set and read `window.__THREE__` and the developer-tools global,
  so a page with a three.js of its own sees no warning and no global;
- puts nothing into the page's `<head>` (no preload links);
- names the application in its help window as text, without a link.

## How the folder check proves it

`scripts/check-library.mjs` reads every text file of a built folder (except the licence texts) and fails
the build when it finds any of:

| Refused | Examples |
|---|---|
| A map, terrain or tile service, a public proxy, Google | service host names, tile address templates such as `{x}`…`{y}`, WMS/WMTS request names |
| The application's map-forwarding routes | its proxy paths |
| Storage | `localStorage`, `sessionStorage`, `indexedDB`, `document.cookie`, the tile cache and language keys |
| Other ways out | `sendBeacon`, `WebSocket`, `EventSource`, `BroadcastChannel`, `SharedWorker`, service workers, `RTCPeerConnection`, `geolocation`, a request made by setting an image's address |
| The page around it | `window.parent`, `window.top`, `opener`, frames, `postMessage` to any of them, `window.open(`, the page's address, query, fragment, history, reload, `window.name`, the application's frame-message prefix and privacy page |
| Browser message boxes | a call of `alert`, `confirm` or `prompt`, however reached |
| Page globals of three.js | `__THREE__`, `__THREE_DEVTOOLS__` |
| A style element made by script | `createElement('style')`, which a strict style policy would refuse |
| Any address not on a short allow-list | every `http(s)://` or `ws(s)://` address must be one of a few exact ones that are never requested (XML namespace names and addresses quoted in library error messages); an address that keeps the page's protocol (`//host/…`), in a script or in a stylesheet's `url()`, is refused outright |

It also checks that the folder holds what a host needs (the module, its declarations, the viewer, the
workers, the three fonts, the texture, the licences and the third-party notices), that the libraries are
split into their chunks, that the module exports exactly `API_VERSION`, `ControllerError` and `mount`, and
that a host's TypeScript code written against `lochviewer.d.ts` compiles while a wrong option does not.

The check was itself tested by planting each kind of way out into a build and seeing it refused.

## The "nothing leaves the origin" test

A static check reads the files; a browser test watches what they do. The library spec and the
application's outbound spec:

1. record every request of the browser context (the page's, its workers', any page it opens), every
   WebSocket, and at the end every resource the pages list in `performance.getEntriesByType('resource')`;
2. abort and fail on any request to another origin, and on any request to the map-forwarding routes;
3. open a model with walls and a calibrated terrain surface, the kind a map source would apply to;
4. press every control of the viewer, in every menu and panel, at desktop and phone widths;
5. check that nothing was stored and no message box opened.

A host page should run the same kind of test on its own page with the viewer in it: see
[testing.md](testing.md#what-a-host-page-should-prove).

## Content-Security-Policy

The viewer runs, and is tested in Chromium and WebKit, under this policy, with no `'unsafe-inline'`:

```
default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self';
img-src 'self' blob: data:; worker-src 'self'; connect-src 'self' blob:
```

Its styles are one constructed stylesheet adopted by its shadow root, not a `<style>` element and not
inline style attributes in markup, so `style-src 'self'` is enough. A page's own policy only has to allow
its own origin for scripts, workers, fonts and requests, `blob:` and `data:` for images and `blob:` for
`connect-src`.

**WebKit's `<select>` report.** On a page with such a policy, WebKit logs a style report ("Refused to apply
a stylesheet…", `style-src-attr`) for every `<select>` element on the page: it is the browser's own styling
of the control, reported the same for a host page's own `<select>` with no viewer at all. The full
interface's panels contain a few `<select>` elements; `compact` and `none` contain none. The report is
harmless; a host's test can leave it out (a report with no source file, about a `<select>`).

## Shadow-root isolation

The viewer lives in an open shadow root on the mount element:

- The page's stylesheets do not reach the viewer, and the viewer's rules do not reach the page. Inherited
  text styles are reset at the viewer's root, and its sizes are in pixels, so a page's root font size does
  not rescale it.
- Its layout follows its own box, not the window; its overlays, windows and drawers stay inside the box.
- Its keyboard shortcuts are heard only while the focus is inside it, and stay inside the viewer they
  belong to. A key typed into an editable element is typing.
- Its phone drawer leaves the page's Tab and Escape alone and never makes the rest of the page inert.
- Its help guide opens over the viewer inside the viewer's element, not as a dialog over the page; it keeps
  Tab inside itself only while it is open and gives focus back to the control that opened it.
- It changes nothing of the document: not its language, not its fullscreen state (fullscreen goes to the
  mount element), not its scroll position.
- Several viewers on a page each have their own root, camera, events and keys.

## No globals

The library adds nothing to `window`. Its fonts are added as `FontFace` objects under family names of the
viewer's own and removed when the last viewer goes. Its three.js copy sets no global, and React's single
`selectionchange` listener on the document is the one thing that outlives a destroyed viewer. A browser
test mounts, shows and destroys a viewer five times and checks that the page is left with what it started
with: no drawing contexts, workers, observers or window and document listeners of the viewer's.

## Same-origin loading

`mount()` refuses a library loaded from another origin, and an `assetBase` that is not an `http(s)` folder
on the page's origin or that carries a query or a fragment. A worker can start only from the page's own
origin, and a file fetched from anywhere else would tell that server what the page shows.
