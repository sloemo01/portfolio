import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './flap.css'
import './eyes.css'
import './toys.css'
import './components/modelpicker.css'
import './chat/torph.css'
import './styles.css'
import './components/dizzyDebug.js'   // TEMPORARY: only renders with ?dizzydebug=1

const rootElement = document.getElementById('root')
if (rootElement) {
  ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  )
} else {
  console.error('Root element not found')
}

// offline support: cache the app shell so a reload with no wifi still
// boots the app (which then shows the custom 404 page)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
}
