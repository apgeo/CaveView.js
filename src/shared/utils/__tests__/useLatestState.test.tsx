import { renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useLatestState } from '../useLatestState'

describe('a state read back before it is drawn', () => {
  it('keeps a value written ahead through a redraw with the old state, and follows the state when it changes', () => {
    const before = { stations: true }
    const { result, rerender } = renderHook(({ state }) => useLatestState(state), { initialProps: { state: before } })
    result.current.current = { stations: false }
    rerender({ state: before })
    expect(result.current.current).toEqual({ stations: false })
    const after = { stations: true, splays: true }
    rerender({ state: after as typeof before })
    expect(result.current.current).toBe(after)
  })
})
