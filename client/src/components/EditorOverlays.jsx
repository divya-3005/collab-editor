import { useEffect, useState, useCallback, useMemo } from 'react'
import { BubbleMenu } from '@tiptap/react/menus'
import {
  Bold, Italic, Underline, Strikethrough, Code,
  Heading1, Heading2, Heading3, List, ListOrdered,
  CheckSquare, Quote, FileCode2, Minus
} from 'lucide-react'

const SLASH_COMMANDS = [
  {
    id: 'h1',
    label: 'Heading 1',
    icon: Heading1,
    run: (editor) => editor.chain().focus().toggleHeading({ level: 1 }).run(),
  },
  {
    id: 'h2',
    label: 'Heading 2',
    icon: Heading2,
    run: (editor) => editor.chain().focus().toggleHeading({ level: 2 }).run(),
  },
  {
    id: 'h3',
    label: 'Heading 3',
    icon: Heading3,
    run: (editor) => editor.chain().focus().toggleHeading({ level: 3 }).run(),
  },
  {
    id: 'bullet',
    label: 'Bullet list',
    icon: List,
    run: (editor) => editor.chain().focus().toggleBulletList().run(),
  },
  {
    id: 'ordered',
    label: 'Numbered list',
    icon: ListOrdered,
    run: (editor) => editor.chain().focus().toggleOrderedList().run(),
  },
  {
    id: 'task',
    label: 'Checklist',
    icon: CheckSquare,
    run: (editor) => editor.chain().focus().toggleTaskList().run(),
  },
  {
    id: 'quote',
    label: 'Quote',
    icon: Quote,
    run: (editor) => editor.chain().focus().toggleBlockquote().run(),
  },
  {
    id: 'codeblock',
    label: 'Code block',
    icon: FileCode2,
    run: (editor) => editor.chain().focus().toggleCodeBlock().run(),
  },
  {
    id: 'divider',
    label: 'Divider',
    icon: Minus,
    run: (editor) => editor.chain().focus().setHorizontalRule().run(),
  },
]

