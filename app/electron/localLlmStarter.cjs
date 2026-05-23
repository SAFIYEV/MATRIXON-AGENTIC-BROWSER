/**
 * Локальный инференс MATRIXON: только llama.cpp (бинарник `llama-server`) + веса `.gguf`.
 * Других бэкендов (Ollama, Transformers.js и т.д.) здесь нет — см. `getAiBootstrap`.
 */
const fs = require('fs')
const http = require('http')
const path = require('path')
const { spawn } = require('child_process')
const os = require('os')

const LOCAL_LLM_PORT = 24080
const LOCAL_LLM_PORT_SEARCH = 24081
const LOCAL_LLM_BASE = `http://127.0.0.1:${LOCAL_LLM_PORT}/v1`
const LOCAL_LLM_BASE_SEARCH = `http://127.0.0.1:${LOCAL_LLM_PORT_SEARCH}/v1`

/** @type {import('child_process').ChildProcess | null} */
let serverChild = null
let serverChildSearch = null
let spawnPromise = null
let spawnPromiseSearch = null
let quitHooked = false

function llamaServerExe(app) {
  if (app?.isPackaged) {
    const p = path.join(process.resourcesPath, 'llama', 'llama-server.exe')
    if (fs.existsSync(p)) return p
    return null
  }
  const dev = path.join(__dirname, '..', 'vendor', 'llama', 'llama-server.exe')
  return fs.existsSync(dev) ? dev : null
}

function llmRoots(app) {
  const roots = []
  if (app?.isPackaged) roots.push(path.join(process.resourcesPath, 'LLM'))
  roots.push(path.join(__dirname, '..', 'LLM'))
  return [...new Set(roots)]
}

function collectGgufs(dir, out) {
  if (!dir || !fs.existsSync(dir)) return
  let entries
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const ent of entries) {
    const p = path.join(dir, ent.name)
    if (ent.isDirectory()) collectGgufs(p, out)
    else if (ent.isFile() && ent.name.toLowerCase().endsWith('.gguf')) out.push(p)
  }
}

function allGgufs(app) {
  const all = []
  for (const root of llmRoots(app)) collectGgufs(root, all)
  all.sort((a, b) => a.localeCompare(b))
  return all
}

function pickGguf(app) {
  const all = allGgufs(app)
  if (all.length === 0) return null
  const base = (p) => path.basename(p)
  const llama = all.find((p) => /Llama-3\.2-1B-Instruct/i.test(base(p)))
  if (llama) return llama
  return all[0]
}

function pickGgufSearch(app) {
  const all = allGgufs(app)
  if (all.length === 0) return null
  const base = (p) => path.basename(p)
  const llama = all.find((p) => /Llama-3\.2-1B-Instruct/i.test(base(p)))
  if (llama) return llama
  return all[0]
}

function modelIdFromPath(p) {
  const name = path.basename(p, '.gguf')
  return name.replace(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 64) || 'Llama-3.2-1B-Instruct-q4_k_m'
}

function httpGetOk(url) {
  return new Promise((resolve) => {
    const req = http.get(url, { timeout: 2500 }, (res) => {
      res.resume()
      resolve(res.statusCode != null && res.statusCode < 500)
    })
    req.on('error', () => resolve(false))
    req.on('timeout', () => {
      try {
        req.destroy()
      } catch (_) {}
      resolve(false)
    })
  })
}

function checkLocalLlmRunning() {
  const base = `http://127.0.0.1:${LOCAL_LLM_PORT}`
  return (async () => {
    if (await httpGetOk(`${base}/v1/models`)) return true
    if (await httpGetOk(`${base}/health`)) return true
    return false
  })()
}

function getLocalLlmContext(app) {
  const exe = llamaServerExe(app)
  const gguf = pickGguf(app)
  if (!exe || !gguf) return null
  return { exe, gguf, modelId: modelIdFromPath(gguf) }
}

function registerQuit(app) {
  if (quitHooked || !app) return
  quitHooked = true
  app.on('will-quit', () => {
    try { if (serverChild && !serverChild.killed) serverChild.kill() } catch (_) {}
    try { if (serverChildSearch && !serverChildSearch.killed) serverChildSearch.kill() } catch (_) {}
    serverChild = null
    serverChildSearch = null
  })
}

