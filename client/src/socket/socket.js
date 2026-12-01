import { io } from 'socket.io-client'

// Keep autoConnect off so each page connects only with the current token.
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001/api'
const SOCKET_URL = API_URL.replace('/api', '')

let activeToken = localStorage.getItem('token') || ''

export function setSocketToken(token) {
  activeToken = token || ''
  socket.auth = { token: activeToken }
}

const socket = io(SOCKET_URL, {
  autoConnect: false,
  auth: (cb) => cb({ token: activeToken || localStorage.getItem('token') || '' })
})

export default socket