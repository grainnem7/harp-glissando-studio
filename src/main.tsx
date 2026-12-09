import React from 'react'
import ReactDOM from 'react-dom/client'
import '@fontsource/ibm-plex-sans/latin-400.css'
import '@fontsource/ibm-plex-sans/latin-500.css'
import '@fontsource/ibm-plex-sans/latin-600.css'
import '@fontsource/source-serif-4/latin-400.css'
import '@fontsource/source-serif-4/latin-600.css'

// The chart-centred workspace is what opens. The earlier interface is kept beside it: "?classic" in the address opens that.
const Studio = React.lazy(() => import('./next/Studio.tsx'))
const Classic = React.lazy(() => import('./App.tsx'))
const classic = new URLSearchParams(window.location.search).has('classic')

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <React.Suspense fallback={null}>{classic ? <Classic /> : <Studio />}</React.Suspense>
  </React.StrictMode>,
)