import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
// Board colors from Settings, before any board renders.
import './lib/boardPrefs'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
