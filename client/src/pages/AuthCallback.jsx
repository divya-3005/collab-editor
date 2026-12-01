import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import axios from 'axios'
import { hasValidAuthToken } from '../utils/session'

const API = import.meta.env.VITE_API_URL || 'http://localhost:3001/api'

export default function AuthCallback() {
  const navigate = useNavigate()
  const hasExchanged = useRef(false)

  useEffect(() => {
    if (hasExchanged.current) return
    hasExchanged.current = true

    const params = new URLSearchParams(window.location.search)
    const code = params.get('code')

    if (!code) {
      navigate(hasValidAuthToken() ? '/dashboard' : '/login', { replace: true })
      return
    }

    axios
      .post(`${API}/auth/google/exchange`, { code })
      .then(res => {
        localStorage.setItem('token', res.data.token)
        if (res.data.user) {
          localStorage.setItem('user', JSON.stringify(res.data.user))
        }
        navigate('/dashboard', { replace: true })
      })
      .catch(() => {
        navigate('/login', { replace: true })
      })
  }, [navigate])

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#faf9f5] dark:bg-[#111110]">
      <div className="text-center">
        <div className="w-7 h-7 border-2 border-brand border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <p className="text-xs text-stone-500 dark:text-stone-400">Signing you in…</p>
      </div>
    </div>
  )
}
