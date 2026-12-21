import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './panelRuntime'
import { App } from './App'
import { PanelApp } from './PanelApp'
import './app.css'

const isPanel = new URLSearchParams(window.location.search).get('window') === 'panel'

createRoot(document.getElementById('root')!).render(
  <StrictMode>{isPanel ? <PanelApp /> : <App />}</StrictMode>,
)
