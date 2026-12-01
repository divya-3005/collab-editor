export function parseHtmlBody(html = '') {
  return new DOMParser().parseFromString(html || '', 'text/html').body
}
