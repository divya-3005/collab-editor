import { useState, useCallback, useEffect, useRef } from 'react'
import axios from 'axios'
import toast from 'react-hot-toast'
import { getVersion, sendableSteps } from 'prosemirror-collab'

const API = import.meta.env.VITE_API_URL || 'http://localhost:3001/api'

export function useAutoSave(
  editor,
  id,
  title,
  headers,
  { enabled = true, isApplyingRemoteRef = null, isPreviewingRef = null, shareToken = null } = {}
) {
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(null)
  const isDirty = useRef(false)

  useEffect(() => {
    if (!editor || !enabled) return
    const handler = ({ transaction }) => {
      if (isApplyingRemoteRef?.current || isPreviewingRef?.current) return
      if (transaction?.docChanged) {
        isDirty.current = true
      }
    }
    editor.on('transaction', handler)
    return () => editor.off('transaction', handler)
  }, [editor, enabled, isApplyingRemoteRef, isPreviewingRef])

  const markClean = useCallback(() => {
    isDirty.current = false
  }, [])

  const markDirty = useCallback(() => {
    isDirty.current = true
  }, [])

  const saveDocument = useCallback(async ({ silent = false } = {}) => {
    if (!editor || editor.isDestroyed || !enabled) return
    if (isPreviewingRef && isPreviewingRef.current) return

    setSaving(true)
    setSaveError(null)
    try {
      const hasUnconfirmed = Boolean(sendableSteps(editor.state))
      const collabVersion = hasUnconfirmed ? undefined : getVersion(editor.state)
      const payload = {
        content: editor.getHTML(),
        ...(shareToken ? {} : { title: (title || '').trim() || 'Untitled Document' }),
        ...(collabVersion !== undefined && { collabVersion }),
      }

      if (shareToken) {
        await axios.patch(`${API}/documents/shared/${shareToken}`, payload)
      } else {
        await axios.patch(`${API}/documents/${id}`, payload, { headers })
      }

      isDirty.current = false
    } catch (err) {
      const msg = 'Auto-save failed. Your changes may not be saved.'
      setSaveError(msg)
      if (!silent) toast.error(msg)
      throw err
    } finally {
      setSaving(false)
    }
  }, [editor, id, title, headers, enabled, isPreviewingRef, shareToken])

  useEffect(() => {
    if (!editor || !enabled) return
    const interval = setInterval(() => {
      if (isDirty.current) {
        saveDocument().catch(() => {})
      }
    }, 3000)
    return () => clearInterval(interval)
  }, [editor, enabled, saveDocument])

  useEffect(() => {
    if (!enabled) return
    const handleKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        saveDocument().catch(() => {})
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [enabled, saveDocument])

  useEffect(() => {
    if (!enabled) return
    const handleBeforeUnload = (e) => {
      if (isDirty.current) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [enabled])

  return { saving, saveError, saveDocument, markClean, markDirty }
}
