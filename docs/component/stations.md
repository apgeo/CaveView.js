# Stations and surveys

A host stores station names (to link a document to a station, to place a marker, to come back to a place)
and passes them back to the viewer later, possibly to another viewer. This page says which names a host
is given, how a station is picked, marked and focused, and how surveys are hidden and read.

## The name a host stores: `ref`

A station's `ref` is its **full path**: the names of the surveys it lies in, from the outermost, then its
own name, joined with full stops (`main.upper.12`). A survey is named the same way, without a station. This
is the spelling CaveView.js uses for the same file, so a name stored from either viewer works in both.

Three names travel with a station, with different jobs:

| Name | Job |
|---|---|
| `ref` | The name to store and pass back. |
| `path` | The same, split into its parts. A name inside it may itself contain a full stop, which the joined text cannot show. |
| `name` | The station's own short name, for showing. |
| `qualifiedName` | Therion's spelling, `name@inner.outer`, where the format keeps the surveys. For showing to someone who writes Therion; not a key. |

Every call that takes a station or a survey (`StationRef`) accepts either the joined text or the list of
parts. Matching is exact: case-sensitive, untrimmed, the whole path. A joined text is matched as joined, so
a survey whose own name contains a full stop is found by its parts. A looser reading is a separate,
explicit step: [`resolveRef`](#reading-a-written-name-resolveref).

Coordinates (`x`, `y`, `z`) are always the file's own, in metres: east, north, up. The viewer never turns
them into latitude and longitude.

### Per format

| Format | `ref` | `stationRefs` |
|---|---|---|
| Therion `.lox` | The station's surveys from the outermost below the file's root survey to the innermost, then its name. The root survey is never part of it. A survey with an empty name keeps its place (`a..b`). | true |
| Survex `.3d` | The label as the file writes it; `path` is the label split at its full stops, and `name` its last part. | true |
| Compass `.plt` | None: the reader does not give stations the full names other viewers know them by. Stations are drawn and clicks are reported, with `ref: null`. | false |
| `.ply` point cloud | No stations. | false |
| `.stl` mesh | No stations; its one named point, the model's centre, is reported with `ref: null` while the station squares are shown. | false |

`ready.formats[ext].stationRefs` says this before a load, `loaded.stationRefs` after it. For a file whose
`stationRefs` is false the station and survey calls behave as for an empty model: `getStations()` is empty,
`getStation()` and `getSurveyTree()` answer null, `markStation()` and `setSectionVisible()` answer false,
and the focus calls reject `unsupported`.

## The station set

For `.lox` and `.3d` a host is given exactly the stations CaveView.js lists for the same bytes, so a stored
name names the same station in both viewers:

- **`.lox`**: a station at an end of at least one shot that carries no flag. Shots flagged not-visible or
  no-dimensions count as splays, and duplicate shots are their own kind.
- **`.3d`**: at each place, the first label in file order that is neither surface-only nor anonymous. It is
  listed when the place ends a passage leg (not surface, duplicate or splay), or when it is the far end of a
  splay and starts a splay after the last one that ended there. A later label at the same place is never
  listed, and a leg's end is named by the listed station.

`getStations()`, `getStation()`, `resolveRef()`, the survey tree's counts, focus and mark all cover this set
only, and `loaded.stations` is `getStations().length`.

Other named points of the file (a labelled splay end, a station only on the surface, a second name at one
place) are drawn and picked as splay ends are: shown with the splays, never labelled, and no event names
them. The standalone application still lists every named station.

### `StationInfo`

| Member | Meaning |
|---|---|
| `ref`, `path`, `name` | As above. |
| `x`, `y`, `z` | The file's own coordinates, metres. |
| `entrance` | Present and true when the file flags the station as an entrance. Never guessed from the name. |
| `fixed` | Present and true for a fixed station (`.3d`). |
| `comment` | The surveyors' comment, where the file has one (`.lox`). |

`getStations()` answers one frozen list per model; `getStation(ref)` answers one entry of it or null.

## Picking

```js
viewer.on('station', pick => {
  if (pick.ref) linkToStation(pick.ref)       // a name to store
  else showPoint(pick.name, pick.x, pick.y, pick.z)
})
```

- A station is reported only for a finished click or tap: never on a press alone, never at the end of a
  drag that turned the model.
- A click is taken for a station when one is within about 10 px of it, **whether or not the station squares
  are shown**: the `stations` option only draws.
- For a file whose `stationRefs` is true, only stations of the [station set](#the-station-set) are
  reported. A click on any other point raises no `station` event at all.
- A station of a hidden survey cannot be picked.
- A press on the station the host marked passes through the mark and is reported, so a click on a station
  just focused (it is in the middle of the view) reports it.
- A press on an entrance marker the file flags raises `entrance` only, not also `station`.
- A click with no station within 10 px and a passage leg within about 6 px raises `leg`, with the two end
  stations and the survey the leg was measured in. Only for a file whose `stationRefs` is true, only for a
  leg CaveView.js also takes for a passage leg, and only when both its ends are in the station set. Hidden
  legs cannot be picked.

`StationPick` carries `ref` and `path` (null for a file whose `stationRefs` is false), `name`,
`qualifiedName` where the format keeps the surveys, `x`, `y`, `z` and `pointer` (`'mouse'`, `'touch'` or
`'pen'`).

A still click raises no `view` event. A press stops the slow turn (`options { autoRotate: false }`).

## Marking and focusing

| Call | Does |
|---|---|
| `markStation(ref)` | Puts the one mark on a station, without moving the camera. False for a name the model lacks. |
| `clearMark()` | Takes the mark off. |
| `focusStation(ref, options)` | Flies to a station from where the camera looks now, and marks it unless `mark: false`. Resolves with its `StationInfo`. |
| `focusSurvey(ref, { animate })` | Frames a survey with everything in it, from where the camera looks now. Resolves with its `SurveyNode`. |

`focusStation` options:

| Option | Default | Meaning |
|---|---|---|
| `mark` | `true` | Also put the mark on it (the mark goes on when the focus starts). |
| `closeUp` | `false` | Move in until about 15 metres are in view. |
| `span` | none | Move in until about this many metres are in view (brought within 0.01 to 10,000,000). Must be a number above 0. |
| `keepView` | — | Accepted; changes nothing, because a focus never turns the model. |
| `animate` | `true` | Fly there rather than jump. |

Neither `closeUp` nor `span` ever moves the camera out. The focus calls reject `not_found` (no such station
or survey), `no_model`, `unsupported` (a format without station names), `superseded` (a later view, focus
or `setCamera`), `cancelled` (the reader moved the model meanwhile) and `invalid_argument`.

The mark is drawn with the station squares off too. The mark and the hidden surveys start afresh with each
model.

## The station card

With `stationPopup: true` (the default in `full` and `compact`), a click on a station also opens the
viewer's own small card. In a host it shows the station's name, its coordinates in the file's own system
and its depth, and nothing that places it on the earth: no latitude or longitude, no map links, no terrain
download. Nor does it offer the standalone application's caver figure, profile cut or similar actions.

A host that shows its own details for a station (a side list, a link dialog) mounts with
`stationPopup: false` and listens to `station`.

## Hiding surveys

| Call | Does |
|---|---|
| `setSectionVisible(ref, visible)` | Hides or shows a survey with everything inside it: its legs of every kind, stations, names, entrances, splay ends and scraps. False for a name that is no survey. |
| `showAllSections(ref?)` | Shows every survey, or every survey inside the one named. |
| `getHiddenSections()` | The paths of the surveys hidden whole, each named once: a survey inside a hidden one is not listed. |

Showing a survey inside a hidden one shows that survey alone: the rest of the outer survey stays hidden,
its own legs and stations included (those are not listed by `getHiddenSections`). The file's root survey is
named `''`; stations and scraps that belong to no survey hide with it. The colour scales keep their whole
range while surveys are hidden. Stations of a hidden survey cannot be picked.

## The survey tree

```js
const root = viewer.getSurveyTree()
// { name: 'cave.lox', ref: '', path: [], stations: 120, children: [{ name: 'main', ref: 'main', … }] }
```

`SurveyNode` has `name`, `ref`, `path`, `stations` (stations of the set in it and below it) and `children`
(surveys only; stations come from `getStations()`). The root is named after the file name given to `open`,
with `ref` `''` and an empty `path`. Each call answers a fresh copy. `.lox` builds the tree from its survey
records, `.3d` from the dotted labels; other formats have none.

## Reading a written name: `resolveRef`

`resolveRef(text)` reads a name a person or another program wrote and answers the one station or survey it
names, as `{ kind: 'station' | 'survey', ref, path }`, or null for none and for more than one.

It tries, in order:

1. the whole text as an exact station path, then as an exact survey path;
2. Therion's `name@inner.outer` spelling;
3. the text written against a survey outside the one loaded (leading names the file does not have are
   dropped), or inside it (a path that ends the same way).

Empty survey names are ignored in the comparison. Of a text of several names at least two must match: the
last name alone, which may be met in any cave, never does. Of several matches, the one with nothing more in
front of it wins; otherwise the answer is null.

```js
const hit = viewer.resolveRef(textFromTheUser)
if (hit?.kind === 'station') await viewer.focusStation(hit.ref, { closeUp: true })
else if (hit?.kind === 'survey') await viewer.focusSurvey(hit.ref)
```
