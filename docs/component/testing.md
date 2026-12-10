# Testing

The fork's tests answer four questions: does the standalone application still behave as upstream's did,
does the controller do what its declarations say, does a viewer leave its host page alone, and does the
built folder hold nothing a host must not get. Each new behaviour lands with a check that was first seen
failing without it.

## Unit tests

`npm test` runs Vitest. Beside the application's own tests, the library adds:

| File | Covers |
|---|---|
| `src/library/__tests__/controller*.test.ts` | The controller against a stub instance: every call, event and option, ordering (`ready` after `mount`, `loaded` before `drawn`), supersession and cancellation, errors as codes, frozen answers. |
| `src/library/__tests__/viewOptions.test.ts` | Reading and checking mount options, view options, compact controls, full-interface groups and themes. |
| `src/library/__tests__/colour.test.ts` | The theme colour reader: which forms are accepted and that nothing else gets through. |
| `src/library/__tests__/assetBase.test.ts` | Which asset folders and script origins are refused. |
| `src/library/__tests__/modelIndex.test.ts` | Station paths, the survey tree, exact lookup and `resolveRef`. |
| `src/library/__tests__/stationSet.test.ts` | The station set a host is given for `.lox` and `.3d`. |
| `src/shared/host/__tests__/hostLink.test.ts` | The link between the controller and a running instance. |
| `src/shared/utils/__tests__/` | Among others: the camera tween that replaced gsap, the instance helpers that keep keys and lookups to one viewer, the hosted switch, the leg colourings, the page's message boxes. |
| `src/shared/i18n/__tests__/catalogues.test.ts` | Every catalogue has exactly the English keys, none empty, with their placeholders; every key the source asks for exists; Romanian reads like English only for names, units and codes, and uses the comma-below letters. |
| `scripts/third-party-notices.test.mjs` | How the notices find a package and its licence. |

## Browser specs

`npm run test:e2e` runs Playwright against the development server on Desktop Chrome, Mobile Chrome (Pixel 5)
and WebKit. `LOCHVIEWER_E2E_PORT` moves the server's port; `LOCHVIEWER_E2E_REUSE_SERVER=1` reuses a server
already running (only when asked, since a reused server passes the readiness check whatever it serves).

### The characterisation suite

`e2e/characterisation/` records what the standalone application does, observed from outside, and was
written before the application was touched, so every later change is measured against it:

| Spec | Records |
|---|---|
| `views.spec.ts` | The four view presets and the camera pose after each, and that the move is animated. |
| `keyboard.spec.ts` | Each keyboard shortcut and what it visibly does. |
| `language.spec.ts` | The language switch changes the texts and the document's language, and the standalone application remembers it. |
| `measurement.spec.ts` | A measurement between two stations picked in the plan view. |
| `modals.spec.ts` | The help, section information and share windows open and close. |
| `sidebar.spec.ts` | Each section of the side panel; on a phone the panel is a drawer. |
| `embed.spec.ts` | The standalone application's own embedded mode. |
| `pictures.spec.ts` | Pictures of the whole application at fixed camera poses, compared with recorded ones. |

`e2e/characterisation/viewer.ts` holds their helpers. They read the camera from react-three-fiber's own
store rather than from anything the application exposes for tests, and every canvas lookup also searches
open shadow roots, so the same specs run against the application mounted in a host page.

### Host and controller specs

| Spec | Checks |
|---|---|
| `controller.spec.ts` | A check per call, event and option of the controller, driven through `e2e/host/controller.html`, a host page that imports `mount` and nothing else. Therion and Survex models; the three levels and live switching; the compact strip, its folding, its menus and `compactControls`; themes; colourings; the camera; stations, legs, entrances, sections, focus and mark; fullscreen modes; "Open the full viewer" and resuming from its event; `fullControls`. |
| `instances.spec.ts` | Two viewers mounted in shadow roots on a page written to break them (`e2e/host/instances.html`, with a hostile stylesheet): each works on its own; the page's language, focus, scroll, styles and listeners are left as they were; the page's styles do not reach the viewers; fullscreen shows the viewer's element; nothing is taken from the page's address. |
| `outbound.spec.ts` | The standalone application, opened as an embedded page, sends nothing off its origin whatever is pressed. |
| `station-card-hosted.spec.ts` | A hosted station card shows no latitude, longitude, map links, terrain download, caver figure or profile. |
| `focus-press.spec.ts` | A click on a just-focused station reports it, and a still click raises no `view`. |
| `gizmo-press.spec.ts` | A press in a scene's first frames does not throw. |
| `romanian.spec.ts` | The whole interface walked in Romanian, control by control: no text left in another language. |

