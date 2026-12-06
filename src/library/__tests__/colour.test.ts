import { afterEach, describe, expect, it, vi } from 'vitest'
import { Color } from 'three'
import { NAMED_COLOURS, readColour } from '../colour'
import { readTheme } from '../viewOptions'
import { ControllerError } from '../api'

const code = (run: () => unknown) => { try { run(); return 'ok' } catch (e) { return (e as ControllerError).code } }

describe('a theme colour', () => {
  it('is plain hex, a numeric rgb() or hsl(), or a named colour, and comes out as #rrggbb', () => {
    const cases: [string, string][] = [
      ['#fff', '#ffffff'], ['#AbC', '#aabbcc'], ['#123456', '#123456'], [' #00FF7f ', '#00ff7f'],
      ['rgb(255, 0, 0)', '#ff0000'], ['rgba(0,128,255,0.5)', '#0080ff'], ['RGB(0 255 0)', '#00ff00'], ['rgb(0 0 255 / 50%)', '#0000ff'],
      ['rgb(100%, 50%, 0%)', '#ff8000'], ['rgb(300, -5, 12.6)', '#ff000d'], ['rgba(10 20 30)', '#0a141e'],
      ['hsl(0, 100%, 50%)', '#ff0000'], ['hsl(120deg 100% 25%)', '#008000'], ['hsla(240, 100%, 50%, 0.3)', '#0000ff'],
      ['hsl(-120 100% 50% / 1)', '#0000ff'], ['hsl(60, 0%, 100%)', '#ffffff'],
      ['red', '#ff0000'], ['RebeccaPurple', '#663399'], ['lightgoldenrodyellow', '#fafad2'],
    ]
    for (const [text, hex] of cases) expect(readColour(text), text).toBe(hex)
  })

  it('is nothing else: no variable, no keyword that needs an element, no other colour function, nothing after it', () => {
    for (const text of [
      'var(--zz, url(https://off-origin.example/a.png))', 'var(--zz)', 'url(https://off-origin.example/a.png)',
      'red;background:url(https://off-origin.example/a.png)', 'red url(x.png)', 'currentColor', 'inherit', 'initial', 'transparent',
      'color-mix(in srgb, red, blue)', 'light-dark(red, blue)', 'oklch(0.7 0.1 200)', 'lab(50% 40 59)', 'color(srgb 1 0 0)',
      'hwb(0 0% 0%)', 'rgb(from red r g b)', 'rgb(var(--r), 0, 0)', 'rgb(1, 2)', 'rgb(1 2 3 4)', 'rgb(1, 2 3)', 'rgb(1 2 3 / )',
      'rgb(10%, 20, 30)', 'rgb(1e999, 0, 0)', 'rgb(none 0 0)', 'hsl(0, 100, 50)', 'hsl(1turn 100% 50%)', 'rgb(0,0,0)x',
      '#12345', '#1234', '#12345678', '#ggg', '', '   ', 'notacolour', 'image-set("a.png" 1x)', 'red\;', 'expression(alert(1))',
    ]) expect(readColour(text), text).toBeNull()
    for (const value of [null, undefined, 7, {}, ['#fff']]) expect(readColour(value)).toBeNull()
  })

  it('knows the same named colours as the 3D drawing, with the same values', () => {
    const three = Object.entries(Color.NAMES as Record<string, number>).map(([name, value]) => [name, value.toString(16).padStart(6, '0')])
    expect([...NAMED_COLOURS.entries()].sort()).toEqual(three.sort())
  })
})

describe('a theme read in a browser that takes any colour', () => {
  // A browser's own test for a colour takes forms that fetch an address; the theme must not lean on it.
  afterEach(() => { vi.unstubAllGlobals() })

  it('refuses what is not a theme colour and passes on the plain form of what is', () => {
    vi.stubGlobal('CSS', { supports: () => true })
    for (const bad of ['var(--zz, url(https://off-origin.example/a.png))', 'currentColor', 'color-mix(in srgb, red, blue)', 'oklch(0.7 0.1 200)']) {
      expect(code(() => readTheme({ base: 'dark', colors: { background: bad } })), bad).toBe('invalid_argument')
    }
    expect(readTheme({ base: 'light', colors: { legs: 'Red', background: '#FFF', box: 'rgb(0 0 255 / 0.5)', stations: 'hsl(120, 100%, 25%)' } }))
      .toEqual({ base: 'light', colors: { legs: '#ff0000', background: '#ffffff', box: '#0000ff', stations: '#008000' } })
  })
})
