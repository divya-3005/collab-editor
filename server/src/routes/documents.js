import express from 'express'
import jwt from 'jsonwebtoken'
import prisma from '../lib/prisma.js'
import { authenticate } from '../middleware/auth.js'
import { sanitizeHtml } from '../utils/sanitize.js'
import { evictDocument, peekCollabState, resetDocument, updateCheckpoint } from '../ot/collab.js'

const router = express.Router()

const VALID_PERMISSIONS = new Set(['view', 'edit'])
const SHARE_TTL_MS = 7 * 24 * 60 * 60 * 1000

const NAMED_ENTITIES = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
}

export function summarizeContent(html = '') {
  const text = String(html)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Math.min(0x10ffff, Number(dec))))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(Math.min(0x10ffff, parseInt(hex, 16))))
    .replace(/&(nbsp|amp|lt|gt|quot|apos);/gi, (_, name) => NAMED_ENTITIES[name.toLowerCase()] ?? ' ')
    .replace(/\s+/g, ' ')
    .trim()

  const wordCount = text ? text.split(/\s+/).length : 0
  const snippet = text.length > 140 ? `${text.slice(0, 140).trimEnd()}…` : text
  return { snippet, wordCount }
}

export async function getDocumentAccess(documentId, userId) {
  const document = await prisma.document.findUnique({
    where: { id: documentId },
    include: {
      shares: {
        where: { userId },
        select: { permission: true },
      },
    },
  })

  if (!document) return { document: null, role: null }
  if (document.ownerId === userId) return { document, role: 'owner' }

  const share = document.shares[0]
  if (share && VALID_PERMISSIONS.has(share.permission)) {
    return { document, role: share.permission }
  }

  return { document, role: null }
}

function canWriteContent(documentId, safeContent, collabVersion) {
  if (safeContent === undefined) return false
  const state = peekCollabState(documentId)
  if (!state) return true
  if (Number.isInteger(collabVersion)) {
    return collabVersion >= state.lastSavedVersion
  }
  return state.steps.length === 0
}

async function withVersionRetry(fn) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await fn()
    } catch (err) {
      if (err?.code === 'P2002' && attempt < 2) continue
      throw err
    }
  }
}

async function createNextVersion(tx, documentId, data) {
  const lastVersion = await tx.documentVersion.findFirst({
    where: { documentId },
    orderBy: { versionNumber: 'desc' },
  })
  const versionNumber = lastVersion ? lastVersion.versionNumber + 1 : 1
  return tx.documentVersion.create({
    data: { documentId, versionNumber, ...data },
  })
}

async function kickMatchingSockets(io, documentId, predicate, errorMessage) {
  if (!io) return
  const sockets = await io.in(documentId).fetchSockets()
  for (const s of sockets) {
    if (!predicate(s)) continue
    s.emit('collab-error', { error: errorMessage, fatal: true })
    s.leave(documentId)
    s.data.currentDocumentId = null
    s.data.canEdit = false
  }
}

router.get('/', authenticate, async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1)
    const limit = Math.min(500, Math.max(1, parseInt(req.query.limit, 10) || 20))
    const skip = (page - 1) * limit

    const whereClause = {
      OR: [
        { ownerId: req.userId },
        { shares: { some: { userId: req.userId } } },
      ],
    }

    const [rows, totalCount] = await Promise.all([
      prisma.document.findMany({
        where: whereClause,
        orderBy: { updatedAt: 'desc' },
        select: {
          id: true,
          title: true,
          content: true,
          createdAt: true,
          updatedAt: true,
          ownerId: true,
          owner: { select: { id: true, name: true, email: true } },
          shares: { where: { userId: req.userId }, select: { permission: true } },
          _count: { select: { versions: true } },
        },
        skip,
        take: limit,
      }),
      prisma.document.count({ where: whereClause }),
    ])

    const documents = rows.map(({ content, shares, ownerId, _count, ...rest }) => {
      const { snippet, wordCount } = summarizeContent(content)
      const role = ownerId === req.userId ? 'owner' : (shares[0]?.permission || 'view')
      return {
        ...rest,
        role,
        snippet,
        wordCount,
        versionCount: _count.versions,
      }
    })

    res.json({ documents, totalCount, page, limit })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Server error' })
  }
})

router.post('/', authenticate, async (req, res) => {
  try {
    const rawTitle = typeof req.body.title === 'string' ? req.body.title.trim() : ''
    const title = (rawTitle || 'Untitled Document').slice(0, 200)
    const content = typeof req.body.content === 'string' ? sanitizeHtml(req.body.content) : ''

    const document = await prisma.document.create({
      data: { title, content, ownerId: req.userId },
    })
    res.status(201).json(document)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Server error' })
  }
})

