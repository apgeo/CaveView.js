# Colouring single legs

An application that has a figure for each leg of a survey can have the viewer draw it.

```js
const coloured = viewer.setLegColors( [
  { from: 'cave.upper.1', to: 'cave.upper.2', color: '#2166ac' },
  { from: 'cave.upper.2', to: 'cave.upper.3', color: '#b2182b' }
] );

viewer.setLegColors( legs, { dashed: true } );   // broken lines, for figures that are estimates
viewer.setLegColors( null );                     // back to the shading there was
```

- **Which leg.** The two stations at its ends, in either order. A leg naming a station the model does not
  have is passed over, and the method returns how many legs of the model it coloured, so an application
  can tell names that fit nothing from a model that is all one colour.
  Every station of the name is looked at, so a survey called like a station beside it is not in the way.
- **The other legs** are drawn in the theme's `shading.unselected` colour.
- **The shading** is `CV2.SHADING_CUSTOM` while the colours are drawn. The reader can choose another from
  the toolbar or the keyboard; `viewer.shadingMode = CV2.SHADING_CUSTOM` brings the colours back.
- **Another model** starts without them.

`CV2.LEG_COLORS` is true in a build that has this (2.9.0-slx.28 and later).
