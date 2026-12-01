import { Suspense, lazy } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { ThemeProvider } from './context/ThemeContext'
import { useTheme } from './context/useTheme'

const Landing = lazy(() => import('./pages/Landing'))
const Login = lazy(() => import('./pages/Login'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Document = lazy(() => import('./pages/Document'))
const AuthCallback = lazy(() => import('./pages/AuthCallback'))
const SharedDocument = lazy(() => import('./pages/SharedDocument'))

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
  const token = localStorage.getItem('token')
  return token ? children : <Navigate to="/login" />
}

export default function App() {
  return (
    <ThemeProvider>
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
                <Document />
              </PrivateRoute>
            } />
            <Route path="/auth/callback" element={<AuthCallback />} />
            <Route path="/share/:shareToken" element={<SharedDocument />} />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </ThemeProvider>
  )
}
