import { useState, useCallback, useEffect, useRef } from 'react'
import axios from 'axios'
import toast from 'react-hot-toast'
import socket from '../socket/socket.js'
import { resetEditorCollabState } from '../extensions/Collaboration.js'

const API = import.meta.env.VITE_API_URL || 'http://localhost:3001/api'

export function useVersionHistory(
  id,
  headers,
  editor,
  canEdit,
  saveDocument,
  title,
  setTitle,
  isApplyingRemoteRef,
  isPreviewingRef
) {
  const [showHistoryPanel, setShowHistoryPanel] = useState(false)
  const [versions, setVersions] = useState([])
  const [previewingVersion, setPreviewingVersion] = useState(null)
  const [liveHtmlSnapshot, setLiveHtmlSnapshot] = useState('')
  const [liveTitleSnapshot, setLiveTitleSnapshot] = useState('')
  const [loadingVersions, setLoadingVersions] = useState(false)
  const restoringLocalRef = useRef(false)

  const fetchVersions = useCallback(async () => {
    setLoadingVersions(true)
    try {
      const res = await axios.get(`${API}/documents/${id}/versions`, { headers })
      setVersions(res.data)
    } catch {
      toast.error('Failed to load version history')
    } finally {
      setLoadingVersions(false)
    }
  }, [id, headers])

  useEffect(() => {
    if (showHistoryPanel) fetchVersions()
  }, [showHistoryPanel, fetchVersions])

  const saveSnapshot = async (snapshotName = '') => {
    if (previewingVersion) return
    try {
      await saveDocument({ silent: true })
      await axios.post(
        `${API}/documents/${id}/snapshot`,
        snapshotName ? { name: snapshotName } : {},
        { headers }
      )
      toast.success('Snapshot saved')
      fetchVersions()
    } catch {
      toast.error('Failed to save snapshot')
    }
  }

  const previewVersion = async (version) => {
    if (!editor) return
    try {
      const res = await axios.get(
        `${API}/documents/${id}/versions/${version.id}`,
        { headers }
      )
      if (!previewingVersion) {
        setLiveHtmlSnapshot(editor.getHTML())
        setLiveTitleSnapshot(title)
      }
      if (isPreviewingRef) isPreviewingRef.current = true
      editor.setEditable(false)
      resetEditorCollabState(editor, res.data.content || '', 0, isApplyingRemoteRef)
      setTitle(res.data.title)
      setPreviewingVersion(res.data)
    } catch {
      if (!previewingVersion && isPreviewingRef) isPreviewingRef.current = false
      toast.error('Failed to load version preview')
    }
  }

  const exitPreview = async () => {
    if (!editor) return

    if (socket.connected) {
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, 3000)
        socket.emit('collab-resync', { documentId: id }, () => {
          clearTimeout(timer)
          resolve()
        })
      })

      if (isPreviewingRef) isPreviewingRef.current = false
      setPreviewingVersion(null)
      editor.setEditable(canEdit)
      try {
        const res = await axios.get(`${API}/documents/${id}`, { headers })
        setTitle(res.data.title)
      } catch {
        if (liveTitleSnapshot) setTitle(liveTitleSnapshot)
      }
      return
    }

    if (isPreviewingRef) isPreviewingRef.current = false
    setPreviewingVersion(null)
    editor.setEditable(canEdit)

    try {
      const res = await axios.get(`${API}/documents/${id}`, { headers })
      resetEditorCollabState(editor, res.data.content, 0, isApplyingRemoteRef)
      setTitle(res.data.title)
    } catch {
      resetEditorCollabState(editor, liveHtmlSnapshot, 0, isApplyingRemoteRef)
      if (liveTitleSnapshot) setTitle(liveTitleSnapshot)
      toast.error('Failed to refresh live document')
    }
  }

  const restoreVersion = async () => {
    if (!previewingVersion || !editor) return
    restoringLocalRef.current = true
    try {
      const res = await axios.post(
        `${API}/documents/${id}/versions/${previewingVersion.id}/restore`,
        {},
        { headers }
      )
      if (isPreviewingRef) isPreviewingRef.current = false
      setPreviewingVersion(null)
      editor.setEditable(canEdit)

      if (!socket.connected) {
        restoringLocalRef.current = false
        resetEditorCollabState(editor, res.data.content, 0, isApplyingRemoteRef)
        setTitle(res.data.title)
      }

      toast.success('Version restored')
      fetchVersions()
    } catch {
      restoringLocalRef.current = false
      toast.error('Failed to restore version')
    }
  }

  return {
    showHistoryPanel,
    setShowHistoryPanel,
    versions,
    previewingVersion,
    liveHtmlSnapshot,
    loadingVersions,
    restoringLocalRef,
    saveSnapshot,
    previewVersion,
    exitPreview,
    restoreVersion,
    fetchVersions,
  }
}
