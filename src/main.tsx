import { createRoot } from 'react-dom/client'
import { App } from './App'
import { ensureIsolation } from './isolation'
import './style.css'

void ensureIsolation().then((reloading) => {
  if (!reloading) createRoot(document.getElementById('root')!).render(<App />)
})
