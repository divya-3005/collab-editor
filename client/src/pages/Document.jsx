import { useState, useCallback, useRef, useMemo, useEffect } from 'react'
import { useParams, Link } from 'react-router-dom'
import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { TaskList } from '@tiptap/extension-list/task-list'
import { TaskItem } from '@tiptap/extension-list/task-item'
import { LiveCursors, cursorPluginKey } from '../extensions/LiveCursors.js'
import { Collaboration } from '../extensions/Collaboration.js'
import socket from '../socket/socket.js'
import { useAuthHeaders } from '../hooks/useAuthHeaders.js'
import { useDocumentData } from '../hooks/useDocumentData.js'
import { useAutoSave } from '../hooks/useAutoSave.js'
import { useVersionHistory } from '../hooks/useVersionHistory.js'
import { usePresence } from '../hooks/usePresence.js'
import { useCollabSocket } from '../hooks/useCollabSocket.js'
import { useTheme } from '../context/useTheme'
import { exportDocument } from '../utils/exportDocument.js'
import { computeWordDiff } from '../utils/wordDiff.js'
import EditorToolbar from '../components/EditorToolbar.jsx'
import EditorOverlays from '../components/EditorOverlays.jsx'
import ShareModal from '../components/ShareModal.jsx'
import ChatPanel from '../components/ChatPanel.jsx'
import HistoryPanel from '../components/HistoryPanel.jsx'
import toast from 'react-hot-toast'
import {
  Moon, Sun, ArrowLeft, History, Clock, RotateCcw,
  MessageSquare, Download, GitCompare, Eye, Lock
} from 'lucide-react'

const USER_COLORS = ['#0f766e', '#1d4ed8', '#b45309', '#be123c', '#4338ca', '#0369a1']

