const fs = require('fs')
const path = require('path')

/** @type {Map<string, string[]>} */
const _auditBuf = new Map()
/** @type {Map<string, NodeJS.Timeout>} */
const _auditTimers = new Map()

function auditLogPath(app) {
  return path.join(app.getPath('userData'), 'agent-audit.jsonl')
}

function _flush(path) {
  const buf = _auditBuf.get(path)
  if (!buf || buf.length === 0) return
  _auditBuf.delete(path)
  const t = _auditTimers.get(path)
  if (t) { clearTimeout(t); _auditTimers.delete(path) }
  try {
    fs.appendFileSync(path, buf.join(''), 'utf8')
  } catch (_) {}
}

/**
 * @param {import('electron').App} app
 * @param {object} entry
 */
function appendAudit(app, entry) {
  const p = auditLogPath(app)
  const line =
    JSON.stringify({
      ts: Date.now(),
      ...entry,
    }) + '\n'
  if (!_auditBuf.has(p)) _auditBuf.set(p, [])
  _auditBuf.get(p).push(line)
  if (_auditBuf.get(p).length >= 20) {
    _flush(p)
    return
  }
  if (!_auditTimers.has(p)) {
    _auditTimers.set(p, setTimeout(() => _flush(p), 1000))
  }
}

module.exports = { appendAudit, auditLogPath }
