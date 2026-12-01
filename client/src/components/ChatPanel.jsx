import { useEffect, useRef, useState } from 'react'
import { MessageSquare, Send, X } from 'lucide-react'

function formatChatTime(timestamp) {
  if (!timestamp) return ''
  return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

export default function ChatPanel({ open, messages, onSend, onClose }) {
  const [input, setInput] = useState('')
  const bottomRef = useRef(null)

  useEffect(() => {
    if (open) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [messages, open])

  const handleSubmit = (e) => {
    e.preventDefault()
    if (!input.trim()) return
    onSend(input.trim())
    setInput('')
  }

  return (
    <aside
      className={`fixed lg:absolute top-12 lg:top-0 right-0 bottom-0 w-80 max-w-[90vw] bg-[#faf9f5] dark:bg-[#141413] border-l border-stone-200 dark:border-stone-800 transition-transform duration-200 flex flex-col z-30 shadow-xl lg:shadow-none print-hidden ${
        open ? 'translate-x-0' : 'translate-x-full'
      }`}
    >
      <div className="px-4 py-3 border-b border-stone-200 dark:border-stone-800 flex justify-between items-center bg-white dark:bg-[#181817]">
        <span className="text-xs font-semibold text-stone-700 dark:text-stone-200">
          Discussion
        </span>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded text-stone-400 hover:text-stone-900 dark:hover:text-stone-100"
          aria-label="Close discussion panel"
        >
          <X size={14} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {messages.length === 0 ? (
          <div className="text-center py-12 px-4 text-xs text-stone-400">
            <MessageSquare size={20} className="mx-auto mb-2 opacity-40" />
            <p>No messages yet in this session.</p>
          </div>
        ) : (
          messages.map((m) => (
            <div key={m.id} className="text-xs">
              <div className="flex items-center justify-between gap-2 mb-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: m.color }} />
                  <span className="font-medium text-stone-800 dark:text-stone-200 truncate">{m.sender}</span>
                </div>
                <span className="text-[10px] text-stone-400 flex-shrink-0">
                  {formatChatTime(m.timestamp)}
                </span>
              </div>
              <div className="bg-white dark:bg-[#1c1b19] px-3 py-2 rounded-md border border-stone-200/80 dark:border-stone-800 text-stone-700 dark:text-stone-300 leading-relaxed break-words">
                {m.text}
              </div>
            </div>
          ))
        )}
        <div ref={bottomRef} />
      </div>

      <form
        onSubmit={handleSubmit}
        className="p-2.5 border-t border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181817] flex gap-1.5"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Write a note…"
          className="flex-1 text-xs bg-stone-100 dark:bg-stone-900 border border-transparent focus:border-brand rounded-md px-2.5 py-1.5 outline-none text-stone-900 dark:text-stone-100"
        />
        <button
          type="submit"
          disabled={!input.trim()}
          className="p-1.5 rounded-md bg-brand text-white hover:opacity-90 disabled:opacity-40 transition-opacity"
          title="Send"
          aria-label="Send message"
        >
          <Send size={13} />
        </button>
      </form>
    </aside>
  )
}
