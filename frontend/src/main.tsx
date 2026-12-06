import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ensureInterfaceMatchesServer } from './lib/buildInfo'

// A cached copy of an older interface reloads itself once when the server is newer
void ensureInterfaceMatchesServer()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
