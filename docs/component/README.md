# LochViewer as an embeddable component

This fork turns the LochViewer application ([github.com/dankez/CaveView.js](https://github.com/dankez/CaveView.js))
into a library a web page can embed. One call, `mount()`, puts a 3D cave-survey viewer inside any element
of a host page: in a shadow root of that element, not in an iframe. The page drives it through a
controller (calls, events and a capability list), chooses how much of the viewer's own interface is
shown, and hands it a model's bytes. The library build makes no request outside the page's own origin
and keeps nothing in the browser's storage, so a page that shows a cave model does not tell anyone else
which cave it is showing or where it lies. The standalone application keeps working as before.

Releases are named `v2.5.28-slx.N`: 2.5.28 is the upstream version the fork is based on, `N` counts the
fork's own releases (`slx.4` to `slx.11` were based on 2.5.15).

## Quick start

Serve the built `lib/` folder from your page's own origin and import it as a native ES module, by address,
not through your bundler. Give the mount element a height.

```js
import { mount } from './lib/lochviewer.js'

const viewer = mount(document.getElementById('cave'), { chrome: 'compact', language: 'en' })

viewer.on('ready', info => console.log('viewer', info.version, info.capabilities))
viewer.on('loaded', info => console.log(info.name, info.stations, 'stations'))
viewer.on('station', pick => console.log('station', pick.ref ?? pick.name, pick.x, pick.y, pick.z))
viewer.on('error', e => console.warn(e.code, e.detail))

const response = await fetch('./models/P8_Master.3d')
await viewer.open({ name: 'P8_Master.3d', bytes: await response.arrayBuffer() })
await viewer.whenDrawn()

// When the page no longer needs it:
viewer.destroy()
```

The viewer never fetches a model itself: the page reads the file (from its server, a file chooser, its
own storage) and passes the bytes. The extension of `name` picks the reader (`.lox`, `.3d`, `.plt`,
`.ply`, `.stl`).

## Interface levels

| `chrome` | What is drawn | For |
|---|---|---|
| `'none'` (default) | The 3D view with its compass, scale bar, colour legend and axis gizmo. No toolbar, no loading screen, no error text. | A host that draws its own controls and calls the controller. |
| `'compact'` | The same, plus one small strip of icon buttons: layers, plan and four elevations, projection, colouring, fullscreen and, if the host offers it, "Open the full viewer". | A page that wants a few controls without building them. |
| `'full'` | The application's own interface: toolbars, side panel, measurement, sections, help. | A page or window that gives the viewer room. |

`setChrome()` switches between them at any time, on the same drawing surface, without reloading the
model.

## Documents

| Document | What it covers |
|---|---|
| [FEATURES.md](FEATURES.md) | Every feature this fork adds over upstream, with the release that added it, where it is used, and how it differs from upstream. |
| [embedding.md](embedding.md) | `mount()` and every mount option, serving the files, the shadow root and styles, themes, several viewers on a page, `destroy()`. |
| [controller-api.md](controller-api.md) | Every controller call and event, error codes, capabilities, `whenDrawn()`, view options and colourings, the camera pose, resuming from a full-interface request. |
| [interface-levels.md](interface-levels.md) | The three levels, switching live, the compact strip and how it folds, fullscreen modes, the full viewer in a window, leaving out full-interface controls, a host-drawn way back from the full interface. |
| [stations.md](stations.md) | Station names per format, the station set a host is given, picking, marking and focusing, the station card, hidden surveys, the survey tree and looser name reading. |
| [privacy-and-security.md](privacy-and-security.md) | What the library build leaves out and how the folder check proves it, the "nothing leaves the origin" test, Content-Security-Policy, shadow-root isolation, no page globals. |
| [building-and-releasing.md](building-and-releasing.md) | Build and check scripts, what a release folder holds, third-party notices, release naming. |
| [testing.md](testing.md) | The characterisation suite, the host and controller browser specs, the library walk, unit tests, and what a host page should prove. |
| [versioning.md](versioning.md) | Release names, the version a viewer reports, and the About panel. |
