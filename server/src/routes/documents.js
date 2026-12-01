import express from 'express'
import jwt from 'jsonwebtoken'
import prisma from '../lib/prisma.js'
import { authenticate } from '../middleware/auth.js'
import { sanitizeHtml } from '../utils/sanitize.js'
import { evictDocument, updateCheckpoint } from '../ot/collab.js'

const router = express.Router()

const VALID_PERMISSIONS = new Set(['view', 'edit'])
const SHARE_TTL_MS = 7 * 24 * 60 * 60 * 1000

export function summarizeContent(html = '') {
  const text = String(html)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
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

function isMissingTableError(err) {
  return err?.code === 'P2021' || err?.code === 'P2022'
}

router.get('/', authenticate, async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1)
    const limit = Math.min(500, Math.max(1, parseInt(req.query.limit) || 20))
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
    const safeTitle = typeof title === 'string' ? title.slice(0, 200) : undefined

    const updated = await prisma.document.update({
      where: { id: req.params.id },
      data: {
        ...(safeContent !== undefined && { content: safeContent }),
        ...(safeTitle !== undefined && { title: safeTitle || 'Untitled Document' }),
      },
    })

    if (safeContent !== undefined && Number.isInteger(collabVersion)) {
      updateCheckpoint(req.params.id, safeContent, collabVersion)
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

    let shareId = null
    try {
      const linkRecord = await prisma.shareLink.create({
        data: {
          documentId: req.params.id,
          permission,
          expiresAt: new Date(Date.now() + SHARE_TTL_MS),
        },
      })
      shareId = linkRecord.id
    } catch (err) {
      if (!isMissingTableError(err)) throw err
    }

    const shareToken = jwt.sign(
      {
        documentId: req.params.id,
        permission,
        ...(shareId && { shareId }),
        type: 'share',
      },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    )

    res.json({
      shareId,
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

    const collaborators = await prisma.documentShare.findMany({
      where: { documentId: req.params.id },
      include: { user: { select: { id: true, name: true, email: true } } },
    })

    let shareLinks = []
    try {
      shareLinks = await prisma.shareLink.findMany({
        where: {
          documentId: req.params.id,
          revoked: false,
          expiresAt: { gt: new Date() },
        },
        orderBy: { createdAt: 'desc' },
      })
    } catch (err) {
      if (!isMissingTableError(err)) throw err
    }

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

    try {
      await prisma.shareLink.updateMany({
        where: { id: req.params.shareId, documentId: req.params.id },
        data: { revoked: true },
      })
    } catch (err) {
      if (!isMissingTableError(err)) throw err
    }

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
    res.json({ message: 'Collaborator removed' })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Server error' })
  }
})

async function verifyShareToken(shareToken) {
  const decoded = jwt.verify(shareToken, process.env.JWT_SECRET)
  if (decoded.type !== 'share' || !VALID_PERMISSIONS.has(decoded.permission)) {
    const err = new Error('Invalid token type')
    err.status = 401
    throw err
  }

  if (decoded.shareId) {
    try {
      const link = await prisma.shareLink.findUnique({ where: { id: decoded.shareId } })
      if (!link || link.revoked || link.expiresAt < new Date()) {
        const err = new Error('This share link has been revoked or expired')
        err.status = 401
        throw err
      }
    } catch (err) {
      if (err.status) throw err
      if (!isMissingTableError(err)) throw err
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
    res.status(err.status || 401).json({ error: err.message || 'Invalid or expired share link' })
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

    const safeContent = sanitizeHtml(content)
    const updated = await prisma.document.update({
      where: { id: decoded.documentId },
      data: { content: safeContent },
    })

    if (Number.isInteger(collabVersion)) {
      updateCheckpoint(decoded.documentId, safeContent, collabVersion)
    }

    res.json(updated)
  } catch (err) {
    res.status(err.status || 401).json({ error: err.message || 'Invalid or expired share link' })
  }
})

router.post('/:id/snapshot', authenticate, async (req, res) => {
  try {
    const { document, role } = await getDocumentAccess(req.params.id, req.userId)
    if (!document) return res.status(404).json({ error: 'Document not found' })
    if (role !== 'owner' && role !== 'edit') return res.status(403).json({ error: 'Access denied' })

    const rawName = typeof req.body.name === 'string' ? req.body.name.trim().slice(0, 100) : null

    const snapshot = await prisma.$transaction(async (tx) => {
      const lastVersion = await tx.documentVersion.findFirst({
        where: { documentId: req.params.id },
        orderBy: { versionNumber: 'desc' },
      })
      const newVersionNumber = lastVersion ? lastVersion.versionNumber + 1 : 1

      return tx.documentVersion.create({
        data: {
          documentId: req.params.id,
          versionNumber: newVersionNumber,
          title: document.title,
          content: document.content,
          name: rawName || null,
        },
      })
    })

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

    const updatedDocument = await prisma.$transaction(async (tx) => {
      const restored = await tx.document.update({
        where: { id: req.params.id },
        data: { title: version.title, content: version.content },
      })

      const lastVersion = await tx.documentVersion.findFirst({
        where: { documentId: req.params.id },
        orderBy: { versionNumber: 'desc' },
      })
      const newVersionNumber = lastVersion ? lastVersion.versionNumber + 1 : 1

      await tx.documentVersion.create({
        data: {
          documentId: req.params.id,
          versionNumber: newVersionNumber,
          title: version.title,
          content: version.content,
          name: `Restored from Version ${version.versionNumber}`,
        },
      })

      return restored
    })

    res.json(updatedDocument)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Server error' })
  }
})

export default router
