'use strict'

const DEFAULT_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

/** Single-pass HTML → text stripping. Avoids multiple string allocations. */
function stripHtml(html) {
  const s = String(html || '')
  let out = ''
  let inTag = 0
  let inScript = 0
  let inStyle = 0
  let inNoscript = 0
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (inScript > 0) {
      if (c === '<' && s.slice(i, i + 9).toLowerCase() === '</script>') { inScript--; i += 8; continue }
      if (c === '<') inScript++
      if (c === '>' && s.slice(i - 8, i + 1).toLowerCase() === '</script>') inScript--
      continue
    }
    if (inStyle > 0) {
      if (c === '<' && s.slice(i, i + 7).toLowerCase() === '</style>') { inStyle--; i += 6; continue }
      continue
    }
    if (inNoscript > 0) {
      if (c === '<' && s.slice(i, i + 10).toLowerCase() === '</noscript>') { inNoscript--; i += 9; continue }
      continue
    }
    if (c === '<') {
      const rest = s.slice(i, i + 9).toLowerCase()
      if (rest.startsWith('<script')) { inScript++; continue }
      if (rest.startsWith('<style')) { inStyle++; continue }
      if (rest.startsWith('<noscript')) { inNoscript++; continue }
      inTag++
      continue
    }
    if (c === '>') { inTag--; continue }
    if (inTag > 0) continue
    const last = out[out.length - 1]
    if ((c === ' ' || c === '\n' || c === '\t' || c === '\r') && (last === ' ' || !out)) continue
    if (c === '\n' || c === '\t' || c === '\r') { out += ' '; continue }
    out += c
  }
  return out.trim()
}

function normalizeResultUrl(href) {
  if (!href || typeof href !== 'string') return null
  let u = href.trim()
  if (u.startsWith('//')) u = `https:${u}`
  try {
    const parsed = new URL(u)
    if (parsed.hostname.includes('duckduckgo.com') && parsed.searchParams.has('uddg')) {
      const inner = parsed.searchParams.get('uddg')
      return inner ? normalizeResultUrl(inner) : null
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    return parsed.href
  } catch {
    return null
  }
}

async function fetchText(url, opts = {}) {
  const timeoutMs = opts.timeoutMs ?? 10000
  const maxBytes = opts.maxBytes ?? 1_500_000
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': DEFAULT_UA,
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7',
        ...(opts.headers || {}),
      },
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const buf = await res.arrayBuffer()
    if (buf.byteLength > maxBytes) throw new Error('response too large')
    return new TextDecoder('utf-8').decode(buf)
  } finally {
    clearTimeout(timer)
  }
}

/** @type {Map<string, { url: string, title: string, text: string }>} */
const _fetchCache = new Map()
const CACHE_MAX = 50

/** Одна страница для инструмента page.read */
async function fetchUrlText(url, opts = {}) {
  const cached = _fetchCache.get(url)
  if (cached) return cached
  const html = await fetchText(url, opts)
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
  const title = titleMatch ? stripHtml(titleMatch[1]).slice(0, 220) : ''
  const text = excerptFromHtml(html, 120_000)
  const result = { url, title, text }
  if (_fetchCache.size >= CACHE_MAX) {
    const firstKey = _fetchCache.keys().next().value
    if (firstKey) _fetchCache.delete(firstKey)
  }
  _fetchCache.set(url, result)
  return result
}

function extractSerpResults(html) {
  /** @type {{ url: string, title: string }[]} */
  const out = []
  const seen = new Set()
  const re = /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi
  let m
  while ((m = re.exec(html)) !== null) {
    const url = normalizeResultUrl(m[1])
    if (!url || seen.has(url)) continue
    if (/duckduckgo\.com/i.test(url)) continue
    seen.add(url)
    out.push({ url, title: stripHtml(m[2]).slice(0, 320) })
  }
  if (out.length === 0) {
    const re2 = /href="(https?:\/\/[^"]+)"[^>]*class="[^"]*result__a/gi
    while ((m = re2.exec(html)) !== null) {
      const url = normalizeResultUrl(m[1])
      if (!url || seen.has(url)) continue
      if (/duckduckgo\.com/i.test(url)) continue
      seen.add(url)
      out.push({ url, title: '' })
    }
  }
  return out
}

async function fetchSerpDdg(query) {
  const q = encodeURIComponent(query)
  const url = `https://html.duckduckgo.com/html/?q=${q}`
  const html = await fetchText(url, { timeoutMs: 24000 })
  return extractSerpResults(html)
}

async function fetchSerpBrave(query, apiKey) {
  if (!apiKey) return []
  const q = encodeURIComponent(query)
  const url = `https://api.search.brave.com/res/v1/web/search?q=${q}&count=20`
  const res = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'X-Subscription-Token': apiKey,
    },
  })
  if (!res.ok) return []
  const json = await res.json()
  const out = []
  for (const w of json.web?.results || []) {
    if (w.url) out.push({ url: w.url, title: w.title || '' })
  }
  return out
}

async function fetchSerpGoogle(query, apiKey, cx) {
  if (!apiKey || !cx) return []
  const q = encodeURIComponent(query)
  const url = `https://www.googleapis.com/customsearch/v1?key=${encodeURIComponent(apiKey)}&cx=${encodeURIComponent(cx)}&q=${q}`
  const res = await fetch(url)
  if (!res.ok) return []
  const json = await res.json()
  const out = []
  for (const it of json.items || []) {
    out.push({ url: it.link, title: it.title || '' })
  }
  return out
}

