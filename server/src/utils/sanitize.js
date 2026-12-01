const ALLOWED_TAGS = new Set([
  'p', 'br', 'hr',
  'strong', 'b', 'em', 'i', 'u', 's', 'code', 'mark',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'ul', 'ol', 'li',
  'blockquote',
  'pre',
  'a',
  'img',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
  'div', 'span', 'label', 'input',
]);

const ALLOWED_ATTRS = {
  a:     ['href', 'target', 'rel'],
  img:   ['src', 'alt', 'title', 'width', 'height'],
  td:    ['colspan', 'rowspan'],
  th:    ['colspan', 'rowspan'],
  h1:    ['class'],
  h2:    ['class'],
  h3:    ['class'],
  p:     ['class'],
  pre:   ['class'],
  code:  ['class'],
  ul:    ['class', 'data-type'],
  li:    ['class', 'data-type', 'data-checked'],
  input: ['type', 'checked', 'disabled'],
  span:  ['class', 'style'],
  div:   ['class'],
};

const DANGEROUS_CONTAINER_BLOCK =
  /<(script|style|iframe|object|embed|svg|math|noscript|textarea|title)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
const UNCLOSED_DANGEROUS_TAG =
  /<(script|style|iframe|object|embed|svg|math|noscript|textarea|title)\b[^>]*>[\s\S]*$/gi;
const TRAILING_UNCLOSED_TAG = /<\/?[a-zA-Z][^>]*$/;
const HTML_COMMENT = /<!--[\s\S]*?-->/g;
const EVENT_HANDLER_ATTR = /^on[a-z]/i;
const SAFE_URL_SCHEME = /^(https?:|mailto:|\/|#)/i;
const SAFE_STYLE_PROP = /^(color|background-color|text-align)$/i;
const SAFE_STYLE_VAL = /^(#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}(\s*,\s*\d{1,3}){2}(\s*,\s*[\d.]+)?\s*\)|left|right|center|justify|[a-z]{3,20})$/i;

function decodeEntitiesForUriCheck(str) {
  return str
    .replace(/&#(\d+);?/g, (_, dec) => String.fromCodePoint(Math.min(0x10ffff, Number(dec))))
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex) => String.fromCodePoint(Math.min(0x10ffff, parseInt(hex, 16))))
    .replace(/&colon;/gi, ':')
    .replace(/&tab;|&newline;/gi, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0020\s]+/g, '');
}

function isSafeUri(value) {
  const normalized = decodeEntitiesForUriCheck(value);
  if (!normalized) return false;
  if (/^(javascript|vbscript|data):/i.test(normalized)) return false;
  if (normalized.includes(':')) {
    return SAFE_URL_SCHEME.test(normalized);
  }
  return true;
}

function sanitizeStyle(styleValue) {
  const safeRules = [];
  for (const decl of styleValue.split(';')) {
    const colonIdx = decl.indexOf(':');
    if (colonIdx === -1) continue;
    const prop = decl.slice(0, colonIdx).trim().toLowerCase();
    const val = decl.slice(colonIdx + 1).trim();
    if (SAFE_STYLE_PROP.test(prop) && SAFE_STYLE_VAL.test(val)) {
      safeRules.push(`${prop}: ${val}`);
    }
  }
  return safeRules.join('; ');
}

function parseAttrs(attrString) {
  const result = new Map();
  const re = /([a-zA-Z][a-zA-Z0-9\-:]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]*)))?/g;
  let m;
  while ((m = re.exec(attrString)) !== null) {
    const name = m[1].toLowerCase();
    const value = m[2] ?? m[3] ?? m[4] ?? '';
    result.set(name, value);
  }
  return result;
}

function buildSafeAttrs(tag, attrs) {
  const allowed = ALLOWED_ATTRS[tag] || [];
  const parts = [];

  for (const [name, value] of attrs) {
    if (EVENT_HANDLER_ATTR.test(name)) continue;
    if (!allowed.includes(name)) continue;

    if (name === 'href' || name === 'src') {
      if (!isSafeUri(value)) continue;
    }

    if (name === 'style') {
      const cleanedStyle = sanitizeStyle(value);
      if (!cleanedStyle) continue;
      parts.push(`style="${cleanedStyle.replace(/"/g, '&quot;')}"`);
      continue;
    }

    if (tag === 'input') {
      if (name === 'type' && value.toLowerCase() !== 'checkbox') return null;
      if (name === 'checked') {
        parts.push('checked="checked"');
        continue;
      }
    }

    if (tag === 'a' && name === 'target' && value === '_blank') {
      parts.push('target="_blank"');
      if (!attrs.has('rel')) {
        parts.push('rel="noopener noreferrer"');
      }
      continue;
    }

    const safe = value.replace(/"/g, '&quot;');
    parts.push(`${name}="${safe}"`);
  }

  if (tag === 'input' && attrs.get('type')?.toLowerCase() !== 'checkbox') {
    return null;
  }

  return parts.length ? ' ' + parts.join(' ') : '';
}

export function sanitizeHtml(html) {
  if (!html || typeof html !== 'string') return '';

  let cleaned = html;
  for (let pass = 0; pass < 5; pass++) {
    const prev = cleaned;
    cleaned = cleaned
      .replace(HTML_COMMENT, '')
      .replace(DANGEROUS_CONTAINER_BLOCK, '')
      .replace(UNCLOSED_DANGEROUS_TAG, '');
    if (cleaned === prev) break;
  }

  cleaned = cleaned.replace(TRAILING_UNCLOSED_TAG, '');

  return cleaned.replace(
    /<\/?([a-zA-Z][a-zA-Z0-9]*)(?:([\s/][^>]*))?>/g,
    (fullMatch, tagName, rawAttrString = '') => {
      const tag = tagName.toLowerCase();
      if (!ALLOWED_TAGS.has(tag)) return '';

      if (fullMatch.startsWith('</')) return `</${tag}>`;

      const trimmedTail = rawAttrString.trimEnd();
      const isSelfClose = trimmedTail.endsWith('/');
      const attrString = isSelfClose ? trimmedTail.slice(0, -1) : rawAttrString;
      const attrs = attrString ? parseAttrs(attrString) : new Map();
      const safeAttrs = buildSafeAttrs(tag, attrs);
      if (safeAttrs === null) return '';

      return isSelfClose ? `<${tag}${safeAttrs} />` : `<${tag}${safeAttrs}>`;
    }
  );
}
