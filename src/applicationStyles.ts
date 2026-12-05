// The application's stylesheets, as text. A stylesheet imported by a component lands in the
// document's head, which styles nothing inside a shadow root and would style the host page around
// it, so the components import none: whoever mounts the application puts these where it renders.
// The application's main component carries the rest of its rules in a style element of its own.
// Kept in the order the components used to load them.
import navigation from './shared/components/NavigationSidebar/NavigationSidebar.css?inline'
import toolbar from './shared/components/ViewerToolbar.css?inline'
import measurement from './shared/components/MeasurementPanel.css?inline'

export const applicationStyles = [navigation, toolbar, measurement].join('\n')
