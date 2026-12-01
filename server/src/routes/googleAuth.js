import express from 'express'
import crypto from 'crypto'
import bcrypt from 'bcryptjs'
import passport from 'passport'
import { Strategy as GoogleStrategy } from 'passport-google-oauth20'
import jwt from 'jsonwebtoken'
import prisma from '../lib/prisma.js'

const router = express.Router()

const pendingCodes = new Map()
const pendingStates = new Map()

const clientID = (process.env.GOOGLE_CLIENT_ID || '').trim()
const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim()
const callbackURL = (process.env.GOOGLE_CALLBACK_URL || '').trim()
const isGoogleConfigured = Boolean(clientID && clientSecret && callbackURL)

function createExchangeCode(token, user) {
  const code = crypto.randomBytes(32).toString('hex')
  pendingCodes.set(code, {
    token,
    user,
    expiresAt: Date.now() + 60_000,
  })
  const timer = setTimeout(() => pendingCodes.delete(code), 70_000)
  if (typeof timer.unref === 'function') timer.unref()
  return code
}

function createOAuthState() {
  const state = crypto.randomBytes(24).toString('hex')
  pendingStates.set(state, Date.now() + 5 * 60_000)
  const timer = setTimeout(() => pendingStates.delete(state), 5 * 60_000 + 5_000)
  if (typeof timer.unref === 'function') timer.unref()
  return state
}

function consumeOAuthState(state) {
  if (typeof state !== 'string') return false
  const expiresAt = pendingStates.get(state)
  if (!expiresAt) return false
  pendingStates.delete(state)
  return Date.now() <= expiresAt
}

if (isGoogleConfigured) {
  passport.use(new GoogleStrategy({
    clientID,
    clientSecret,
    callbackURL,
    proxy: true,
  }, async (accessToken, refreshToken, profile, done) => {
    try {
      const primaryEmail = profile.emails?.[0]
      const email = primaryEmail?.value?.trim().toLowerCase()
      const isVerified = primaryEmail?.verified !== false && profile._json?.email_verified !== false

      if (!email || !isVerified) {
        return done(new Error('Google account email is missing or unverified'), null)
      }

      const name = (profile.displayName || email.split('@')[0] || 'Collaborator').trim()
      let user = await prisma.user.findUnique({ where: { email } })

      if (!user) {
        const randomPassword = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10)
        user = await prisma.user.create({
          data: { email, name, password: randomPassword },
        })
      }

      return done(null, user)
    } catch (err) {
      console.error('Google Strategy error:', err)
      return done(err, null)
    }
  }))
}

router.get('/', (req, res, next) => {
  if (!isGoogleConfigured) {
    return res.redirect(`${process.env.CLIENT_URL}/login?error=oauth_unavailable`)
  }
  const state = createOAuthState()
  passport.authenticate('google', {
    scope: ['profile', 'email'],
    session: false,
    state,
  })(req, res, next)
})

router.get(
  '/callback',
  (req, res, next) => {
    if (!isGoogleConfigured || !consumeOAuthState(req.query.state)) {
      return res.redirect(`${process.env.CLIENT_URL}/login?error=oauth_state`)
    }
    next()
  },
  passport.authenticate('google', {
    session: false,
    failureRedirect: `${process.env.CLIENT_URL}/login`,
  }),
  (req, res) => {
    const token = jwt.sign(
      { userId: req.user.id, name: req.user.name, type: 'auth' },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    )

    const user = {
      id: req.user.id,
      email: req.user.email,
      name: req.user.name,
    }
    const code = createExchangeCode(token, user)
    res.redirect(`${process.env.CLIENT_URL}/auth/callback?code=${code}`)
  }
)

router.post('/exchange', (req, res) => {
  const { code } = req.body

  if (!code) {
    return res.status(400).json({ error: 'Missing exchange code' })
  }

  const entry = pendingCodes.get(code)
  if (!entry) {
    return res.status(401).json({ error: 'Invalid or expired exchange code' })
  }

  pendingCodes.delete(code)
  if (Date.now() > entry.expiresAt) {
    return res.status(401).json({ error: 'Exchange code has expired' })
  }

  res.json({ token: entry.token, user: entry.user })
})

export default router
