# The controller API

`mount()` returns a controller. Everything a host does with a viewer goes through it, and everything the
viewer tells a host comes as one of its events. The authoritative declarations are in `lib/lochviewer.d.ts`.

## Rules

- **Plain data in, plain data out**: text, numbers, booleans, arrays, plain objects and bytes. No viewer
  object ever reaches the host.
- **A call that finishes at once returns at once**; only a call that takes time returns a promise: `open`,
  `openMany`, `setView`, `resetView`, `focusStation`, `focusSurvey`, `setFullscreen`, `whenReady`,
  `whenDrawn`.
- **Errors are codes.** A failed call throws, or its promise rejects with, a `ControllerError` whose `code`
  is one of the [error codes](#error-codes). A `detail` text may come with it: English, for a log, never
  for a reader.
- **Every member exists in every build.** One the build cannot do fails with `unsupported`. The
  [capability list](#capabilities) says beforehand which groups work, so a host needs no `typeof` checks
  and never tests for a version.
- **No event can be vetoed.** What the viewer does by itself is chosen ahead by an option
  (`stationPopup`, `fullscreen`, `fullInterface`); an event is only a report.
- **A listener that throws** stops neither the viewer nor the other listeners; the error is logged to the
  console.
- **No unhandled rejections.** A promise a host ignores (from `open`, `whenReady` and the others) never
  shows up as an unhandled rejection.
- **The viewer never fetches a model.** The host hands over bytes; the viewer never learns a model's
  address.

## Lifecycle

| Call | Answer | Meaning |
|---|---|---|
| `whenReady()` | `Promise<ReadyInfo>` | Resolves once the viewer may be used (the same moment as the `ready` event). Rejects `webgl_unavailable` when it cannot start, `destroyed` after `destroy()`. |
| `getCapabilities()` | `ReadyInfo \| null` | What `ready` carried; `null` before it. |
| `on(type, listener)` | `() => void` | Subscribes to an event; the answer unsubscribes. An unknown event name throws `invalid_argument`. |
| `open({ name, bytes })` | `Promise<LoadedInfo>` | Shows a model. See [Opening a model](#opening-a-model). |
| `whenDrawn()` | `Promise<{ openId }>` | See [`whenDrawn()`](#whendrawn). |
| `close()` | `void` | Takes the model off (raising `closed` if one was shown) and ends an open under way, which rejects `cancelled`. |
| `setChrome(level)` | `void` | Switches the interface level: `'full'`, `'compact'` or `'none'`. See [interface-levels.md](interface-levels.md). |
| `setCompactToolbar(toolbar)` | `void` | Shows the small strip (`'strip'`) or the slim toolbar (`'slim'`) in the compact interface; kept while another level is shown. Raises no event. See [the slim toolbar](interface-levels.md#the-slim-toolbar). |
| `getCompactToolbar()` | `'strip' \| 'slim'` | Which of the two the compact interface shows, or would show. |
| `setLanguage(code)` | `void` | Switches the interface language; the same reading as the `language` mount option. |
| `resize()` | `void` | Sizes the drawing surface to the element as it is now. The viewer watches its element itself; this is for a host that restyles and must not wait a frame. |
| `destroy()` | `void` | Ends the viewer. See [embedding.md](embedding.md#destroying-a-viewer). |

### `ReadyInfo`

| Member | Meaning |
|---|---|
| `api` | `API_VERSION` (1). |
| `viewer` | `'dankez-caveview'`. |
| `version` | A text for a log line, never for a decision. See [versioning.md](versioning.md). |
| `build` | Where the build comes from: the fork's release, commit and its day, the upstream release it is based on (slx.10). For a host's own "about" text. See [versioning.md](versioning.md#what-a-viewer-says-about-itself). |
| `capabilities` | The groups of calls and events that work in this build. See [Capabilities](#capabilities). |
| `formats` | By extension, with the dot: `{ stations, stationRefs, surveyTree }`, what the build can say about a file of that kind before one is loaded. |
| `languages` | The interface catalogues: `sk`, `en`, `fr`, `de`, `ro`. |
| `shadings` | The colourings: `single`, `height`, `depth`, `survey`, `length`, `inclination`. |
| `options` | The view-option keys this build honours. |

`formats` in this build:

| Extension | `stations` | `stationRefs` | `surveyTree` | Kind |
|---|---|---|---|---|
| `.lox` | true | true | true | Therion |
| `.3d` | true | true | true | Survex |
| `.plt` | true | false | false | Compass (viewing only: no station names a host may store) |
| `.ply` | false | false | false | Point cloud |
| `.stl` | false | false | false | Mesh |

## Opening a model

```js
const info = await viewer.open({ name: 'test_simple.lox', bytes })  // ArrayBuffer or Uint8Array
```

- The extension of `name` (case ignored) picks the reader. A name with no reader (`.tif` included, which is
  terrain, not a model) fails `unsupported_format`.
- The bytes are copied: the host's buffer stays usable. A host that wants to hand the same model to
  another viewer later keeps its own copy; the viewer never hands bytes back.
- Every open gets an `openId` (1, 2, 3 … per controller). Its promise resolves with what `loaded` carries
  or rejects with a `ControllerError`; the same outcome is also raised as a `loaded` or `error` event with
  that `openId`, so a host uses whichever style it prefers.
- A newer `open` replaces one still under way: the older rejects `superseded`, and no `error` event is
  raised, since nothing went wrong. An open that cannot even start (an unknown extension) is answered after
  `open()` has returned and leaves an earlier open under way alone.
- `close()` or `destroy()` during an open makes it reject `cancelled`.
- `loaded` means the model was read and put in place; inside a `loaded` listener the stations, sections,
  focus and mark calls already work. The first frame comes a moment later (`drawn`).
- Each open makes a new drawing context; the view is blank between two models.

### `LoadedInfo`

| Member | Meaning |
|---|---|
| `openId` | The open this answers. |
| `name` | The name given to `open`. |
| `format` | `'.lox'`, `'.3d'`, `'.plt'`, `'.ply'` or `'.stl'`. |
| `stations` | The number of stations `getStations()` lists; for a format without station names, the named points: a Compass `.plt` counts every point of its plot (four lines, 4), while `getStations()` lists none. |
| `segments` | Legs, splays included. |
| `stationRefs` | Whether this file's stations carry full names a host may store. False: viewing only. |
| `surveyTree` | Whether the file has a survey hierarchy. |
| `layers` | The view-option keys this model has something behind (`splays`, `walls`, `scraps`, `entrances` …), so a host hides a control with nothing to show. |
| `bounds` | `{ min, max }` in the file's own coordinates. |

## `whenDrawn()`

Resolves with `{ openId }` when the first frame of the model on screen, or of the one being opened, has
been drawn; at once when that has happened already. The `drawn` event is raised at the same moment.

Rejects `no_model` with no model and no open under way, `superseded` when another open replaces the one
waited for, `cancelled` when the model is taken off first, the open's own error code when it fails, and
`destroyed`.

A host that needs the camera (to set a saved pose, to take a picture) waits for `whenDrawn()`, not for
`loaded`.

## Options

| Call | Answer | Meaning |
|---|---|---|
| `getOptions()` | `ViewOptions` | The options as they are now. Answers without a model too, and before `ready` (the starting values with the mount `view` applied). |
| `setOptions(partial)` | `{ ignored: string[] }` | Changes the keys given. Keys this build does not honour, and keys that are no option, are left alone and named in `ignored`. A value of the wrong kind throws `invalid_argument` and nothing is changed. Raises no `options` event. |
| `setTheme(theme)` | `void` | See [embedding.md](embedding.md#theme). |

### View options

The keys this build honours (`ready.options`), with a hosted viewer's starting values:

| Key | Type | Start | Meaning |
|---|---|---|---|
| `legs` | boolean | true | Passage legs (centreline). |
| `splays` | boolean | false | Splay shots. |
| `surfaceLegs` | boolean | false | Surface legs. |
| `stations` | boolean | true | Station squares. They only draw: a station is clicked and reported with them off too. |
| `stationLabels` | boolean | false | Station names. |
| `entrances` | boolean | true | Entrance markers (only stations the file flags as entrances). |
| `walls` | boolean | false | Passage walls built from the survey. |
| `scraps` | boolean | true | The drawn walls a `.lox` carries. |
| `box` | boolean | false | The bounding box. |
| `grid` | boolean | false | The grid. |
| `hud` | boolean | true | Compass, scale bar, colour legend and axis gizmo. |
| `shading` | `Shading` | `'single'` | The colouring of the passage legs. |
| `projection` | `'perspective' \| 'orthographic'` | `'perspective'` | The camera's projection. |
| `autoRotate` | boolean | false | The slow turn. It stops when the reader moves the model (raising `options { autoRotate: false }`). |
| `autoRotateSpeed` | number, -1 to 1 | 0.5 | Its speed; the sign is the direction. 0.5 is the application's own speed. |
| `stationLabelScale` | number, above 0 up to 10 | 1 | A multiple of the station-name size. |

The other members of `ViewOptions` (`verticalScale`, `lineWidth`, `terrain`, `liveMarkerLabels`,
`liveMarkerLabelSize`, `liveMarkerLabelBacking`, `liveMarkerMoveTime`, `liveMarkerClusterLabel`) are not
honoured by this build: `getOptions()` reports them at their neutral values (`1`, `1`, `false`, `true`,
`null`, `true`, `0`, `'count'`) and `setOptions()` returns them in `ignored`.

### Colourings (`Shading`)

| Value | Colours each passage leg by |
|---|---|
| `single` | One colour (the theme's `legs`). A hosted viewer's default. |
| `height` | Its height. |
| `depth` | Its depth below the top: below the `.lox` terrain surface if there is one, else below the highest entrance the file flags, else below the top of the model. |
| `survey` | The survey it was measured in. |
| `length` | Its length. |
| `inclination` | Its inclination. |

`depth`, `length` and `inclination` show a colour legend. A colouring applies to passage legs, as lines
and as tubes.

## The camera

| Call | Answer | Meaning |
|---|---|---|
| `setView(name, { animate? })` | `Promise<void>` | Turns to a named view of the whole model and frames it. `animate` (default true) moves there in about two thirds of a second. Never changes the projection. Resolves when the camera is at rest. |
| `resetView({ animate? })` | `Promise<void>` | The view a freshly loaded model opens in: `'iso'`, framing the model. |
| `getCamera()` | `CameraPose \| null` | The pose now; `null` with no model, and while the element is not displayed. |
| `setCamera(partial)` | `boolean` | Sets the pose at once, with no animation, ending a move in flight. A part left out stays. Raises no `view` event. Answers false where `getCamera()` would answer null. |
| `setFullscreen(on)` | `Promise<boolean>` | See [interface-levels.md](interface-levels.md#fullscreen). |

`ViewName` names the way the camera faces: `'plan'`, `'north'` (looks north), `'east'`, `'south'`,
`'west'`, `'below'` and `'iso'`.

`setView` and `resetView` reject `no_model`; `superseded` when a later view, focus or `setCamera`
replaces them; `cancelled` when the reader moves the model meanwhile; `invalid_argument` for an unknown
name.

### `CameraPose`

| Member | Meaning |
|---|---|
| `azimuth` | Radians about the vertical through the point looked at, -π to π. 0 looks north. |
| `polar` | Radians from looking straight down: 0 is a plan view, up to π. |
| `zoom` | 1 where the plan of the model just fits the element. `setCamera` brings it within 0.001 to 100,000. |
| `target` | `{ x, y, z }`, the point looked at, in the file's own coordinates. |
| `projection` | `'perspective'` or `'orthographic'`. |

`setCamera({ projection })` sets the `projection` option too, without an `options` event. A pose given
with a projection is set on the camera of that projection, so `setCamera(getCamera())` gives back the same
view across a projection change. A pose that is not an object, a value that is not a finite number, a
polar outside 0 to π or a zoom of 0 or less throws `invalid_argument`.

A hosted viewer keeps the reader's view when its element is resized or the projection changes (from any
control): the turn, tilt, target and zoom relative to the plan fit are kept, so the model keeps its share
of the view. A new model, `setView`, `resetView` and the full interface's own fit and view controls frame
it afresh. No event is raised for a kept view.

## Stations and surveys

These calls are explained in [stations.md](stations.md).

| Call | Answer | Meaning |
|---|---|---|
| `getSurveyTree()` | `SurveyNode \| null` | The survey hierarchy; `null` with no model and for a format with none. |
| `getStations()` | `readonly StationInfo[]` | The model's stations; empty with no model and for a format without station names. |
| `getStation(ref)` | `StationInfo \| null` | The station with exactly this path. |
| `resolveRef(text)` | `{ kind, ref, path } \| null` | Reads a name a person or another program wrote and answers the one station or survey it names. |
| `focusStation(ref, { mark?, closeUp?, span?, keepView?, animate? })` | `Promise<StationInfo>` | Flies to a station, marking it by default. |
| `focusSurvey(ref, { animate? })` | `Promise<SurveyNode>` | Frames a survey with everything in it. |
| `markStation(ref)` | `boolean` | Puts the one mark on a station without moving the camera. |
| `clearMark()` | `void` | Takes the mark off. |
| `setSectionVisible(ref, visible)` | `boolean` | Hides or shows a survey with everything inside it. |
| `showAllSections(ref?)` | `boolean` | Shows every survey, or every survey in the one named. |
| `getHiddenSections()` | `string[][]` | The paths of the surveys hidden. |

## Members this build does not have

These are declared so that a host's code compiles against every build, and fail with `unsupported` here
(thrown; `openMany` rejects): `addLiveMarker`, `moveLiveMarker`, `removeLiveMarker`, `clearLiveMarkers`,
`getLiveMarkers`, `setLiveMarkerClusterLabel`, `addTrail`, `updateTrail`, `setTrailProgress`,
`removeTrail`, `clearTrails`, `getTrails`, `setStationMedia`, `setStationMediaSource`,
`clearStationMedia`, `setStationMediaMarkers`, `openMany`, `getSectionBounds`, `getSectionColor`,
`beginCapture`, `captureFrame`, `endCapture`, `isCapturing`, `getStationSplays`, `getScreenPosition`. The
`liveMarker` and `mediaOpen` events are never raised.

## Events

Subscribe with `viewer.on(type, listener)`.

| Event | Carries | Raised when |
|---|---|---|
| `ready` | `ReadyInfo` | The viewer may be used. Once, never inside `mount()`. |
| `loaded` | `LoadedInfo` | A model was read and put in place (a host's `open`, or the reader's own with `fileControls`). |
| `error` | `{ code, openId?, detail? }` | An open failed (`openId` names it), the viewer could not start (`webgl_unavailable`), the drawing context was lost (`context_lost`) or drawing failed (`internal`). Not raised for `superseded` or `cancelled`, nor for an argument a call refused. |
| `progress` | `{ openId, phase, fraction? }` | Which part of a host's open is under way: `'reading'`, `'parsing'`, `'building'`. `fraction` (0 to 1, never decreasing, at most ten times a second) comes from the `.lox` and `.3d` readers. |
| `drawn` | `{ openId }` | The first frame of a model has been drawn. |
| `closed` | `{}` | The model was taken off: `close()`, the reader's own close, or a new open starting while one was shown. Only if a model was shown. |
| `station` | `StationPick` | A station was clicked or tapped. See [stations.md](stations.md#picking). |
| `leg` | `{ from, to, fromPath, toPath, survey, surveyPath, pointer }` | A passage leg was clicked where no station was near enough. |
| `entrance` | `{ ref, path, label, x, y, z, pointer }` | An entrance marker the file flags was clicked. |
| `view` | `{ pose, reason }` | The camera came to rest after a change other than `setCamera`: `'user'` (the reader moved the model), `'view'` (a named view ended, the viewer's own view controls included), `'focus'` (a focus ended). Never per frame, never for the slow turn, never for a still click. |
| `options` | `{ changed }` | The reader changed options with the viewer's own controls, or an open changed them (a point cloud or mesh turns stations, legs and splays off; the next survey model gives the host's layers back). Told once the open has ended, after `loaded`. Never for `setOptions`. |
| `fullscreen` | `{ on, requested? }` | The element went into the whole screen or came out; `requested: true` is a request to the host under `fullscreen: 'host'`. |
| `fullInterface` | `FullInterfaceRequest` | The reader pressed "Open the full viewer" on the compact strip (`fullInterface: 'host'`). |
| `compactToolbar` | `{ toolbar }` | The reader switched between the small strip and the slim toolbar (`'strip'` or `'slim'`). Never for `setCompactToolbar`. |
| `liveMarker`, `mediaOpen` | — | Declared; never raised by this build. |

`pointer` is `'mouse'`, `'touch'` or `'pen'`. Coordinates are the file's own, in metres: east, north, up.

## The full-interface request

When the reader presses "Open the full viewer", the `fullInterface` event carries where the reader is, as
the calls a host resumes with take it:

| Member | Meaning |
|---|---|
| `camera` | What `getCamera()` answers; `null` with no model drawn. |
| `mark` | The `ref` of the station the host marked (`markStation`, `focusStation`) on the model on screen, else `null`. A reader's click on a station is not a mark. |
| `options` | What `getOptions()` answers. |
| `shading` | The colouring, the same as `options.shading`. |

It carries no bytes: the host keeps its own copy of the model. The event is raised inside the reader's
press, so a listener may call `window.open()`. A press raises no `view` and no `options` event.

To resume in the new window:

```js
const v = mount(el, { chrome: 'full', language, theme, fullscreen: 'self' })
v.on('loaded', () => {
  v.setOptions(state.options)
  if (state.mark) v.markStation(state.mark)
})
await v.open({ name, bytes })
await v.whenDrawn()
if (state.camera) v.setCamera(state.camera)
```

`getCamera()` there then answers the same pose. Anything else of the host's (hidden sections, for
instance) is the host's to send along and set again. The whole recipe is in
[interface-levels.md](interface-levels.md#the-full-viewer-in-a-host-window).

## Capabilities

`ready.capabilities` (and `getCapabilities().capabilities`) lists a name when the whole group behind it
works in this build. A host reads it and hides or greys out what is missing instead of calling it.

| Name | Covers | Since |
|---|---|---|
| `open` | `open`, `loaded`, `error` | slx.4 |
| `chrome.full`, `chrome.none` | those levels | slx.4 |
| `chrome.compact` | the compact strip, `compactControls`, `toolbarPlacement` | slx.4 |
| `language` | `setLanguage`; catalogues in `ready.languages` | slx.4 |
| `stationPick` | the `station` event | slx.4 |
| `close` | `close`, the `closed` event | slx.4 |
| `progress` | the `progress` event | slx.4 |
| `drawn` | `whenDrawn`, the `drawn` event | slx.4 |
| `options` | `getOptions`, `setOptions`, the `options` event | slx.4 |
| `theme` | `setTheme`, the `theme` option | slx.4 |
| `views` | `setView`, `resetView` | slx.4 |
| `camera` | `getCamera`, `setCamera`, the `view` event | slx.4 |
| `fullscreen` | `setFullscreen`, the `fullscreen` event and option | slx.4 |
| `surveyTree` | `getSurveyTree` | slx.4 |
| `stationList` | `getStations`, `getStation` | slx.4 |
| `resolveRef` | `resolveRef` | slx.4 |
| `focus` | `focusStation`, `focusSurvey` | slx.4 |
| `mark` | `markStation`, `clearMark` | slx.4 |
| `sections` | `setSectionVisible`, `showAllSections`, `getHiddenSections` | slx.4 |
| `legPick` | the `leg` event | slx.4 |
| `entrancePick` | the `entrance` event | slx.4 |
| `fullInterface` | the `fullInterface` option, strip control and event | slx.8 |
| `fullControls` | the `fullControls` option | slx.9 |
| `build` | the `build` member of the `ready` answer | slx.10 |
| `slimToolbar` | the slim toolbar: the `compactToolbar` option and event, `setCompactToolbar`, `getCompactToolbar`, the `slimToolbar` strip control | slx.14 |

Two things depend on the file, not the build, and are therefore not capabilities: whether a format gives
full station names (`ready.formats[ext].stationRefs` before a load, `loaded.stationRefs` after it) and
whether it has a survey tree. A place that relies on picking reads `stationPick` **and**
`loaded.stationRefs`.

An older build ignores an option it does not know: a host that must not show the full-interface controls
it turns off checks `fullControls` in the list.

## Error codes

| Code | When | Arrives as |
|---|---|---|
| `unsupported_format` | The name's extension has no reader. | `open` rejects; `error` event |
| `unreadable` | The reader could not read the bytes: truncated, damaged, a version it does not know. | `open` rejects; `error` event |
| `empty_model` | Read, but it holds nothing to draw. | `open` rejects; `error` event |
| `worker_failed` | The reader's worker could not be started (wrong `assetBase`, blocked file): the viewer's fault, not the file's. | `open` rejects; `error` event |
| `superseded` | A newer open, view, focus or `setCamera` replaced this one. | The older promise rejects; no event |
| `cancelled` | `close()` or `destroy()` during an open; the reader moved the model during a view or focus; the model was taken off before its first frame. | The promise rejects; no event |
| `no_model` | The call needs a model on screen. | Thrown, or the promise rejects |
| `not_found` | The name is no station or survey of the model. | `focusStation`, `focusSurvey` reject |
| `unsupported` | The build cannot do the call, or the file's format gives no station names (focus calls). | Thrown, or the promise rejects |
| `invalid_argument` | An argument of the wrong kind or out of range. | Thrown, or the promise rejects |
| `destroyed` | The controller was used after `destroy()`. | Thrown, or the promise rejects |
| `webgl_unavailable` | No WebGL 2 context could be had. | `whenReady` and every `open` reject; `error` event |
| `context_lost` | The drawing context was taken away while running. | `error` event |
| `internal` | Anything else; `detail` says what, for a log. | Wherever it happened; `error` event |
| `network_blocked`, `capture_busy`, `capture_size` | Declared for features this build does not have; never raised. | — |

Calls with a natural empty answer do not throw for "nothing there": `markStation` and
`setSectionVisible` answer false, `getStation`, `getCamera` and `resolveRef` answer null, `getStations`
answers an empty list.

The reader's own error messages can be in Slovak (they come from upstream); the viewer's own `detail`
texts are English. In `chrome: 'none'` and `'compact'` the viewer shows no error text: a host shows its own
message from the code.
