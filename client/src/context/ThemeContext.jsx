import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { ThemeContext } from './useTheme'

function getInitialTheme() {
  const saved = localStorage.getItem('theme')
  if (saved === 'light' || saved === 'dark') return saved
  if (window.matchMedia?.('(prefers-color-scheme: dark)').matches) return 'dark'
  return 'light'
}

function applyThemeToDocument(theme) {
  const root = document.documentElement
  root.classList.toggle('dark', theme === 'dark')
  root.style.colorScheme = theme
}

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(getInitialTheme)
  const transitionIdRef = useRef(0)
  const fallbackTimerRef = useRef(null)

  useEffect(() => {
    localStorage.setItem('theme', theme)
    applyThemeToDocument(theme)
  }, [theme])

  useEffect(() => () => {
    if (fallbackTimerRef.current) clearTimeout(fallbackTimerRef.current)
  }, [])

  const toggleTheme = () => {
    const nextTheme = theme === 'light' ? 'dark' : 'light'
    const root = document.documentElement
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

    if (!reducedMotion && typeof document.startViewTransition === 'function') {
      const id = ++transitionIdRef.current
      if (fallbackTimerRef.current) {
        clearTimeout(fallbackTimerRef.current)
        fallbackTimerRef.current = null
      }
      root.classList.remove('theme-transition')

      const transition = document.startViewTransition(() => {
        // Pause partial element transitions so every node snaps into the new snapshot together.
        root.classList.add('theme-no-transition')
        applyThemeToDocument(nextTheme)
        localStorage.setItem('theme', nextTheme)
        flushSync(() => setTheme(nextTheme))
      })

      const cleanup = () => {
        if (transitionIdRef.current === id) {
          root.classList.remove('theme-no-transition')
        }
      }

      transition.ready.catch(() => {}).finally(cleanup)
      transition.finished.catch(() => {}).finally(cleanup)
      return
    }

    if (!reducedMotion) {
      root.classList.add('theme-transition')
      if (fallbackTimerRef.current) clearTimeout(fallbackTimerRef.current)
      fallbackTimerRef.current = setTimeout(() => {
        root.classList.remove('theme-transition')
        fallbackTimerRef.current = null
      }, 260)
    }

    setTheme(nextTheme)
  }

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  )
}
