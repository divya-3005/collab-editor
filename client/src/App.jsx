import { Component, Suspense, lazy } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useParams } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { ThemeProvider } from './context/ThemeContext'
import { useTheme } from './context/useTheme'
import { getToken } from './utils/session'

const Landing = lazy(() => import('./pages/Landing'))
const Login = lazy(() => import('./pages/Login'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Document = lazy(() => import('./pages/Document'))
const AuthCallback = lazy(() => import('./pages/AuthCallback'))
const SharedDocument = lazy(() => import('./pages/SharedDocument'))

class AppErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false }
  }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#faf9f5] dark:bg-[#111110] p-6 text-stone-900 dark:text-stone-100">
          <div className="text-center max-w-sm border border-stone-200 dark:border-stone-800 rounded-xl p-8 bg-white dark:bg-[#181817]">
            <h2 className="text-base font-semibold mb-1.5">Something went wrong</h2>
            <p className="text-xs text-stone-500 dark:text-stone-400 mb-5">
              Please reload the page to restore your session.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-xs font-medium bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 rounded-lg hover:opacity-90"
            >
              Reload page
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

const ThemedToaster = () => {
  const { theme } = useTheme()
  return (
    <Toaster
      position="top-right"
      toastOptions={{
        style: {
          fontFamily: 'Inter, sans-serif',
          fontSize: '0.8125rem',
          borderRadius: '8px',
          padding: '10px 14px',
          ...(theme === 'dark' ? {
            background: '#1c1b19',
            color: '#fafaf9',
            border: '1px solid #292524',
          } : {
            background: '#ffffff',
            color: '#1c1917',
            border: '1px solid #e7e5e4',
          }),
        },
        duration: 2800,
      }}
    />
  )
}

function RouteFallback() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#faf9f5] dark:bg-[#111110]">
      <div className="w-6 h-6 border-2 border-brand border-t-transparent rounded-full animate-spin" />
    </div>
  )
}

function PrivateRoute({ children }) {
  return getToken() ? children : <Navigate to="/login" />
}

function DocumentRoute() {
  const { id } = useParams()
  return <Document key={id} />
}

function SharedDocumentRoute() {
  const { shareToken } = useParams()
  return <SharedDocument key={shareToken} />
}

export default function App() {
  return (
    <ThemeProvider>
      <AppErrorBoundary>
        <BrowserRouter>
          <ThemedToaster />
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              <Route path="/" element={<Landing />} />
              <Route path="/login" element={<Login />} />
              <Route path="/dashboard" element={
                <PrivateRoute>
                  <Dashboard />
                </PrivateRoute>
              } />
              <Route path="/document/:id" element={
                <PrivateRoute>
                  <DocumentRoute />
                </PrivateRoute>
              } />
              <Route path="/auth/callback" element={<AuthCallback />} />
              <Route path="/share/:shareToken" element={<SharedDocumentRoute />} />
              <Route path="*" element={<Navigate to="/" />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </AppErrorBoundary>
    </ThemeProvider>
  )
}
