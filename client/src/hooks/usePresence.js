import { useState, useRef, useEffect } from 'react'
import socket from '../socket/socket.js'

export function usePresence(documentId) {
  const [remoteUsers, setRemoteUsers] = useState(new Map())
  const [connectedUsers, setConnectedUsers] = useState(1)
  const labelTimeoutRefs = useRef(new Map())

  useEffect(() => {
    if (!documentId) return
    const timeouts = labelTimeoutRefs.current

    const onPresenceList = (users) => {
      setRemoteUsers(() => {
        const next = new Map()
        users.forEach(u => next.set(u.socketId, { ...u, showLabel: true }))
        return next
      })
    }

    const onUserJoined = (user) => {
      setRemoteUsers(prev => {
        const next = new Map(prev)
        next.set(user.socketId, { ...user, showLabel: true })
        return next
      })
    }

    const onUserLeft = (socketId) => {
      if (timeouts.has(socketId)) {
        clearTimeout(timeouts.get(socketId))
        timeouts.delete(socketId)
      }
      setRemoteUsers(prev => {
        const next = new Map(prev)
        next.delete(socketId)
        return next
      })
    }

    const onCursorMove = (data) => {
      setRemoteUsers(prev => {
        const next = new Map(prev)
        const existing = next.get(data.socketId) || {}
        next.set(data.socketId, { ...existing, ...data, showLabel: true })
        return next
      })

      if (timeouts.has(data.socketId)) {
        clearTimeout(timeouts.get(data.socketId))
      }
      const timeout = setTimeout(() => {
        setRemoteUsers(prev => {
          if (!prev.has(data.socketId)) return prev
          const next = new Map(prev)
          const user = next.get(data.socketId)
          next.set(data.socketId, { ...user, showLabel: false })
          return next
        })
      }, 3000)
      timeouts.set(data.socketId, timeout)
    }

    const onUserCount = (count) => setConnectedUsers(count)

    socket.on('presence-list', onPresenceList)
    socket.on('user-joined', onUserJoined)
    socket.on('user-left', onUserLeft)
    socket.on('cursor-move', onCursorMove)
    socket.on('user-count', onUserCount)

    return () => {
      socket.off('presence-list', onPresenceList)
      socket.off('user-joined', onUserJoined)
      socket.off('user-left', onUserLeft)
      socket.off('cursor-move', onCursorMove)
      socket.off('user-count', onUserCount)

      timeouts.forEach(clearTimeout)
      timeouts.clear()
      setRemoteUsers(new Map())
      setConnectedUsers(1)
    }
  }, [documentId])

  return { remoteUsers, connectedUsers }
}
