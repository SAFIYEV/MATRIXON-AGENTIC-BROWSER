/**
 * Реестр инструментов агента (выполнение только в main).
 * @param {object} ctx
 * @param {import('./tabManager.cjs').TabManager | null} ctx.tabs
 * @param {() => object} ctx.getPrefs
 * @param {(entry: object) => void} [ctx.audit]
 */
function createAgentTools(ctx) {
  return {
    'tabs.snapshot': async () => {
      if (!ctx.tabs) throw new Error('TabManager недоступен')
      return ctx.tabs.serialize()
    },

    'tabs.activeMeta': async () => {
      if (!ctx.tabs) throw new Error('TabManager недоступен')
      const snap = ctx.tabs.serialize()
      const activeId = snap.activeTabId
      const tab = snap.tabs.find((t) => t.id === activeId)
      if (!tab) {
        return { activeTabId: null, title: null, url: null }
      }
      const wc = ctx.tabs.getActiveWebContents()
      const urlFromWc = wc && !wc.isDestroyed() ? wc.getURL() : tab.url
      return {
        activeTabId: tab.id,
        title: tab.title,
        url: urlFromWc || tab.url,
        loading: tab.loading,
      }
    },

    'tabs.agentCreate': async (args) => {
      const url = typeof args?.url === 'string' ? args.url.trim() : ''
      if (!ctx.tabs) throw new Error('TabManager недоступен')
      const { normalizeOmnibox } = require('./tabManager.cjs')
      const target = url ? normalizeOmnibox(url) : 'https://www.google.com'
      if (!/^https:\/\//i.test(target)) {
        throw new Error('Разрешены только URL по схеме https://')
      }
      const id = ctx.tabs.createTab(target)
      ctx.audit?.({ tool: 'tabs.agentCreate', url: target, tabId: id })
      return { tabId: id, url: target }
    },

    'tabs.agentNavigate': async (args) => {
      if (!ctx.tabs) throw new Error('TabManager недоступен')
      const { normalizeOmnibox } = require('./tabManager.cjs')
      const input = typeof args?.input === 'string' ? args.input.trim() : ''
      const tabId = typeof args?.tabId === 'string' ? args.tabId : null
      if (!input) throw new Error('Нужен input — URL или строка omnibox')
      const url = normalizeOmnibox(input)
      if (!/^https:\/\//i.test(url)) {
        throw new Error('Разрешены только URL по схеме https://')
      }
      if (tabId && ctx.tabs.tabs.has(tabId)) {
        ctx.tabs.switchTab(tabId)
      }
      ctx.tabs.navigateActive(input)
      ctx.audit?.({ tool: 'tabs.agentNavigate', input, resolvedUrl: url, tabId: tabId || ctx.tabs.activeId })
      return { ok: true, url }
    },

    'tabs.readPage': async () => {
      if (!ctx.tabs) throw new Error('TabManager недоступен')
      const wc = ctx.tabs.getActiveWebContents()
      if (!wc || wc.isDestroyed()) throw new Error('Нет активной вкладки')
      const url = wc.getURL()
      const title = wc.getTitle()
      let text = ''
      try {
        text = await wc.executeJavaScript(`
          (function() {
            try {
              var sel = document.querySelectorAll('article, [role="main"], main, .content, #content, .post, .entry-content');
              if (sel.length > 0) {
                var parts = [];
                sel.forEach(function(el) { parts.push(el.innerText || ''); });
                var joined = parts.join('\\n\\n').trim();
                if (joined.length > 200) return joined;
              }
              return (document.body ? document.body.innerText : '') || '';
            } catch(e) { return ''; }
          })()
        `)
      } catch (_) {
        text = ''
      }
      if (typeof text !== 'string') text = ''
      ctx.audit?.({ tool: 'tabs.readPage', url })
      return { url, title, text }
    },

    'tabs.agentSwitch': async (args) => {
      if (!ctx.tabs) throw new Error('TabManager недоступен')
      const tabId = typeof args?.tabId === 'string' ? args.tabId : ''
      if (!tabId || !ctx.tabs.tabs.has(tabId)) throw new Error('Неверный tabId')
      ctx.tabs.switchTab(tabId)
      ctx.audit?.({ tool: 'tabs.agentSwitch', tabId })
      return { ok: true, activeTabId: tabId }
    },
  }
}

/**
 * @param {string} tool
 * @param {unknown} args
 * @param {ReturnType<typeof createAgentTools>} registry
 */
async function invokeRegisteredTool(tool, args, registry) {
  const fn = registry[tool]
  if (typeof fn !== 'function') {
    throw new Error(`Неизвестный инструмент: ${tool}`)
  }
  return fn(args && typeof args === 'object' ? args : {})
}

module.exports = { createAgentTools, invokeRegisteredTool }
