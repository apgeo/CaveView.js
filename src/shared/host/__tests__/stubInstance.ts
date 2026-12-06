import { vi } from 'vitest'
import type { InstanceHandle } from '../hostLink'

/** An instance that answers every call with nothing: what a test of the link or the controller does not need. */
export function stubInstance(overrides: Partial<InstanceHandle> = {}): InstanceHandle {
  return {
    open: vi.fn(),
    resize: vi.fn(),
    close: vi.fn(),
    model: () => null,
    options: () => { throw new Error('not in this test') },
    setOptions: vi.fn(),
    camera: () => null,
    mark: vi.fn(),
    hide: vi.fn(),
    fullscreen: () => Promise.resolve(false),
    ...overrides,
  }
}
