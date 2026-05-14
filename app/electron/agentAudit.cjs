const fs = require('fs')
const path = require('path')

function auditLogPath(app) {
  return path.join(app.getPath('userData'), 'agent-audit.jsonl')
}

/**
 * @param {import('electron').App} app
 * @param {object} entry
 */
function appendAudit(app, entry) {
  try {
    const line =
      JSON.stringify({
        ts: Date.now(),
        ...entry,
      }) + '\n'
    fs.appendFileSync(auditLogPath(app), line, 'utf8')
  } catch (_) {}
}

module.exports = { appendAudit, auditLogPath }
