import { describe, expect, it } from 'vitest'
import { drawingPixelRatio } from '../drawingPixelRatio'

describe('the pixel ratio a view is drawn at', () => {
  it('under the default cap is what the viewer always drew at: 1.5 on a dense screen, else 1, and 1 for a large model', () => {
    expect([1, 1.25, 1.5, 2, 3].map(screen => drawingPixelRatio(screen, 1.5, false))).toEqual([1, 1, 1, 1.5, 1.5])
    expect(drawingPixelRatio(3, 1.5, true)).toBe(1)
  })

  it('goes up to a higher cap on a dense screen, and down to a lower one everywhere', () => {
    expect(drawingPixelRatio(2, 2, false)).toBe(2)
    expect(drawingPixelRatio(3, 2, false)).toBe(2)
    expect(drawingPixelRatio(1.6, 3, false)).toBe(1.6)
    expect(drawingPixelRatio(2, 0.5, false)).toBe(0.5)
    expect(drawingPixelRatio(1, 0.5, true)).toBe(0.5)
  })
})
