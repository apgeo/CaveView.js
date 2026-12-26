import { describe, expect, it } from 'vitest'
import { slimItems, stripItems, type SlimItem } from '../CompactStrip'

const all = () => true
const names = (items: ReturnType<typeof stripItems>) =>
  items.map(item => (item.kind === 'menu' ? `menu:${item.menu}` : item.control))

describe('the strip chooses its row by the width of the viewer', () => {
  it('shows every control on its own where the row fits, and the switch to the slim toolbar last', () => {
    expect(names(stripItems(null, all, 2000, 32))).toEqual([
      'stations', 'stationLabels', 'splays', 'walls', 'scraps', 'entrances',
      'viewPlan', 'viewNorth', 'viewEast', 'viewSouth', 'viewWest',
      'projection', 'shading', 'about', 'fullscreen', 'fullInterface', 'slimToolbar',
    ])
  })

  it('puts the views in a menu, then the layers in another', () => {
    expect(names(stripItems(null, all, 14 * 34 + 16, 32))).toEqual([
      'stations', 'stationLabels', 'splays', 'walls', 'scraps', 'entrances',
      'menu:views', 'projection', 'shading', 'about', 'fullscreen', 'fullInterface', 'slimToolbar',
    ])
    expect(names(stripItems(null, all, 400, 44))).toEqual([
      'menu:layers', 'menu:views', 'projection', 'shading', 'about', 'fullscreen', 'fullInterface', 'slimToolbar',
    ])
  })

  it('lets the About control, then the projection, give way where even both menus do not fit, so no control is out of reach', () => {
    // A phone's model window: eight coarse buttons need 384 px, seven 336 px.
    expect(names(stripItems(null, all, 360, 44))).toEqual(['menu:layers', 'menu:views', 'projection', 'shading', 'fullscreen', 'fullInterface', 'slimToolbar'])
    const narrowest = names(stripItems(null, all, 320, 44))
    expect(narrowest).toEqual(['menu:layers', 'menu:views', 'shading', 'fullscreen', 'fullInterface', 'slimToolbar'])
    expect(6 * 44 + 5 * 2 + 16).toBeLessThanOrEqual(320)
  })

  it('keeps the projection where the slim toolbar is not offered, which is the only other place it is', () => {
    const noSwitch = (control: string) => control !== 'slimToolbar'
    expect(names(stripItems(null, noSwitch, 320, 44))).toEqual(['menu:layers', 'menu:views', 'projection', 'shading', 'fullscreen', 'fullInterface'])
  })

  it('keeps the host\'s own list as it is, whatever the width', () => {
    expect(names(stripItems(['about', 'stations'], all, 100, 44))).toEqual(['about', 'stations'])
    expect(names(stripItems(['slimToolbar', 'stations'], all, 100, 44))).toEqual(['slimToolbar', 'stations'])
  })
})

const slimNames = (items: SlimItem[]) => items.map(item =>
  item.kind === 'control' ? item.control : item.kind === 'separator' ? '|' : item.kind === 'menu' ? `menu:${item.menu}` : `more(${item.controls.join(',')})`)
const width = (items: SlimItem[], size: number) =>
  items.reduce((sum, item) => sum + (item.kind === 'separator' ? 7 : size), 0) + (items.length - 1) * 2 + 16 + 6

describe('the slim toolbar folds by the width of the viewer', () => {
  it('shows every group in a row of its own controls on a wide viewer', () => {
    expect(slimNames(slimItems(all, 1400, 32))).toEqual([
      'viewPlan', 'viewNorth', 'viewEast', 'viewSouth', 'viewWest', 'viewIso', 'fit', '|',
      'projection', 'shading', '|',
      'stations', 'stationLabels', 'menu:layers', '|',
      'measure', 'depthSlice', 'more(autoRotate,labelSize,labelMode,gizmo)', '|',
      'about', 'fullscreen', 'fullInterface', 'slimToolbar',
    ])
  })

  it('folds the views into a menu in a side pane', () => {
    const items = slimItems(all, 600, 32)
    expect(slimNames(items)).toEqual([
      'menu:views', '|', 'projection', 'shading', '|', 'stations', 'stationLabels', 'menu:layers', '|',
      'measure', 'depthSlice', 'more(autoRotate,labelSize,labelMode,gizmo)', '|', 'about', 'fullscreen', 'fullInterface', 'slimToolbar',
    ])
    expect(width(items, 32)).toBeLessThanOrEqual(600)
  })

  it('moves the tools into More on a phone with a mouse-sized pointer, and leaves out the lines and About', () => {
    const items = slimItems(all, 360, 32)
    expect(slimNames(items)).toEqual([
      'menu:views', 'projection', 'shading', 'stations', 'stationLabels', 'menu:layers',
      'more(measure,depthSlice,autoRotate,labelSize,labelMode,gizmo)', 'fullscreen', 'fullInterface', 'slimToolbar',
    ])
    expect(width(items, 32)).toBeLessThanOrEqual(360)
  })

  it('on a phone\'s finger-sized controls puts the station layers in the menu and the projection in More, and fits', () => {
    for (const phone of [412, 375, 360]) {
      const items = slimItems(all, phone, 44)
      expect(slimNames(items)).toEqual([
        'menu:views', 'shading', 'menu:layers',
        'more(measure,depthSlice,projection,autoRotate,labelSize,labelMode,gizmo)', 'fullscreen', 'fullInterface', 'slimToolbar',
      ])
      expect(width(items, 44)).toBeLessThanOrEqual(phone)
      const layers = items.find(item => item.kind === 'menu' && item.menu === 'layers')
      expect(layers && layers.kind === 'menu' && layers.controls.slice(0, 2)).toEqual(['stations', 'stationLabels'])
    }
  })

  it('fits a 320 px phone where the host offers no window of the full interface', () => {
    const items = slimItems(control => control !== 'fullInterface', 320, 44)
    expect(slimNames(items)).toEqual([
      'menu:views', 'shading', 'menu:layers',
      'more(measure,depthSlice,projection,autoRotate,labelSize,labelMode,gizmo)', 'fullscreen', 'slimToolbar',
    ])
    expect(width(items, 44)).toBeLessThanOrEqual(320)
  })

  it('leaves out what the model or the host has nothing behind', () => {
    const without = new Set(['measure', 'labelSize', 'labelMode', 'stations', 'stationLabels', 'fixedStations', 'fullInterface', 'slimToolbar'])
    const names = slimNames(slimItems(control => !without.has(control), 1400, 32))
    for (const control of without) expect(names).not.toContain(control)
    expect(names).toContain('more(autoRotate,gizmo)')
  })
})
