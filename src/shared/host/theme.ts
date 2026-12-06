import type { ViewerOptions } from '@shared/types'
import type { HostTheme } from './hostLink'

/** The theme's colours in the viewer's terms, laid over the look the base names. */
export function themeColours(theme: HostTheme): Partial<ViewerOptions> {
  const c = theme.colors
  const out: Partial<ViewerOptions> = {}
  if (c.background) { out.colorBackground = c.background; out.colorBackground2 = undefined }
  if (c.legs) { out.colorTraverse = c.legs; out.colorTraverseTube = c.legs }
  if (c.splays) out.colorSplay = c.splays
  if (c.stations) out.colorStations = c.stations
  if (c.stationLabels) out.colorStationNames = c.stationLabels
  if (c.scraps) out.colorScraps = c.scraps
  if (c.box) out.colorBoundingBox = c.box
  return out
}
