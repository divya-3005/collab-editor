import { useState, useEffect, useRef } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import axios from 'axios'
import toast from 'react-hot-toast'
import {
  Plus, LogOut, FileText, Trash2, Moon, Sun, Search,
  ArrowUpDown, Star, Copy, Share2, LayoutGrid,
  List as ListIcon, X
} from 'lucide-react'
import { useTheme } from '../context/useTheme'
import { useAuthHeaders } from '../hooks/useAuthHeaders.js'
import { getStoredUser } from '../utils/session'
import ShareModal from '../components/ShareModal.jsx'

const API = import.meta.env.VITE_API_URL || 'http://localhost:3001/api'

const TEMPLATES = {
  blank: { title: 'Untitled Document', content: '' },
  spec: {
    title: 'Design Note',
    content:
      '<h1>Problem</h1><p>Describe what needs to change and why.</p>' +
      '<h2>Approach</h2><ul><li><p>Core design choices</p></li><li><p>Open questions</p></li></ul>',
  },
  meeting: {
    title: 'Meeting Notes',
    content:
      '<h1>Meeting Notes</h1><p><strong>Attendees:</strong> </p>' +
      '<h2>Action Items</h2><ul data-type="taskList">' +
      '<li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div><p>First follow-up</p></div></li>' +
      '</ul>',
  },
}

function highlightMatch(text, query) {
  if (!query) return text
  const idx = text.toLowerCase().indexOf(query.toLowerCase())
  if (idx === -1) return text
  return (
    <>
      {text.slice(0, idx)}
      <mark className="bg-brand/15 text-brand rounded px-0.5 not-italic font-medium">
        {text.slice(idx, idx + query.length)}
      </mark>
      {text.slice(idx + query.length)}
    </>
  )
}

function UserAvatar({ name }) {
  const cleaned = (name || '').trim()
  const initials = cleaned
    ? cleaned.split(/\s+/).map(n => n[0]).join('').slice(0, 2).toUpperCase()
    : 'U'
  return (
    <div className="w-7 h-7 rounded-md bg-stone-800 text-white dark:bg-stone-200 dark:text-stone-900 flex items-center justify-center text-[11px] font-semibold flex-shrink-0 select-none">
      {initials}
    </div>
  )
}

