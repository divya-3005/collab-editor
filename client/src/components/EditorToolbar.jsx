import { useState } from 'react'
import {
  Bold, Italic, Underline, Strikethrough, Code, FileCode2, Link2,
  Heading1, Heading2, Heading3, List, ListOrdered, CheckSquare,
  Quote, Minus, Undo2, Redo2, Check, X
} from 'lucide-react'

function ToolbarBtn({ onClick, active, title, disabled, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      aria-pressed={active}
      disabled={disabled}
      className={`p-1.5 rounded transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-30 disabled:cursor-not-allowed ${
        active
          ? 'bg-stone-200/80 dark:bg-stone-800 text-stone-900 dark:text-stone-100'
          : 'text-stone-500 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800/70 hover:text-stone-900 dark:hover:text-stone-100'
      }`}
    >
      {children}
    </button>
  )
}

function ToolbarDivider() {
  return <div className="w-px h-4 bg-stone-200 dark:bg-stone-800 mx-1.5 flex-shrink-0" />
}

export default function EditorToolbar({ editor, disabled = false }) {
  const [showLinkInput, setShowLinkInput] = useState(false)
  const [linkUrl, setLinkUrl] = useState('')

  const openLinkPopover = () => {
    setLinkUrl(editor?.getAttributes('link').href || '')
    setShowLinkInput(true)
  }

  const applyLink = (e) => {
    e.preventDefault()
    if (!editor) return
    const trimmed = linkUrl.trim()
    if (!trimmed) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run()
    } else {
      const normalized = /^https?:\/\/|^mailto:|^\//i.test(trimmed) ? trimmed : `https://${trimmed}`
      editor.chain().focus().extendMarkRange('link').setLink({ href: normalized }).run()
    }
    setShowLinkInput(false)
    setLinkUrl('')
  }

  return (
    <div className="relative w-full max-w-[740px] mx-auto">
      <div className="flex items-center gap-0.5 overflow-x-auto h-10">
        <ToolbarBtn
          onClick={() => editor?.chain().focus().undo().run()}
          disabled={disabled || !editor?.can().undo()}
          title="Undo"
        >
          <Undo2 size={14} />
        </ToolbarBtn>
        <ToolbarBtn
          onClick={() => editor?.chain().focus().redo().run()}
          disabled={disabled || !editor?.can().redo()}
          title="Redo"
        >
          <Redo2 size={14} />
        </ToolbarBtn>

        <ToolbarDivider />

        <ToolbarBtn
          onClick={() => editor?.chain().focus().toggleBold().run()}
          active={editor?.isActive('bold')}
          disabled={disabled}
          title="Bold"
        >
          <Bold size={14} />
        </ToolbarBtn>
        <ToolbarBtn
          onClick={() => editor?.chain().focus().toggleItalic().run()}
          active={editor?.isActive('italic')}
          disabled={disabled}
          title="Italic"
        >
          <Italic size={14} />
        </ToolbarBtn>
        <ToolbarBtn
          onClick={() => editor?.chain().focus().toggleUnderline().run()}
          active={editor?.isActive('underline')}
          disabled={disabled}
          title="Underline"
        >
          <Underline size={14} />
        </ToolbarBtn>
        <ToolbarBtn
          onClick={() => editor?.chain().focus().toggleStrike().run()}
          active={editor?.isActive('strike')}
          disabled={disabled}
          title="Strikethrough"
        >
          <Strikethrough size={14} />
        </ToolbarBtn>
        <ToolbarBtn
          onClick={() => editor?.chain().focus().toggleCode().run()}
          active={editor?.isActive('code')}
          disabled={disabled}
          title="Inline code"
        >
          <Code size={14} />
        </ToolbarBtn>
        <ToolbarBtn
          onClick={openLinkPopover}
          active={editor?.isActive('link') || showLinkInput}
          disabled={disabled}
          title="Link"
        >
          <Link2 size={14} />
        </ToolbarBtn>

        <ToolbarDivider />

        <ToolbarBtn
          onClick={() => editor?.chain().focus().toggleHeading({ level: 1 }).run()}
          active={editor?.isActive('heading', { level: 1 })}
          disabled={disabled}
          title="Heading 1"
        >
          <Heading1 size={14} />
        </ToolbarBtn>
        <ToolbarBtn
          onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}
          active={editor?.isActive('heading', { level: 2 })}
          disabled={disabled}
          title="Heading 2"
        >
          <Heading2 size={14} />
        </ToolbarBtn>
        <ToolbarBtn
          onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()}
          active={editor?.isActive('heading', { level: 3 })}
          disabled={disabled}
          title="Heading 3"
        >
          <Heading3 size={14} />
        </ToolbarBtn>

        <ToolbarDivider />

        <ToolbarBtn
          onClick={() => editor?.chain().focus().toggleBulletList().run()}
          active={editor?.isActive('bulletList')}
          disabled={disabled}
          title="Bullet list"
        >
          <List size={14} />
        </ToolbarBtn>
        <ToolbarBtn
          onClick={() => editor?.chain().focus().toggleOrderedList().run()}
          active={editor?.isActive('orderedList')}
          disabled={disabled}
          title="Numbered list"
        >
          <ListOrdered size={14} />
        </ToolbarBtn>
        <ToolbarBtn
          onClick={() => editor?.chain().focus().toggleTaskList().run()}
          active={editor?.isActive('taskList')}
          disabled={disabled}
          title="Checklist"
        >
          <CheckSquare size={14} />
        </ToolbarBtn>
        <ToolbarBtn
          onClick={() => editor?.chain().focus().toggleBlockquote().run()}
          active={editor?.isActive('blockquote')}
          disabled={disabled}
          title="Quote"
        >
          <Quote size={14} />
        </ToolbarBtn>
        <ToolbarBtn
          onClick={() => editor?.chain().focus().toggleCodeBlock().run()}
          active={editor?.isActive('codeBlock')}
          disabled={disabled}
          title="Code block"
        >
          <FileCode2 size={14} />
        </ToolbarBtn>
        <ToolbarBtn
          onClick={() => editor?.chain().focus().setHorizontalRule().run()}
          disabled={disabled}
          title="Divider"
        >
          <Minus size={14} />
        </ToolbarBtn>
      </div>

      {showLinkInput && (
        <form
          onSubmit={applyLink}
          className="absolute top-11 left-24 sm:left-32 z-50 flex items-center gap-1.5 bg-white dark:bg-[#1c1b19] border border-stone-200 dark:border-stone-700 rounded-lg shadow-lg p-1.5"
        >
          <input
            type="text"
            autoFocus
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape') setShowLinkInput(false) }}
            placeholder="https://..."
            aria-label="Link URL"
            className="text-xs bg-stone-50 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded px-2 py-1 w-52 text-stone-900 dark:text-stone-100 outline-none focus:ring-1 focus:ring-brand"
          />
          <button
            type="submit"
            className="p-1 rounded bg-brand text-white hover:opacity-90"
            title="Apply"
            aria-label="Apply link"
          >
            <Check size={12} />
          </button>
          <button
            type="button"
            onClick={() => setShowLinkInput(false)}
            className="p-1 rounded text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
            title="Cancel"
            aria-label="Cancel link"
          >
            <X size={12} />
          </button>
        </form>
      )}
    </div>
  )
}
