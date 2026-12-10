// The application's stylesheets, as text. A stylesheet imported by a component lands in the
// document's head, which styles nothing inside a shadow root and would style the host page around
// it, and a style element of the application's own would need a host's content security policy to
// allow inline styles: whoever mounts the application puts these where it renders.
import navigation from './shared/components/NavigationSidebar/NavigationSidebar.css?inline'
import toolbar from './shared/components/ViewerToolbar.css?inline'
import measurement from './shared/components/MeasurementPanel.css?inline'
import compactStrip from './shared/components/CompactStrip.css?inline'
import about from './shared/components/AboutViewer.css?inline'
import application from './App.css?inline'
import calibration from './shared/components/CalibrationModal.css?inline'

/** The rules the components bring, in the order they used to load them. */
export const applicationStyles = [navigation, toolbar, measurement, compactStrip, about].join('\n')

/**
 * The application's own rules and its calibration window's, which it used to put into style
 * elements of its own: they came before the components' rules in a shadow root (a shadow root's
 * own style elements come before its adopted sheets) and after them as the page.
 */
export const ownStyles = [application, calibration].join('\n')
