import express from 'express'
import crypto from 'crypto'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import prisma from '../lib/prisma.js'
import { authenticate } from '../middleware/auth.js'

const router = express.Router()
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const DEMO_DOCUMENTS = [
  {
    title: 'Project Architecture Notes',
    content:
      '<h1>CollabDocs Architecture</h1>' +
      '<p>Working notes on how concurrent rich-text edits stay consistent across clients.</p>' +
      '<h2>Sync Flow</h2>' +
      '<ul>' +
      '<li><p><strong>Local edits:</strong> ProseMirror applies changes immediately and queues unconfirmed steps.</p></li>' +
      '<li><p><strong>Sequencing:</strong> The server orders incoming batches with monotonic version numbers.</p></li>' +
      '<li><p><strong>Rebasing:</strong> Incoming remote steps rebase pending local edits via position mapping.</p></li>' +
      '</ul>' +
      '<blockquote><p>Open a share link in a second window to edit side-by-side.</p></blockquote>',
  },
  {
    title: 'Sprint Checklist',
    content:
      '<h1>Release Checklist</h1>' +
      '<p>Tasks remaining before tagging the next release.</p>' +
      '<ul data-type="taskList">' +
      '<li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked="checked"><span></span></label><div><p>Verify step catch-up after reconnect</p></div></li>' +
      '<li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked="checked"><span></span></label><div><p>Run HTML sanitizer test suite</p></div></li>' +
      '<li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div><p>Review mobile drawer spacing</p></div></li>' +
      '</ul>',
  },
  {
    title: 'Reading & Paper Notes',
    content:
      '<h1>Notes on OT &amp; CRDTs</h1>' +
      '<p>Comparison between central-authority operational transformation and peer-to-peer CRDTs for structured documents.</p>' +
      '<pre><code>receiveTransaction(state, steps, clientIDs)</code></pre>',
  },
]

function signAuthToken(user) {
  return jwt.sign(
    { userId: user.id, name: user.name, type: 'auth' },
    process.env.JWT_SECRET,
    { expiresIn: '7d' }
  )
}

router.post('/register', async (req, res) => {
  try {
    const { password } = req.body
    const name = (req.body.name || '').trim()
    const email = (req.body.email || '').trim().toLowerCase()

    if (!email || !password || !name) {
      return res.status(400).json({ error: 'All fields are required' })
    }
    if (!EMAIL_RE.test(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address' })
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters' })
    }

    const existing = await prisma.user.findUnique({ where: { email } })
    if (existing) {
      return res.status(400).json({ error: 'Email already in use' })
    }

    const hashed = await bcrypt.hash(password, 10)
    const user = await prisma.user.create({
      data: { email, password: hashed, name },
    })

    res.status(201).json({
      token: signAuthToken(user),
      user: { id: user.id, email: user.email, name: user.name },
    })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Server error' })
  }
})

router.post('/login', async (req, res) => {
  try {
    const { password } = req.body
    const email = (req.body.email || '').trim().toLowerCase()

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' })
    }

    const user = await prisma.user.findUnique({ where: { email } })
    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials' })
    }

    const valid = await bcrypt.compare(password, user.password)
    if (!valid) {
      return res.status(401).json({ error: 'Invalid credentials' })
    }

    res.json({
      token: signAuthToken(user),
      user: { id: user.id, email: user.email, name: user.name },
    })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Server error' })
  }
})

// Provision an isolated demo workspace per launch so visitors do not overwrite each other.
router.post('/demo', async (req, res) => {
  try {
    const demoId = crypto.randomBytes(6).toString('hex')
    const randomPassword = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10)

    const user = await prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          email: `demo-${demoId}@demo.collabdocs.local`,
          name: 'Demo User',
          password: randomPassword,
        },
      })

      for (const sample of DEMO_DOCUMENTS) {
        const doc = await tx.document.create({
          data: {
            title: sample.title,
            content: sample.content,
            ownerId: createdUser.id,
          },
        })
        await tx.documentVersion.create({
          data: {
            documentId: doc.id,
            versionNumber: 1,
            title: doc.title,
            content: doc.content,
            name: 'Initial draft',
          },
        })
      }

      return createdUser
    })

    res.json({
      token: signAuthToken(user),
      user: { id: user.id, email: user.email, name: user.name },
    })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to launch demo workspace' })
  }
})

router.get('/me', authenticate, async (req, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.userId },
      select: { id: true, email: true, name: true, createdAt: true },
    })
    if (!user) return res.status(404).json({ error: 'User not found' })
    res.json({ user })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Server error' })
  }
})

router.delete('/me', authenticate, async (req, res) => {
  try {
    await prisma.user.delete({ where: { id: req.userId } })
    res.json({ message: 'Account deleted successfully' })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Server error during account deletion' })
  }
})

export default router
