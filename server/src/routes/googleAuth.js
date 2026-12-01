import express from 'express'
import crypto from 'crypto'
import passport from 'passport'
import { Strategy as GoogleStrategy } from 'passport-google-oauth20'
import jwt from 'jsonwebtoken'
import prisma from '../lib/prisma.js'

const router = express.Router()

// Short-lived one-time codes keep JWTs out of redirect query strings.
const pendingCodes = new Map()

function createExchangeCode(token) {
  const code = crypto.randomBytes(32).toString('hex')
  pendingCodes.set(code, {
    token,
    expiresAt: Date.now() + 60_000,
  })
  setTimeout(() => pendingCodes.delete(code), 70_000)
  return code
}

passport.use(new GoogleStrategy({
  clientID: (process.env.GOOGLE_CLIENT_ID || '').trim(),
  clientSecret: (process.env.GOOGLE_CLIENT_SECRET || '').trim(),
  callbackURL: (process.env.GOOGLE_CALLBACK_URL || '').trim(),
  proxy: true,
}, async (accessToken, refreshToken, profile, done) => {
  try {
    const email = profile.emails[0].value
    const name = profile.displayName

    let user = await prisma.user.findUnique({ where: { email } })

    if (!user) {
      const randomPassword = crypto.randomBytes(32).toString('hex')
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

passport.serializeUser((user, done) => done(null, user))
passport.deserializeUser((user, done) => done(null, user))

router.get('/', passport.authenticate('google', {
  scope: ['profile', 'email'],
}))

router.get(
  '/callback',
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

    const code = createExchangeCode(token)
    const user = {
      id: req.user.id,
      email: req.user.email,
      name: req.user.name,
    }

    res.redirect(
      `${process.env.CLIENT_URL}/auth/callback` +
      `?code=${code}&user=${encodeURIComponent(JSON.stringify(user))}`
    )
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

  if (Date.now() > entry.expiresAt) {
    pendingCodes.delete(code)
    return res.status(401).json({ error: 'Exchange code has expired' })
  }

  pendingCodes.delete(code)
  res.json({ token: entry.token })
})

export default router
