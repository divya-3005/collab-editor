import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import axios from 'axios'
import './index.css'
import App from './App.jsx'

axios.interceptors.response.use(
  (response) => response,
  (error) => {
    const path = window.location.pathname
    const isPublicPath = path === '/login' || path === '/' || path.startsWith('/share/')
    if (error.response?.status === 401 && !isPublicPath) {
      localStorage.removeItem('token')
      localStorage.removeItem('user')
      window.location.href = '/login'
    }
    return Promise.reject(error)
  }
)

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
