import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { report, watchForProblems } from './services/problems'
import { watchTheme } from './services/theme'
import './index.css'

watchForProblems()
watchTheme()
const caught = (e: unknown) => { console.error(e); report('screen', e) }
createRoot(document.getElementById('root')!, { onCaughtError: caught, onUncaughtError: caught }).render(<StrictMode><App /></StrictMode>)