function llamaLogPath(app) {
  try {
    const dir = app ? app.getPath('userData') : os.tmpdir()
    return path.join(dir, 'llama-server.log')
  } catch (_) {
    return path.join(os.tmpdir(), 'matrixon-llama-server.log')
  }
}

function openLogFd(app) {
  try {
    const p = llamaLogPath(app)
    fs.mkdirSync(path.dirname(p), { recursive: true })
    return fs.openSync(p, 'a')
  } catch (_) {
    return null
  }
}

function spawnLocalServer(app, ctx) {
  registerQuit(app)
  const threads = Math.max(4, Math.min(16, os.cpus()?.length || 8))
  const args = [
    '-m',
    ctx.gguf,
    '--host',
    '127.0.0.1',
    '--port',
    String(LOCAL_LLM_PORT),
    '-t',
    String(threads),
    '--jinja',
    '-c',
    '4096',
  ]
  const fd = openLogFd(app)
  const logHeader =
    `\n--- ${new Date().toISOString()} spawn llama-server ---\n` +
    `exe=${ctx.exe}\n` +
    `gguf=${ctx.gguf}\n` +
    `args=${args.join(' ')}\n`
  if (fd != null) {
    try {
      fs.writeSync(fd, logHeader)
    } catch (_) {}
  }
  try {
    serverChild = spawn(ctx.exe, args, {
      cwd: path.dirname(ctx.exe),
      stdio: fd != null ? ['ignore', fd, fd] : 'ignore',
      windowsHide: true,
      detached: false,
    })
    serverChild.on('exit', (code, signal) => {
      if (fd != null) {
        try {
          fs.writeSync(
            fd,
            `--- exit code=${code} signal=${signal ?? ''} at ${new Date().toISOString()} ---\n`,
          )
          fs.closeSync(fd)
        } catch (_) {}
      }
      serverChild = null
    })
    serverChild.on('error', (err) => {
      if (fd != null) {
        try {
          fs.writeSync(fd, `--- spawn error: ${err && err.message ? err.message : String(err)} ---\n`)
          fs.closeSync(fd)
        } catch (_) {}
      }
      serverChild = null
    })
    return true
  } catch (e) {
    if (fd != null) {
      try {
        fs.writeSync(fd, `--- spawn threw: ${e && e.message ? e.message : String(e)} ---\n`)
        fs.closeSync(fd)
      } catch (_) {}
    }
    serverChild = null
    return false
  }
}

function ensureLocalLlmInBackground(app) {
  const ctx = getLocalLlmContext(app)
  if (!ctx) return
  if (spawnPromise) return
  spawnPromise = void (async () => {
    try {
      if (await checkLocalLlmRunning()) return
      if (serverChild && !serverChild.killed) return
      spawnLocalServer(app, ctx)
      for (let i = 0; i < 120; i++) {
        await new Promise((r) => setTimeout(r, 500))
        if (await checkLocalLlmRunning()) break
      }
    } finally {
      spawnPromise = null
    }
  })()
}

function checkSearchLlmRunning() {
  const base = `http://127.0.0.1:${LOCAL_LLM_PORT_SEARCH}`
  return (async () => {
    if (await httpGetOk(`${base}/v1/models`)) return true
    if (await httpGetOk(`${base}/health`)) return true
    return false
  })()
}

function getSearchLlmContext(app) {
  const exe = llamaServerExe(app)
  const gguf = pickGgufSearch(app)
  if (!exe || !gguf) return null
  if (pickGguf(app) === gguf) return null
  return { exe, gguf, modelId: modelIdFromPath(gguf) }
}

function spawnSearchServer(app, ctx) {
  registerQuit(app)
  const threads = Math.max(2, Math.min(8, Math.floor((os.cpus()?.length || 8) / 2)))
  const args = ['-m', ctx.gguf, '--host', '127.0.0.1', '--port', String(LOCAL_LLM_PORT_SEARCH), '-t', String(threads), '--jinja']
  try {
    serverChildSearch = spawn(ctx.exe, args, {
      cwd: path.dirname(ctx.exe),
      stdio: 'ignore',
      windowsHide: true,
      detached: false,
    })
    serverChildSearch.on('exit', () => { serverChildSearch = null })
    serverChildSearch.on('error', () => { serverChildSearch = null })
    return true
  } catch (_) {
    serverChildSearch = null
    return false
  }
}

