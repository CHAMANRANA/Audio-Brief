import './utils/theme'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import { BrowserRouter } from 'react-router'
import { ToastContainer } from 'react-toastify'



// StrictMode is off on purpose: react-modern-audio-player's waveform effect
// logs "[useWaveSurfer] missing required dependencies" when React double-invokes
// it (mount -> cleanup -> mount), because the first dynamic import resolves
// after its cleanup has already run.
createRoot(document.getElementById('root')!).render(
  <BrowserRouter>
    <App />
    <ToastContainer position='top-center' autoClose={3000}></ToastContainer>
  </BrowserRouter>,
)
