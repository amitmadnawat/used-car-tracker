import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'

// Two pages share this website:
//   /seltos  the Kia Seltos ADAS showcase (its own look, loads three.js)
//   anything else  the Used Car Tracker app
// Each is loaded on its own so neither slows the other down.
const isSeltos = /^\/seltos\/?$/.test(window.location.pathname)
const Page = lazy(() => (isSeltos ? import('./seltos/SeltosPage') : import('./App.tsx')))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={null}>
      <Page />
    </Suspense>
  </StrictMode>,
)
