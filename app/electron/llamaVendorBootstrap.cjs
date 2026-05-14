'use strict'

const fs = require('fs')
const path = require('path')
const { spawn } = require('child_process')

function dirHasGguf(dir) {
  let ok = false
  const walk = (d) => {
    let ents
    try {
      ents = fs.readdirSync(d, { withFileTypes: true })
    } catch {
      return
    }
    for (const ent of ents) {
      const p = path.join(d, ent.name)
      if (ent.isDirectory()) walk(p)
      else if (ent.name.toLowerCase().endsWith('.gguf')) ok = true
    }
  }
  walk(dir)
  return ok
}

/**
 * Разработка: если есть модель в LLM, но нет llama-server.exe — один раз качаем скриптом vendor (нужен node в PATH).
 */
function maybeBootstrapLlamaVendor(app) {
  if (!app || app.isPackaged) return
  if (process.platform !== 'win32') return
  const exe = path.join(__dirname, '..', 'vendor', 'llama', 'llama-server.exe')
  if (fs.existsSync(exe)) return
  const llmDir = path.join(__dirname, '..', 'LLM')
  if (!fs.existsSync(llmDir) || !dirHasGguf(llmDir)) return
  const script = path.join(__dirname, '..', 'scripts', 'vendor-llama-windows.cjs')
  if (!fs.existsSync(script)) return
  try {
    const child = spawn('node', [script], {
      cwd: path.join(__dirname, '..'),
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    })
    child.unref()
  } catch (_) {}
}

module.exports = { maybeBootstrapLlamaVendor }
