# Interface levels

A viewer shows one of three levels of its own interface, chosen with the `chrome` mount option and changed
at any time with `setChrome()`.

| Level | Draws | Typical host |
|---|---|---|
| `none` (default) | The 3D view with its compass, scale bar, colour legend and axis gizmo (all four switched by the `hud` option) and the attribution line. No toolbar, no loading screen, no error text. | A page with its own controls, driving the viewer through the controller. |
| `compact` | All of `none`, plus one strip of icon buttons in a corner. | A page that wants a few ready-made controls and little chrome. |
| `full` | The application's own interface: quick tools, side panel, measurement, sections, settings, help. | A window or page given to the viewer. |

In every level the viewer's keyboard shortcuts work while the focus is inside it, and a click on a
station opens the viewer's small station card unless `stationPopup` says otherwise (by default: yes in
`full` and `compact`, no in `none`).

In `none` and `compact` the viewer shows no loading screen and no error text: the host shows progress from
the `progress` event and its own message from the `error` event.

## Switching live

```js
viewer.setChrome('full')     // the application's whole interface, in place
viewer.setChrome('compact')  // back to the strip
```

Switching keeps:

- the model, on the same drawing surface (nothing is read again);
- the reader's view (the 3D area changes size, which keeps the view as a resize does);
- the options, the colouring, the theme, the language, the host's mark and the hidden surveys;
- every mount option, `fullControls` included: a viewer mounted `compact` with some full-interface
  controls turned off shows the full interface without them after `setChrome('full')`.

A station card or a panel that was open goes with the interface it belongs to; nothing is left over the
3D view. If the host did not set `stationPopup`, the station card follows the new level.

## The compact strip

The strip lies in the top-right corner, or the bottom-right corner with `toolbarPlacement: 'bottom'` (the
axis gizmo is then lifted above it). Its controls are icon buttons; their names are tooltips and labels
for assistive technology, so the strip reads the same in any page language.

| Control | Does | Shown when |
|---|---|---|
| `stations` | Station squares on/off | the model has stations |
| `stationLabels` | Station names on/off | the model has station names |
| `splays` | Splays on/off | the model has splays |
| `walls` | Passage walls on/off | the model can have walls built |
| `scraps` | Drawn walls on/off | the model carries scraps |
| `entrances` | Entrance markers on/off | the file flags entrances |
| `viewPlan` | Plan view | always |
| `viewNorth`, `viewEast`, `viewSouth`, `viewWest` | Elevation looking that way | always |
| `projection` | Perspective / orthographic | always |
| `shading` | A menu of the six colourings | always |
| `about` | "About this viewer": a small panel with the name, version and release, and the build's details on a press (slx.10); left out of the narrowest row (slx.11) | always where it fits |
| `fullscreen` | The whole screen, on or off | `fullscreen` is not `'off'` |
| `fullInterface` | "Open the full viewer" | `fullInterface: 'host'` |

A layer control with nothing behind it in the model on screen (see `loaded.layers`) is left out, even from
a host's own list. Changes made with the strip are the reader's: they raise `options` and, for the views,
`view` with reason `'view'`, so a host's own controls can follow.

### How the strip chooses its row

Without `compactControls`, the strip lays out every available control in the order of the table above and
folds by the viewer's width (not the window's), watching the element as it resizes:

1. every control as a button of its own, when the row fits;
2. else the five views folded into one "views" menu;
3. else the layers folded into a "layers" menu too;
4. else that row without the About control (slx.11), which the full interface also offers — so a phone's
   seven 44 px buttons, 336 px with the margins, do not push the layers menu out of a viewer narrower than that.

Projection, colouring, fullscreen and "Open the full viewer" are never folded. A button is 32 px for a
mouse and 44 px on a coarse pointer (a touch screen). When even the most folded row is wider than the
viewer, the row scrolls and shows its end, so fullscreen and "Open the full viewer" stay in view.

Menus are not modal: they open on a press and close on a press outside them or on Escape.

### `compactControls`

```js
mount(el, { chrome: 'compact', compactControls: ['viewPlan', 'viewNorth', 'shading', 'fullscreen'] })
```

A host's list is shown as given: in its order, one button each, never folded into menus. A control the
model has nothing behind, `fullscreen` under `fullscreen: 'off'` and `fullInterface` under
`fullInterface: 'off'` are still left out. A name that is no control, or a name given twice, fails `mount`
with `invalid_argument`. An empty list gives an empty strip.

## Fullscreen

The `fullscreen` mount option says what the viewer's fullscreen controls (the strip's, the full
interface's) and `setFullscreen(on)` do.

| Mode | Control | `setFullscreen(on)` |
|---|---|---|
| `'self'` (default) | The mount element goes into the whole screen; a `fullscreen { on }` event follows each change. | Resolves true when the state asked for was reached. |
| `'host'` | Raises only `fullscreen { on, requested: true }`, asking for the other state than the screen is in. The host does it, typically by putting an element of its own that contains the viewer into the whole screen. | Raises the same request, only for a state the screen is not in and not again while a request made within the last second waits for its answer; resolves false. |
| `'off'` | No fullscreen control in the strip or the full interface. | Resolves false. |

Under `'host'`, the screen counts as "on" when the mount element, or any element of the host's that it lies
in, is the fullscreen element (across shadow roots too). Use it when the host owns the larger frame: a
desktop window, a page wrapper with its own fallback, a phone's web view that can only go fullscreen
through the app.

