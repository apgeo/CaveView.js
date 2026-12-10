import { describe, expect, it } from 'vitest'
import { stripItems } from '../CompactStrip'

const all = () => true
const names = (items: ReturnType<typeof stripItems>) =>
  items.map(item => (item.kind === 'menu' ? `menu:${item.menu}` : item.control))

describe('the strip chooses its row by the width of the viewer', () => {
  it('shows every control on its own where the row fits', () => {
    expect(names(stripItems(null, all, 2000, 32))).toEqual([
      'stations', 'stationLabels', 'splays', 'walls', 'scraps', 'entrances',
      'viewPlan', 'viewNorth', 'viewEast', 'viewSouth', 'viewWest',
      'projection', 'shading', 'about', 'fullscreen', 'fullInterface',
    ])
  })

  it('puts the views in a menu, then the layers in another', () => {
    expect(names(stripItems(null, all, 13 * 34 + 16, 32))).toEqual([
      'stations', 'stationLabels', 'splays', 'walls', 'scraps', 'entrances',
      'menu:views', 'projection', 'shading', 'about', 'fullscreen', 'fullInterface',
    ])
    expect(names(stripItems(null, all, 360, 44))).toEqual([
      'menu:layers', 'menu:views', 'projection', 'shading', 'about', 'fullscreen', 'fullInterface',
    ])
  })

  it('lets the About control give way where even both menus do not fit, so no control is out of reach', () => {
    // A phone's model window: seven coarse buttons need 336 px and the viewer has fewer.
    const items = names(stripItems(null, all, 320, 44))
    expect(items).toEqual(['menu:layers', 'menu:views', 'projection', 'shading', 'fullscreen', 'fullInterface'])
    expect(6 * 44 + 5 * 2 + 16).toBeLessThanOrEqual(320)
  })

  it('keeps the host\'s own list as it is, whatever the width', () => {
    expect(names(stripItems(['about', 'stations'], all, 100, 44))).toEqual(['about', 'stations'])
  })
})
