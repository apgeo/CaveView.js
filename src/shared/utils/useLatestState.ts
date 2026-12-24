import { useRef, type MutableRefObject } from 'react'

/**
 * A state as it is now, for code outside the drawing that changes it and reads it back at once.
 * Such code writes the new value here and asks React for it as well. React may draw for another
 * reason first, still with the old state: the value written here then stands until the state itself
 * changes, instead of falling back for the moment in between.
 */
export function useLatestState<T>(state: T): MutableRefObject<T> {
  const latest = useRef(state)
  const drawn = useRef(state)
  if (drawn.current !== state) {
    drawn.current = state
    latest.current = state
  }
  return latest
}
