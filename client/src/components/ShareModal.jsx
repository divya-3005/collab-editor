import { useEffect, useState, useCallback } from 'react'
import axios from 'axios'
import toast from 'react-hot-toast'
import { X, Copy, Check, Trash2 } from 'lucide-react'

const API = import.meta.env.VITE_API_URL || 'http://localhost:3001/api'

export default function ShareModal({ docId, docTitle, headers, onClose }) {
  const [tab, setTab] = useState('link')
  const [sharePermission, setSharePermission] = useState('view')
  const [shareUrl, setShareUrl] = useState('')
  const [generatingLink, setGeneratingLink] = useState(false)
  const [copied, setCopied] = useState(false)

  const [inviteEmail, setInviteEmail] = useState('')
  const [invitePermission, setInvitePermission] = useState('edit')
  const [inviting, setInviting] = useState(false)

  const [collaborators, setCollaborators] = useState([])
  const [shareLinks, setShareLinks] = useState([])
  const [loadingAccess, setLoadingAccess] = useState(true)

  const refreshAccess = useCallback(async () => {
    try {
      const res = await axios.get(`${API}/documents/${docId}/access`, { headers })
      setCollaborators(res.data.collaborators || [])
      setShareLinks(res.data.shareLinks || [])
    } catch {
      // Only owners can view access controls
    } finally {
      setLoadingAccess(false)
    }
  }, [docId, headers])

  useEffect(() => {
    let cancelled = false
    axios.get(`${API}/documents/${docId}/access`, { headers })
      .then((res) => {
        if (cancelled) return
        setCollaborators(res.data.collaborators || [])
        setShareLinks(res.data.shareLinks || [])
      })
      .catch(() => {
        // Only owners can view access controls
      })
      .finally(() => {
        if (!cancelled) setLoadingAccess(false)
      })
    return () => { cancelled = true }
  }, [docId, headers])

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  const generateShareLink = async () => {
    setGeneratingLink(true)
    try {
      const res = await axios.post(
        `${API}/documents/${docId}/share`,
        { permission: sharePermission },
        { headers }
      )
      setShareUrl(res.data.shareUrl)
      refreshAccess()
    } catch {
      toast.error('Failed to generate share link')
    } finally {
      setGeneratingLink(false)
    }
  }

  const handleRevokeLink = async (shareId) => {
    try {
      await axios.delete(`${API}/documents/${docId}/shares/${shareId}`, { headers })
      setShareLinks(prev => prev.filter(s => s.id !== shareId))
      toast.success('Share link revoked')
    } catch {
      toast.error('Failed to revoke share link')
    }
  }

  const handleInvite = async (e) => {
    e.preventDefault()
    if (!inviteEmail.trim()) return
    setInviting(true)
    try {
      const res = await axios.post(
        `${API}/documents/${docId}/collaborators`,
        { email: inviteEmail.trim(), permission: invitePermission },
        { headers }
      )
      setCollaborators(prev => [res.data, ...prev.filter(c => c.userId !== res.data.userId)])
      setInviteEmail('')
      toast.success(`Added ${res.data.name}`)
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to add collaborator')
    } finally {
      setInviting(false)
    }
  }

  const handleRemoveCollaborator = async (userId) => {
    try {
      await axios.delete(`${API}/documents/${docId}/collaborators/${userId}`, { headers })
      setCollaborators(prev => prev.filter(c => c.userId !== userId))
      toast.success('Access removed')
    } catch {
      toast.error('Failed to remove collaborator')
    }
  }

  const handleCopy = () => {
    navigator.clipboard.writeText(shareUrl)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/35 flex items-center justify-center p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="bg-white dark:bg-[#1c1b19] rounded-xl shadow-xl w-full max-w-md border border-stone-200 dark:border-stone-800 overflow-hidden">
        <div className="p-4 border-b border-stone-200 dark:border-stone-800 flex justify-between items-center">
          <div className="min-w-0">
            <span className="text-sm font-semibold text-stone-900 dark:text-stone-100 block">Share</span>
            <span className="text-[11px] text-stone-400 truncate block max-w-[260px]">
              {docTitle || 'Untitled Document'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 p-1 rounded"
            aria-label="Close share dialog"
          >
            <X size={16} />
          </button>
        </div>

        <div className="px-4 pt-2 flex gap-4 border-b border-stone-200 dark:border-stone-800 text-xs font-medium">
          <button
            onClick={() => setTab('link')}
            className={`pb-2.5 border-b-2 transition-colors ${
              tab === 'link'
                ? 'border-brand text-stone-900 dark:text-stone-100'
                : 'border-transparent text-stone-500 hover:text-stone-800 dark:hover:text-stone-200'
            }`}
          >
            Guest link
          </button>
          <button
            onClick={() => setTab('people')}
            className={`pb-2.5 border-b-2 transition-colors ${
              tab === 'people'
                ? 'border-brand text-stone-900 dark:text-stone-100'
                : 'border-transparent text-stone-500 hover:text-stone-800 dark:hover:text-stone-200'
            }`}
          >
            People ({collaborators.length})
          </button>
        </div>

        {tab === 'link' ? (
          <div className="p-4 space-y-4">
            <div className="flex gap-1 p-1 bg-stone-100 dark:bg-stone-900 rounded-lg">
              {['view', 'edit'].map((perm) => (
                <button
                  key={perm}
                  onClick={() => { setSharePermission(perm); setShareUrl('') }}
                  className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    sharePermission === perm
                      ? 'bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 shadow-sm'
                      : 'text-stone-500 hover:text-stone-700 dark:hover:text-stone-300'
                  }`}
                >
                  {perm === 'view' ? 'View only' : 'Can edit'}
                </button>
              ))}
            </div>

            {!shareUrl ? (
              <button
                onClick={generateShareLink}
                disabled={generatingLink}
                className="w-full bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 font-medium py-2 rounded-lg text-xs transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {generatingLink ? 'Creating…' : 'Create link'}
              </button>
            ) : (
              <div className="flex items-center gap-2 bg-stone-50 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-lg px-2.5 py-2">
                <span className="text-xs text-stone-600 dark:text-stone-400 truncate flex-1 font-mono">
                  {shareUrl}
                </span>
                <button
                  onClick={handleCopy}
                  className="flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded bg-stone-200 dark:bg-stone-800 text-stone-800 dark:text-stone-200 hover:opacity-90"
                >
                  {copied ? <Check size={12} /> : <Copy size={12} />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            )}

            {shareLinks.length > 0 && (
              <div className="pt-2 border-t border-stone-100 dark:border-stone-800">
                <div className="text-[11px] font-medium text-stone-400 mb-2">
                  Active links ({shareLinks.length})
                </div>
                <div className="space-y-1.5 max-h-36 overflow-y-auto">
                  {shareLinks.map((link) => (
                    <div
                      key={link.id}
                      className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-md bg-stone-50 dark:bg-stone-900/60 border border-stone-200/70 dark:border-stone-800"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-stone-800 dark:text-stone-200">
                          {link.permission === 'edit' ? 'Can edit' : 'View only'}
                        </span>
                        <span className="text-[10px] text-stone-400">
                          {new Date(link.createdAt).toLocaleDateString()}
                        </span>
                      </div>
                      <button
                        onClick={() => handleRevokeLink(link.id)}
                        className="text-[11px] text-red-600 dark:text-red-400 hover:underline"
                      >
                        Revoke
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="p-4 space-y-4">
            <form onSubmit={handleInvite} className="flex gap-2">
              <input
                type="email"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="teammate@example.com"
                required
                className="flex-1 text-xs bg-stone-50 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-lg px-2.5 py-1.5 outline-none focus:ring-1 focus:ring-brand text-stone-900 dark:text-stone-100"
              />
              <select
                value={invitePermission}
                onChange={(e) => setInvitePermission(e.target.value)}
                className="text-xs bg-stone-50 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-lg px-2 py-1.5 text-stone-700 dark:text-stone-300 outline-none"
              >
                <option value="edit">Can edit</option>
                <option value="view">View only</option>
              </select>
              <button
                type="submit"
                disabled={inviting}
                className="px-3 py-1.5 text-xs font-medium bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 rounded-lg hover:opacity-90 disabled:opacity-50"
              >
                {inviting ? '…' : 'Add'}
              </button>
            </form>

            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {loadingAccess ? (
                <p className="text-xs text-stone-400 py-3 text-center">Loading…</p>
              ) : collaborators.length === 0 ? (
                <p className="text-xs text-stone-400 py-4 text-center">
                  No collaborators invited yet.
                </p>
              ) : (
                collaborators.map((c) => (
                  <div
                    key={c.userId}
                    className="flex items-center justify-between px-2.5 py-2 rounded-lg bg-stone-50 dark:bg-stone-900/60 border border-stone-200/70 dark:border-stone-800 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-stone-900 dark:text-stone-100 truncate">{c.name}</p>
                      <p className="text-[11px] text-stone-400 truncate">{c.email}</p>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <span className="text-[11px] px-2 py-0.5 rounded bg-stone-200/70 dark:bg-stone-800 text-stone-600 dark:text-stone-300 capitalize">
                        {c.permission}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveCollaborator(c.userId)}
                        className="p-1 text-stone-400 hover:text-red-600 rounded"
                        title="Remove"
                        aria-label={`Remove ${c.name}`}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
