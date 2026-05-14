const fs = require('fs')
const path = require('path')
const { app, BrowserWindow, ipcMain, dialog, Menu } = require('electron')
const archiver = require('archiver')
const { TabManager } = require('./tabManager.cjs')
const { PasswordStore } = require('./passwordStore.cjs')
const { wakeAi, getAiBootstrap, warmLocalLlmOnAppLaunch } = require('./localLlmStarter.cjs')
const historyStore = require('./historyStore.cjs')
const { maybeBootstrapLlamaVendor } = require('./llamaVendorBootstrap.cjs')
const { createAgentTools, invokeRegisteredTool } = require('./agentTools.cjs')
const { runResearch, fetchUrlText } = require('./searchOrchestrator.cjs')
const { appendAudit } = require('./agentAudit.cjs')

const CHROME_TOP = 108

/** @type {TabManager | null} */
let tabs = null
/** @type {PasswordStore | null} */
let passwordStore = null
/** @type {BrowserWindow | null} */
let mainWindow = null

const defaultPrefs = () => ({
  theme: 'light',
  locale: 'en',
  agentOpen: false,
  /** When true, agent Send uses the model / agency pipeline; when false, Send only adds a hint in the panel (no web search in the tab). */
  agentAiSearch: true,
  agentWidth: 380,
  autofillAuto: false,
  agentSearchPrimary: 'duckduckgo',
  agentSearchFallback: 'none',
  braveSearchApiKey: '',
  googleSearchApiKey: '',
  googleSearchCx: '',
  researchMaxPages: 12,
  researchMaxConcurrent: 12,
  agentStrictUrlPolicy: false,
})

function prefsPath() {
  return path.join(app.getPath('userData'), 'preferences.json')
}

function vaultPath() {
  return path.join(app.getPath('userData'), 'vault.sqlite')
}

function loadPrefs() {
  try {
    const raw = fs.readFileSync(prefsPath(), 'utf8')
    return { ...defaultPrefs(), ...JSON.parse(raw) }
  } catch {
    return defaultPrefs()
  }
}

function savePrefs(p) {
  fs.mkdirSync(path.dirname(prefsPath()), { recursive: true })
  fs.writeFileSync(prefsPath(), JSON.stringify(p, null, 2), 'utf8')
}

let prefs = loadPrefs()

function sqlWasmLocate(file) {
  if (app.isPackaged) {
    return path.join(
      process.resourcesPath,
      'app.asar.unpacked',
      'node_modules',
      'sql.js',
      'dist',
      file,
    )
  }
  return path.join(__dirname, '..', 'node_modules', 'sql.js', 'dist', file)
}

function buildAutofillScript(user, pass) {
  const u = JSON.stringify(user)
  const p = JSON.stringify(pass)
  return `(() => {
    try {
      const u = ${u}, p = ${p};
      const inputs = Array.from(document.querySelectorAll('input'));
      const pw = inputs.find(i => (i.type || '').toLowerCase() === 'password');
      if (pw) {
        pw.focus();
        pw.value = p;
        pw.dispatchEvent(new Event('input', { bubbles: true }));
        pw.dispatchEvent(new Event('change', { bubbles: true }));
      }
      const score = (el) => {
        const s = ((el.name || '') + ' ' + (el.id || '') + ' ' + (el.placeholder || '')).toLowerCase();
        let n = 0;
        if (/user|login|email|phone|acct|id/i.test(s)) n += 3;
        if ((el.type || '').toLowerCase() === 'email') n += 2;
        if ((el.type || '').toLowerCase() === 'text' || !el.type) n += 1;
        return n;
      };
      const textCandidates = inputs.filter(
        (i) => (i.type || '').toLowerCase() !== 'password' && i !== pw,
      );
      textCandidates.sort((a, b) => score(b) - score(a));
      const login = textCandidates[0];
      if (login) {
        login.focus();
        login.value = u;
        login.dispatchEvent(new Event('input', { bubbles: true }));
        login.dispatchEvent(new Event('change', { bubbles: true }));
      }
      return { ok: true, filledPassword: !!pw, filledUser: !!login };
    } catch (e) {
      return { ok: false, error: String(e && e.message ? e.message : e) };
    }
  })();`
}

