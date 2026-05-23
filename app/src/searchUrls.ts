/** Build a classic web search URL for the active tab (matches omnibox provider). */
export function classicWebSearchUrl(query: string, primary?: string): string {
  const q = (query || '').trim()
  const p = primary === 'google' ? 'google' : 'duckduckgo'
  if (!q) return p === 'google' ? 'https://www.google.com/' : 'https://duckduckgo.com/'
  const enc = encodeURIComponent(q)
  if (p === 'google') return `https://www.google.com/search?q=${enc}`
  return `https://duckduckgo.com/?q=${enc}`
}
