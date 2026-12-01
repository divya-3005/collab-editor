import { useEffect, useState, useRef, useMemo, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { TaskList } from '@tiptap/extension-list/task-list'
import { TaskItem } from '@tiptap/extension-list/task-item'
import axios from 'axios'
import { LiveCursors, cursorPluginKey } from '../extensions/LiveCursors.js'
import { Collaboration, resetEditorCollabState } from '../extensions/Collaboration.js'
import socket from '../socket/socket.js'
import { usePresence } from '../hooks/usePresence.js'
import { useCollabSocket } from '../hooks/useCollabSocket.js'
import { useAutoSave } from '../hooks/useAutoSave.js'
import { useTheme } from '../context/useTheme'
import { exportDocument } from '../utils/exportDocument.js'
import EditorToolbar from '../components/EditorToolbar.jsx'
import EditorOverlays from '../components/EditorOverlays.jsx'
import ChatPanel from '../components/ChatPanel.jsx'
import toast from 'react-hot-toast'
import { Moon, Sun, Download, Lock, Edit3, MessageSquare } from 'lucide-react'

const API = import.meta.env.VITE_API_URL || 'http://localhost:3001/api'
const GUEST_COLORS = ['#0f766e', '#1d4ed8', '#b45309', '#be123c', '#4338ca', '#0369a1']

export default function SharedDocument() {
  const { shareToken } = useParams()
  const navigate = useNavigate()
  const { theme, toggleTheme } = useTheme()

  const [title, setTitle] = useState('')
  const [permission, setPermission] = useState('view')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [docId, setDocId] = useState(null)
  const [isConnected, setIsConnected] = useState(false)
  const [showExportMenu, setShowExportMenu] = useState(false)
  const [showChatPanel, setShowChatPanel] = useState(false)
  const [chatMessages, setChatMessages] = useState([])
  const [unreadChat, setUnreadChat] = useState(0)
  const [docRev, setDocRev] = useState(0)

  const localUser = useMemo(() => {
    const tag = Math.floor(1000 + Math.random() * 9000)
    const color = GUEST_COLORS[Math.floor(Math.random() * GUEST_COLORS.length)]
    return { name: `Guest ${tag}`, color }
  }, [])

  const clientID = useMemo(() => `guest-${Math.random().toString(36).slice(2)}`, [])
  const isApplyingRemote = useRef(false)
  const sendStepsRef = useRef(null)
  const docIdRef = useRef(null)
  const permissionRef = useRef('view')
  const cursorThrottleRef = useRef(null)

  useEffect(() => { docIdRef.current = docId }, [docId])
  useEffect(() => { permissionRef.current = permission }, [permission])

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        undoRedo: {},
        link: { openOnClick: false },
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      LiveCursors,
      Collaboration.configure({
        clientID,
        onSendSteps: () => sendStepsRef.current?.(),
        isApplyingRemote,
      }),
    ],
    content: '',
    editable: false,
    editorProps: {
      attributes: {
        class: 'focus:outline-none min-h-[480px]',
        'data-placeholder': 'Shared document…',
      },
    },
    onTransaction: ({ transaction }) => {
      if (transaction.docChanged) {
        setDocRev(r => r + 1)
      }
    },
    onSelectionUpdate: ({ editor: ed }) => {
      const currentDocId = docIdRef.current
      if (!currentDocId || !socket.connected || permissionRef.current !== 'edit') return
      if (cursorThrottleRef.current) return
      cursorThrottleRef.current = setTimeout(() => { cursorThrottleRef.current = null }, 50)
      socket.emit('cursor-move', {
        documentId: currentDocId,
        position: ed.state.selection.anchor,
        name: localUser.name,
        color: localUser.color,
      })
    },
  })

  useEffect(() => {
    if (!editor) return
    let cancelled = false

    const fetchSharedDoc = async () => {
      try {
        const res = await axios.get(`${API}/documents/shared/${shareToken}`)
        if (cancelled) return
        setTitle(res.data.title)
        setPermission(res.data.permission)
        setDocId(res.data.id)
        if (res.data.content && editor.isEmpty) {
          resetEditorCollabState(editor, res.data.content, 0, isApplyingRemote)
        }
        editor.setEditable(res.data.permission === 'edit')
      } catch (err) {
        if (!cancelled) {
          setError(err.response?.data?.error || 'Invalid or expired share link')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    fetchSharedDoc()
    return () => { cancelled = true }
  }, [shareToken, editor])

  const { remoteUsers, connectedUsers } = usePresence(docId)
  useEffect(() => {
    if (!editor || editor.isDestroyed) return
    editor.storage.liveCursors.cursors = remoteUsers
    editor.view.dispatch(editor.state.tr.setMeta(cursorPluginKey, { cursors: remoteUsers }))
  }, [editor, remoteUsers])

  const canEdit = permission === 'edit'
  const { saving, saveError, markClean } = useAutoSave(
    editor,
    docId,
    title,
    {},
    { enabled: canEdit && !!docId, shareToken }
  )

  const handleRemoteReset = useCallback(({ content, title: nextTitle }) => {
    if (nextTitle !== undefined) setTitle(nextTitle)
    if (content !== undefined) markClean()
    toast('Document restored by owner')
  }, [markClean])

  const handleChatMessage = useCallback((msg) => {
    setChatMessages(prev => [...prev, msg])
    if (!showChatPanel) {
      setUnreadChat(prev => prev + 1)
    }
  }, [showChatPanel])

  const handleChatHistory = useCallback((history) => {
    setChatMessages(history)
  }, [])

  const handleCollabError = useCallback((err) => {
    setError(err?.error || 'Share session invalid')
  }, [])

  const { sendPendingSteps } = useCollabSocket({
    documentId: docId,
    editor,
    localUser,
    token: shareToken,
    canEdit,
    isApplyingRemoteRef: isApplyingRemote,
    setIsConnected,
    onRemoteReset: handleRemoteReset,
    onChatMessage: handleChatMessage,
    onChatHistory: handleChatHistory,
    onCollabError: handleCollabError,
    onSynced: markClean,
  })

  useEffect(() => {
    sendStepsRef.current = sendPendingSteps
  }, [sendPendingSteps])

  useEffect(() => {
    if (showChatPanel) setUnreadChat(0)
  }, [showChatPanel])

  const stats = useMemo(() => {
    void docRev
    if (!editor || editor.isDestroyed) return { words: 0, readingTime: 1 }
    const text = editor.getText() || ''
    const words = text.trim() ? text.trim().split(/\s+/).length : 0
    return { words, readingTime: Math.max(1, Math.ceil(words / 200)) }
  }, [editor, docRev])

  const handleSendChat = (text) => {
    if (!docId) return
    socket.emit('doc-chat', {
      documentId: docId,
      text,
      sender: localUser.name,
      color: localUser.color,
    })
  }

  const handleExport = (format) => {
    setShowExportMenu(false)
    const result = exportDocument(editor, title, format)
    if (result && result !== 'print') {
      toast.success(`Exported .${result}`)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#faf9f5] dark:bg-[#111110]">
        <div className="w-6 h-6 border-2 border-brand border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#faf9f5] dark:bg-[#111110] p-6">
        <div className="text-center max-w-sm border border-stone-200 dark:border-stone-800 rounded-xl p-8 bg-white dark:bg-[#181817]">
          <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100 mb-1.5">Link unavailable</h2>
          <p className="text-xs text-stone-500 dark:text-stone-400 mb-6">{error}</p>
          <button
            onClick={() => navigate('/login')}
            className="text-xs font-medium text-brand hover:underline"
          >
            Go to sign in
          </button>
        </div>
      </div>
    )
  }

  const syncLabel = !isConnected
    ? 'Offline'
    : saveError
      ? 'Save failed'
      : saving
        ? 'Saving…'
        : `${connectedUsers} online`

  return (
    <div className="min-h-screen bg-[#faf9f5] dark:bg-[#111110] text-stone-900 dark:text-stone-100 flex flex-col">
      <header className="sticky top-0 z-40 bg-[#faf9f5]/95 dark:bg-[#111110]/95 backdrop-blur-md border-b border-stone-200 dark:border-stone-800 print-hidden">
        <div className="h-12 px-4 flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <span className="text-sm font-medium text-stone-900 dark:text-stone-100 truncate">
              {title || 'Untitled Document'}
            </span>
            <span className={`hidden sm:inline text-[11px] ${!isConnected || saveError ? 'text-red-500' : 'text-stone-400'}`}>
              {syncLabel}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {remoteUsers.size > 0 && (
              <div className="flex items-center -space-x-1.5 mr-1">
                {Array.from(remoteUsers.values()).map((u) => (
                  <div
                    key={u.socketId}
                    title={u.name}
                    className="w-6 h-6 rounded-full flex items-center justify-center text-white text-[10px] font-semibold border-2 border-[#faf9f5] dark:border-[#111110] select-none"
                    style={{ backgroundColor: u.color }}
                  >
                    {u.name.charAt(0).toUpperCase()}
                  </div>
                ))}
              </div>
            )}

            <span
              className={`text-xs font-medium px-2 py-0.5 rounded flex items-center gap-1 ${
                canEdit
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
                  : 'bg-stone-200/70 dark:bg-stone-800 text-stone-600 dark:text-stone-300'
              }`}
            >
              {canEdit ? <Edit3 size={11} /> : <Lock size={11} />}
              <span>{canEdit ? 'Can edit' : 'View only'}</span>
            </span>

            <button
              onClick={() => setShowChatPanel(v => !v)}
              className={`p-1.5 rounded relative transition-colors ${
                showChatPanel
                  ? 'bg-stone-200 dark:bg-stone-800 text-stone-900 dark:text-stone-100'
                  : 'text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-200/60 dark:hover:bg-stone-800'
              }`}
              title="Discussion"
            >
              <MessageSquare size={15} />
              {unreadChat > 0 && (
                <span className="absolute -top-0.5 -right-0.5 w-3.5 h-3.5 bg-brand text-white text-[9px] font-bold rounded-full flex items-center justify-center">
                  {unreadChat}
                </span>
              )}
            </button>

            <div className="relative">
              <button
                onClick={() => setShowExportMenu(v => !v)}
                className="p-1.5 rounded text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors"
                title="Export"
              >
                <Download size={15} />
              </button>

              {showExportMenu && (
                <div className="absolute right-0 mt-2 w-44 bg-white dark:bg-[#1c1b19] rounded-lg border border-stone-200 dark:border-stone-800 shadow-lg py-1 z-50 text-xs">
                  <button
                    onClick={() => handleExport('md')}
                    className="w-full text-left px-3 py-2 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 flex items-center justify-between"
                  >
                    <span>Markdown</span>
                    <span className="text-[10px] text-stone-400 font-mono">.md</span>
                  </button>
                  <button
                    onClick={() => handleExport('txt')}
                    className="w-full text-left px-3 py-2 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 flex items-center justify-between"
                  >
                    <span>Plain text</span>
                    <span className="text-[10px] text-stone-400 font-mono">.txt</span>
                  </button>
                  <button
                    onClick={() => handleExport('html')}
                    className="w-full text-left px-3 py-2 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 flex items-center justify-between"
                  >
                    <span>HTML</span>
                    <span className="text-[10px] text-stone-400 font-mono">.html</span>
                  </button>
                  <div className="border-t border-stone-100 dark:border-stone-800 my-1" />
                  <button
                    onClick={() => handleExport('print')}
                    className="w-full text-left px-3 py-2 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 flex items-center justify-between"
                  >
                    <span>Print / PDF</span>
                    <span className="text-[10px] text-stone-400">⌘P</span>
                  </button>
                </div>
              )}
            </div>

            <button
              onClick={toggleTheme}
              className="p-1.5 text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-200/60 dark:hover:bg-stone-800 rounded transition-colors"
              title="Toggle theme"
            >
              {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
            </button>
          </div>
        </div>

        {canEdit && (
          <div className={`border-t border-stone-200 dark:border-stone-800 px-4 h-10 flex items-center overflow-x-auto bg-white/80 dark:bg-[#161615]/80 transition-[padding] duration-200 ${showChatPanel ? 'lg:pr-[320px]' : ''}`}>
            <EditorToolbar editor={editor} />
          </div>
        )}
      </header>

      <div className="flex flex-1 overflow-hidden relative">
        <main className={`flex-1 overflow-y-auto transition-[margin] duration-200 ${showChatPanel ? 'lg:mr-80' : ''}`}>
          <div className="max-w-[740px] mx-auto px-6 sm:px-10 py-10">
            <div className="bg-white dark:bg-[#181817] border border-stone-200/80 dark:border-stone-800 rounded-xl px-6 sm:px-12 py-10 shadow-xs">
              <h1 className="doc-title-input mb-6">{title || 'Untitled Document'}</h1>
              <EditorOverlays editor={editor} disabled={!canEdit} />
              <EditorContent editor={editor} />
            </div>

            <div className="mt-4 px-2 text-[11px] text-stone-400 print-hidden">
              {stats.words} words · {stats.readingTime} min read
            </div>
          </div>
        </main>

        <ChatPanel
          open={showChatPanel}
          messages={chatMessages}
          onSend={handleSendChat}
          onClose={() => setShowChatPanel(false)}
        />
      </div>
    </div>
  )
}
