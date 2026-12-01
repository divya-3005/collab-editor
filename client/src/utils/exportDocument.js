import { parseHtmlBody } from './html.js'

export function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function nodeToMarkdown(node, listDepth = 0) {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent || ''
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return ''

  const tag = node.tagName.toLowerCase()
  const children = () =>
    Array.from(node.childNodes).map(c => nodeToMarkdown(c, listDepth)).join('')

  switch (tag) {
    case 'h1': return `# ${children().trim()}\n\n`
    case 'h2': return `## ${children().trim()}\n\n`
    case 'h3': return `### ${children().trim()}\n\n`
    case 'h4': return `#### ${children().trim()}\n\n`
    case 'h5': return `##### ${children().trim()}\n\n`
    case 'h6': return `###### ${children().trim()}\n\n`
    case 'p': {
      const inner = children().trim()
      return inner ? `${inner}\n\n` : '\n'
    }
    case 'br': return '\n'
    case 'hr': return '---\n\n'
    case 'strong':
    case 'b': return `**${children()}**`
    case 'em':
    case 'i': return `*${children()}*`
    case 's': return `~~${children()}~~`
    case 'u': return `<u>${children()}</u>`
    case 'code': {
      if (node.parentElement?.tagName.toLowerCase() === 'pre') {
        return node.textContent || ''
      }
      return `\`${children()}\``
    }
    case 'pre': {
      const code = node.textContent || ''
      return `\`\`\`\n${code.replace(/\n$/, '')}\n\`\`\`\n\n`
    }
    case 'blockquote': {
      const text = children().trim().split('\n').map(line => `> ${line}`).join('\n')
      return `${text}\n\n`
    }
    case 'a': {
      const href = node.getAttribute('href') || ''
      return `[${children()}](${href})`
    }
    case 'ul': {
      const isTaskList = node.getAttribute('data-type') === 'taskList'
      const items = Array.from(node.children).map((li) => {
        const indent = '  '.repeat(listDepth)
        if (isTaskList || li.getAttribute('data-type') === 'taskItem') {
          const checked = li.getAttribute('data-checked') === 'true'
          const body = Array.from(li.children)
            .filter(el => el.tagName.toLowerCase() !== 'label')
            .map(el => nodeToMarkdown(el, listDepth + 1).trim())
            .join(' ')
          return `${indent}- [${checked ? 'x' : ' '}] ${body}`
        }
        const body = Array.from(li.childNodes)
          .map(c => nodeToMarkdown(c, listDepth + 1))
          .join('')
          .trim()
        return `${indent}- ${body}`
      })
      return `${items.join('\n')}\n\n`
    }
    case 'ol': {
      const items = Array.from(node.children).map((li, idx) => {
        const indent = '  '.repeat(listDepth)
        const body = Array.from(li.childNodes)
          .map(c => nodeToMarkdown(c, listDepth + 1))
          .join('')
          .trim()
        return `${indent}${idx + 1}. ${body}`
      })
      return `${items.join('\n')}\n\n`
    }
    default:
      return children()
  }
}

export function htmlToMarkdown(html = '') {
  const container = parseHtmlBody(html)
  return Array.from(container.childNodes)
    .map(n => nodeToMarkdown(n))
    .join('')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function exportDocument(editor, title, format) {
  if (!editor) return null
  const rawTitle = (title || 'Untitled Document').trim() || 'Untitled Document'
  // Strip only characters invalid in filenames so Unicode titles are preserved cleanly.
  // eslint-disable-next-line no-control-regex
  const safeFileBase = rawTitle.replace(/[<>:"/\\|?*\u0000-\u001f]+/g, '_')

  if (format === 'print') {
    window.print()
    return 'print'
  }

  let mimeType = 'text/plain'
  let fileExt = 'txt'
  let data = ''

  if (format === 'txt') {
    data = editor.getText()
    mimeType = 'text/plain'
    fileExt = 'txt'
  } else if (format === 'md') {
    const mdBody = htmlToMarkdown(editor.getHTML())
    data = `# ${rawTitle}\n\n${mdBody}\n`
    mimeType = 'text/markdown'
    fileExt = 'md'
  } else if (format === 'html') {
    const safeTitle = escapeHtml(rawTitle)
    data = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${safeTitle}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; max-width: 760px; margin: 48px auto; padding: 0 24px; line-height: 1.65; color: #18181b; }
    h1 { font-size: 2rem; border-bottom: 1px solid #e4e4e7; padding-bottom: 0.35rem; }
    pre { background: #18181b; color: #f4f4f5; padding: 14px; border-radius: 8px; overflow-x: auto; }
    code { background: #f4f4f5; padding: 2px 5px; border-radius: 4px; font-size: 0.9em; }
    pre code { background: transparent; padding: 0; }
    blockquote { border-left: 3px solid #d4d4d8; margin: 1.25rem 0; padding-left: 1rem; color: #52525b; }
  </style>
</head>
<body>
  <h1>${safeTitle}</h1>
  ${editor.getHTML()}
</body>
</html>`
    mimeType = 'text/html'
    fileExt = 'html'
  }

  const blob = new Blob([data], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${safeFileBase}.${fileExt}`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return fileExt
}
