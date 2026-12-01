import { useEffect, useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import axios from 'axios'
import toast from 'react-hot-toast'
import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { TaskList } from '@tiptap/extension-list/task-list'
import { TaskItem } from '@tiptap/extension-list/task-item'
import { useTheme } from '../context/useTheme'
import { hasValidAuthToken } from '../utils/session'
import EditorToolbar from '../components/EditorToolbar.jsx'
import EditorOverlays from '../components/EditorOverlays.jsx'
import { Moon, Sun, ArrowRight, Loader2 } from 'lucide-react'

const API = import.meta.env.VITE_API_URL || 'http://localhost:3001/api'

const INITIAL_DRAFT = `
<h2>Drafting together</h2>
<p>This is a live ProseMirror sheet. You can edit text here, select a phrase for inline formatting, or type <code>/</code> to insert a heading, list, or code block.</p>
<ul data-type="taskList">
  <li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked="checked"><span></span></label><div><p>Step-based conflict resolution across connected tabs</p></div></li>
  <li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div><p>Snapshot previews with word-level diffing</p></div></li>
</ul>
`

export default function Landing() {
  const navigate = useNavigate()
  const { theme, toggleTheme } = useTheme()
  const [launchingDemo, setLaunchingDemo] = useState(false)

  useEffect(() => {
    if (hasValidAuthToken()) {
      navigate('/dashboard')
    }
  }, [navigate])

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        undoRedo: {},
        link: { openOnClick: false },
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
    ],
    content: INITIAL_DRAFT,
    editorProps: {
      attributes: {
        class: 'focus:outline-none min-h-[220px]',
      },
    },
  })

  const handleLaunchDemo = async () => {
    setLaunchingDemo(true)
    try {
      const res = await axios.post(`${API}/auth/demo`)
      localStorage.setItem('token', res.data.token)
      localStorage.setItem('user', JSON.stringify(res.data.user))
      navigate('/dashboard')
    } catch {
      toast.error('Could not reach server — opening sign in')
      navigate('/login')
    } finally {
      setLaunchingDemo(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#faf9f5] dark:bg-[#111110] text-stone-900 dark:text-stone-100">
      <nav className="border-b border-stone-200/80 dark:border-stone-800 bg-[#faf9f5]/90 dark:bg-[#111110]/90 backdrop-blur-md sticky top-0 z-40">
        <div className="max-w-5xl mx-auto px-6 h-14 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2">
            <img src="/logo.svg" alt="CollabDocs" className="h-5 w-auto" />
            <span className="text-sm font-semibold tracking-tight">CollabDocs</span>
          </Link>

          <div className="flex items-center gap-4 text-xs sm:text-sm font-medium">
            <button
              onClick={toggleTheme}
              className="p-1.5 text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 rounded-md transition-colors"
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            <Link to="/login" className="text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 transition-colors">
              Sign in
            </Link>
            <button
              onClick={handleLaunchDemo}
              disabled={launchingDemo}
              className="bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 px-3.5 py-1.5 rounded-md hover:opacity-90 transition-opacity disabled:opacity-50"
            >
              {launchingDemo ? 'Opening…' : 'Open demo'}
            </button>
          </div>
        </div>
      </nav>

      <main className="max-w-5xl mx-auto px-6">
        {/* Hero */}
        <section className="pt-20 pb-12 max-w-2xl">
          <h1 className="font-serif text-4xl sm:text-5xl font-medium tracking-tight text-stone-900 dark:text-stone-50 leading-[1.1] mb-4">
            Write together, without stepping on each other.
          </h1>
          <p className="text-base text-stone-600 dark:text-stone-400 leading-relaxed mb-7">
            CollabDocs is a collaborative document editor built on ProseMirror step synchronization, WebSockets, and PostgreSQL snapshots.
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <button
              onClick={handleLaunchDemo}
              disabled={launchingDemo}
              className="inline-flex items-center gap-2 bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 font-medium px-5 py-2.5 rounded-lg text-sm hover:opacity-90 transition-opacity disabled:opacity-50"
            >
              {launchingDemo && <Loader2 size={15} className="animate-spin" />}
              <span>{launchingDemo ? 'Opening workspace…' : 'Try demo workspace'}</span>
              {!launchingDemo && <ArrowRight size={15} />}
            </button>
            <Link
              to="/login"
              className="text-sm font-medium text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 underline underline-offset-4"
            >
              Sign in or create account
            </Link>
            <a
              href="https://github.com/divya-3005/collab-editor"
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm text-stone-500 hover:text-stone-900 dark:hover:text-stone-100"
            >
              Source on GitHub
            </a>
          </div>
        </section>

        {/* Live Writing Sheet */}
        <section className="pb-20">
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181817] shadow-sm">
            <div className="border-b border-stone-200 dark:border-stone-800 px-4 bg-stone-50/70 dark:bg-[#141413] rounded-t-xl">
              <EditorToolbar editor={editor} />
            </div>
            <div className="px-6 sm:px-10 py-8">
              <EditorOverlays editor={editor} />
              <EditorContent editor={editor} />
            </div>
          </div>
        </section>

        {/* Architectural Notes */}
        <section className="border-t border-stone-200 dark:border-stone-800 py-16 grid grid-cols-1 md:grid-cols-3 gap-10">
          <div>
            <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100 mb-2">
              Central step sequencing
            </h2>
            <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
              Instead of sending full HTML strings on every keystroke, clients transmit serialized ProseMirror steps and rebase concurrent edits against monotonic server versions.
            </p>
          </div>
          <div>
            <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100 mb-2">
              Snapshots and rollbacks
            </h2>
            <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
              Save named milestones, inspect word-level diffs against your live document, and roll back inside an atomic PostgreSQL transaction.
            </p>
          </div>
          <div>
            <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100 mb-2">
              Scoped collaboration
            </h2>
            <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
              Invite teammates by email or create revocable guest links with view or edit permissions enforced on both REST routes and WebSocket rooms.
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-stone-200 dark:border-stone-800 px-6 py-8">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-stone-500">
          <span>CollabDocs</span>
          <span>Built by Divya Singh</span>
        </div>
      </footer>
    </div>
  )
}