function dedupeRanked(items) {
  const seen = new Set()
  const out = []
  for (const r of items) {
    try {
      const u = new URL(r.url).href
      if (seen.has(u)) continue
      seen.add(u)
      out.push({ url: u, title: r.title || '' })
    } catch (_) {}
  }
  return out
}

async function mapLimit(items, concurrency, fn) {
  const results = new Array(items.length)
  let next = 0
  async function worker() {
    while (next < items.length) {
      const i = next++
      try {
        results[i] = await fn(items[i], i)
      } catch (e) {
        results[i] = { error: String(e && e.message ? e.message : e) }
      }
    }
  }
  const n = Math.max(1, Math.min(concurrency, items.length || 1))
  await Promise.all(Array.from({ length: n }, () => worker()))
  return results
}

function excerptFromHtml(html, maxLen) {
  const t = stripHtml(html)
  if (t.length <= maxLen) return t
  return `${t.slice(0, maxLen)}…`
}

/**
 * @param {string} query
 * @param {{
 *   mode?: 'quick' | 'deep'
 *   primary?: string
 *   fallback?: string
 *   braveApiKey?: string
 *   googleApiKey?: string
 *   googleCx?: string
 *   maxPagesToFetch?: number
 *   maxConcurrent?: number
 * }} [opts]
 */
async function runResearch(query, opts = {}) {
  const q = (query || '').trim()
  if (!q) throw new Error('Пустой запрос')

  const mode = opts.mode === 'deep' ? 'deep' : 'quick'
  const primary = opts.primary || 'duckduckgo'
  const fallback = opts.fallback || 'none'
  const braveKey = opts.braveApiKey || ''
  const googleKey = opts.googleApiKey || ''
  const googleCx = opts.googleCx || ''

  const maxSerp = mode === 'deep' ? 18 : 8
  const maxPages = Math.max(1, opts.maxPagesToFetch ?? (mode === 'deep' ? 12 : 3))
  const concurrency = Math.max(1, opts.maxConcurrent ?? (mode === 'deep' ? 12 : 6))
  const excerptLen = mode === 'deep' ? 8000 : 2500

  /** @type {{ url: string, title: string }[]} */
  let ranked = []

  async function loadPrimary() {
    if (primary === 'brave' && braveKey) {
      const a = await fetchSerpBrave(q, braveKey)
      if (a.length) return dedupeRanked(a).slice(0, maxSerp)
    }
    if (primary === 'google' && googleKey && googleCx) {
      const a = await fetchSerpGoogle(q, googleKey, googleCx)
      if (a.length) return dedupeRanked(a).slice(0, maxSerp)
    }
    return dedupeRanked(await fetchSerpDdg(q)).slice(0, maxSerp)
  }

  async function loadFallback() {
    if (fallback === 'brave' && braveKey) {
      const a = await fetchSerpBrave(q, braveKey)
      if (a.length) return dedupeRanked(a).slice(0, maxSerp)
    }
    if (fallback === 'google' && googleKey && googleCx) {
      const a = await fetchSerpGoogle(q, googleKey, googleCx)
      if (a.length) return dedupeRanked(a).slice(0, maxSerp)
    }
    if (fallback === 'duckduckgo' || fallback === 'none') {
      return dedupeRanked(await fetchSerpDdg(q)).slice(0, maxSerp)
    }
    return []
  }

  ranked = await loadPrimary()
  if (ranked.length === 0) ranked = await loadFallback()

  const sources = ranked.map((r, i) => ({
    rank: i + 1,
    url: r.url,
    title: r.title || r.url,
    snippet: '',
  }))

  const urls = ranked.slice(0, maxPages).map((r) => r.url)
  const fetched = await mapLimit(urls, concurrency, async (url) => {
    const cached = _fetchCache.get(url)
    if (cached) {
      return { url, title: cached.title, excerpt: cached.text.slice(0, excerptLen) + (cached.text.length > excerptLen ? '…' : '') }
    }
    const html = await fetchText(url, { timeoutMs: 8000, maxBytes: 1_500_000 })
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
    const pageTitle = titleMatch ? stripHtml(titleMatch[1]).slice(0, 220) : ''
    const excerpt = excerptFromHtml(html, excerptLen)
    if (_fetchCache.size < CACHE_MAX) {
      _fetchCache.set(url, { url, title: pageTitle, text: stripHtml(html) })
    }
    return { url, title: pageTitle, excerpt }
  })

  /** @type {{ rank: number, url: string, title: string, excerpt: string }[]} */
  const chunks = []
  for (let i = 0; i < fetched.length; i++) {
    const row = fetched[i]
    if (row && !row.error && row.excerpt && row.excerpt.length > 64) {
      chunks.push({
        rank: i + 1,
        url: row.url,
        title: row.title || ranked[i]?.title || row.url,
        excerpt: row.excerpt,
      })
    }
  }

  return {
    query: q,
    mode,
    sources,
    chunks,
  }
}

module.exports = { runResearch, fetchSerpDdg: fetchSerpDdg, fetchSerp: fetchSerpDdg, fetchText, fetchUrlText }
