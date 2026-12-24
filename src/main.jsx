import React from 'react'
import ReactDOM from 'react-dom/client'
import { Capacitor } from '@capacitor/core'
import './compat'
import App from './App'
import '@fontsource-variable/urbanist'
import './styles.css'

// The phone frame and side panels are only for presenting the project in a wide browser window.
const narrow = window.matchMedia('(max-width: 820px)')
const setFull = () => document.documentElement.classList.toggle('full', Capacitor.isNativePlatform() || narrow.matches)
setFull()
narrow.addEventListener('change', setFull)

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