function formatRelativeDate(dateStr) {
  const date = new Date(dateStr)
  const diffMs = Date.now() - date.getTime()
  const diffMins = Math.floor(diffMs / 60000)
  const diffHours = Math.floor(diffMins / 60)
  const diffDays = Math.floor(diffHours / 24)

  if (diffMins < 1) return 'Just now'
  if (diffMins < 60) return `${diffMins}m ago`
  if (diffHours < 24) return `${diffHours}h ago`
  if (diffDays < 7) return `${diffDays}d ago`
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

export default function Dashboard() {
  const [documents, setDocuments] = useState([])
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [showUserMenu, setShowUserMenu] = useState(false)
  const [deletingId, setDeletingId] = useState(null)
  const [duplicatingId, setDuplicatingId] = useState(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [sortOrder, setSortOrder] = useState('recent')
  const [filterTab, setFilterTab] = useState('all')
  const [viewMode, setViewMode] = useState(() => localStorage.getItem('collab_view_mode') || 'grid')
  const [sharingDoc, setSharingDoc] = useState(null)

  const [starredIds, setStarredIds] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('collab_starred_docs') || '[]')
    } catch {
      return []
    }
  })

  const menuRef = useRef(null)
  const searchRef = useRef(null)
  const navigate = useNavigate()
  const { theme, toggleTheme } = useTheme()
  const headers = useAuthHeaders()
  const user = getStoredUser()

  useEffect(() => {
    let cancelled = false
    axios.get(`${API}/documents?limit=500`, { headers })
      .then((res) => {
        if (cancelled) return
        const docs = Array.isArray(res.data) ? res.data : res.data?.documents
        setDocuments(docs || [])
      })
      .catch(() => {
        if (!cancelled) toast.error('Failed to load documents')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [headers])

  useEffect(() => {
    localStorage.setItem('collab_view_mode', viewMode)
  }, [viewMode])

  useEffect(() => {
    localStorage.setItem('collab_starred_docs', JSON.stringify(starredIds))
  }, [starredIds])

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setShowUserMenu(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        searchRef.current?.focus()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [])

  useEffect(() => {
    if (!loading) document.title = 'Documents - CollabDocs'
  }, [loading])

  const createDocument = async (templateKey = 'blank') => {
    setCreating(true)
    const tpl = TEMPLATES[templateKey] || TEMPLATES.blank
    try {
      const res = await axios.post(
        `${API}/documents`,
        { title: tpl.title, content: tpl.content },
        { headers }
      )
      navigate(`/document/${res.data.id}`)
    } catch {
      toast.error('Failed to create document')
      setCreating(false)
    }
  }

  const handleDuplicateDoc = async (id, e) => {
    e.stopPropagation()
    setDuplicatingId(id)
    try {
      const res = await axios.post(`${API}/documents/${id}/duplicate`, {}, { headers })
      setDocuments((docs) => [res.data, ...docs])
      toast.success('Document duplicated')
    } catch {
      toast.error('Failed to duplicate document')
    } finally {
      setDuplicatingId(null)
    }
  }

  const handleDeleteDoc = async (id, e) => {
    e.stopPropagation()
    if (!window.confirm('Delete this document? This cannot be undone.')) return
    setDeletingId(id)
    try {
      await axios.delete(`${API}/documents/${id}`, { headers })
      setDocuments((docs) => docs.filter((d) => d.id !== id))
      setStarredIds((prev) => prev.filter((item) => item !== id))
      toast.success('Document deleted')
    } catch {
      toast.error('Failed to delete document')
    } finally {
      setDeletingId(null)
    }
  }

  const toggleStar = (id, e) => {
    e.stopPropagation()
    setStarredIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    )
  }

  const handleOpenShare = (doc, e) => {
    e.stopPropagation()
    setSharingDoc(doc)
  }

  const handleLogout = () => {
    localStorage.removeItem('token')
    localStorage.removeItem('user')
    navigate('/login')
  }

  const handleDeleteAccount = async () => {
    setShowUserMenu(false)
    if (!window.confirm('Delete your account and all documents permanently?')) return
    try {
      await axios.delete(`${API}/auth/me`, { headers })
      localStorage.removeItem('token')
      localStorage.removeItem('user')
      navigate('/')
    } catch {
      toast.error('Failed to delete account')
    }
  }

  const filteredDocs = documents
    .filter((doc) => {
      const matchesSearch = (doc.title || 'Untitled Document').toLowerCase().includes(searchQuery.toLowerCase())
      if (filterTab === 'starred') return matchesSearch && starredIds.includes(doc.id)
      if (filterTab === 'shared') return matchesSearch && doc.role && doc.role !== 'owner'
      return matchesSearch
    })
    .sort((a, b) => {
      if (sortOrder === 'title') {
        return (a.title || 'Untitled Document').localeCompare(b.title || 'Untitled Document')
      }
      return new Date(b.updatedAt) - new Date(a.updatedAt)
    })

  const starredCount = documents.filter((d) => starredIds.includes(d.id)).length
  const sharedCount = documents.filter((d) => d.role && d.role !== 'owner').length

  return (
    <div className="min-h-screen bg-[#faf9f5] dark:bg-[#111110] text-stone-900 dark:text-stone-100">
      <header className="sticky top-0 z-40 bg-[#faf9f5]/90 dark:bg-[#111110]/90 backdrop-blur-md border-b border-stone-200 dark:border-stone-800">
        <div className="max-w-5xl mx-auto px-6 h-14 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2">
            <img src="/logo.svg" alt="CollabDocs" className="h-5 w-auto" />
            <span className="text-sm font-semibold tracking-tight">CollabDocs</span>
          </Link>

          <div className="flex items-center gap-2">
            <button
              onClick={toggleTheme}
              className="p-1.5 text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 rounded-md transition-colors"
              title="Toggle theme"
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>

            <div className="relative" ref={menuRef}>
              <button
                onClick={() => setShowUserMenu((v) => !v)}
                className="flex items-center gap-2 p-1 pl-2 rounded-md hover:bg-stone-200/50 dark:hover:bg-stone-800 transition-colors"
              >
                <span className="text-xs font-medium text-stone-700 dark:text-stone-300 hidden sm:block">
                  {user.name}
                </span>
                <UserAvatar name={user.name} />
              </button>

              {showUserMenu && (
                <div className="absolute right-0 mt-2 w-52 bg-white dark:bg-[#1c1b19] rounded-lg border border-stone-200 dark:border-stone-800 shadow-lg py-1 z-50">
                  <div className="px-3.5 py-2.5 border-b border-stone-100 dark:border-stone-800">
                    <p className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">{user.name}</p>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate">{user.email}</p>
                  </div>
                  <div className="py-1">
                    <button
                      onClick={handleLogout}
                      className="w-full text-left flex items-center gap-2 px-3.5 py-2 text-xs text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
                    >
                      <LogOut size={13} /> Sign out
                    </button>
                  </div>
                  <div className="border-t border-stone-100 dark:border-stone-800 py-1">
                    <button
                      onClick={handleDeleteAccount}
                      className="w-full text-left flex items-center gap-2 px-3.5 py-2 text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                    >
                      <Trash2 size={13} /> Delete account
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 pt-10 pb-20">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-7">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-stone-900 dark:text-stone-50">
              Documents
            </h1>
            <div className="mt-1.5 flex items-center gap-2 text-xs text-stone-500">
              <span>Start from:</span>
              <button
                type="button"
                onClick={() => createDocument('spec')}
                disabled={creating}
                className="hover:text-stone-900 dark:hover:text-stone-100 underline underline-offset-2"
              >
                Design note
              </button>
              <span>·</span>
              <button
                type="button"
                onClick={() => createDocument('meeting')}
                disabled={creating}
                className="hover:text-stone-900 dark:hover:text-stone-100 underline underline-offset-2"
              >
                Meeting notes
              </button>
            </div>
          </div>

          <button
            onClick={() => createDocument('blank')}
            disabled={creating}
            className="inline-flex items-center justify-center gap-1.5 bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 hover:opacity-90 font-medium px-4 py-2 rounded-lg text-xs transition-opacity disabled:opacity-50"
          >
            <Plus size={15} />
            <span>{creating ? 'Creating…' : 'New document'}</span>
          </button>
        </div>

        {!loading && documents.length > 0 && (
          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between mb-6 pb-4 border-b border-stone-200 dark:border-stone-800">
            <div className="flex items-center gap-1 p-1 bg-stone-200/60 dark:bg-stone-900 rounded-lg w-fit text-xs font-medium">
              <button
                onClick={() => setFilterTab('all')}
                className={`px-3 py-1 rounded-md transition-colors ${
                  filterTab === 'all'
                    ? 'bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 shadow-sm'
                    : 'text-stone-500 hover:text-stone-900 dark:hover:text-stone-100'
                }`}
              >
                All ({documents.length})
              </button>
              <button
                onClick={() => setFilterTab('starred')}
                className={`px-3 py-1 rounded-md transition-colors ${
                  filterTab === 'starred'
                    ? 'bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 shadow-sm'
                    : 'text-stone-500 hover:text-stone-900 dark:hover:text-stone-100'
                }`}
              >
                Starred ({starredCount})
              </button>
              <button
                onClick={() => setFilterTab('shared')}
                className={`px-3 py-1 rounded-md transition-colors ${
                  filterTab === 'shared'
                    ? 'bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 shadow-sm'
                    : 'text-stone-500 hover:text-stone-900 dark:hover:text-stone-100'
                }`}
              >
                Shared ({sharedCount})
              </button>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex-1 sm:w-60">
                <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 pointer-events-none" />
                <input
                  ref={searchRef}
                  type="text"
                  placeholder="Search (⌘K)"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-8 pr-7 py-1.5 text-xs bg-white dark:bg-[#181817] border border-stone-200 dark:border-stone-800 rounded-lg text-stone-900 dark:text-stone-100 placeholder-stone-400 focus:outline-none focus:ring-1 focus:ring-brand"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 dark:hover:text-stone-300 p-0.5"
                    aria-label="Clear search"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>

              <button
                onClick={() => setSortOrder((s) => (s === 'recent' ? 'title' : 'recent'))}
                className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181817] rounded-lg text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 transition-colors"
                title="Change sort order"
                aria-label="Change sort order"
              >
                <ArrowUpDown size={13} />
                <span className="hidden md:inline">{sortOrder === 'recent' ? 'Recent' : 'A-Z'}</span>
              </button>

              <div className="flex items-center p-0.5 bg-stone-200/60 dark:bg-stone-900 rounded-lg border border-stone-200 dark:border-stone-800">
                <button
                  onClick={() => setViewMode('grid')}
                  className={`p-1.5 rounded-md transition-colors ${
                    viewMode === 'grid'
                      ? 'bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 shadow-sm'
                      : 'text-stone-500 hover:text-stone-900 dark:hover:text-stone-100'
                  }`}
                  title="Grid view"
                  aria-label="Grid view"
                >
                  <LayoutGrid size={13} />
                </button>
                <button
                  onClick={() => setViewMode('list')}
                  className={`p-1.5 rounded-md transition-colors ${
                    viewMode === 'list'
                      ? 'bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 shadow-sm'
                      : 'text-stone-500 hover:text-stone-900 dark:hover:text-stone-100'
                  }`}
                  title="List view"
                  aria-label="List view"
                >
                  <ListIcon size={13} />
                </button>
              </div>
            </div>
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="h-40 bg-stone-200/50 dark:bg-stone-800/40 rounded-xl animate-pulse" />
            ))}
          </div>
        ) : documents.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 px-6 text-center border border-dashed border-stone-300 dark:border-stone-800 rounded-xl">
            <FileText size={24} className="text-stone-400 mb-3" />
            <h3 className="text-sm font-medium text-stone-900 dark:text-stone-100 mb-1">No documents yet</h3>
            <p className="text-xs text-stone-500 mb-5">Create a new document to get started.</p>
            <button
              onClick={() => createDocument('blank')}
              disabled={creating}
              className="inline-flex items-center gap-1.5 bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 font-medium px-4 py-2 rounded-lg text-xs disabled:opacity-50"
            >
              <Plus size={14} /> {creating ? 'Creating…' : 'New document'}
            </button>
          </div>
        ) : filteredDocs.length === 0 ? (
          <div className="text-center py-16 text-sm text-stone-500">
            {filterTab === 'starred'
              ? 'No starred documents.'
              : filterTab === 'shared'
              ? 'No shared documents.'
              : `No documents matching "${searchQuery}".`}
          </div>
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredDocs.map((doc) => {
              const isStarred = starredIds.includes(doc.id)
              const isOwner = !doc.role || doc.role === 'owner'
              return (
                <div
                  key={doc.id}
                  onClick={() => navigate(`/document/${doc.id}`)}
                  className="group bg-white dark:bg-[#181817] border border-stone-200/90 dark:border-stone-800 hover:border-stone-300 dark:hover:border-stone-700 rounded-xl p-5 cursor-pointer transition-colors flex flex-col justify-between min-h-[164px]"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-2.5">
                      <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100 line-clamp-1 group-hover:text-brand transition-colors">
                        {searchQuery ? highlightMatch(doc.title || 'Untitled Document', searchQuery) : doc.title || 'Untitled Document'}
                      </h3>
                      <button
                        onClick={(e) => toggleStar(doc.id, e)}
                        className={`p-0.5 rounded transition-colors flex-shrink-0 ${
                          isStarred
                            ? 'text-amber-500'
                            : 'text-stone-300 dark:text-stone-700 hover:text-stone-500 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100'
                        }`}
                        title={isStarred ? 'Unstar' : 'Star'}
                        aria-label={isStarred ? 'Unstar document' : 'Star document'}
                      >
                        <Star size={14} className={isStarred ? 'fill-amber-500' : ''} />
                      </button>
                    </div>

                    <p className="text-xs text-stone-500 dark:text-stone-400 line-clamp-2 leading-relaxed">
                      {doc.snippet || 'Empty document'}
                    </p>
                  </div>

                  <div className="flex items-center justify-between pt-3 mt-4 border-t border-stone-100 dark:border-stone-800 text-[11px] text-stone-400">
                    <div className="flex items-center gap-2">
                      <span>{formatRelativeDate(doc.updatedAt)}</span>
                      {typeof doc.wordCount === 'number' && <span>· {doc.wordCount} words</span>}
                      {!isOwner && (
                        <span className="text-brand font-medium">· Shared</span>
                      )}
                    </div>

                    <div className="flex items-center gap-0.5 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                      {isOwner && (
                        <button
                          onClick={(e) => handleOpenShare(doc, e)}
                          className="p-1 rounded text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
                          title="Share"
                          aria-label="Share document"
                        >
                          <Share2 size={13} />
                        </button>
                      )}
                      <button
                        onClick={(e) => handleDuplicateDoc(doc.id, e)}
                        disabled={duplicatingId === doc.id}
                        className="p-1 rounded text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
                        title="Duplicate"
                        aria-label="Duplicate document"
                      >
                        <Copy size={13} />
                      </button>
                      {isOwner && (
                        <button
                          onClick={(e) => handleDeleteDoc(doc.id, e)}
                          disabled={deletingId === doc.id}
                          className="p-1 rounded text-stone-400 hover:text-red-600"
                          title="Delete"
                          aria-label="Delete document"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <div className="flex flex-col border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden bg-white dark:bg-[#181817]">
            <div className="grid grid-cols-[auto_1fr_auto_auto] gap-4 px-4 py-2.5 border-b border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-[#141413] text-[11px] font-medium text-stone-500 uppercase tracking-wider">
              <div className="w-5" />
              <div>Title</div>
              <div className="w-36 hidden sm:block">Updated</div>
              <div className="w-24 text-right">Actions</div>
            </div>
            <div className="divide-y divide-stone-100 dark:divide-stone-800">
              {filteredDocs.map((doc) => {
                const isStarred = starredIds.includes(doc.id)
                const isOwner = !doc.role || doc.role === 'owner'
                return (
                  <div
                    key={doc.id}
                    onClick={() => navigate(`/document/${doc.id}`)}
                    className="group grid grid-cols-[auto_1fr_auto_auto] gap-4 px-4 py-3 items-center cursor-pointer hover:bg-stone-50 dark:hover:bg-stone-800/40 transition-colors"
                  >
                    <button
                      onClick={(e) => toggleStar(doc.id, e)}
                      className={`p-1 rounded transition-colors ${
                        isStarred
                          ? 'text-amber-500'
                          : 'text-stone-300 dark:text-stone-700 hover:text-stone-500 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100'
                      }`}
                      aria-label={isStarred ? 'Unstar document' : 'Star document'}
                    >
                      <Star size={13} className={isStarred ? 'fill-amber-500' : ''} />
                    </button>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-stone-900 dark:text-stone-100 truncate group-hover:text-brand transition-colors">
                          {searchQuery ? highlightMatch(doc.title || 'Untitled Document', searchQuery) : doc.title || 'Untitled Document'}
                        </span>
                        {!isOwner && (
                          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-brand/10 text-brand">
                            Shared
                          </span>
                        )}
                      </div>
                      {doc.snippet && (
                        <p className="text-[11px] text-stone-400 truncate max-w-md">{doc.snippet}</p>
                      )}
                    </div>

                    <div className="w-36 hidden sm:block text-xs text-stone-500 truncate">
                      {formatRelativeDate(doc.updatedAt)}
                      {typeof doc.wordCount === 'number' && (
                        <span className="text-stone-400 ml-2">· {doc.wordCount}w</span>
                      )}
                    </div>

                    <div className="w-24 flex justify-end gap-1 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                      {isOwner && (
                        <button
                          onClick={(e) => handleOpenShare(doc, e)}
                          className="p-1.5 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 rounded"
                          title="Share"
                          aria-label="Share document"
                        >
                          <Share2 size={13} />
                        </button>
                      )}
                      <button
                        onClick={(e) => handleDuplicateDoc(doc.id, e)}
                        disabled={duplicatingId === doc.id}
                        className="p-1.5 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 rounded"
                        title="Duplicate"
                        aria-label="Duplicate document"
                      >
                        <Copy size={13} />
                      </button>
                      {isOwner && (
                        <button
                          onClick={(e) => handleDeleteDoc(doc.id, e)}
                          disabled={deletingId === doc.id}
                          className="p-1.5 text-stone-400 hover:text-red-600 rounded"
                          title="Delete"
                          aria-label="Delete document"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </main>

      {sharingDoc && (
        <ShareModal
          docId={sharingDoc.id}
          docTitle={sharingDoc.title}
          headers={headers}
          onClose={() => setSharingDoc(null)}
        />
      )}
    </div>
  )
}
