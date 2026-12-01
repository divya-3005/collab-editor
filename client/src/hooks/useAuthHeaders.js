import { useMemo } from 'react'

export function useAuthHeaders() {
  const token = localStorage.getItem('token') || ''
  return useMemo(() => ({ Authorization: `Bearer ${token}` }), [token])
}