router.post('/:id/duplicate', authenticate, async (req, res) => {
  try {
    const { document, role } = await getDocumentAccess(req.params.id, req.userId)
    if (!document) return res.status(404).json({ error: 'Document not found' })
    if (!role) return res.status(403).json({ error: 'Access denied' })

    const copy = await prisma.document.create({
      data: {
        title: `${document.title} (Copy)`.slice(0, 200),
        content: document.content,
        ownerId: req.userId,
      },
    })

    const { snippet, wordCount } = summarizeContent(copy.content)
    res.status(201).json({
      id: copy.id,
      title: copy.title,
      createdAt: copy.createdAt,
      updatedAt: copy.updatedAt,
      role: 'owner',
      snippet,
      wordCount,
      versionCount: 0,
    })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Server error' })
  }
})

router.get('/:id', authenticate, async (req, res) => {
  try {
    const { document, role } = await getDocumentAccess(req.params.id, req.userId)
    if (!document) return res.status(404).json({ error: 'Document not found' })
    if (!role) return res.status(403).json({ error: 'Access denied' })

    const { shares: _shares, ...cleanDoc } = document
    res.json({ ...cleanDoc, role })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Server error' })
  }
})

router.patch('/:id', authenticate, async (req, res) => {
  try {
    const { content, title, collabVersion } = req.body
    const { document, role } = await getDocumentAccess(req.params.id, req.userId)

    if (!document) return res.status(404).json({ error: 'Document not found' })
    if (role !== 'owner' && role !== 'edit') {
      return res.status(403).json({ error: 'Edit permission required' })
    }

    const safeContent = typeof content === 'string' ? sanitizeHtml(content) : undefined
    const safeTitle = typeof title === 'string' ? (title.trim() || 'Untitled Document').slice(0, 200) : undefined
    const acceptContent = canWriteContent(req.params.id, safeContent, collabVersion)

    if (!acceptContent && safeTitle === undefined) {
      return res.json(document)
    }

    const updated = await prisma.document.update({
      where: { id: req.params.id },
      data: {
        ...(acceptContent && { content: safeContent }),
        ...(safeTitle !== undefined && { title: safeTitle }),
      },
    })

    if (acceptContent && Number.isInteger(collabVersion)) {
      updateCheckpoint(req.params.id, safeContent, collabVersion)
    }

    if (safeTitle !== undefined && updated.title !== document.title) {
      req.app.get('io')?.to(req.params.id).emit('doc-title', { title: updated.title })
    }

    res.json(updated)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Server error' })
  }
})

router.delete('/:id', authenticate, async (req, res) => {
  try {
    const document = await prisma.document.findUnique({ where: { id: req.params.id } })
    if (!document) return res.status(404).json({ error: 'Document not found' })
    if (document.ownerId !== req.userId) return res.status(403).json({ error: 'Access denied' })

    await prisma.document.delete({ where: { id: req.params.id } })
    evictDocument(req.params.id)
    req.app.get('roomChatHistory')?.delete(req.params.id)

    const io = req.app.get('io')
    if (io) {
      io.to(req.params.id).emit('collab-error', { error: 'This document was deleted', fatal: true })
      io.in(req.params.id).socketsLeave(req.params.id)
    }

    res.json({ message: 'Document deleted' })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Server error' })
  }
})

router.post('/:id/share', authenticate, async (req, res) => {
  try {
    const { permission } = req.body
    if (!VALID_PERMISSIONS.has(permission)) {
      return res.status(400).json({ error: 'Permission must be "view" or "edit"' })
    }

    const document = await prisma.document.findUnique({ where: { id: req.params.id } })
    if (!document) return res.status(404).json({ error: 'Document not found' })
    if (document.ownerId !== req.userId) return res.status(403).json({ error: 'Access denied' })

    const linkRecord = await prisma.shareLink.create({
      data: {
        documentId: req.params.id,
        permission,
        expiresAt: new Date(Date.now() + SHARE_TTL_MS),
      },
    })

    const shareToken = jwt.sign(
      {
        documentId: req.params.id,
        permission,
        shareId: linkRecord.id,
        type: 'share',
      },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    )

    res.json({
      shareId: linkRecord.id,
      shareUrl: `${process.env.CLIENT_URL}/share/${shareToken}`,
      permission,
    })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Server error' })
  }
})

