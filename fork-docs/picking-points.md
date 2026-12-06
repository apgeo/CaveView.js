# Picking points on the walls

An application that places things in a cave by pointing at them — the stations of a survey still to be
made, a point of interest, a place to fly to — needs the point of the model the reader pointed at, not a
station. The fork reports it.

```js
viewer.surfacePicking = true;

viewer.addEventListener( 'surface', e => {
  // e.point: { x, y, z } — in the coordinates station.coordinates() gives
  // e.normal: { x, y, z } — the surface's unit normal, east, north, up
  // e.feature: 'scraps' | 'walls' | 'model'
  viewer.addLiveMarker( 'p' + n++, { position: e.point }, { label: 'p' + n } );
} );
```

- **What counts as a click.** A press of the left mouse button released within a few pixels of where it
  went down, or a tap of a finger or a pen. Turning the model is not a click, so the reader can keep
  turning it while picking is on.
- **What is hit.** The nearest *displayed* surface: the scraps of a Therion model, the walls built from
  passage dimensions, an imported model. Surfaces turned off, or in a hidden section, are not hit. A
  click on nothing dispatches nothing.
- **Stations.** A click on a station that is displayed and in front of the walls selects the station as
  before. One on a station behind the wall, or with stations hidden, is the wall's.
- **The normal** faces the way the surface was built to face, which is not always the reader's side —
  from outside the cave the reader sees the outside of the roof. An application that wants the point
  inside the passage decides which side that is.
- **Without a click**: `viewer.pickSurface( clientX, clientY )` answers the same for any point of the
  screen, or null.

## Markers at a point

`addLiveMarker( id, { position: [ x, y, z ] } )` (or `{ position: { x, y, z } }`) puts a live marker at a
point given by its coordinates, in the same frame as `station.coordinates()`. It is placed in whatever
model is loaded and kept when one is loaded again; `moveLiveMarker()` takes the same form.

`CV2.SURFACE_PICKING` is true in a build that has all of this (2.9.0-slx.27 and later).
