import '@fontsource-variable/archivo'
import '@fontsource-variable/big-shoulders'
import './index.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { watchInstall } from './lib/install'
import { startRealtime } from './lib/realtime'
import { startSync } from './lib/sync'

watchInstall()
startSync()
startRealtime()
// Ask the browser not to clear match data when the phone is low on space.
void navigator.storage?.persist?.()

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
