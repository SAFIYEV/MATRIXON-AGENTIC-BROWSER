/** Показ в строке «куда идём» без длинных https-адресов — для обычного пользователя. */
export function formatAddressBarDisplay(raw: string): string {
  const s = (raw || '').trim()
  if (!s) return ''
  if (/^file:\/\//i.test(s) && /start-page\.html/i.test(s)) return ''
  try {
    const href = /^https?:\/\//i.test(s) ? s : `https://${s}`
    const u = new URL(href)
    const host = u.hostname.replace(/^www\./i, '')
    if (/\.?google\./i.test(host) && u.pathname.startsWith('/search')) {
      const q = u.searchParams.get('q')
      if (q) return q
    }
    if (/\.?duckduckgo\.com$/i.test(host) && u.searchParams.has('q')) {
      const q = u.searchParams.get('q')
      if (q) return q
    }
    if (u.pathname === '/' || u.pathname === '') return host
    const rest = u.pathname + u.search
    if (rest.length > 48) return `${host}${rest.slice(0, 45)}…`
    return `${host}${rest}`
  } catch {
    return s
  }
}

/** Короткое имя сайта для списка паролей. */
export function formatSiteLabel(origin: string): string {
  const s = (origin || '').trim()
  if (!s) return ''
  try {
    const href = /:\/\//.test(s) ? s : `https://${s}`
    const u = new URL(href)
    return u.hostname.replace(/^www\./i, '')
  } catch {
    return s.replace(/^https?:\/\//i, '').split('/')[0] || s
  }
}