function getContentBounds() {
  if (!mainWindow) return { top: CHROME_TOP, left: 0, width: 800, height: 600 }
  const [w, h] = mainWindow.getContentSize()
  const agentW = prefs.agentOpen ? Math.min(Math.max(280, prefs.agentWidth || 380), 560) : 0
  return { top: CHROME_TOP, left: 0, width: Math.max(200, w - agentW), height: Math.max(200, h - CHROME_TOP) }
}

function broadcastTabs() {
  if (!tabs || !mainWindow || mainWindow.isDestroyed()) return
  mainWindow.webContents.send('liquid:tabsUpdate', tabs.serialize())
}

function tryAutofillOnLoad(tabId, pageUrl) {
  if (!tabs || !passwordStore?.isUnlocked() || !prefs.autofillAuto) return
  const cred = passwordStore.findForOrigin(pageUrl)
  if (!cred) return
  const t = tabs.tabs.get(tabId)
  if (!t) return
  const wc = t.view.webContents
  if (wc.isDestroyed()) return
  wc.executeJavaScript(buildAutofillScript(cred.username, cred.password)).catch(() => {})
}

let ipcRegistered = false

function registerIpc() {
  if (ipcRegistered) return
  ipcRegistered = true
  ipcMain.handle('liquid:tabsCreate', (_e, url) => {
    const id = tabs.createTab(url)
    return id
  })
  ipcMain.handle('liquid:tabsClose', (_e, id) => {
    tabs.closeTab(id)
  })
  ipcMain.handle('liquid:tabsSwitch', (_e, id) => {
    tabs.switchTab(id)
  })
  ipcMain.handle('liquid:tabsNavigate', (_e, input) => {
    tabs.navigateActive(input)
  })
  ipcMain.handle('liquid:navBack', () => {
    tabs.goBack()
    broadcastTabs()
  })
  ipcMain.handle('liquid:navForward', () => {
    tabs.goForward()
    broadcastTabs()
  })
  ipcMain.handle('liquid:navReload', () => {
    tabs.reload()
  })
  ipcMain.handle('liquid:groupsCreate', (_e, name) => tabs.createGroup(name))
  ipcMain.handle('liquid:groupsAssign', (_e, tabId, groupId) => {
    tabs.assignTabToGroup(tabId, groupId || null)
  })
  ipcMain.handle('liquid:groupsDelete', (_e, groupId) => tabs.deleteGroup(groupId))

  ipcMain.handle('liquid:setAgentPanel', (_e, open) => {
    prefs.agentOpen = !!open
    savePrefs(prefs)
    if (mainWindow && !mainWindow.isDestroyed()) {
      try {
        mainWindow.webContents.send('liquid:agentPanel', !!open)
      } catch (_) {}
    }
    if (tabs) tabs.layout()
    broadcastTabs()
  })

  ipcMain.handle('liquid:focusAgentWithPrompt', (event, text) => {
    let allowed = false
    try {
      const u = String(event.sender?.getURL?.() || '').replace(/\\/g, '/')
      allowed = /start-page\.html(\?|#|$)/i.test(u)
    } catch (_) {}
    if (!allowed) return { ok: false }
    prefs.agentOpen = true
    prefs.agentAiSearch = true
    savePrefs(prefs)
    if (mainWindow && !mainWindow.isDestroyed()) {
      try {
        mainWindow.webContents.send('liquid:agentPanel', true)
        mainWindow.webContents.send('liquid:agentDraft', String(text ?? ''))
      } catch (_) {}
    }
    if (tabs) tabs.layout()
    broadcastTabs()
    return { ok: true }
  })

  ipcMain.handle('liquid:aiSearch', async (event, query) => {
    let allowed = false
    try {
      const u = String(event.sender?.getURL?.() || '').replace(/\\/g, '/')
      allowed = /start-page\.html(\?|#|$)/i.test(u)
    } catch (_) {}
    if (!allowed) return { ok: false, message: 'not allowed' }

    const q = String(query ?? '').trim()
    if (!q) return { ok: false, message: 'empty query' }

    try {
      const data = await runResearch(q, {
        mode: 'quick',
        primary: prefs.agentSearchPrimary || 'duckduckgo',
        fallback: prefs.agentSearchFallback || 'none',
        braveApiKey: prefs.braveSearchApiKey || process.env.BRAVE_SEARCH_API_KEY || '',
        googleApiKey: prefs.googleSearchApiKey || process.env.GOOGLE_SEARCH_API_KEY || '',
        googleCx: prefs.googleSearchCx || process.env.GOOGLE_SEARCH_CX || '',
        maxPagesToFetch: Number(prefs.researchMaxPages) || 12,
        maxConcurrent: Number(prefs.researchMaxConcurrent) || 12,
      })
      appendAudit(app, { tool: 'aiSearch', query: q })

      let url = null
      if (data.chunks && data.chunks.length > 0) {
        const raw = String(data.chunks[0].url || '').trim()
        if (/^https:\/\//i.test(raw)) url = raw
      }
      if (!url && data.sources) {
        for (const s of data.sources) {
          const raw = String(s.url || '').trim()
          if (/^https:\/\//i.test(raw)) { url = raw; break }
        }
      }

      if (!url) return { ok: false, message: 'no results' }

      if (tabs) tabs.navigateActive(url)
      return { ok: true, url }
    } catch (e) {
      return { ok: false, message: String(e && e.message ? e.message : e) }
    }
  })

  ipcMain.handle('liquid:openAiChat', (event) => {
    if (!tabs) return { ok: false }
    const aiUrl = tabs.getAiChatUrl()
    if (!aiUrl) return { ok: false }
    tabs.navigateActive('matrixon://ai')
    return { ok: true }
  })

  ipcMain.handle('liquid:setBrowserHidden', (_e, hidden) => {
    if (tabs) tabs.setBrowserHidden(!!hidden)
  })

  ipcMain.handle('liquid:getPrefs', () => ({ ...prefs }))
  ipcMain.handle('liquid:setPrefs', (_e, patch) => {
    prefs = { ...prefs, ...patch }
    savePrefs(prefs)
    return prefs
  })

  ipcMain.handle('liquid:vaultStatus', () => passwordStore.vaultStatus())
  ipcMain.handle('liquid:vaultSetup', (_e, master) => {
    try {
      passwordStore.setupVault(master)
      return { ok: true }
    } catch (e) {
      return { ok: false, error: String(e.message || e) }
    }
  })
  ipcMain.handle('liquid:vaultUnlock', (_e, master) => passwordStore.unlock(master))
  ipcMain.handle('liquid:vaultLock', () => {
    passwordStore.lock()
    return { ok: true }
  })
  ipcMain.handle('liquid:vaultIsUnlocked', () => passwordStore.isUnlocked())
  ipcMain.handle('liquid:vaultList', () => {
    if (!passwordStore.isUnlocked()) return []
    return passwordStore.listCredentials()
  })
  ipcMain.handle('liquid:vaultAdd', (_e, origin, username, password) => {
    passwordStore.addCredential(origin, username, password)
    return { ok: true }
  })
  ipcMain.handle('liquid:vaultDelete', (_e, id) => {
    passwordStore.deleteCredential(id)
    return { ok: true }
  })

  ipcMain.handle('liquid:autofillActiveTab', async () => {
    if (!passwordStore.isUnlocked()) return { ok: false, message: 'Сейчас хранилище заблокировано' }
    const wc = tabs.getActiveWebContents()
    if (!wc) return { ok: false, message: 'Сначала откройте нужный сайт во вкладке' }
    const url = wc.getURL()
    const cred = passwordStore.findForOrigin(url)
    if (!cred) return { ok: false, message: 'Для этого сайта нет сохранённого пароля' }
    try {
      const r = await wc.executeJavaScript(buildAutofillScript(cred.username, cred.password))
      return { ok: true, result: r }
    } catch (e) {
      return { ok: false, message: 'Не удалось подставить данные на этой странице' }
    }
  })

  ipcMain.handle('liquid:wakeLocalAi', () => {
    wakeAi(app)
    return { ok: true }
  })

  ipcMain.handle('liquid:agentBootstrap', async () => {
    return getAiBootstrap(app)
  })

  ipcMain.handle('liquid:agentInvoke', async (_e, payload) => {
    const tool = payload?.tool
    const args = payload?.args && typeof payload.args === 'object' ? payload.args : {}
    if (!tool || typeof tool !== 'string') {
      return { ok: false, code: 'BAD_ARGS', message: 'Нужно поле tool' }
    }
    try {
      const audit = (entry) => appendAudit(app, entry)
      const registry = {
        ...createAgentTools({
          tabs,
          getPrefs: () => prefs,
          audit,
        }),
        'research.run': async (a) => {
          const q = typeof a?.query === 'string' ? a.query : typeof a?.q === 'string' ? a.q : ''
          const data = await runResearch(q, {
            mode: a?.mode === 'deep' ? 'deep' : 'quick',
            primary: prefs.agentSearchPrimary || 'duckduckgo',
            fallback: prefs.agentSearchFallback || 'none',
            braveApiKey: prefs.braveSearchApiKey || process.env.BRAVE_SEARCH_API_KEY || '',
            googleApiKey: prefs.googleSearchApiKey || process.env.GOOGLE_SEARCH_API_KEY || '',
            googleCx: prefs.googleSearchCx || process.env.GOOGLE_SEARCH_CX || '',
            maxPagesToFetch: Number(prefs.researchMaxPages) || 12,
            maxConcurrent: Number(prefs.researchMaxConcurrent) || 12,
          })
          audit({ tool: 'research.run', query: q })
          return data
        },
        'page.read': async (a) => {
          const url = typeof a?.url === 'string' ? a.url.trim() : ''
          if (!url || !/^https?:\/\//i.test(url)) throw new Error('Нужен корректный http(s) URL')
          const page = await fetchUrlText(url)
          audit({ tool: 'page.read', url })
          return page
        },
      }
      const data = await invokeRegisteredTool(tool, args, registry)
      return { ok: true, data }
    } catch (e) {
      return { ok: false, code: 'EXEC_ERROR', message: String(e && e.message ? e.message : e) }
    }
  })

  ipcMain.handle('liquid:saveTextFile', async (_e, opts) => {
    const win = mainWindow
    if (!win) return { ok: false }
    const content = typeof opts?.content === 'string' ? opts.content : ''
    const title = typeof opts?.title === 'string' ? opts.title : 'report'
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: 'Save report',
      defaultPath: path.join(app.getPath('documents'), `${title.replace(/[^\w\-]+/g, '_').slice(0, 80) || 'report'}.md`),
      filters: [
        { name: 'Markdown', extensions: ['md'] },
        { name: 'Text', extensions: ['txt'] },
        { name: 'All files', extensions: ['*'] },
      ],
    })
    if (canceled || !filePath) return { ok: false, canceled: true }
    fs.writeFileSync(filePath, content, 'utf8')
    appendAudit(app, { tool: 'saveTextFile', path: filePath })
    return { ok: true, path: filePath }
  })

  /** AI Chat page streaming: the main process streams from llama-server and pushes chunks to the requesting BrowserView. */
  const aiChatSessions = new Map()
  let aiChatSessionCounter = 0

  ipcMain.handle('liquid:aiChatStream', async (event, opts) => {
    const sessionId = `ais_${++aiChatSessionCounter}`
    const sender = event.sender
    const ac = new AbortController()
    aiChatSessions.set(sessionId, ac)

    const bootstrap = await getAiBootstrap(app)
    if (!bootstrap.running || !bootstrap.inference) {
      return { ok: false, sessionId, message: 'Model not ready' }
    }

    const baseUrl = bootstrap.inference.baseUrl.replace(/\/$/, '')
    const model = bootstrap.inference.model
    const messagesRaw = Array.isArray(opts?.messages) ? opts.messages : []
    const systemPrompt = typeof opts?.systemPrompt === 'string' ? opts.systemPrompt : 'You are a helpful assistant.'
    const temperature = typeof opts?.temperature === 'number' ? opts.temperature : 0.7
    const tools = Array.isArray(opts?.tools) ? opts.tools : undefined

    const messages = [{ role: 'system', content: systemPrompt }, ...messagesRaw]
    const body = { model, messages, stream: true, temperature }
    if (tools?.length) {
      body.tools = tools
      body.tool_choice = 'auto'
    }

    const pushChunk = (data) => {
      try { if (!sender.isDestroyed()) sender.send('liquid:aiChatChunk', { sessionId, ...data }) } catch (_) {}
    }

    ;(async () => {
      try {
        const http = require('http')
        const url = `${baseUrl}/chat/completions`
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: ac.signal,
        })
        if (!res.ok) {
          const text = await res.text()
          pushChunk({ type: 'error', message: `HTTP ${res.status}: ${text || res.statusText}` })
          pushChunk({ type: 'done' })
          aiChatSessions.delete(sessionId)
          return
        }
        const reader = res.body?.getReader()
        if (!reader) { pushChunk({ type: 'done' }); aiChatSessions.delete(sessionId); return }
        const decoder = new TextDecoder()
        let buf = ''
        const toolAccum = new Map()
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          buf += decoder.decode(value, { stream: true })
          const lines = buf.split('\n')
          buf = lines.pop() || ''
          for (const line of lines) {
            const trimmed = line.trim()
            if (!trimmed.startsWith('data:')) continue
            const data = trimmed.slice('data:'.length).trim()
            if (data === '[DONE]') {
              if (toolAccum.size > 0) {
                const calls = [...toolAccum.entries()].sort((a,b) => a[0]-b[0]).map(([,v]) => ({ id: v.id, type: 'function', function: { name: v.name, arguments: v.args } }))
                pushChunk({ type: 'tool_calls', calls })
                toolAccum.clear()
              }
              pushChunk({ type: 'done' })
              aiChatSessions.delete(sessionId)
              return
            }
            try {
              const json = JSON.parse(data)
              const delta = json.choices?.[0]?.delta
              if (!delta) continue
              if (delta.content) pushChunk({ type: 'content', text: delta.content })
              if (delta.tool_calls) {
                for (const tc of delta.tool_calls) {
                  const idx = tc.index ?? 0
                  let entry = toolAccum.get(idx)
                  if (!entry) { entry = { id: tc.id || `call_${idx}`, name: '', args: '' }; toolAccum.set(idx, entry) }
                  if (tc.id) entry.id = tc.id
                  if (tc.function?.name) entry.name += tc.function.name
                  if (tc.function?.arguments) entry.args += tc.function.arguments
                }
              }
            } catch (_) {}
          }
        }
        if (toolAccum.size > 0) {
          const calls = [...toolAccum.entries()].sort((a,b) => a[0]-b[0]).map(([,v]) => ({ id: v.id, type: 'function', function: { name: v.name, arguments: v.args } }))
          pushChunk({ type: 'tool_calls', calls })
        }
        pushChunk({ type: 'done' })
      } catch (e) {
        if (e?.name !== 'AbortError') pushChunk({ type: 'error', message: String(e?.message || e) })
        pushChunk({ type: 'done' })
      } finally {
        aiChatSessions.delete(sessionId)
      }
    })()

    return { ok: true, sessionId }
  })

  ipcMain.handle('liquid:aiChatAbort', (_e, sessionId) => {
    const ac = aiChatSessions.get(sessionId)
    if (ac) { ac.abort(); aiChatSessions.delete(sessionId) }
    return { ok: true }
  })

  ipcMain.handle('liquid:mcpListServers', async () => ({
    servers: [],
    note: 'MCP extension point: process listing will be added in a future version.',
  }))

  ipcMain.handle('liquid:mcpInvoke', async () => ({
    ok: false,
    error: 'MCP is not connected. Use built-in agent tools (research.run, tabs).',
  }))

  ipcMain.handle('liquid:exportDataZip', async () => {
    const win = mainWindow
    if (!win) return { ok: false }
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: 'Save backup',
      defaultPath: path.join(app.getPath('documents'), 'matrixon-agentic-browser-backup.zip'),
      filters: [{ name: 'ZIP archive', extensions: ['zip'] }],
    })
    if (canceled || !filePath) return { ok: false, canceled: true }
    await new Promise((resolve, reject) => {
      const output = fs.createWriteStream(filePath)
      const archive = archiver('zip', { zlib: { level: 9 } })
      output.on('close', resolve)
      archive.on('error', reject)
      archive.pipe(output)
      const readme =
        'MATRIXON Agentic Browser — backup of your settings and saved logins.\n' +
        'Passwords inside are encrypted; you need your vault master password to use them.\n' +
        'The master password itself is not stored in this archive.\n'
      archive.append(readme, { name: 'README.txt' })
      if (fs.existsSync(prefsPath())) {
        archive.file(prefsPath(), { name: 'preferences.json' })
      }
      const vpath = vaultPath()
      if (fs.existsSync(vpath)) {
        archive.file(vpath, { name: 'vault.sqlite' })
      }
      archive.finalize()
    })
    return { ok: true, path: filePath }
  })

  ipcMain.handle('liquid:historyList', (_e, limit) => {
    const n = typeof limit === 'number' && limit > 0 ? Math.min(limit, 500) : 200
    return historyStore.list(app, n)
  })

  ipcMain.handle('liquid:historyClear', () => {
    historyStore.clear(app)
    return { ok: true }
  })

  ipcMain.handle('liquid:historyExportFile', async () => {
    const win = mainWindow
    if (!win) return { ok: false }
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: 'Save history',
      defaultPath: path.join(app.getPath('documents'), 'matrixon-history.json'),
      filters: [{ name: 'JSON', extensions: ['json'] }],
    })
    if (canceled || !filePath) return { ok: false, canceled: true }
    fs.writeFileSync(filePath, historyStore.exportJson(app), 'utf8')
    return { ok: true, path: filePath }
  })

  ipcMain.handle('liquid:historyImportFile', async () => {
    const win = mainWindow
    if (!win) return { ok: false }
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      title: 'Import history',
      filters: [{ name: 'JSON', extensions: ['json'] }],
      properties: ['openFile'],
    })
    if (canceled || !filePaths?.[0]) return { ok: false, canceled: true }
    const text = fs.readFileSync(filePaths[0], 'utf8')
    historyStore.importMerge(app, text)
    return { ok: true, path: filePaths[0] }
  })
}

