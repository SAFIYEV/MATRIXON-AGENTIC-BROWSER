const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('liquid', {
  tabsCreate: (url) => ipcRenderer.invoke('liquid:tabsCreate', url),
  tabsClose: (id) => ipcRenderer.invoke('liquid:tabsClose', id),
  tabsSwitch: (id) => ipcRenderer.invoke('liquid:tabsSwitch', id),
  tabsNavigate: (input) => ipcRenderer.invoke('liquid:tabsNavigate', input),
  navBack: () => ipcRenderer.invoke('liquid:navBack'),
  navForward: () => ipcRenderer.invoke('liquid:navForward'),
  navReload: () => ipcRenderer.invoke('liquid:navReload'),
  groupsCreate: (name) => ipcRenderer.invoke('liquid:groupsCreate', name),
  groupsAssign: (tabId, groupId) => ipcRenderer.invoke('liquid:groupsAssign', tabId, groupId),
  groupsDelete: (groupId) => ipcRenderer.invoke('liquid:groupsDelete', groupId),
  setAgentPanel: (open) => ipcRenderer.invoke('liquid:setAgentPanel', open),
  setBrowserHidden: (hidden) => ipcRenderer.invoke('liquid:setBrowserHidden', hidden),
  getPrefs: () => ipcRenderer.invoke('liquid:getPrefs'),
  setPrefs: (p) => ipcRenderer.invoke('liquid:setPrefs', p),
  vaultStatus: () => ipcRenderer.invoke('liquid:vaultStatus'),
  vaultSetup: (master) => ipcRenderer.invoke('liquid:vaultSetup', master),
  vaultUnlock: (master) => ipcRenderer.invoke('liquid:vaultUnlock', master),
  vaultLock: () => ipcRenderer.invoke('liquid:vaultLock'),
  vaultIsUnlocked: () => ipcRenderer.invoke('liquid:vaultIsUnlocked'),
  vaultList: () => ipcRenderer.invoke('liquid:vaultList'),
  vaultAdd: (origin, username, password) =>
    ipcRenderer.invoke('liquid:vaultAdd', origin, username, password),
  vaultDelete: (id) => ipcRenderer.invoke('liquid:vaultDelete', id),
  autofillActiveTab: () => ipcRenderer.invoke('liquid:autofillActiveTab'),
  exportDataZip: () => ipcRenderer.invoke('liquid:exportDataZip'),
  agentBootstrap: () => ipcRenderer.invoke('liquid:agentBootstrap'),
  agentInvoke: (payload) => ipcRenderer.invoke('liquid:agentInvoke', payload),
  saveTextFile: (opts) => ipcRenderer.invoke('liquid:saveTextFile', opts),
  mcpListServers: () => ipcRenderer.invoke('liquid:mcpListServers'),
  mcpInvoke: (payload) => ipcRenderer.invoke('liquid:mcpInvoke', payload),
  wakeLocalAi: () => ipcRenderer.invoke('liquid:wakeLocalAi'),
  historyList: (limit) => ipcRenderer.invoke('liquid:historyList', limit),
  historyClear: () => ipcRenderer.invoke('liquid:historyClear'),
  historyExportFile: () => ipcRenderer.invoke('liquid:historyExportFile'),
  historyImportFile: () => ipcRenderer.invoke('liquid:historyImportFile'),
  onTabsUpdate: (cb) => {
    const handler = (_e, state) => cb(state)
    ipcRenderer.on('liquid:tabsUpdate', handler)
    return () => ipcRenderer.removeListener('liquid:tabsUpdate', handler)
  },
  onAgentPanel: (cb) => {
    const handler = (_e, open) => cb(!!open)
    ipcRenderer.on('liquid:agentPanel', handler)
    return () => ipcRenderer.removeListener('liquid:agentPanel', handler)
  },
  onAgentDraft: (cb) => {
    const handler = (_e, draft) => cb(String(draft ?? ''))
    ipcRenderer.on('liquid:agentDraft', handler)
    return () => ipcRenderer.removeListener('liquid:agentDraft', handler)
  },
})
