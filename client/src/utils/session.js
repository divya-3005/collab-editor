export function decodeTokenPayload(token) {
  if (!token || typeof token !== 'string') return null
  try {
    const payload = token.split('.')[1]
    if (!payload) return null
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/')
    return JSON.parse(atob(base64))
  } catch {
    return null
  }
}

export function getToken() {
  return localStorage.getItem('token') || ''
}

export function getStoredUser() {
  try {
    const raw = localStorage.getItem('user')
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

export function hasValidAuthToken() {
  const decoded = decodeTokenPayload(getToken())
  if (!decoded || decoded.type !== 'auth' || !decoded.userId) return false
  if (typeof decoded.exp === 'number' && decoded.exp * 1000 <= Date.now()) {
    return false
  }
  return true
}
