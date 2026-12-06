import { useThree } from '@react-three/fiber'
import { GizmoHelper, GizmoViewport } from '@react-three/drei'
import { getTranslation, type Language } from '@shared/i18n'

/**
 * The orientation gizmo in the bottom right corner of a viewer.
 *
 * Its axes are put up only once the scene's camera controls are registered. A press on an axis turns
 * the camera, and that turn reads the controls in every frame; they are registered a few frames after
 * the scene is first drawn, and in those frames the gizmo's pieces have not been placed yet either and
 * all sit in the middle of the view, so an early press near the middle turned the camera without
 * controls and threw from inside the gizmo.
 *
 * The helper itself stays mounted with the scene: it draws the scene and then itself on top, and a
 * helper mounted later would draw after a post-processing pass and cover it.
 */
export function ViewGizmo({ visible = true, lift = 0, lang = 'sk' }: { visible?: boolean; lift?: number; lang?: Language }) {
  const controls = useThree(state => state.controls)
  // One letter per axis, in the order x (east), y (up), z (south).
  const labels = getTranslation(lang, 'gizmo.axes').split(' ') as [string, string, string]
  return (
    <GizmoHelper alignment="bottom-right" margin={[60, 60 + lift]}>
      {controls && visible && <GizmoViewport axisColors={['#ef4444', '#84cc16', '#3b82f6']} labelColor="white" labels={labels} />}
    </GizmoHelper>
  )
}