export default function EditorOverlays({ editor, disabled = false }) {
  const [slashState, setSlashState] = useState({
    open: false,
    query: '',
    range: null,
    coords: { top: 0, left: 0 },
  })
  const [selectedIndex, setSelectedIndex] = useState(0)

  const filteredCommands = useMemo(() => {
    const q = slashState.query.toLowerCase()
    if (!q) return SLASH_COMMANDS
    return SLASH_COMMANDS.filter(cmd => cmd.label.toLowerCase().includes(q))
  }, [slashState.query])

  const executeSlashCommand = useCallback(
    (cmd) => {
      if (!editor || !slashState.range) return
      editor.chain().focus().deleteRange(slashState.range).run()
      cmd.run(editor)
      setSlashState(s => ({ ...s, open: false, query: '', range: null }))
    },
    [editor, slashState.range]
  )

  useEffect(() => {
    if (!editor || disabled) return

    const updateSlashMenu = () => {
      if (!editor.isEditable) {
        setSlashState(s => (s.open ? { ...s, open: false } : s))
        return
      }

      const { selection } = editor.state
      if (!selection.empty) {
        setSlashState(s => (s.open ? { ...s, open: false } : s))
        return
      }

      const { $from } = selection
      const textBefore = $from.parent.textBetween(0, $from.parentOffset, undefined, '\ufffc')
      const match = textBefore.match(/(?:^|\s)\/([a-zA-Z0-9]*)$/)

      if (!match) {
        setSlashState(s => (s.open ? { ...s, open: false } : s))
        return
      }

      const slashOffset = match[0].startsWith(' ') ? match.index + 1 : match.index
      const from = $from.start() + slashOffset
      const to = $from.pos
      const coords = editor.view.coordsAtPos(to)

      setSlashState({
        open: true,
        query: match[1] || '',
        range: { from, to },
        coords: {
          top: Math.max(8, Math.min(coords.bottom + 8, window.innerHeight - 260)),
          left: Math.max(8, Math.min(coords.left, window.innerWidth - 220)),
        },
      })
      setSelectedIndex(0)
    }

    editor.on('update', updateSlashMenu)
    editor.on('selectionUpdate', updateSlashMenu)
    return () => {
      editor.off('update', updateSlashMenu)
      editor.off('selectionUpdate', updateSlashMenu)
    }
  }, [editor, disabled])

  useEffect(() => {
    if (!slashState.open) return

    const handleKeyDown = (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setSelectedIndex(i => (filteredCommands.length ? (i + 1) % filteredCommands.length : 0))
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setSelectedIndex(i =>
          filteredCommands.length ? (i - 1 + filteredCommands.length) % filteredCommands.length : 0
        )
      } else if (e.key === 'Enter' && filteredCommands.length > 0) {
        e.preventDefault()
        executeSlashCommand(filteredCommands[selectedIndex] || filteredCommands[0])
      } else if (e.key === 'Escape') {
        setSlashState(s => ({ ...s, open: false }))
      }
    }

    window.addEventListener('keydown', handleKeyDown, true)
    return () => window.removeEventListener('keydown', handleKeyDown, true)
  }, [slashState.open, filteredCommands, selectedIndex, executeSlashCommand])

  if (!editor || disabled) return null

  return (
    <>
      <BubbleMenu
        editor={editor}
        shouldShow={({ state }) =>
          editor.isEditable && !state.selection.empty && !editor.isActive('codeBlock')
        }
        className="flex items-center gap-0.5 bg-white dark:bg-[#1c1b19] border border-stone-200 dark:border-stone-700 rounded-lg shadow-lg px-1 py-1"
      >
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleBold().run()}
          aria-label="Bold"
          className={`p-1.5 rounded transition-colors ${
            editor.isActive('bold')
              ? 'bg-stone-200 dark:bg-stone-800 text-stone-900 dark:text-stone-100'
              : 'text-stone-500 hover:text-stone-900 dark:hover:text-stone-100'
          }`}
        >
          <Bold size={13} />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleItalic().run()}
          aria-label="Italic"
          className={`p-1.5 rounded transition-colors ${
            editor.isActive('italic')
              ? 'bg-stone-200 dark:bg-stone-800 text-stone-900 dark:text-stone-100'
              : 'text-stone-500 hover:text-stone-900 dark:hover:text-stone-100'
          }`}
        >
          <Italic size={13} />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleUnderline().run()}
          aria-label="Underline"
          className={`p-1.5 rounded transition-colors ${
            editor.isActive('underline')
              ? 'bg-stone-200 dark:bg-stone-800 text-stone-900 dark:text-stone-100'
              : 'text-stone-500 hover:text-stone-900 dark:hover:text-stone-100'
          }`}
        >
          <Underline size={13} />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleStrike().run()}
          aria-label="Strikethrough"
          className={`p-1.5 rounded transition-colors ${
            editor.isActive('strike')
              ? 'bg-stone-200 dark:bg-stone-800 text-stone-900 dark:text-stone-100'
              : 'text-stone-500 hover:text-stone-900 dark:hover:text-stone-100'
          }`}
        >
          <Strikethrough size={13} />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleCode().run()}
          aria-label="Inline code"
          className={`p-1.5 rounded transition-colors ${
            editor.isActive('code')
              ? 'bg-stone-200 dark:bg-stone-800 text-stone-900 dark:text-stone-100'
              : 'text-stone-500 hover:text-stone-900 dark:hover:text-stone-100'
          }`}
        >
          <Code size={13} />
        </button>
      </BubbleMenu>

      {slashState.open && (
        <div
          style={{ top: slashState.coords.top, left: slashState.coords.left }}
          className="fixed z-50 w-52 bg-white dark:bg-[#1c1b19] border border-stone-200 dark:border-stone-800 rounded-lg shadow-xl py-1"
        >
          {filteredCommands.length === 0 ? (
            <div className="px-3 py-2 text-xs text-stone-400">No blocks found</div>
          ) : (
            <div className="max-h-56 overflow-y-auto px-1">
              {filteredCommands.map((cmd, idx) => {
                const Icon = cmd.icon
                return (
                  <button
                    key={cmd.id}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault()
                      executeSlashCommand(cmd)
                    }}
                    className={`w-full text-left flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-xs transition-colors ${
                      idx === selectedIndex
                        ? 'bg-stone-100 dark:bg-stone-800 text-stone-900 dark:text-stone-100'
                        : 'text-stone-600 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800/60'
                    }`}
                  >
                    <Icon size={13} className="text-stone-400 flex-shrink-0" />
                    <span className="font-medium">{cmd.label}</span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}
    </>
  )
}
