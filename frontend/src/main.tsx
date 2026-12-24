import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ThemeProvider } from './hooks/useTheme'
import { triggerSingleChunkReload } from './utils/lazyWithRetry'

// Si Vercel desplegó un build nuevo mientras la app estaba abierta en el celular,
// recarga limpiamente una vez en lugar de dejar la vista en blanco/tildada.
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault()
  triggerSingleChunkReload()
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </StrictMode>,
)