function ensureSearchLlmInBackground(app) {
  const ctx = getSearchLlmContext(app)
  if (!ctx) return
  if (spawnPromiseSearch) return
  spawnPromiseSearch = void (async () => {
    try {
      if (await checkSearchLlmRunning()) return
      if (serverChildSearch && !serverChildSearch.killed) return
      spawnSearchServer(app, ctx)
      for (let i = 0; i < 120; i++) {
        await new Promise((r) => setTimeout(r, 500))
        if (await checkSearchLlmRunning()) break
      }
    } finally {
      spawnPromiseSearch = null
    }
  })()
}

async function getLocalLlmBootstrap(app) {
  const exe = llamaServerExe(app)
  const gguf = pickGguf(app)
  if (!exe && !gguf) return null

  if (!exe && gguf) {
    return {
      installed: false,
      running: false,
      inference: null,
      setupHint:
        'Подгружается движок для модели из папки LLM (один раз нужен интернет). Подождите и нажмите «Проверить снова».',
    }
  }

  if (exe && !gguf) {
    return {
      installed: false,
      running: false,
      inference: null,
      setupHint: 'Положите файл Llama-3.2-1B-Instruct-q4_k_m.gguf в папку LLM.',
    }
  }

  const running = await checkLocalLlmRunning()
  return {
    installed: true,
    running,
    inference: running ? { baseUrl: LOCAL_LLM_BASE, model: modelIdFromPath(gguf) } : null,
    setupHint: running
      ? undefined
      : 'Запускается модель из папки LLM… Подождите и нажмите «Проверить снова».',
  }
}

async function getAiBootstrap(app) {
  const local = await getLocalLlmBootstrap(app)
  if (local) {
    const searchCtx = getSearchLlmContext(app)
    let searchInference = null
    if (searchCtx && await checkSearchLlmRunning()) {
      searchInference = { baseUrl: LOCAL_LLM_BASE_SEARCH, model: modelIdFromPath(searchCtx.gguf) }
    }
    return {
      installed: local.installed,
      running: local.running,
      downloadPage: '',
      engine: 'llama',
      inference: local.inference,
      searchInference,
      setupHint: local.setupHint,
    }
  }
  return {
    installed: false,
    running: false,
    downloadPage: '',
    engine: 'none',
    inference: null,
    searchInference: null,
    setupHint: 'Положите Llama-3.2-1B-Instruct-q4_k_m.gguf в папку LLM. Движок llama-server ставится вместе с приложением или при установке зависимостей для разработки.',
  }
}

function wakeAi(app) {
  ensureLocalLlmInBackground(app)
  ensureSearchLlmInBackground(app)
}

/** @type {ReturnType<typeof setTimeout> | null} */
let startupWarmTimeout = null

function clearStartupWarmTimeout() {
  if (startupWarmTimeout) {
    clearTimeout(startupWarmTimeout)
    startupWarmTimeout = null
  }
}

/**
 * Один раз при запуске приложения: сразу пытаемся поднять llama-server,
 * затем каждые 5 с повторяем, пока HTTP не ответит или не истечёт окно (~3 мин).
 * Нужно, если llama-server.exe только что докачался скриптом vendor или диск медленный.
 */
function warmLocalLlmOnAppLaunch(app) {
  wakeAi(app)

  clearStartupWarmTimeout()
  let n = 0
  const maxAttempts = 36

  const scheduleNext = () => {
    startupWarmTimeout = setTimeout(async () => {
      startupWarmTimeout = null
      try {
        if (await checkLocalLlmRunning()) return
        wakeAi(app)
      } catch (_) {
        wakeAi(app)
      }
      n++
      if (n < maxAttempts) scheduleNext()
    }, 5000)
  }

  scheduleNext()

  try {
    app.once('will-quit', clearStartupWarmTimeout)
  } catch (_) {}
}

module.exports = {
  LOCAL_LLM_PORT,
  LOCAL_LLM_PORT_SEARCH,
  LOCAL_LLM_BASE,
  LOCAL_LLM_BASE_SEARCH,
  getLocalLlmContext,
  getSearchLlmContext,
  getAiBootstrap,
  wakeAi,
  warmLocalLlmOnAppLaunch,
  checkLocalLlmRunning,
  checkSearchLlmRunning,
}