`e2e/host/kept.js` records what a page's code takes from the browser and has not given back (drawing
contexts, workers, observers, window and document listeners), so a check can tell what a destroyed viewer
left behind.

## The built library

`playwright.library.config.ts` runs `e2e/library/` against a built folder served as plain files by
`e2e/library/serve.mjs`, with no bundler in between, on Desktop Chrome and WebKit. Build first, then:

```sh
npm run build:library
npx playwright test -c playwright.library.config.ts
```

`LOCHVIEWER_LIBRARY_DIR` names the folder (default `dist-library`), `LOCHVIEWER_E2E_PORT` the port (default
5306). The server also serves the folder under a second address, for the `assetBase` checks, and adds the
strict content security policy to a page asked for with `?csp=1`.

`library.spec.ts` checks what only the built files can show:

- the module exports `mount`, `API_VERSION` and `ControllerError`, and nothing else;
- a viewer made from the built files shows a model, fetching its worker and fonts from beside its script,
  or from `assetBase`; a folder without them fails `worker_failed`;
- a library imported from another origin refuses to mount and fetches none of its files;
- a theme colour that would fetch is refused, and themed viewers fetch nothing off the origin;
- **the walk** (`walk.ts`): a viewer with its full interface, on a model with walls and a terrain surface,
  has every control pressed, every menu opened and every item in it pressed, while every request is
  watched: no request leaves the origin, no message box opens, nothing is stored;
- under the strict policy the viewer loads, draws and breaks no rule;
- three.js sets no page global, and a page with a three.js of its own sees no warning;
- mounted, shown a model and destroyed five times, the page is left with what it started with.

The folder check (`npm run check:library`) runs at the end of every library build; see
[privacy-and-security.md](privacy-and-security.md#how-the-folder-check-proves-it).

## What a host page should prove

A page that embeds the viewer proves, in its own test suite:

1. **The folder is unchanged**: `sha256sum -c lib.SHA256SUMS` passes from inside the copy, and it is served
   from the page's origin with the right MIME types.
2. **It works**: the page mounts a viewer, opens a demo model and receives `ready`, `loaded` and `drawn` (or
   `whenDrawn()` resolves).
3. **Nothing leaves the origin**: a browser test that aborts and records every off-origin request (for
   example Playwright's `context.route`) and sweeps `performance.getEntriesByType('resource')` at the end,
   with the model open and a station pressed, records none.
4. **`destroy()` leaves no viewer behind** (no shadow content, no drawing context), and a second `mount()`
   on the same element works.
5. **Capabilities are read**: the page reads `ready.capabilities` or `getCapabilities()` and hides or greys
   out what is missing rather than calling it.
6. **Errors are handled**: the page handles `error` (at least `unsupported_format`, `unreadable` and
   `webgl_unavailable`) with its own message; the viewer shows none in `chrome: 'none'`.
7. **No world coordinates**: the page shows no world coordinates or map links built from the file
   coordinates in `station` or `loaded` unless its project has decided to.

And where it uses them:

- **The full viewer's window** (`fullInterface: 'host'`): "Open the full viewer" is on the strip; a press
  opens the page's window (not blocked as a pop-up); that window mounts `chrome: 'full'` with the same model
  and its `getCamera()` matches the event's `camera` (within 0.001 rad, 1 % of zoom and 1 cm of target); the
  marked station and the layer options come across; nothing leaves the origin from either window.
- **A Content-Security-Policy**: the page allows the library with `style-src 'self'`, and a browser test
  records no violation other than WebKit's `<select>` report.
- **Left-out controls** (`fullControls`): the group's controls are absent from the full interface (by role
  and English name, for example "Export PNG screenshot" and "Record Presentation" for `export`, "Add image
  to surface" and "Select .tif" for `surfaceImage`, the language buttons and the "Language" group for
  `languages`), and the capability list has `fullControls`.

A release's reference host and its `check-reference-host.mjs` are a worked example of these checks.
