import './loadEnv.js'
import express from 'express'
import { createServer } from 'http'
import { Server } from 'socket.io'
import cors from 'cors'
import passport from 'passport'
import helmet from 'helmet'
import rateLimit from 'express-rate-limit'
import jwt from 'jsonwebtoken'

import authRoutes from './routes/auth.js'
import documentRoutes, { getDocumentAccess } from './routes/documents.js'
import googleAuthRoutes from './routes/googleAuth.js'
import prisma from './lib/prisma.js'
import {
  initCollabState,
  getCollabState,
  addSteps,
  getStepsSince,
  getFullSyncState,
  scheduleEviction,
} from './ot/collab.js'

const app = express()
const httpServer = createServer(app)

const io = new Server(httpServer, {
  cors: {
    origin: process.env.CLIENT_URL,
    methods: ['GET', 'POST'],
  },
})

const roomChatHistory = new Map()
app.set('io', io)
app.set('roomChatHistory', roomChatHistory)

app.use(helmet())
app.use(cors({ origin: process.env.CLIENT_URL }))
app.use(express.json({ limit: '2mb' }))
app.use(passport.initialize())
app.set('trust proxy', 1)

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please try again later.' },
})

const documentLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please slow down.' },
})

app.get('/health', async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`
    res.json({ status: 'ok', db: 'ok', uptime: process.uptime() })
  } catch {
    res.status(503).json({ status: 'degraded', db: 'error', uptime: process.uptime() })
  }
})

app.get('/api/status', (req, res) => res.json({ status: 'active' }))

app.use('/api/auth', authLimiter, authRoutes)
app.use('/api/auth/google', authLimiter, googleAuthRoutes)
app.use('/api/documents', documentLimiter, documentRoutes)

io.use((socket, next) => {
  try {
    const token =
      socket.handshake.auth?.token ||
      socket.handshake.headers?.authorization?.replace('Bearer ', '')

    if (!token) {
      return next(new Error('Authentication required'))
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET)

    if (decoded.type === 'auth') {
      socket.data.userId = decoded.userId
      socket.data.tokenType = 'auth'
      return next()
    }

    if (decoded.type === 'share' && (decoded.permission === 'view' || decoded.permission === 'edit')) {
      socket.data.documentId = decoded.documentId
      socket.data.permission = decoded.permission
      socket.data.shareId = decoded.shareId || null
      socket.data.tokenType = 'share'
      socket.data.userId = `guest-${socket.id.slice(0, 6)}`
      return next()
    }

    return next(new Error('Invalid token type'))
  } catch {
    next(new Error('Invalid or expired token'))
  }
})

const SOCKET_RATE_LIMIT = 60
const MAX_STEPS_PER_BATCH = 200
const MAX_STEP_BATCH_BYTES = 256 * 1024
const VALID_STEP_TYPES = new Set([
  'replace',
  'replaceAround',
  'addMark',
  'removeMark',
  'addNodeMark',
  'removeNodeMark',
  'attr',
  'docAttr',
])

function isValidStep(step) {
  if (!step || typeof step !== 'object' || !VALID_STEP_TYPES.has(step.stepType)) {
    return false
  }
  switch (step.stepType) {
    case 'replace':
      return Number.isInteger(step.from) && step.from >= 0 && Number.isInteger(step.to) && step.to >= step.from
    case 'replaceAround':
      return (
        Number.isInteger(step.from) && step.from >= 0 &&
        Number.isInteger(step.to) && step.to >= step.from &&
        Number.isInteger(step.gapFrom) && step.gapFrom >= step.from &&
        Number.isInteger(step.gapTo) && step.gapTo >= step.gapFrom && step.gapTo <= step.to &&
        Number.isInteger(step.insert) && step.insert >= 0
      )
    case 'addMark':
    case 'removeMark':
      return (
        Number.isInteger(step.from) && step.from >= 0 &&
        Number.isInteger(step.to) && step.to >= step.from &&
        Boolean(step.mark && typeof step.mark === 'object')
      )
    case 'addNodeMark':
    case 'removeNodeMark':
      return Number.isInteger(step.pos) && step.pos >= 0 && Boolean(step.mark && typeof step.mark === 'object')
    case 'attr':
      return Number.isInteger(step.pos) && step.pos >= 0 && typeof step.attr === 'string'
    case 'docAttr':
      return typeof step.attr === 'string'
    default:
      return false
  }
}

function makeRateLimiter() {
  let count = 0
  let windowStart = Date.now()

  return function isAllowed() {
    const now = Date.now()
    if (now - windowStart > 1000) {
      count = 0
      windowStart = now
    }
    count++
    return count <= SOCKET_RATE_LIMIT
  }
}

io.on('connection', (socket) => {
  const rateLimiter = makeRateLimiter()

  socket.on('join-document', async (payload) => {
    try {
      if (!rateLimiter()) return

      const documentId = typeof payload === 'string' ? payload : payload?.documentId
      const user = payload && typeof payload === 'object' ? payload.user : null
      const sinceVersion = payload && typeof payload === 'object' ? payload.sinceVersion : null

      if (!documentId || typeof documentId !== 'string') return

      let document = null
      let canEdit = false

      if (socket.data.tokenType === 'share') {
        if (socket.data.documentId !== documentId) {
          return socket.emit('collab-error', { error: 'Unauthorized document access', fatal: true })
        }
        if (socket.data.shareId) {
          const link = await prisma.shareLink.findUnique({ where: { id: socket.data.shareId } })
          if (!link || link.revoked || link.expiresAt < new Date()) {
            return socket.emit('collab-error', { error: 'Share link expired or revoked', fatal: true })
          }
        }
        document = await prisma.document.findUnique({ where: { id: documentId } })
        if (!document) {
          return socket.emit('collab-error', { error: 'Document not found', fatal: true })
        }
        canEdit = socket.data.permission === 'edit'
      } else {
        const access = await getDocumentAccess(documentId, socket.data.userId)
        if (!access.document) {
          return socket.emit('collab-error', { error: 'Document not found', fatal: true })
        }
        if (!access.role) {
          return socket.emit('collab-error', { error: 'Access denied', fatal: true })
        }
        document = access.document
        canEdit = access.role === 'owner' || access.role === 'edit'
      }

      const alreadyInRoom = socket.rooms.has(documentId)
      if (!alreadyInRoom) {
        socket.join(documentId)
      }
      socket.data.currentDocumentId = documentId
      socket.data.canEdit = canEdit

      if (user) {
        socket.data.user = {
          name: String(user.name || 'Collaborator').slice(0, 50),
          color: String(user.color || '#0f766e').slice(0, 20),
          userId: socket.data.userId,
        }
        if (!alreadyInRoom) {
          socket.to(documentId).emit('user-joined', { socketId: socket.id, ...socket.data.user })
        }
      }

      initCollabState(documentId, document.content)

      if (Number.isInteger(sinceVersion) && sinceVersion >= 0) {
        const missing = getStepsSince(documentId, sinceVersion)
        if (!missing.needsFullSync) {
          socket.emit('collab-sync', {
            version: missing.currentVersion,
            baseVersion: missing.baseVersion,
            steps: missing.steps,
            clientIDs: missing.clientIDs,
            needsFullSync: false,
          })
        } else {
          socket.emit('collab-init', getFullSyncState(documentId))
        }
      } else {
        socket.emit('collab-init', getFullSyncState(documentId))
      }

      const history = roomChatHistory.get(documentId) || []
      if (history.length > 0) {
        socket.emit('chat-history', history)
      }

      const count = io.sockets.adapter.rooms.get(documentId)?.size || 0
      io.to(documentId).emit('user-count', count)
    } catch (err) {
      console.error('join-document error:', err.message)
      socket.emit('collab-error', { error: 'Failed to join document session' })
    }
  })

  socket.on('get-presence', (documentId) => {
    try {
      if (!rateLimiter()) return
      if (!documentId || socket.data.currentDocumentId !== documentId) return

      const room = io.sockets.adapter.rooms.get(documentId)
      if (!room) return

      const presence = []
      for (const sid of room) {
        if (sid === socket.id) continue
        const peer = io.sockets.sockets.get(sid)
        if (peer?.data?.user) {
          presence.push({ socketId: sid, ...peer.data.user })
        }
      }
      socket.emit('presence-list', presence)
    } catch (err) {
      console.error('get-presence error:', err.message)
    }
  })

  socket.on('collab-steps', (payload) => {
    try {
      if (!rateLimiter()) return
      const { documentId, version, steps, clientID } = payload || {}

      if (!documentId || socket.data.currentDocumentId !== documentId) return
      if (!socket.data.canEdit) return
      if (!Number.isInteger(version) || version < 0) return
      if ((typeof clientID !== 'string' && typeof clientID !== 'number') || clientID === '') return
      if (!Array.isArray(steps) || steps.length === 0 || steps.length > MAX_STEPS_PER_BATCH) return
      if (!steps.every(isValidStep)) return
      if (JSON.stringify(steps).length > MAX_STEP_BATCH_BYTES) return

      const state = getCollabState(documentId)

      if (version !== state.version) {
        const missing = getStepsSince(documentId, version)
        if (missing.needsFullSync) {
          socket.emit('collab-sync', {
            ...getFullSyncState(documentId),
            needsFullSync: true,
          })
        } else {
          socket.emit('collab-sync', {
            version: missing.currentVersion,
            baseVersion: missing.baseVersion,
            steps: missing.steps,
            clientIDs: missing.clientIDs,
            needsFullSync: false,
          })
        }
        return
      }

      const newVersion = addSteps(documentId, steps, clientID)
      if (newVersion === null) {
        socket.emit('collab-error', { error: 'Document sync buffer full; please save or reload.' })
        return
      }

      const clientIDs = steps.map(() => clientID)
      io.to(documentId).emit('collab-steps', {
        version: newVersion,
        steps,
        clientIDs,
      })
    } catch (err) {
      console.error('collab-steps error:', err.message)
    }
  })

  socket.on('collab-resync', (payload, ack) => {
    try {
      if (!rateLimiter()) return
      const { documentId } = payload || {}
      if (!documentId || socket.data.currentDocumentId !== documentId) return
      const full = getFullSyncState(documentId)
      socket.emit('collab-init', full)
      if (typeof ack === 'function') ack({ ok: true })
    } catch (err) {
      console.error('collab-resync error:', err.message)
      if (typeof ack === 'function') ack({ ok: false })
    }
  })

  socket.on('cursor-move', (payload) => {
    try {
      if (!rateLimiter()) return
      const { documentId, position } = payload || {}
      if (!documentId || socket.data.currentDocumentId !== documentId) return
      if (!socket.data.canEdit) return
      if (typeof position !== 'number' || !Number.isFinite(position) || position < 0) return

      socket.to(documentId).emit('cursor-move', {
        socketId: socket.id,
        position: Math.floor(position),
        name: socket.data.user?.name || 'Collaborator',
        color: socket.data.user?.color || '#0f766e',
      })
    } catch (err) {
      console.error('cursor-move error:', err.message)
    }
  })

  socket.on('doc-chat', (payload) => {
    try {
      if (!rateLimiter()) return
      const { documentId, text } = payload || {}
      if (!documentId || socket.data.currentDocumentId !== documentId) return
      if (typeof text !== 'string' || !text.trim()) return

      const msg = {
        id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        text: text.trim().slice(0, 500),
        sender: socket.data.user?.name || 'Collaborator',
        color: socket.data.user?.color || '#0f766e',
        timestamp: Date.now(),
      }

      const history = roomChatHistory.get(documentId) || []
      history.push(msg)
      if (history.length > 50) history.shift()
      roomChatHistory.set(documentId, history)

      io.to(documentId).emit('doc-chat', msg)
    } catch (err) {
      console.error('doc-chat error:', err.message)
    }
  })

  socket.on('disconnecting', () => {
    try {
      for (const room of socket.rooms) {
        if (room === socket.id) continue
        const currentSize = io.sockets.adapter.rooms.get(room)?.size || 0
        const newCount = Math.max(0, currentSize - 1)
        io.to(room).emit('user-count', newCount)
        socket.to(room).emit('user-left', socket.id)
        if (newCount === 0) {
          scheduleEviction(room, 30_000, () => roomChatHistory.delete(room))
        }
      }
    } catch (err) {
      console.error('disconnecting error:', err.message)
    }
  })
})

const PORT = process.env.PORT || 3001
httpServer.listen(PORT, () => {
  console.log(`server running on port ${PORT}`)
})

const shutdown = () => {
  io.close(() => {
    httpServer.close(() => process.exit(0))
  })
  setTimeout(() => process.exit(1), 10_000)
}
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)

process.on('uncaughtException', (err) => {
  console.error('Uncaught exception:', err)
  process.exit(1)
})
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled rejection:', reason)
  process.exit(1)
})