export default function Document() {
  const { id } = useParams()
  const { theme, toggleTheme } = useTheme()
  const headers = useAuthHeaders()
  const token = localStorage.getItem('token') || ''

  const [showShareModal, setShowShareModal] = useState(false)
  const [showExportMenu, setShowExportMenu] = useState(false)
  const [activeSidePanel, setActiveSidePanel] = useState(null) // null | 'history' | 'chat'
  const [showDiffView, setShowDiffView] = useState(false)
  const [isConnected, setIsConnected] = useState(false)
  const [chatMessages, setChatMessages] = useState([])
  const [unreadChat, setUnreadChat] = useState(0)
  const [docRev, setDocRev] = useState(0)

  const localUser = useMemo(() => {
    if (!token) return null
    try {
      const decoded = JSON.parse(atob(token.split('.')[1]))
      const storedUser = JSON.parse(localStorage.getItem('user') || '{}')
      const name = storedUser?.name || decoded.name || 'Collaborator'
      const idx = Math.abs(decoded.userId?.charCodeAt(0) || 0) % USER_COLORS.length
      return { name, color: USER_COLORS[idx] }
    } catch {
      return { name: 'Collaborator', color: USER_COLORS[0] }
    }
  }, [token])

  const clientID = useMemo(() => `client-${Math.random().toString(36).slice(2)}`, [])
  const isApplyingRemote = useRef(false)
  const isPreviewing = useRef(false)
  const sendStepsRef = useRef(null)
  const localUserRef = useRef(localUser)
  const cursorThrottleRef = useRef(null)
  const canEditRef = useRef(true)

  useEffect(() => {
    localUserRef.current = localUser
  }, [localUser])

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
        isPreviewing,
      }),
    ],
    content: '',
    editorProps: {
      attributes: {
        class: 'focus:outline-none min-h-[480px]',
        'data-placeholder': 'Start writing, or type "/" for blocks…',
      },
    },
    onTransaction: ({ transaction }) => {
      if (transaction.docChanged) {
        setDocRev(r => r + 1)
      }
    },
    onSelectionUpdate: ({ editor: ed }) => {
      const user = localUserRef.current
      if (!user || !id || !socket.connected || !canEditRef.current) return
      if (cursorThrottleRef.current) return
      cursorThrottleRef.current = setTimeout(() => { cursorThrottleRef.current = null }, 50)
      socket.emit('cursor-move', {
        documentId: id,
        position: ed.state.selection.anchor,
        name: user.name,
        color: user.color,
      })
    },
  })

  const { remoteUsers } = usePresence(id)
  useEffect(() => {
    if (!editor || editor.isDestroyed) return
    editor.storage.liveCursors.cursors = remoteUsers
    editor.view.dispatch(editor.state.tr.setMeta(cursorPluginKey, { cursors: remoteUsers }))
  }, [editor, remoteUsers])

  const { title, setTitle, role } = useDocumentData(id, headers, editor, isApplyingRemote)
  const canEdit = role === 'owner' || role === 'edit'
  useEffect(() => {
    canEditRef.current = canEdit
  }, [canEdit])

  const { saving, saveError, saveDocument, markClean } = useAutoSave(
    editor,
    id,
    title,
    headers,
    { enabled: canEdit, isPreviewingRef: isPreviewing }
  )

  const {
    setShowHistoryPanel,
    versions,
    previewingVersion,
    liveHtmlSnapshot,
    loadingVersions,
    saveSnapshot,
    previewVersion,
    exitPreview,
    restoreVersion,
  } = useVersionHistory(id, headers, editor, saveDocument, setTitle, isApplyingRemote, isPreviewing)

  useEffect(() => {
    if (!editor || editor.isDestroyed) return
    editor.setEditable(canEdit && !previewingVersion)
  }, [editor, canEdit, previewingVersion])

  useEffect(() => {
    if (!previewingVersion) setShowDiffView(false)
  }, [previewingVersion])

  const handleRemoteReset = useCallback(({ title: nextTitle }) => {
    if (nextTitle !== undefined) setTitle(nextTitle)
    markClean()
    toast('Document restored to snapshot')
  }, [setTitle, markClean])

  const handleChatMessage = useCallback((msg) => {
    setChatMessages(prev => [...prev, msg])
    if (activeSidePanel !== 'chat') {
      setUnreadChat(prev => prev + 1)
    }
  }, [activeSidePanel])

  const handleChatHistory = useCallback((history) => {
    setChatMessages(history)
  }, [])

  const handleCollabError = useCallback((err) => {
    toast.error(err?.error || 'Collaboration permission error')
  }, [])

  const { sendPendingSteps } = useCollabSocket({
    documentId: id,
    editor,
    localUser,
    token,
    canEdit,
    isApplyingRemoteRef: isApplyingRemote,
    isPreviewingRef: isPreviewing,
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
    setShowHistoryPanel(activeSidePanel === 'history')
    if (activeSidePanel === 'chat') {
      setUnreadChat(0)
    }
  }, [activeSidePanel, setShowHistoryPanel])

  useEffect(() => {
    document.title = `${title || 'Untitled Document'} - CollabDocs`
  }, [title])

  const stats = useMemo(() => {
    void docRev
    if (!editor || editor.isDestroyed) return { words: 0, readingTime: 1 }
    const text = editor.getText() || ''
    const words = text.trim() ? text.trim().split(/\s+/).length : 0
    return { words, readingTime: Math.max(1, Math.ceil(words / 200)) }
  }, [editor, docRev])

  const diffTokens = useMemo(() => {
    if (!showDiffView || !previewingVersion) return []
    return computeWordDiff(previewingVersion.content, liveHtmlSnapshot)
  }, [showDiffView, previewingVersion, liveHtmlSnapshot])

  const handleSendChat = (text) => {
    if (!localUser) return
    socket.emit('doc-chat', {
      documentId: id,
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

  useEffect(() => {
    const handleEscape = (e) => {
      if (e.key === 'Escape') {
        setShowExportMenu(false)
        setShowShareModal(false)
      }
    }
    window.addEventListener('keydown', handleEscape)
    return () => window.removeEventListener('keydown', handleEscape)
  }, [])

  const togglePanel = (panel) => {
    setActiveSidePanel(prev => (prev === panel ? null : panel))
  }

  const syncLabel = !isConnected
    ? 'Offline'
    : saveError
      ? 'Save failed'
      : saving
        ? 'Saving…'
        : 'Saved'

  return (
    <div className="min-h-screen bg-[#faf9f5] dark:bg-[#111110] flex flex-col">
      <header className="sticky top-0 z-40 bg-[#faf9f5]/95 dark:bg-[#111110]/95 backdrop-blur-md border-b border-stone-200 dark:border-stone-800 print-hidden">
        <div className="flex items-center justify-between px-4 h-12">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              to="/dashboard"
              className="p-1.5 rounded text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors flex-shrink-0"
              title="Back to documents"
            >
              <ArrowLeft size={16} />
            </Link>
            <div className="w-px h-4 bg-stone-200 dark:bg-stone-800 flex-shrink-0" />
            <span className="text-sm font-medium text-stone-800 dark:text-stone-200 truncate max-w-[180px] sm:max-w-[300px]">
              {title || 'Untitled Document'}
            </span>
            <span
              className={`hidden sm:inline text-[11px] ${
                !isConnected || saveError ? 'text-red-600 dark:text-red-400' : 'text-stone-400'
              }`}
            >
              {syncLabel}
            </span>
            {!canEdit && (
              <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded bg-stone-200/70 dark:bg-stone-800 text-stone-600 dark:text-stone-300">
                <Lock size={10} /> View only
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {remoteUsers.size > 0 && (
              <div className="flex items-center -space-x-1.5 mr-1.5">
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
              onClick={() => togglePanel('chat')}
              className={`p-1.5 rounded relative transition-colors ${
                activeSidePanel === 'chat'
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

            <button
              onClick={() => togglePanel('history')}
              className={`p-1.5 rounded transition-colors ${
                activeSidePanel === 'history'
                  ? 'bg-stone-200 dark:bg-stone-800 text-stone-900 dark:text-stone-100'
                  : 'text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-200/60 dark:hover:bg-stone-800'
              }`}
              title="Version history"
            >
              <History size={15} />
            </button>

            <button
              onClick={toggleTheme}
              className="p-1.5 rounded text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors"
              title="Toggle theme"
            >
              {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
            </button>

            {role === 'owner' && (
              <button
                onClick={() => setShowShareModal(true)}
                className="px-3 py-1.5 text-xs font-medium bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 rounded-md hover:opacity-90 transition-opacity ml-1"
              >
                Share
              </button>
            )}
          </div>
        </div>

        {canEdit && (
          <div
            className={`border-t border-stone-200 dark:border-stone-800 px-4 h-10 flex items-center overflow-x-auto bg-white/80 dark:bg-[#161615]/80 transition-[padding] duration-200 ${
              activeSidePanel ? 'lg:pr-[320px]' : ''
            }`}
          >
            <EditorToolbar editor={editor} disabled={!!previewingVersion} />
          </div>
        )}
      </header>

      {previewingVersion && (
        <div
          className={`sticky top-[88px] z-30 bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200 dark:border-amber-900/60 px-4 py-2 transition-[padding] duration-200 print-hidden ${
            activeSidePanel ? 'lg:pr-[320px]' : ''
          }`}
        >
          <div className="max-w-[740px] mx-auto flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200 text-xs font-medium">
              <Clock size={14} />
              <span>
                {previewingVersion.name || `Version ${previewingVersion.versionNumber}`} ·{' '}
                {new Date(previewingVersion.createdAt).toLocaleString()}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowDiffView(v => !v)}
                className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors ${
                  showDiffView
                    ? 'bg-stone-900 text-white border-stone-900 dark:bg-stone-100 dark:text-stone-900 dark:border-stone-100'
                    : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-amber-300 dark:border-amber-800'
                }`}
              >
                {showDiffView ? <Eye size={12} /> : <GitCompare size={12} />}
                <span>{showDiffView ? 'Snapshot' : 'Compare diff'}</span>
              </button>
              <button
                onClick={exitPreview}
                className="px-2.5 py-1 text-xs font-medium text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-stone-100"
              >
                Exit
              </button>
              {canEdit && (
                <button
                  onClick={restoreVersion}
                  className="flex items-center gap-1.5 px-3 py-1 text-xs font-medium bg-amber-600 hover:bg-amber-700 text-white rounded-md transition-colors"
                >
                  <RotateCcw size={12} />
                  <span>Restore</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-1 overflow-hidden relative">
        <main className={`flex-1 overflow-y-auto transition-[margin] duration-200 ${activeSidePanel ? 'lg:mr-80' : ''}`}>
          <div className="max-w-[740px] mx-auto px-6 sm:px-10 py-10">
            <div className="bg-white dark:bg-[#181817] border border-stone-200/80 dark:border-stone-800 rounded-xl px-6 sm:px-12 py-10 shadow-xs">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onBlur={() => canEdit && saveDocument().catch(() => {})}
                disabled={!canEdit || !!previewingVersion}
                className="doc-title-input mb-6"
                placeholder="Untitled Document"
              />

              {showDiffView && previewingVersion ? (
                <div className="rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-[#141413] p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-500 mb-4 pb-3 border-b border-stone-200 dark:border-stone-800">
                    <span>Diff: v{previewingVersion.versionNumber} compared to current document</span>
                    <div className="flex items-center gap-3">
                      <span className="text-rose-600 dark:text-rose-400">Removed</span>
                      <span className="text-emerald-700 dark:text-emerald-400">Added</span>
                    </div>
                  </div>
                  <p className="text-sm leading-7 whitespace-pre-wrap text-stone-700 dark:text-stone-300">
                    {diffTokens.length === 0 ? (
                      <span className="text-stone-400 italic">No textual differences.</span>
                    ) : (
                      diffTokens.map((tok, idx) => {
                        if (tok.type === 'added') {
                          return (
                            <ins
                              key={idx}
                              className="no-underline bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 px-0.5 rounded"
                            >
                              {tok.text}
                            </ins>
                          )
                        }
                        if (tok.type === 'removed') {
                          return (
                            <del
                              key={idx}
                              className="bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 px-0.5 rounded line-through"
                            >
                              {tok.text}
                            </del>
                          )
                        }
                        return <span key={idx}>{tok.text}</span>
                      })
                    )}
                  </p>
                </div>
              ) : (
                <div className={previewingVersion ? 'opacity-75 pointer-events-none' : ''}>
                  <EditorOverlays editor={editor} disabled={!canEdit || !!previewingVersion} />
                  <EditorContent editor={editor} />
                </div>
              )}
            </div>

            <div className="mt-4 px-2 flex items-center justify-between text-[11px] text-stone-400 print-hidden">
              <span>{stats.words} words · {stats.readingTime} min read</span>
              <span>Type / for blocks</span>
            </div>
          </div>
        </main>

        <HistoryPanel
          open={activeSidePanel === 'history'}
          canEdit={canEdit}
          versions={versions}
          loadingVersions={loadingVersions}
          previewingVersion={previewingVersion}
          onSaveSnapshot={saveSnapshot}
          onPreviewVersion={previewVersion}
          onClose={() => setActiveSidePanel(null)}
        />
        <ChatPanel
          open={activeSidePanel === 'chat'}
          messages={chatMessages}
          onSend={handleSendChat}
          onClose={() => setActiveSidePanel(null)}
        />
      </div>

      {showShareModal && (
        <ShareModal
          docId={id}
          docTitle={title}
          headers={headers}
          onClose={() => setShowShareModal(false)}
        />
      )}
    </div>
  )
}
