import { useState, useCallback, useEffect } from 'react'
import axios from 'axios'
import toast from 'react-hot-toast'
import socket from '../socket/socket.js'
import { resetEditorCollabState } from '../extensions/Collaboration.js'

const API = import.meta.env.VITE_API_URL || 'http://localhost:3001/api'

export function useVersionHistory(
  id,
  headers,
  editor,
  saveDocument,
  setTitle,
  isApplyingRemoteRef,
  isPreviewingRef
) {
  const [showHistoryPanel, setShowHistoryPanel] = useState(false)
  const [versions, setVersions] = useState([])
  const [previewingVersion, setPreviewingVersion] = useState(null)
  const [liveHtmlSnapshot, setLiveHtmlSnapshot] = useState('')
  const [loadingVersions, setLoadingVersions] = useState(false)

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
    try {
      await saveDocument({ silent: false })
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
      }
      if (isPreviewingRef) isPreviewingRef.current = true
      if (isApplyingRemoteRef) isApplyingRemoteRef.current = true
      try {
        editor.commands.setContent(res.data.content || '', { emitUpdate: false })
      } finally {
        if (isApplyingRemoteRef) isApplyingRemoteRef.current = false
      }
      setTitle(res.data.title)
      editor.setEditable(false)
      setPreviewingVersion(res.data)
    } catch {
      if (isPreviewingRef) isPreviewingRef.current = false
      toast.error('Failed to load version preview')
    }
  }

  const exitPreview = async () => {
    if (!editor) return
    if (isPreviewingRef) isPreviewingRef.current = false
    setPreviewingVersion(null)
    editor.setEditable(true)

    if (socket.connected) {
      socket.emit('collab-resync', { documentId: id })
      try {
        const res = await axios.get(`${API}/documents/${id}`, { headers })
        setTitle(res.data.title)
      } catch {
        // collab-resync already restores the document body
      }
      return
    }

    try {
      const res = await axios.get(`${API}/documents/${id}`, { headers })
      resetEditorCollabState(editor, res.data.content, 0, isApplyingRemoteRef)
      setTitle(res.data.title)
    } catch {
      toast.error('Failed to exit preview')
    }
  }

  const restoreVersion = async () => {
    if (!previewingVersion || !editor) return
    try {
      const res = await axios.post(
        `${API}/documents/${id}/versions/${previewingVersion.id}/restore`,
        {},
        { headers }
      )
      if (isPreviewingRef) isPreviewingRef.current = false
      resetEditorCollabState(editor, res.data.content, 0, isApplyingRemoteRef)
      setTitle(res.data.title)
      editor.setEditable(true)
      setPreviewingVersion(null)

      socket.emit('collab-restore', { documentId: id })
      toast.success('Version restored')
      fetchVersions()
    } catch {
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
    saveSnapshot,
    previewVersion,
    exitPreview,
    restoreVersion,
    fetchVersions,
  }
}
