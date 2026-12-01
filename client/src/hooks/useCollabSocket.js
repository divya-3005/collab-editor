import { useEffect, useRef, useCallback } from 'react'
import { Step } from '@tiptap/pm/transform'
import { receiveTransaction, sendableSteps, getVersion } from 'prosemirror-collab'
import socket, { setSocketToken } from '../socket/socket.js'
import { resetEditorCollabState } from '../extensions/Collaboration.js'

export function useCollabSocket({
  documentId,
  editor,
  localUser,
  token,
  canEdit = true,
  collabSyncedRef,
  isApplyingRemoteRef,
  isPreviewingRef,
  setIsConnected,
  onRemoteReset,
  onTitleChange,
  onChatMessage,
  onChatHistory,
  onCollabError,
  onSynced,
}) {
  const editorRef = useRef(editor)
  const inFlightRef = useRef(false)
  const inFlightTimerRef = useRef(null)
  const canEditRef = useRef(canEdit)
  const localSyncedRef = useRef(false)

  const callbacksRef = useRef({
    onRemoteReset,
    onTitleChange,
    onChatMessage,
    onChatHistory,
    onCollabError,
    onSynced,
  })

  useEffect(() => { editorRef.current = editor }, [editor])
  useEffect(() => { canEditRef.current = canEdit }, [canEdit])
  useEffect(() => {
    callbacksRef.current = {
      onRemoteReset,
      onTitleChange,
      onChatMessage,
      onChatHistory,
      onCollabError,
      onSynced,
    }
  }, [onRemoteReset, onTitleChange, onChatMessage, onChatHistory, onCollabError, onSynced])

  const clearInFlight = useCallback(() => {
    inFlightRef.current = false
    if (inFlightTimerRef.current) {
      clearTimeout(inFlightTimerRef.current)
      inFlightTimerRef.current = null
    }
  }, [])

  const sendPendingSteps = useCallback(() => {
    const ed = editorRef.current
    if (!ed || ed.isDestroyed) return
    if (!socket.connected || !canEditRef.current) return
    if (isPreviewingRef?.current || inFlightRef.current) return

    const sendable = sendableSteps(ed.state)
    if (!sendable) return

    inFlightRef.current = true
    if (inFlightTimerRef.current) clearTimeout(inFlightTimerRef.current)
    inFlightTimerRef.current = setTimeout(() => {
      inFlightRef.current = false
      inFlightTimerRef.current = null
    }, 4000)

    socket.emit('collab-steps', {
      documentId,
      version: sendable.version,
      steps: sendable.steps.map(s => s.toJSON()),
      clientID: sendable.clientID,
    })
  }, [documentId, isPreviewingRef])

  useEffect(() => {
    if (!editor) return
    const handleTransaction = ({ transaction }) => {
      if (isApplyingRemoteRef?.current || isPreviewingRef?.current) return
      if (!transaction?.docChanged) return
      if (!sendableSteps(editor.state)) return
      sendPendingSteps()
    }
    editor.on('transaction', handleTransaction)
    return () => editor.off('transaction', handleTransaction)
  }, [editor, isApplyingRemoteRef, isPreviewingRef, sendPendingSteps])

  const applyRemoteSteps = useCallback((steps, clientIDs) => {
    const ed = editorRef.current
    if (!ed || ed.isDestroyed || !Array.isArray(steps) || steps.length === 0) return

    let parsedSteps
    try {
      parsedSteps = steps.map(s => Step.fromJSON(ed.state.schema, s))
    } catch {
      socket.emit('collab-resync', { documentId })
      return
    }

    if (isApplyingRemoteRef) isApplyingRemoteRef.current = true
    try {
      const remoteTr = receiveTransaction(
        ed.state,
        parsedSteps,
        clientIDs,
        { mapSelectionBackward: true }
      )
      ed.view.dispatch(remoteTr)
    } catch {
      socket.emit('collab-resync', { documentId })
    } finally {
      if (isApplyingRemoteRef) isApplyingRemoteRef.current = false
    }
  }, [documentId, isApplyingRemoteRef])

  useEffect(() => {
    if (!documentId || !localUser || !token) return

    const setSynced = (val) => {
      localSyncedRef.current = val
      if (collabSyncedRef) collabSyncedRef.current = val
    }

    setSynced(false)
    setSocketToken(token)

    let presenceLoaded = false

    const applyVersionedSteps = (ed, endVersion, steps, clientIDs) => {
      if (!Array.isArray(steps) || steps.length === 0) return true
      if (!Number.isInteger(endVersion)) {
        applyRemoteSteps(steps, clientIDs)
        return true
      }

      const localVersion = getVersion(ed.state)
      const startVersion = endVersion - steps.length

      if (endVersion <= localVersion) {
        return false
      }
      if (startVersion > localVersion) {
        socket.emit('collab-resync', { documentId })
        return false
      }

      const offset = localVersion - startVersion
      applyRemoteSteps(steps.slice(offset), clientIDs.slice(offset))
      return true
    }

    const joinRoom = () => {
      presenceLoaded = false
      const ed = editorRef.current
      const sinceVersion = localSyncedRef.current && ed && !ed.isDestroyed ? getVersion(ed.state) : null
      socket.emit('join-document', {
        documentId,
        user: localUser,
        ...(sinceVersion !== null && { sinceVersion }),
      })
    }

    const onConnect = () => {
      setIsConnected?.(true)
      joinRoom()
    }

    const onDisconnect = () => {
      clearInFlight()
      setIsConnected?.(false)
    }

    const onCollabInit = ({ baseHtml, baseVersion = 0, steps = [], clientIDs = [] }) => {
      setSynced(true)
      clearInFlight()
      const ed = editorRef.current
      if (!ed || ed.isDestroyed) return

      resetEditorCollabState(ed, baseHtml || '', baseVersion, isApplyingRemoteRef)
      if (steps.length > 0) {
        applyRemoteSteps(steps, clientIDs)
      }
      if (!presenceLoaded) {
        presenceLoaded = true
        socket.emit('get-presence', documentId)
      }
      callbacksRef.current.onSynced?.()
    }

    const onCollabSteps = ({ version, steps, clientIDs }) => {
      if (isPreviewingRef?.current) return
      const ed = editorRef.current
      if (!ed || ed.isDestroyed) return
      if (!applyVersionedSteps(ed, version, steps, clientIDs)) return
      clearInFlight()
      sendPendingSteps()
    }

    const onCollabSync = ({ baseHtml, baseVersion = 0, version, steps = [], clientIDs = [], needsFullSync }) => {
      const ed = editorRef.current
      if (!ed || ed.isDestroyed) return

      if (!needsFullSync && Number.isInteger(version) && version <= getVersion(ed.state)) {
        return
      }

      setSynced(true)
      clearInFlight()

      if (needsFullSync) {
        resetEditorCollabState(ed, baseHtml || '', baseVersion, isApplyingRemoteRef)
      }
      if (steps.length > 0 && !applyVersionedSteps(ed, version, steps, clientIDs)) {
        return
      }
      if (!presenceLoaded) {
        presenceLoaded = true
        socket.emit('get-presence', documentId)
      }
      sendPendingSteps()
    }

    const onCollabReset = ({ content, title, version = 0 }) => {
      clearInFlight()
      const ed = editorRef.current
      if (!ed || ed.isDestroyed) return
      resetEditorCollabState(ed, content || '', version, isApplyingRemoteRef)
      callbacksRef.current.onRemoteReset?.({ content, title })
    }

    const onDocTitle = ({ title }) => callbacksRef.current.onTitleChange?.(title)
    const onDocChat = (msg) => callbacksRef.current.onChatMessage?.(msg)
    const onChatHistoryEvt = (msgs) => callbacksRef.current.onChatHistory?.(msgs)
    const onErrorEvt = (err) => callbacksRef.current.onCollabError?.(err)

    socket.on('connect', onConnect)
    socket.on('disconnect', onDisconnect)
    socket.on('collab-init', onCollabInit)
    socket.on('collab-steps', onCollabSteps)
    socket.on('collab-sync', onCollabSync)
    socket.on('collab-reset', onCollabReset)
    socket.on('doc-title', onDocTitle)
    socket.on('doc-chat', onDocChat)
    socket.on('chat-history', onChatHistoryEvt)
    socket.on('collab-error', onErrorEvt)

    if (socket.connected) {
      onConnect()
    } else {
      socket.connect()
    }

    return () => {
      setSynced(false)
      clearInFlight()
      socket.off('connect', onConnect)
      socket.off('disconnect', onDisconnect)
      socket.off('collab-init', onCollabInit)
      socket.off('collab-steps', onCollabSteps)
      socket.off('collab-sync', onCollabSync)
      socket.off('collab-reset', onCollabReset)
      socket.off('doc-title', onDocTitle)
      socket.off('doc-chat', onDocChat)
      socket.off('chat-history', onChatHistoryEvt)
      socket.off('collab-error', onErrorEvt)
      socket.disconnect()
    }
  }, [
    documentId,
    localUser,
    token,
    clearInFlight,
    applyRemoteSteps,
    sendPendingSteps,
    collabSyncedRef,
    isApplyingRemoteRef,
    isPreviewingRef,
    setIsConnected,
  ])
}
