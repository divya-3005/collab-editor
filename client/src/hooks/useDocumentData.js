import { useState, useEffect } from 'react'
import axios from 'axios'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { resetEditorCollabState } from '../extensions/Collaboration.js'

const API = import.meta.env.VITE_API_URL || 'http://localhost:3001/api'

export function useDocumentData(id, headers, editor, isApplyingRemoteRef, collabSyncedRef) {
  const navigate = useNavigate()
  const [title, setTitle] = useState('')
  const [role, setRole] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (!editor) return
    let cancelled = false

    const fetchDoc = async () => {
      try {
        const res = await axios.get(`${API}/documents/${id}`, { headers })
        if (cancelled) return
        setTitle(res.data.title)
        setRole(res.data.role || 'owner')
        if (!collabSyncedRef?.current && res.data.content && editor.isEmpty) {
          resetEditorCollabState(editor, res.data.content, 0, isApplyingRemoteRef)
        }
      } catch (err) {
        if (cancelled) return
        setError(err)
        toast.error(err.response?.data?.error || 'Failed to load document')
        navigate('/dashboard')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    fetchDoc()
    return () => { cancelled = true }
  }, [editor, id, headers, navigate, isApplyingRemoteRef, collabSyncedRef])

  return { title, setTitle, role, loading, error }
}
