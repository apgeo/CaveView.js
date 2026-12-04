import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
// The components no longer pull their stylesheets in themselves (a stylesheet imported by a
// module lands in the document, outside any shadow root); whoever mounts the application does.
import './shared/components/ViewerToolbar.css'
import './shared/components/MeasurementPanel.css'
import './shared/components/NavigationSidebar/NavigationSidebar.css'

// As the page itself, the application's box is the window: the root element is the container
// its sizes and its narrow-layout rules are measured against.
const root = document.getElementById('root')!
root.className = 'lv-root'
root.style.cssText = 'display:block;width:100vw;height:100vh;container:lv / size;'

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
