import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './nirog.css'
import './charts.css'
import './rx.css'
import App from './App.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
