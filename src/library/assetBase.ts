import { ControllerError } from './api'

/** The page a viewer is mounted on: where relative addresses start, and its origin. */
export interface PageAddress {
  baseURI: string
  origin: string
}

function currentPage(): PageAddress {
  return { baseURI: document.baseURI, origin: window.location.origin }
}

/**
 * Whether the viewer's own files may be fetched from this folder by a page: a plain web address
 * on the page's own origin, naming a folder and nothing more. A worker can only be started from
 * the page's own origin, and a file fetched from anywhere else would tell that server what the page
 * shows. A query or a fragment would end up in the middle of every file's address. Any other kind
 * of address (`blob:`, `data:`, `filesystem:` …) is refused even when its origin compares equal to
 * the page's: a page with an opaque origin would otherwise match every other opaque one.
 */
function folderProblem(address: URL, page: PageAddress): string | null {
  if (address.protocol !== 'http:' && address.protocol !== 'https:') return 'is not an http or https address'
  if (address.origin !== page.origin) return 'is not on the page\'s own origin'
  // A normalised address holds a question mark or a hash only where a query or a fragment starts,
  // an empty one included.
  if (address.href.includes('?') || address.href.includes('#')) return 'holds a query or a fragment'
  return null
}

/** The folder a host named for the viewer's files, as an absolute address ending in a slash. */
export function readAssetBase(value: unknown, page: PageAddress = currentPage()): string | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'string' || value === '') throw new ControllerError('invalid_argument', 'assetBase is the address of a folder')
  let address: URL
  try {
    address = new URL(value.endsWith('/') ? value : `${value}/`, page.baseURI)
  } catch {
    throw new ControllerError('invalid_argument', 'assetBase is not an address')
  }
  const problem = folderProblem(address, page)
  if (problem) throw new ControllerError('invalid_argument', `assetBase ${problem}`)
  return address.href
}

/**
 * Refuses a viewer whose script was loaded from a folder the page may not take the viewer's files
 * from. Its lazily loaded parts always come from beside the script, and without `assetBase` so do
 * its workers, fonts and textures: the library is served by the host's own server.
 */
export function checkScriptFolder(folder: string | null, page: PageAddress = currentPage()) {
  if (folder === null) return
  let address: URL
  try {
    address = new URL(folder)
  } catch {
    throw new ControllerError('invalid_argument', 'the viewer\'s script has no address')
  }
  const problem = folderProblem(address, page)
  if (problem) throw new ControllerError('invalid_argument', `the folder the viewer's script was loaded from ${problem}; serve the library from the page's own server`)
}
