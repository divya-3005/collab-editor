import { useState, useEffect } from 'react'
import axios from 'axios'
import { useNavigate, Link, useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Eye, EyeOff, Loader2, Moon, Sun } from 'lucide-react'
import { useTheme } from '../context/useTheme'
import { hasValidAuthToken } from '../utils/session'

const API = import.meta.env.VITE_API_URL || 'http://localhost:3001/api'

const OAUTH_ERRORS = {
  oauth_unavailable: 'Google sign-in is not configured on this server.',
  oauth_state: 'Google sign-in expired. Please try again.',
}

export default function Login() {
  const [isRegister, setIsRegister] = useState(false)
  const [form, setForm] = useState({ name: '', email: '', password: '' })
  const [loading, setLoading] = useState(false)
  const [demoLoading, setDemoLoading] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { theme, toggleTheme } = useTheme()

  useEffect(() => {
    if (hasValidAuthToken()) {
      navigate('/dashboard')
    }
  }, [navigate])

  useEffect(() => {
    const errKey = searchParams.get('error')
    if (errKey && OAUTH_ERRORS[errKey]) {
      toast.error(OAUTH_ERRORS[errKey])
      searchParams.delete('error')
      setSearchParams(searchParams, { replace: true })
    }
  }, [searchParams, setSearchParams])

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (isRegister && form.password.length < 8) {
      toast.error('Password must be at least 8 characters')
      return
    }
    setLoading(true)
    try {
      const endpoint = isRegister ? '/auth/register' : '/auth/login'
      const payload = isRegister
        ? { name: form.name, email: form.email, password: form.password }
        : { email: form.email, password: form.password }

      const res = await axios.post(`${API}${endpoint}`, payload)
      localStorage.setItem('token', res.data.token)
      localStorage.setItem('user', JSON.stringify(res.data.user))
      toast.success(isRegister ? 'Account created' : 'Signed in')
      navigate('/dashboard')
    } catch (err) {
      toast.error(err.response?.data?.error || 'Authentication failed')
    } finally {
      setLoading(false)
    }
  }

  const handleDemoLogin = async () => {
    setDemoLoading(true)
    try {
      const res = await axios.post(`${API}/auth/demo`)
      localStorage.setItem('token', res.data.token)
      localStorage.setItem('user', JSON.stringify(res.data.user))
      navigate('/dashboard')
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to launch demo workspace')
    } finally {
      setDemoLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#faf9f5] dark:bg-[#111110] px-4 py-12 relative">
      <button
        type="button"
        onClick={toggleTheme}
        className="absolute top-4 right-4 p-2 text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 rounded-md transition-colors"
        aria-label="Toggle theme"
      >
        {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
      </button>

      <div className="w-full max-w-[390px]">
        <div className="flex justify-center mb-8">
          <Link to="/" className="flex items-center gap-2">
            <img src="/logo.svg" alt="CollabDocs" className="h-6 w-auto" />
            <span className="font-semibold text-stone-900 dark:text-stone-50 tracking-tight">CollabDocs</span>
          </Link>
        </div>

        <div className="bg-white dark:bg-[#181817] border border-stone-200 dark:border-stone-800 rounded-xl shadow-sm p-6 sm:p-8">
          <div className="text-center mb-6">
            <h1 className="text-lg font-semibold text-stone-900 dark:text-stone-50 mb-1">
              {isRegister ? 'Create account' : 'Sign in'}
            </h1>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              {isRegister ? 'Enter your details to start writing.' : 'Access your workspace and shared documents.'}
            </p>
          </div>

          <a
            href={`${API}/auth/google`}
            className="flex items-center justify-center gap-2.5 w-full bg-white dark:bg-[#1c1b19] border border-stone-200 dark:border-stone-700 rounded-lg px-4 py-2 text-sm font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors"
          >
            <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true">
              <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
              <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
              <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
              <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.18 1.48-4.97 2.31-8.16 2.31-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
            </svg>
            Continue with Google
          </a>

          <div className="relative flex items-center py-5">
            <div className="flex-1 h-px bg-stone-200 dark:bg-stone-800" />
            <span className="px-3 text-xs text-stone-400">or</span>
            <div className="flex-1 h-px bg-stone-200 dark:bg-stone-800" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {isRegister && (
              <div className="space-y-1">
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">Name</label>
                <input
                  type="text"
                  className="w-full bg-transparent border border-stone-200 dark:border-stone-700 rounded-lg px-3 py-2 text-sm text-stone-900 dark:text-stone-100 placeholder-stone-400 focus:outline-none focus:ring-2 focus:ring-brand focus:border-transparent"
                  placeholder="Jane Doe"
                  value={form.name}
                  onChange={e => setForm({ ...form, name: e.target.value })}
                  required
                />
              </div>
            )}
            <div className="space-y-1">
              <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">Email</label>
              <input
                type="email"
                className="w-full bg-transparent border border-stone-200 dark:border-stone-700 rounded-lg px-3 py-2 text-sm text-stone-900 dark:text-stone-100 placeholder-stone-400 focus:outline-none focus:ring-2 focus:ring-brand focus:border-transparent"
                placeholder="you@example.com"
                value={form.email}
                onChange={e => setForm({ ...form, email: e.target.value })}
                required
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">Password</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  className="w-full bg-transparent border border-stone-200 dark:border-stone-700 rounded-lg pl-3 pr-10 py-2 text-sm text-stone-900 dark:text-stone-100 placeholder-stone-400 focus:outline-none focus:ring-2 focus:ring-brand focus:border-transparent"
                  placeholder="••••••••"
                  value={form.password}
                  onChange={e => setForm({ ...form, password: e.target.value })}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(v => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 dark:hover:text-stone-300 p-0.5"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 hover:opacity-90 font-medium py-2.5 rounded-lg text-sm transition-opacity disabled:opacity-50"
            >
              {loading && <Loader2 size={15} className="animate-spin" />}
              <span>{loading ? 'Please wait…' : isRegister ? 'Create account' : 'Sign in'}</span>
            </button>
          </form>

          <button
            type="button"
            onClick={handleDemoLogin}
            disabled={demoLoading}
            className="w-full mt-3 py-2 text-xs font-medium text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 border border-stone-200 dark:border-stone-800 rounded-lg transition-colors disabled:opacity-50"
          >
            {demoLoading ? 'Opening demo…' : 'Continue as demo visitor'}
          </button>
        </div>

        <p className="text-center text-xs text-stone-500 dark:text-stone-400 mt-5">
          {isRegister ? 'Already have an account?' : "Don't have an account?"}{' '}
          <button
            type="button"
            className="text-stone-900 dark:text-stone-100 font-medium hover:underline"
            onClick={() => setIsRegister(!isRegister)}
          >
            {isRegister ? 'Sign in' : 'Sign up'}
          </button>
        </p>
      </div>
    </div>
  )
}
