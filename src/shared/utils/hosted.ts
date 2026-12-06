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
 * - offers no Google sign-in, Drive upload or share link;
 * - shows no latitude or longitude of a station, no link to a map and no terrain download.
 *
 * The viewer is hosted when any of these holds:
 * - it is shown in a frame, or was opened in a window by another page (`window.opener`). A host
 *   page that hands over its model by a message frames the viewer or opens it with a bare address,
 *   so this holds from the first moment, before the message arrives, and nothing the viewer does
 *   in the meantime (a demo opened, a map source picked) can reach a map service;
 * - the address asks for it with `embed`, whatever its value except `0` or `false`, a bare
 *   `?embed` included: a misspelt value keeps the viewer hosted rather than opening it up;
 * - the address names a model (`model`);
 * - a host page has handed it a model by a message;
 * - a host page has mounted it into an element of its own (a shadow root on the host's page).
 *
 * The library build is only ever hosted, so there the answer is fixed and the bundler leaves out
 * the code that only an unhosted viewer reaches, along with what it reads of the page's address.
 *
 * The standalone application, opened by a person with no model, keeps all of these. Anything else
 * that must differ between the two asks this function, at the moment it acts, rather than reading
 * the address itself or keeping an answer from earlier.
 */
export function isHosted(): boolean {
  if (__LV_LIBRARY__) return true
  if (typeof window === 'undefined') return false
  if (mountedByHost || isFramedOrOpened()) return true
  const params = new URLSearchParams(window.location.search)
  if (params.has('embed')) {
    const value = (params.get('embed') ?? '').trim().toLowerCase()
    if (value !== '0' && value !== 'false') return true
  }
  return params.has('model') || modelFromHost()
}

let mountedByHost = false

/**
 * Called by the code that mounts the viewer into a host page's element. The page that does so is
 * the host of every viewer on it, so this holds for the rest of the page's life.
 */
export function markMountedByHost() {
  mountedByHost = true
}

function isFramedOrOpened(): boolean {
  return (window.parent != null && window.parent !== window) || window.opener != null
}

/** Thrown by a request for map tiles, terrain or terrain heights that a hosted viewer refuses to send. */
export class HostedRequestRefused extends Error {
  constructor(what: string) {
    super(`A hosted viewer does not request ${what} from map services`)
    this.name = 'HostedRequestRefused'
  }
}

/** Throws when hosted; called by every function that would send a request to a map service. */
export function refuseWhenHosted(what: string) {
  if (isHosted()) throw new HostedRequestRefused(what)
}
