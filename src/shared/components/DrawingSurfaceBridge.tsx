import { useEffect } from 'react'
import { useThree } from '@react-three/fiber'
import { registerDrawingSurface } from '@shared/utils/instanceRoot'

/**
 * Makes the canvas it is rendered in reachable from outside the 3D scene: to draw a frame at once
 * (a picture of a surface that does not keep its pixels), to follow its element's size without
 * waiting for the next frame, and to give its drawing context back when the instance goes away.
 * Reports a drawing context the browser took away.
 */
export function DrawingSurfaceBridge({ onContextLost }: { onContextLost?: () => void }) {
  const gl = useThree(state => state.gl)
  const get = useThree(state => state.get)

  useEffect(() => {
    const canvas = gl.domElement
    let released = false
    const draw = () => {
      if (released) return
      const state = get()
      state.gl.render(state.scene, state.camera)
    }
    const unregister = registerDrawingSurface({
      canvas,
      draw,
      resize() {
        // The element that is measured for the canvas is its parent.
        const box = canvas.parentElement?.getBoundingClientRect()
        if (released || !box || box.width === 0 || box.height === 0) return
        const state = get()
        if (state.size.width !== box.width || state.size.height !== box.height) state.setSize(box.width, box.height)
        draw()
        state.invalidate()
      },
      release() {
        if (released) return
        released = true
        gl.forceContextLoss()
        // The scene's own clean-up asks for the same a moment later; the context is gone by then.
        gl.forceContextLoss = () => {}
      },
    })
    const lost = () => { if (!released) onContextLost?.() }
    canvas.addEventListener('webglcontextlost', lost)
    return () => {
      unregister()
      canvas.removeEventListener('webglcontextlost', lost)
    }
  }, [gl, get, onContextLost])

  return null
}
