const path = require('path')
const { pathToFileURL } = require('url')
const { BrowserView } = require('electron')

function searchUrlForQuery(q, searchPrimary) {
  const enc = encodeURIComponent(q)
  if (searchPrimary === 'google') return `https://www.google.com/search?q=${enc}`
  return `https://duckduckgo.com/?q=${enc}`
}

/** @param {string} [homeHref] — built-in start page (file://); if omitted, empty input falls back to search engine home. */
function normalizeOmnibox(input, searchPrimary = 'duckduckgo', homeHref) {
  const s = (input || '').trim()
  const fallbackHome =
    searchPrimary === 'google' ? 'https://www.google.com/' : 'https://duckduckgo.com/'
  if (!s) return homeHref != null && homeHref !== '' ? homeHref : fallbackHome
  if (/^https?:\/\//i.test(s)) return s
  if (s.includes(' ') || !s.includes('.')) {
    return searchUrlForQuery(s, searchPrimary)
  }
  return `https://${s.replace(/^\/+/, '')}`
}

class TabManager {
  /**
   * @param {import('electron').BrowserWindow} win
   * @param {() => { top: number; left: number; width: number; height: number }} getContentBounds
   * @param {(state: object) => void} emit
   */
  constructor(win, getContentBounds, emit, getPrefs) {
    this.win = win
    this.getContentBounds = getContentBounds
    this.emit = emit
    /** @type {() => object} */
    this.getPrefs = typeof getPrefs === 'function' ? getPrefs : () => ({})
    /** @type {Map<string, { view: import('electron').BrowserView, title: string, url: string, groupId: string | null, loading: boolean }>} */
    this.tabs = new Map()
    /** @type {string[]} */
    this.order = []
    /** @type {Map<string, { id: string, name: string, color: string }>} */
    this.groups = new Map()
    this.activeId = null
    this.nextTab = 1
    this.nextGroup = 1
    this.browserHidden = false
    /** @type {((e: { url: string, title: string }) => void) | null} */
    this.onVisit = null
    /** @type {NodeJS.Timeout | null} */
    this._broadcastTimer = null
    this._inactiveBoundsSet = new Set()

    const colors = ['#7d92a5', '#6b8f71', '#9b7bb8', '#b8896b', '#6b9bb8']
    this._palette = colors
  }

  /** Debounced broadcast — batches rapid events into a single emit. */
  broadcast() {
    if (this._broadcastTimer) return
    this._broadcastTimer = setTimeout(() => {
      this._broadcastTimer = null
      this.emit(this.serialize())
    }, 16)
  }

  /** Force an immediate broadcast (used for user-initiated actions). */
  broadcastNow() {
    if (this._broadcastTimer) {
      clearTimeout(this._broadcastTimer)
      this._broadcastTimer = null
    }
    this.emit(this.serialize())
  }

  /** Perplexity-style start: centered search, then opens configured provider. */
  getHomePageUrl() {
    if (this._homePageUrl) return this._homePageUrl
    const primary = this.getPrefs().agentSearchPrimary || 'duckduckgo'
    const eng = primary === 'google' ? 'google' : 'duckduckgo'
    const fp = path.join(__dirname, 'start-page.html')
    try {
      this._homePageUrl = `${pathToFileURL(fp).href}?engine=${encodeURIComponent(eng)}`
    } catch (_) {
      this._homePageUrl = eng === 'google' ? 'https://www.google.com/' : 'https://duckduckgo.com/'
    }
    return this._homePageUrl
  }

  getAiChatUrl() {
    if (this._aiChatUrl !== undefined) return this._aiChatUrl
    const fp = path.join(__dirname, 'ai-chat.html')
    try {
      this._aiChatUrl = pathToFileURL(fp).href
    } catch (_) {
      this._aiChatUrl = null
    }
    return this._aiChatUrl
  }

  serialize() {
    const tabs = this.order.map((id) => {
      const t = this.tabs.get(id)
      if (!t) return null
      return {
        id,
        title: t.title,
        url: t.url,
        groupId: t.groupId,
        loading: t.loading,
        active: id === this.activeId,
      }
    }).filter(Boolean)
    const groups = [...this.groups.values()]
    const active = this.activeId ? this.tabs.get(this.activeId) : null
    return {
      tabs,
      groups,
      activeTabId: this.activeId,
      canBack: active ? active.view.webContents.canGoBack() : false,
      canForward: active ? active.view.webContents.canGoForward() : false,
    }
  }

  broadcast() {
    if (this._broadcastTimer) return
    this._broadcastTimer = setTimeout(() => {
      this._broadcastTimer = null
      this.emit(this.serialize())
    }, 16)
  }

  broadcastNow() {
    if (this._broadcastTimer) {
      clearTimeout(this._broadcastTimer)
      this._broadcastTimer = null
    }
    this.emit(this.serialize())
  }

  layout() {
    if (this.browserHidden) return
    const b = this.getContentBounds()
    const active = this.activeId ? this.tabs.get(this.activeId) : null
    for (const [id, t] of this.tabs) {
      if (id === this.activeId) {
        t.view.setBounds({ x: b.left, y: b.top, width: b.width, height: b.height })
        this.win.setBrowserView(t.view)
        this._inactiveBoundsSet.delete(id)
      } else if (!this._inactiveBoundsSet.has(id)) {
        t.view.setBounds({ x: 0, y: 0, width: 0, height: 0 })
        this._inactiveBoundsSet.add(id)
      }
    }
    if (!active) {
      this.win.setBrowserView(null)
    }
  }

  setBrowserHidden(hidden) {
    this.browserHidden = hidden
    if (hidden) {
      this.win.setBrowserView(null)
      for (const t of this.tabs.values()) {
        t.view.setBounds({ x: 0, y: 0, width: 0, height: 0 })
      }
      this._inactiveBoundsSet = new Set(this.tabs.keys())
    } else {
      this._inactiveBoundsSet.clear()
      this.layout()
    }
  }

  attachViewListeners(id, view) {
    const wc = view.webContents
    wc.on('did-start-navigation', () => {
      const t = this.tabs.get(id)
      if (t) {
        t.loading = true
        this.broadcast()
      }
    })
    wc.on('did-stop-loading', () => {
      const t = this.tabs.get(id)
      if (t) {
        t.loading = false
        this.broadcast()
      }
      try {
        const u = wc.getURL()
        const title = wc.getTitle()
        if (typeof this.onVisit === 'function' && /^https?:\/\//i.test(u)) {
          this.onVisit({ url: u, title: title || '' })
        }
      } catch (_) {}
    })
    wc.on('did-navigate', (_e, url) => {
      const t = this.tabs.get(id)
      if (t) {
        t.url = url
        this.broadcast()
      }
    })
    wc.on('did-navigate-in-page', (_e, url) => {
      const t = this.tabs.get(id)
      if (t) {
        t.url = url
        this.broadcast()
      }
    })
    wc.on('did-finish-load', () => {
      if (typeof this.onPageLoaded === 'function') {
        this.onPageLoaded(id, wc.getURL())
      }
    })
    wc.on('page-title-updated', (_e, title) => {
      const t = this.tabs.get(id)
      if (t) {
        t.title = title || t.title
        this.broadcast()
      }
    })
  }

  createTab(url) {
    const id = `t${this.nextTab++}`
    const tabPreloadPath = path.join(__dirname, 'preload-tab.cjs')
    const view = new BrowserView({
      webPreferences: {
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        preload: tabPreloadPath,
      },
    })
    const primary = this.getPrefs().agentSearchPrimary || 'duckduckgo'
    const home = this.getHomePageUrl()
    const rawUrl = (url ?? '').trim()
    let initial
    if (rawUrl === 'matrixon://ai') {
      initial = this.getAiChatUrl() || home
    } else {
      initial = rawUrl === '' ? home : normalizeOmnibox(rawUrl, primary, home)
    }
    this.tabs.set(id, {
      view,
      title: 'Loading…',
      url: initial,
      groupId: null,
      loading: true,
    })
    this.order.push(id)
    this.attachViewListeners(id, view)
    this.switchTab(id)
    view.webContents.loadURL(initial)
    this.broadcastNow()
    this.layout()
    return id
  }

  closeTab(id) {
    if (!this.tabs.has(id)) return
    const oldOrder = [...this.order]
    const oldIndex = oldOrder.indexOf(id)
    const t = this.tabs.get(id)
    this.tabs.delete(id)
    this.order = this.order.filter((x) => x !== id)

    if (this.activeId === id) {
      const pick = this.order[oldIndex] ?? this.order[oldIndex - 1] ?? this.order[0] ?? null
      this.activeId = pick
      if (pick) {
        this.switchTab(pick)
      } else {
        this.win.setBrowserView(null)
        this.activeId = null
      }
    }

    try {
      this.win.removeBrowserView(t.view)
    } catch (_) {}
    try {
      if (t.view.webContents && !t.view.webContents.isDestroyed()) {
        t.view.webContents.destroy()
      }
    } catch (_) {}
    this._inactiveBoundsSet.delete(id)
    this.broadcastNow()
    this.layout()
  }

  switchTab(id) {
    if (!this.tabs.has(id)) return
    this.activeId = id
    this._inactiveBoundsSet.delete(id)
    this.broadcastNow()
    this.layout()
  }

  navigateActive(input) {
    const t = this.activeId ? this.tabs.get(this.activeId) : null
    if (!t) return
    const trimmed = (input || '').trim()
    if (trimmed === 'matrixon://ai') {
      const aiUrl = this.getAiChatUrl()
      if (aiUrl) { t.view.webContents.loadURL(aiUrl); return }
    }
    const primary = this.getPrefs().agentSearchPrimary || 'duckduckgo'
    const home = this.getHomePageUrl()
    const url = normalizeOmnibox(input, primary, home)
    t.view.webContents.loadURL(url)
  }

  goBack() {
    const t = this.activeId ? this.tabs.get(this.activeId) : null
    if (t?.view.webContents.canGoBack()) t.view.webContents.goBack()
  }

  goForward() {
    const t = this.activeId ? this.tabs.get(this.activeId) : null
    if (t?.view.webContents.canGoForward()) t.view.webContents.goForward()
  }

  reload() {
    const t = this.activeId ? this.tabs.get(this.activeId) : null
    if (t) t.view.webContents.reload()
  }

  getActiveWebContents() {
    const t = this.activeId ? this.tabs.get(this.activeId) : null
    return t?.view.webContents ?? null
  }

  createGroup(name) {
    const gid = `g${this.nextGroup++}`
    const color = this._palette[(this.groups.size) % this._palette.length]
    this.groups.set(gid, { id: gid, name: name || `Group ${this.groups.size + 1}`, color })
    this.broadcastNow()
    return gid
  }

  assignTabToGroup(tabId, groupId) {
    const t = this.tabs.get(tabId)
    if (!t) return
    t.groupId = groupId
    this.broadcastNow()
  }

  deleteGroup(groupId) {
    if (!this.groups.has(groupId)) return
    this.groups.delete(groupId)
    for (const t of this.tabs.values()) {
      if (t.groupId === groupId) t.groupId = null
    }
    this.broadcastNow()
  }
}

module.exports = { TabManager, normalizeOmnibox }