function createWindow() {
  const useVite = process.env.ELECTRON_DEV_SERVER === '1'
  const preloadPath = path.join(__dirname, 'preload.cjs')

  const iconCandidates = app.isPackaged
    ? [path.join(__dirname, '..', 'dist', 'logos', 'png', '256x256.png')]
    : [path.join(__dirname, '..', 'public', 'logos', 'png', '256x256.png')]
  const iconPath = iconCandidates.find((p) => {
    try {
      return fs.existsSync(p)
    } catch {
      return false
    }
  })

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 900,
    minHeight: 640,
    title: 'MATRIXON Agentic Browser',
    autoHideMenuBar: true,
    backgroundColor: '#f7f9fb',
    ...(iconPath ? { icon: iconPath } : {}),
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  tabs = new TabManager(mainWindow, getContentBounds, broadcastTabs, () => prefs)
  tabs.onPageLoaded = tryAutofillOnLoad
  tabs.onVisit = (e) => {
    try {
      historyStore.append(app, e)
    } catch (_) {}
  }

  if (useVite) {
    mainWindow.loadURL('http://localhost:5173/#/')
    mainWindow.webContents.openDevTools({ mode: 'detach' })
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'), { hash: '/' })
  }

  mainWindow.on('resize', () => tabs.layout())
  mainWindow.webContents.once('did-finish-load', () => {
    tabs.createTab('')
    broadcastTabs()
  })

  mainWindow.on('closed', () => {
    mainWindow = null
    tabs = null
  })
}

app.whenReady().then(async () => {
  if (process.platform === 'darwin') {
    Menu.setApplicationMenu(
      Menu.buildFromTemplate([
        {
          label: app.name,
          submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'quit' }],
        },
      ]),
    )
  } else {
    Menu.setApplicationMenu(null)
  }

  maybeBootstrapLlamaVendor(app)
  const initSqlJs = require('sql.js')
  const SQL = await initSqlJs({ locateFile: sqlWasmLocate })
  passwordStore = PasswordStore.open(SQL, vaultPath())

  // Локальная LLM (llama-server): прогрев в фоне сразу при старте браузера
  warmLocalLlmOnAppLaunch(app)

  registerIpc()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
