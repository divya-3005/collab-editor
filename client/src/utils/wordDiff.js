/**
 * Lightweight word-level LCS diffing for version history comparisons.
 */

export function htmlToPlainText(html = '') {
  const div = document.createElement('div')
  div.innerHTML = html || ''
  return (div.textContent || div.innerText || '').trim()
}

/**
 * Computes word-level diff tokens between `oldHtml` (snapshot) and `newHtml` (current live doc).
 * Returns an array of `{ type: 'same' | 'added' | 'removed', text: string }`.
 */
export function computeWordDiff(oldHtml, newHtml) {
  const oldText = htmlToPlainText(oldHtml)
  const newText = htmlToPlainText(newHtml)

  const a = oldText ? oldText.split(/(\s+)/) : []
  const b = newText ? newText.split(/(\s+)/) : []

  // Guard LCS memory for huge documents by falling back to line diff if > 1500 tokens
  if (a.length * b.length > 900_000) {
    const tokens = []
    if (oldText) tokens.push({ type: 'removed', text: oldText + '\n' })
    if (newText) tokens.push({ type: 'added', text: newText })
    return tokens
  }

  const m = a.length
  const n = b.length
  const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1))

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1]
      }
    }
  }

  const raw = []
  let i = 0
  let j = 0
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      raw.push({ type: 'same', text: a[i] })
      i++
      j++
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      raw.push({ type: 'removed', text: a[i] })
      i++
    } else {
      raw.push({ type: 'added', text: b[j] })
      j++
    }
  }
  while (i < m) raw.push({ type: 'removed', text: a[i++] })
  while (j < n) raw.push({ type: 'added', text: b[j++] })

  // Coalesce consecutive tokens of the same type
  const merged = []
  for (const tok of raw) {
    const prev = merged[merged.length - 1]
    if (prev && prev.type === tok.type) {
      prev.text += tok.text
    } else {
      merged.push({ ...tok })
    }
  }
  return merged
}
