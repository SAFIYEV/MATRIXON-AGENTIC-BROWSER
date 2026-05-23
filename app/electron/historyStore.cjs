'use strict'

const fs = require('fs')
const path = require('path')

const MAX_ENTRIES = 8000

/** @type {Map<string, { data: object, timer: NodeJS.Timeout | null }>} */
const _writeQ = new Map()

function storePath(app) {
  return path.join(app.getPath('userData'), 'history.json')
}

function load(app) {
  try {
    const raw = fs.readFileSync(storePath(app), 'utf8')
    const j = JSON.parse(raw)
    return Array.isArray(j.entries) ? j : { entries: [] }
  } catch {
    return { entries: [] }
  }
}

function persistAsync(app, data) {
  const p = storePath(app)
  const key = p
  _writeQ.set(key, { data, timer: null })
  if (_writeQ.get(key)?.timer) return
  const timer = setTimeout(() => {
    const entry = _writeQ.get(key)
    if (!entry) return
    _writeQ.delete(key)
    try {
      fs.mkdirSync(path.dirname(p), { recursive: true })
      fs.writeFileSync(p, JSON.stringify(entry.data), 'utf8')
    } catch (_) {}
  }, 200)
  _writeQ.set(key, { data, timer })
}

function persistSync(app, data) {
  const p = storePath(app)
  const key = p
  if (_writeQ.get(key)?.timer) {
    clearTimeout(_writeQ.get(key).timer)
  }
  _writeQ.delete(key)
  fs.mkdirSync(path.dirname(p), { recursive: true })
  fs.writeFileSync(p, JSON.stringify(data), 'utf8')
}

function append(app, { url, title }) {
  const u = String(url || '').trim()
  if (!/^https?:\/\//i.test(u)) return
  const data = load(app)
  const row = {
    url: u,
    title: String(title || '').slice(0, 480),
    ts: Date.now(),
  }
  const prev = data.entries[0]
  if (prev && prev.url === row.url && row.ts - prev.ts < 1500) return
  data.entries.unshift(row)
  if (data.entries.length > MAX_ENTRIES) data.entries.length = MAX_ENTRIES
  persistAsync(app, data)
}

function list(app, limit = 200) {
  return load(app).entries.slice(0, limit)
}

function clear(app) {
  persistSync(app, { entries: [] })
}

function exportJson(app) {
  return JSON.stringify(load(app), null, 2)
}

function importMerge(app, text) {
  let incoming
  try {
    incoming = JSON.parse(text)
  } catch {
    throw new Error('Неверный файл')
  }
  const arr = Array.isArray(incoming.entries)
    ? incoming.entries
    : Array.isArray(incoming)
      ? incoming
      : []
  const cur = load(app)
  const seen = new Set(cur.entries.map((e) => `${e.ts}\t${e.url}`))
  for (const e of arr) {
    if (!e || typeof e.url !== 'string') continue
    const ts = typeof e.ts === 'number' && Number.isFinite(e.ts) ? e.ts : Date.now()
    const key = `${ts}\t${e.url}`
    if (seen.has(key)) continue
    seen.add(key)
    cur.entries.push({
      url: e.url,
      title: typeof e.title === 'string' ? e.title.slice(0, 480) : '',
      ts,
    })
  }
  cur.entries.sort((a, b) => b.ts - a.ts)
  if (cur.entries.length > MAX_ENTRIES) cur.entries.length = MAX_ENTRIES
  persistSync(app, cur)
}

module.exports = { append, list, clear, exportJson, importMerge }