router.get('/:id/access', authenticate, async (req, res) => {
  try {
    const document = await prisma.document.findUnique({ where: { id: req.params.id } })
    if (!document) return res.status(404).json({ error: 'Document not found' })
    if (document.ownerId !== req.userId) return res.status(403).json({ error: 'Access denied' })

    const [collaborators, shareLinks] = await Promise.all([
      prisma.documentShare.findMany({
        where: { documentId: req.params.id },
        include: { user: { select: { id: true, name: true, email: true } } },
      }),
      prisma.shareLink.findMany({
        where: {
          documentId: req.params.id,
          revoked: false,
          expiresAt: { gt: new Date() },
        },
        orderBy: { createdAt: 'desc' },
      }),
    ])

    res.json({
      collaborators: collaborators.map(c => ({
        userId: c.userId,
        permission: c.permission,
        name: c.user.name,
        email: c.user.email,
      })),
      shareLinks,
    })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Server error' })
  }
})

router.delete('/:id/shares/:shareId', authenticate, async (req, res) => {
  try {
    const document = await prisma.document.findUnique({ where: { id: req.params.id } })
    if (!document) return res.status(404).json({ error: 'Document not found' })
    if (document.ownerId !== req.userId) return res.status(403).json({ error: 'Access denied' })

    await prisma.shareLink.updateMany({
      where: { id: req.params.shareId, documentId: req.params.id },
      data: { revoked: true },
    })

    await kickMatchingSockets(
      req.app.get('io'),
      req.params.id,
      s => s.data.shareId === req.params.shareId,
      'This share link was revoked'
    )

    res.json({ message: 'Share link revoked' })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Server error' })
  }
})

router.post('/:id/collaborators', authenticate, async (req, res) => {
  try {
    const email = (req.body.email || '').trim().toLowerCase()
    const permission = req.body.permission || 'view'

    if (!email || !VALID_PERMISSIONS.has(permission)) {
      return res.status(400).json({ error: 'Valid email and permission ("view" or "edit") are required' })
    }

    const document = await prisma.document.findUnique({ where: { id: req.params.id } })
    if (!document) return res.status(404).json({ error: 'Document not found' })
    if (document.ownerId !== req.userId) return res.status(403).json({ error: 'Access denied' })

    const targetUser = await prisma.user.findUnique({ where: { email } })
    if (!targetUser) {
      return res.status(404).json({ error: 'No registered user found with that email' })
    }
    if (targetUser.id === req.userId) {
      return res.status(400).json({ error: 'You already own this document' })
    }

    const share = await prisma.documentShare.upsert({
      where: { documentId_userId: { documentId: req.params.id, userId: targetUser.id } },
      update: { permission },
      create: { documentId: req.params.id, userId: targetUser.id, permission },
    })

    res.status(201).json({
      userId: targetUser.id,
      name: targetUser.name,
      email: targetUser.email,
      permission: share.permission,
    })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Server error' })
  }
})

router.delete('/:id/collaborators/:userId', authenticate, async (req, res) => {
  try {
    const document = await prisma.document.findUnique({ where: { id: req.params.id } })
    if (!document) return res.status(404).json({ error: 'Document not found' })
    if (document.ownerId !== req.userId) return res.status(403).json({ error: 'Access denied' })

    await prisma.documentShare.deleteMany({
      where: { documentId: req.params.id, userId: req.params.userId },
    })

    await kickMatchingSockets(
      req.app.get('io'),
      req.params.id,
      s => s.data.tokenType === 'auth' && s.data.userId === req.params.userId,
      'Your access to this document was removed'
    )

    res.json({ message: 'Collaborator removed' })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Server error' })
  }
})

async function verifyShareToken(shareToken) {
  let decoded
  try {
    decoded = jwt.verify(shareToken, process.env.JWT_SECRET)
  } catch {
    const err = new Error('Invalid or expired share link')
    err.status = 401
    throw err
  }

  if (decoded.type !== 'share' || !VALID_PERMISSIONS.has(decoded.permission)) {
    const err = new Error('Invalid token type')
    err.status = 401
    throw err
  }

  if (decoded.shareId) {
    const link = await prisma.shareLink.findUnique({ where: { id: decoded.shareId } })
    if (!link || link.revoked || link.expiresAt < new Date()) {
      const err = new Error('This share link has been revoked or expired')
      err.status = 401
      throw err
    }
  }

  return decoded
}

