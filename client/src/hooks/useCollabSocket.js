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
  isApplyingRemoteRef,
  isPreviewingRef,
  setIsConnected,
  onRemoteReset,
  onChatMessage,
  onChatHistory,
  onCollabError,
  onSynced,
}) {
  const editorRef = useRef(editor)
  const inFlightRef = useRef(false)
  const inFlightTimerRef = useRef(null)
  const canEditRef = useRef(canEdit)
  const callbacksRef = useRef({ onRemoteReset, onChatMessage, onChatHistory, onCollabError, onSynced })

  useEffect(() => { editorRef.current = editor }, [editor])
  useEffect(() => { canEditRef.current = canEdit }, [canEdit])
  useEffect(() => {
    callbacksRef.current = { onRemoteReset, onChatMessage, onChatHistory, onCollabError, onSynced }
  }, [onRemoteReset, onChatMessage, onChatHistory, onCollabError, onSynced])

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

    setSocketToken(token)
    socket.connect()
    socket.emit('join-document', { documentId, user: localUser })
    socket.emit('get-presence', documentId)

    const onCollabInit = ({ baseHtml, baseVersion = 0, steps = [], clientIDs = [] }) => {
      clearInFlight()
      const ed = editorRef.current
      if (!ed || ed.isDestroyed) return

      resetEditorCollabState(ed, baseHtml || '', baseVersion, isApplyingRemoteRef)
      if (steps.length > 0) {
        applyRemoteSteps(steps, clientIDs)
      }
      callbacksRef.current.onSynced?.()
    }

    const onCollabSteps = ({ steps, clientIDs }) => {
      clearInFlight()
      if (isPreviewingRef?.current) return
      applyRemoteSteps(steps, clientIDs)
      sendPendingSteps()
    }

    const onCollabSync = ({ baseHtml, baseVersion = 0, steps = [], clientIDs = [], needsFullSync }) => {
      clearInFlight()
      const ed = editorRef.current
      if (!ed || ed.isDestroyed) return

      if (needsFullSync) {
        resetEditorCollabState(ed, baseHtml || '', baseVersion, isApplyingRemoteRef)
      }
      if (steps.length > 0) {
        applyRemoteSteps(steps, clientIDs)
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

    const onConnect = () => {
      setIsConnected?.(true)
      const ed = editorRef.current
      if (ed && !ed.isDestroyed) {
        socket.emit('join-document', { documentId, user: localUser })
        socket.emit('get-presence', documentId)
      }
    }

    const onDisconnect = () => {
      clearInFlight()
      setIsConnected?.(false)
    }

    const onReconnect = () => {
      const ed = editorRef.current
      if (!ed || ed.isDestroyed) return
      socket.emit('collab-catch-up', { documentId, version: getVersion(ed.state) })
    }

    const onDocChat = (msg) => callbacksRef.current.onChatMessage?.(msg)
    const onChatHistoryEvt = (msgs) => callbacksRef.current.onChatHistory?.(msgs)
    const onErrorEvt = (err) => callbacksRef.current.onCollabError?.(err)

    if (socket.connected) setIsConnected?.(true)

    socket.on('collab-init', onCollabInit)
    socket.on('collab-steps', onCollabSteps)
    socket.on('collab-sync', onCollabSync)
    socket.on('collab-reset', onCollabReset)
    socket.on('doc-chat', onDocChat)
    socket.on('chat-history', onChatHistoryEvt)
    socket.on('collab-error', onErrorEvt)
    socket.on('connect', onConnect)
    socket.on('disconnect', onDisconnect)
    socket.on('reconnect', onReconnect)

    return () => {
      clearInFlight()
      socket.off('collab-init', onCollabInit)
      socket.off('collab-steps', onCollabSteps)
      socket.off('collab-sync', onCollabSync)
      socket.off('collab-reset', onCollabReset)
      socket.off('doc-chat', onDocChat)
      socket.off('chat-history', onChatHistoryEvt)
      socket.off('collab-error', onErrorEvt)
      socket.off('connect', onConnect)
      socket.off('disconnect', onDisconnect)
      socket.off('reconnect', onReconnect)
      socket.disconnect()
    }
  }, [
    documentId,
    localUser,
    token,
    clearInFlight,
    applyRemoteSteps,
    sendPendingSteps,
    isApplyingRemoteRef,
    isPreviewingRef,
    setIsConnected,
  ])

  return { sendPendingSteps }
}
