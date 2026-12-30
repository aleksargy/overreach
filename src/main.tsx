import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { makeFogs } from './components/light/fog'
import { prepare } from './components/light/object'
import './data/backup'
import { watchKeyboard } from './data/keyboard'
import { useStore } from './data/store'
import './styles/index.css'

void useStore.getState().hydrate()

// sheets and the logger keep above the keyboard while you type
watchKeyboard()

// the fog behind each tab, drawn once; without it the app still opens
try {
  makeFogs()
} catch (e) {
  reportError(e)
}

// In a home-screen app, the page is at least the screen's height (see html in index.css): iOS lays it
// out a status bar short, and fixed bars at the foot would sit that much too high on a short page.
if (matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone) {
  const fit = () => {
    const [short, long] = [screen.width, screen.height].sort((a, b) => a - b)
    document.documentElement.style.setProperty('--screen-h', `${matchMedia('(orientation: landscape)').matches ? short : long}px`)
  }
  fit()
  addEventListener('resize', fit)
}

// ask the browser to keep IndexedDB under storage pressure; Safari decides for itself and may say no
void Promise.resolve()
  .then(() => navigator.storage?.persist?.())
  .catch(() => false)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// The turning objects' canvas is the only one that hears when iOS takes the graphics, so it's made whether the screen
// that opens has an object or not, once the start-up has played.
setTimeout(prepare, 2500)

// The single-file preview runs inside a sandboxed frame where service workers can't register.
if (import.meta.env.PROD && import.meta.env.VITE_PREVIEW !== '1' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
}
