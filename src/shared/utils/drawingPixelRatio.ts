/**
 * The pixel ratio the view is drawn at: the screen's, above 1.5 only up to the cap, and 1 on an
 * ordinary screen and for a large model, the cap below that lowering it further.
 */
export function drawingPixelRatio(screen: number, cap: number, largeModel: boolean): number {
  if (largeModel) return Math.min(1, cap)
  return Math.min(screen > 1.5 ? Math.max(1.5, Math.min(screen, cap)) : 1, cap)
}