A browser grants the whole screen only during a press by the reader, so a call of `setFullscreen` from
elsewhere may resolve false.

## The full viewer in a host window

A compact viewer can offer to open the whole interface in a window of the host's, at the same view. The
viewer never opens a window itself; it raises an event inside the reader's press, and the host opens the
window and mounts the library there with `chrome: 'full'`.

1. Mount the compact viewer with `fullInterface: 'host'` (check `getCapabilities().capabilities` has
   `fullInterface`). Keep your own copy of the bytes you `open`; the viewer copies them and never hands
   them back.
2. In `viewer.on('fullInterface', state => …)` call `window.open(…)` **at once, inside the listener**: it
   runs within the reader's press, the only moment a browser opens a window without blocking it.
3. Hand the new window the bytes, the file name and `state` (with your language and theme), for example
   by `postMessage` between your two pages, checking `event.origin` and `event.source` on both sides.
   Never put the state or the bytes in the window's address.
4. In the new window, mount with `chrome: 'full'`, open the bytes, set the options and the mark in the
   `loaded` listener and the camera after `whenDrawn()` (see
   [controller-api.md](controller-api.md#the-full-interface-request)). Give the element the whole window.
5. The camera there answers the same pose, and keeps it when the window is resized or goes fullscreen.
   Anything else of the host's own (hidden surveys, for instance) is the host's to send along.

```js
// The compact page.
let shown = null   // { name, bytes } of the model on screen
viewer.on('fullInterface', state => {
  const win = window.open('full.html', '', 'popup,width=1280,height=860')
  if (!win || !shown) return
  addEventListener('message', function handOver (ev) {
    if (ev.source !== win || ev.origin !== location.origin || ev.data?.type !== 'listening') return
    removeEventListener('message', handOver)
    win.postMessage({ type: 'model', name: shown.name, bytes: shown.bytes.slice(0), state }, location.origin)
  })
})

// full.html, a page of the same origin.
addEventListener('message', async ev => {
  if (ev.source !== opener || ev.origin !== location.origin || ev.data?.type !== 'model') return
  const { name, bytes, state } = ev.data
  const v = mount(document.getElementById('viewer'), { chrome: 'full', fullscreen: 'self' })
  v.on('loaded', () => { v.setOptions(state.options); if (state.mark) v.markStation(state.mark) })
  await v.open({ name, bytes })
  await v.whenDrawn()
  if (state.camera) v.setCamera(state.camera)
})
opener?.postMessage({ type: 'listening' }, location.origin)
```

The control is never shown in `full` or `none`. A host without a strip (one that draws its own controls)
can build the same state itself from `getCamera()`, `getOptions()` and the station it marked.

In the full interface the side panel sits beside the 3D view, so the same pose shows the model a little
smaller there (the zoom is relative to the view's size).

## Leaving out full-interface controls

A host whose page cannot serve some of the full interface's controls (a phone's web view that hands a
download or a file chooser to no one, for instance) leaves them out with `fullControls`:

```js
mount(el, { chrome: 'full', fullControls: { export: false, surfaceImage: false, languages: false } })
```

| Group | `false` removes |
|---|---|
| `export` | Everything that saves a file through a download: "Export PNG screenshot" (quick tools and the files section), presentation recording (saved as a WebM download), the LiDAR plan map's PNG save. When nothing is left in the sharing-and-exports section, the section goes too. |
| `surfaceImage` | Every file chooser of the full interface except the model's own (`fileControls`): "Add image to surface" and its menu, the surface texture's uploads, the image calibration file, and the section that adds a TIFF surface. The texture switch and its source choice stay. |
| `languages` | The interface language buttons of the quick tools and the language group of the settings section. The host's `language` and `setLanguage()` still apply. The help window's own language tabs (they change only the help text) stay. |

Each group left out or `true` is offered. A key that is no group, or a value that is not `true` or `false`,
fails `mount` with `invalid_argument`. The option is read at every level and acted on in `full` only, and
cannot be changed after `mount`. No keyboard shortcut reaches any of these controls. An older build ignores
the option, so a host that must not show these controls checks for the `fullControls` capability.

## The full interface in place, and a way back

`setChrome('full')` can show the whole interface in the host's own element, in place of the compact strip
or the bare view, and `setChrome('compact')` or `setChrome('none')` takes it away again at the same view.
The full interface has no control of its own for going back: it is the application's interface, which
knows nothing of the host's levels. A host that offers the switch draws its own toggle.

Put the toggle in the **bottom-left corner** of the viewer. That corner is free at every level: the compact
strip lies on the right, and the full interface's side panel and toolbars leave it clear. Below 768 px of
viewer width the full interface's side panel becomes a drawer behind a menu button, so the corner stays
free on a phone too.

```js
// The viewer element and the toggle share a positioned wrapper; the toggle lies over the viewer's corner.
// <div class="cave-wrap"><div id="cave"></div><button id="level" class="level-toggle"></button></div>
// .cave-wrap { position: relative; height: 480px }  #cave { height: 100% }
// .level-toggle { position: absolute; left: 8px; bottom: 8px }
const toggle = document.getElementById('level')
let full = false
const label = () => { toggle.textContent = full ? 'Slim view' : 'Full interface' }
toggle.addEventListener('click', () => {
  full = !full
  viewer.setChrome(full ? 'full' : 'compact')
  label()
})
label()
```

The toggle lives in the host page, outside the viewer's shadow root, so the host styles and translates it
like the rest of its page. Give the element more room while the full interface is shown if the page allows
it: the viewer follows the element's size.