router.get('/shared/:shareToken', async (req, res) => {
  try {
    const decoded = await verifyShareToken(req.params.shareToken)
    const document = await prisma.document.findUnique({ where: { id: decoded.documentId } })
    if (!document) return res.status(404).json({ error: 'Document not found' })

    res.json({ ...document, permission: decoded.permission })
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message })
    console.error(err)
    res.status(500).json({ error: 'Server error' })
  }
})

router.patch('/shared/:shareToken', async (req, res) => {
  try {
    const decoded = await verifyShareToken(req.params.shareToken)
    if (decoded.permission !== 'edit') {
      return res.status(403).json({ error: 'Read-only share link cannot modify document' })
    }

    const { content, collabVersion } = req.body
    if (typeof content !== 'string') {
      return res.status(400).json({ error: 'Content must be a string' })
    }

    const existing = await prisma.document.findUnique({ where: { id: decoded.documentId } })
    if (!existing) return res.status(404).json({ error: 'Document not found' })

    const safeContent = sanitizeHtml(content)
    if (!canWriteContent(decoded.documentId, safeContent, collabVersion)) {
      return res.json(existing)
    }

    const updated = await prisma.document.update({
      where: { id: decoded.documentId },
      data: { content: safeContent },
    })

    if (Number.isInteger(collabVersion)) {
      updateCheckpoint(decoded.documentId, safeContent, collabVersion)
    }

    res.json(updated)
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message })
    console.error(err)
    res.status(500).json({ error: 'Server error' })
  }
})

router.post('/:id/snapshot', authenticate, async (req, res) => {
  try {
    const { document, role } = await getDocumentAccess(req.params.id, req.userId)
    if (!document) return res.status(404).json({ error: 'Document not found' })
    if (role !== 'owner' && role !== 'edit') return res.status(403).json({ error: 'Access denied' })

    const rawName = typeof req.body.name === 'string' ? req.body.name.trim().slice(0, 100) : null
    const snapshot = await withVersionRetry(() =>
      prisma.$transaction((tx) =>
        createNextVersion(tx, req.params.id, {
          title: document.title,
          content: document.content,
          name: rawName || null,
        })
      )
    )

    res.status(201).json(snapshot)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Server error' })
  }
})

router.get('/:id/versions', authenticate, async (req, res) => {
  try {
    const { document, role } = await getDocumentAccess(req.params.id, req.userId)
    if (!document) return res.status(404).json({ error: 'Document not found' })
    if (!role) return res.status(403).json({ error: 'Access denied' })

    const versions = await prisma.documentVersion.findMany({
      where: { documentId: req.params.id },
      select: { id: true, versionNumber: true, createdAt: true, name: true },
      orderBy: { versionNumber: 'desc' },
    })

    res.json(versions)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Server error' })
  }
})

router.get('/:id/versions/:versionId', authenticate, async (req, res) => {
  try {
    const { document, role } = await getDocumentAccess(req.params.id, req.userId)
    if (!document) return res.status(404).json({ error: 'Document not found' })
    if (!role) return res.status(403).json({ error: 'Access denied' })

    const version = await prisma.documentVersion.findUnique({
      where: { id: req.params.versionId },
    })

    if (!version || version.documentId !== req.params.id) {
      return res.status(404).json({ error: 'Version not found' })
    }

    res.json(version)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Server error' })
  }
})

router.post('/:id/versions/:versionId/restore', authenticate, async (req, res) => {
  try {
    const { document, role } = await getDocumentAccess(req.params.id, req.userId)
    if (!document) return res.status(404).json({ error: 'Document not found' })
    if (role !== 'owner' && role !== 'edit') return res.status(403).json({ error: 'Access denied' })

    const version = await prisma.documentVersion.findUnique({
      where: { id: req.params.versionId },
    })

    if (!version || version.documentId !== req.params.id) {
      return res.status(404).json({ error: 'Version not found' })
    }

    const updatedDocument = await withVersionRetry(() =>
      prisma.$transaction(async (tx) => {
        const restored = await tx.document.update({
          where: { id: req.params.id },
          data: { title: version.title, content: version.content },
        })

        await createNextVersion(tx, req.params.id, {
          title: version.title,
          content: version.content,
          name: `Restored from Version ${version.versionNumber}`,
        })

        return restored
      })
    )

    resetDocument(req.params.id, updatedDocument.content)
    req.app.get('io')?.to(req.params.id).emit('collab-reset', {
      content: updatedDocument.content,
      title: updatedDocument.title,
      version: 0,
    })

    res.json(updatedDocument)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Server error' })
  }
})

export default router
