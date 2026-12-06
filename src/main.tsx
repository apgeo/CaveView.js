import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './shared/fonts/fonts.css'
import { applicationStyles, ownStyles } from './applicationStyles'

const styles = document.createElement('style')
styles.textContent = `${applicationStyles}\n${ownStyles}`
document.head.appendChild(styles)

// The application sizes itself, and switches to its phone layout, against the box of the element
// it renders into (a size container named `lv`), so that the same rules serve it as the page and
// mounted in a part of another page. As the page, that box is the browser's viewport.
const root = document.getElementById('root')!
root.style.cssText = 'display:block;width:100vw;height:100dvh;container:lv / size;'

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
