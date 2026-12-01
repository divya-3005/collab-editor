import dotenv from 'dotenv'

dotenv.config()

const REQUIRED = [
  { key: 'JWT_SECRET', minLength: 32, hint: 'Must be at least 32 characters.' },
  { key: 'DATABASE_URL', minLength: 10, hint: 'Must be a valid PostgreSQL connection string.' },
  { key: 'CLIENT_URL', minLength: 1, hint: 'Must be the frontend origin URL.' },
]

const missing = REQUIRED.filter(({ key, minLength }) => {
  const val = process.env[key]
  return !val || val.trim().length < minLength
})

if (missing.length > 0) {
  console.error('Environment validation failed:')
  for (const { key, hint } of missing) {
    console.error(`  - ${key}: ${hint}`)
  }
  process.exit(1)
}
