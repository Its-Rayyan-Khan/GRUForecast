import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import './index.css'
import App from './App.tsx'

// After an update, a page opened earlier asks for files that no longer exist. Loading it
// again gets the new version. Once a minute at most, so that it can never go in circles.
window.addEventListener('vite:preloadError', () => {
  try {
    if (Date.now() - Number(sessionStorage.getItem('reloaded')) < 60_000) return
    sessionStorage.setItem('reloaded', String(Date.now()))
    window.location.reload()
  } catch {
    // Without storage, the error boundary offers a button instead.
  }
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
