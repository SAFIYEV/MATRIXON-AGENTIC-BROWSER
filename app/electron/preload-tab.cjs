/**
 * Minimal preload for BrowserView tabs. Exposes narrow bridges:
 * - `matrixonHome` for the built-in start page (file://…/start-page.html)
 * - `matrixonAi` for the AI chat page (file://…/ai-chat.html)
 */
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('matrixonHome', {
  focusAgentWithPrompt: (text) => ipcRenderer.invoke('liquid:focusAgentWithPrompt', String(text ?? '')),
  aiSearch: (query) => ipcRenderer.invoke('liquid:aiSearch', String(query ?? '')),
  openAiChat: () => ipcRenderer.invoke('liquid:openAiChat'),
  getPrefs: () => ipcRenderer.invoke('liquid:getPrefs'),
})

contextBridge.exposeInMainWorld('matrixonAi', {
  getBootstrap: () => ipcRenderer.invoke('liquid:agentBootstrap'),
  wakeAi: () => ipcRenderer.invoke('liquid:wakeLocalAi'),
  getPrefs: () => ipcRenderer.invoke('liquid:getPrefs'),
  agentInvoke: (payload) => ipcRenderer.invoke('liquid:agentInvoke', payload),
  /** Start a streaming chat. Returns a session id; chunks arrive via onStreamChunk. */
  startStream: (opts) => ipcRenderer.invoke('liquid:aiChatStream', opts),
  /** Abort a running stream. */
  abortStream: (sessionId) => ipcRenderer.invoke('liquid:aiChatAbort', sessionId),
  /** Listen for streamed chunks from the main process. */
  onStreamChunk: (cb) => {
    const handler = (_event, data) => cb(data)
    ipcRenderer.on('liquid:aiChatChunk', handler)
    return () => ipcRenderer.removeListener('liquid:aiChatChunk', handler)
  },
})
