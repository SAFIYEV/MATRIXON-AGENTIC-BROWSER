export type TabDto = {
  id: string
  title: string
  url: string
  groupId: string | null
  loading: boolean
  active: boolean
}

export type GroupDto = { id: string; name: string; color: string }

export type TabsSnapshot = {
  tabs: TabDto[]
  groups: GroupDto[]
  activeTabId: string | null
  canBack: boolean
  canForward: boolean
}

export type PrefsDto = {
  theme: 'light' | 'dark' | 'system'
  /** UI language: English default, Russian optional */
  locale?: 'en' | 'ru'
  agentOpen: boolean
  agentWidth: number
  autofillAuto: boolean
  agentSearchPrimary?: string
  /** When true, agent Send uses the model / agency pipeline; when false, Send shows a hint in the panel only (does not load search in the tab). */
  agentAiSearch?: boolean
  agentSearchFallback?: string
  braveSearchApiKey?: string
  googleSearchApiKey?: string
  googleSearchCx?: string
  researchMaxPages?: number
  researchMaxConcurrent?: number
  agentStrictUrlPolicy?: boolean
}

export type AiInferenceDto = {
  baseUrl: string
  model: string
}

export type AgentBootstrapDto = {
  installed: boolean
  running: boolean
  downloadPage: string
  /** `llama` = llama.cpp (`llama-server.exe`) + `.gguf` в папке LLM */
  engine: 'llama' | 'none'
  inference: AiInferenceDto | null
  /** Secondary model for sidebar agent (older/lighter model) */
  searchInference?: AiInferenceDto | null
  setupHint?: string
}

export type ResearchSourceDto = {
  rank: number
  url: string
  title: string
  snippet: string
}

export type ResearchChunkDto = {
  rank: number
  url: string
  title: string
  excerpt: string
}

export type ResearchRunResultDto = {
  query: string
  mode: 'quick' | 'deep'
  sources: ResearchSourceDto[]
  chunks: ResearchChunkDto[]
}

export type AgentInvokePayload = {
  tool: string
  args?: Record<string, unknown>
}

export type AgentInvokeResult =
  | { ok: true; data: unknown }
  | { ok: false; code?: string; message?: string }

export type HistoryEntryDto = {
  url: string
  title: string
  ts: number
}

export type LiquidApi = {
  tabsCreate: (url?: string) => Promise<string>
  tabsClose: (id: string) => Promise<void>
  tabsSwitch: (id: string) => Promise<void>
  tabsNavigate: (input: string) => Promise<void>
  navBack: () => Promise<void>
  navForward: () => Promise<void>
  navReload: () => Promise<void>
  groupsCreate: (name?: string) => Promise<string>
  groupsAssign: (tabId: string, groupId: string | null) => Promise<void>
  groupsDelete: (groupId: string) => Promise<void>
  setAgentPanel: (open: boolean) => Promise<void>
  setBrowserHidden: (hidden: boolean) => Promise<void>
  getPrefs: () => Promise<PrefsDto>
  setPrefs: (p: Partial<PrefsDto>) => Promise<PrefsDto>
  vaultStatus: () => Promise<{ exists: boolean }>
  vaultSetup: (master: string) => Promise<{ ok: boolean; error?: string }>
  vaultUnlock: (master: string) => Promise<{ ok: boolean; reason?: string }>
  vaultLock: () => Promise<{ ok: boolean }>
  vaultIsUnlocked: () => Promise<boolean>
  vaultList: () => Promise<{ id: number; origin: string; username: string; created_at: number }[]>
  vaultAdd: (origin: string, username: string, password: string) => Promise<{ ok: boolean }>
  vaultDelete: (id: number) => Promise<{ ok: boolean }>
  autofillActiveTab: () => Promise<{ ok: boolean; message?: string; result?: unknown }>
  exportDataZip: () => Promise<{ ok: boolean; path?: string; canceled?: boolean }>
  agentBootstrap: () => Promise<AgentBootstrapDto>
  agentInvoke: (payload: AgentInvokePayload) => Promise<AgentInvokeResult>
  saveTextFile: (opts: {
    content: string
    title?: string
  }) => Promise<{ ok: true; path: string } | { ok: false; canceled?: boolean }>
  mcpListServers: () => Promise<{ servers: unknown[]; note?: string }>
  mcpInvoke: (payload?: unknown) => Promise<{ ok: boolean; error?: string }>
  wakeLocalAi: () => Promise<{ ok: boolean }>
  historyList: (limit?: number) => Promise<HistoryEntryDto[]>
  historyClear: () => Promise<{ ok: boolean }>
  historyExportFile: () => Promise<{ ok: boolean; path?: string; canceled?: boolean }>
  historyImportFile: () => Promise<{ ok: boolean; path?: string; canceled?: boolean }>
  onTabsUpdate: (cb: (s: TabsSnapshot) => void) => () => void
  /** Fired when the agent sidebar is opened or closed from anywhere (e.g. main process). */
  onAgentPanel?: (cb: (open: boolean) => void) => () => void
  /** Fired when the home page sends text to pre-fill the agent message box. */
  onAgentDraft?: (cb: (text: string) => void) => () => void
}

declare global {
  interface Window {
    liquid?: LiquidApi
  }
}

export {}
