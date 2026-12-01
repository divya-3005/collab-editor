import { useEffect, useRef, useState } from 'react'
import { Download } from 'lucide-react'
import toast from 'react-hot-toast'
import { exportDocument } from '../utils/exportDocument.js'

export default function ExportMenu({ editor, title }) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef(null)

  useEffect(() => {
    if (!open) return
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  const handleExport = (format) => {
    setOpen(false)
    const result = exportDocument(editor, title, format)
    if (result && result !== 'print') {
      toast.success(`Exported .${result}`)
    }
  }

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        className="p-1.5 rounded text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors"
        title="Export"
        aria-label="Export document"
        aria-expanded={open}
      >
        <Download size={15} />
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-44 bg-white dark:bg-[#1c1b19] rounded-lg border border-stone-200 dark:border-stone-800 shadow-lg py-1 z-50 text-xs">
          <button
            type="button"
            onClick={() => handleExport('md')}
            className="w-full text-left px-3 py-2 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 flex items-center justify-between"
          >
            <span>Markdown</span>
            <span className="text-[10px] text-stone-400 font-mono">.md</span>
          </button>
          <button
            type="button"
            onClick={() => handleExport('txt')}
            className="w-full text-left px-3 py-2 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 flex items-center justify-between"
          >
            <span>Plain text</span>
            <span className="text-[10px] text-stone-400 font-mono">.txt</span>
          </button>
          <button
            type="button"
            onClick={() => handleExport('html')}
            className="w-full text-left px-3 py-2 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 flex items-center justify-between"
          >
            <span>HTML</span>
            <span className="text-[10px] text-stone-400 font-mono">.html</span>
          </button>
          <div className="border-t border-stone-100 dark:border-stone-800 my-1" />
          <button
            type="button"
            onClick={() => handleExport('print')}
            className="w-full text-left px-3 py-2 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 flex items-center justify-between"
          >
            <span>Print / PDF</span>
            <span className="text-[10px] text-stone-400">⌘P</span>
          </button>
        </div>
      )}
    </div>
  )
}
