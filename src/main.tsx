import { createRoot } from 'react-dom/client'
import './ui/style.css'
import { App } from './ui/App'

if (import.meta.env.DEV) void import('./dev')
createRoot(document.getElementById('root')!).render(<App />)
