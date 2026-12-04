import { modelFromHost } from '@shared/embed/embedMessages'

/**
 * Whether the viewer is hosted: shown inside another page, or handed its model by one (by address,
 * or as bytes in a message), rather than opened by a person as the standalone application.
 *
 * A hosted viewer keeps to the server it was served from. A map tile, a terrain download or a
 * request through a public proxy would tell another site where the cave is, and the page around it
 * decides what is shown to whom, so a hosted viewer:
 * - requests no map or terrain textures, no terrain heights and no Mapbox terrain, and never goes
 *   through a public CORS proxy;
 * - neither reads nor writes the map-tile cache, and does not remember the chosen language;
 * - offers no Google sign-in or Drive upload;
 * - shows no latitude or longitude of a station, no link to a map and no terrain download.
 *
 * The standalone application, opened with no model, keeps all of these. Anything else that must
 * differ between the two asks this function rather than reading the address itself.
 */
export function isHosted(): boolean {
  if (typeof window === 'undefined') return false
  const params = new URLSearchParams(window.location.search)
  return params.get('embed') === 'true' || params.has('model') || modelFromHost()
}
