import type { ChatMessage } from './chatCompletions'

const CHATS_KEY = 'lb_agent_chats_v2'
const ACTIVE_KEY = 'lb_agent_active_chat_v2'
const LEGACY_KEY = 'lb_agent_chat_messages_v1'
const MAX_JSON_CHARS = 4_000_000

export interface ChatSession {
  id: string
  title: string
  createdAt: string
  messages: ChatMessage[]
}

function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function titleFromMessages(messages: ChatMessage[]): string {
  const first = messages.find((m) => m.role === 'user')
  if (!first) return 'New chat'
  const raw = first.content.trim()
  return raw.length > 48 ? `${raw.slice(0, 45)}…` : raw
}

function loadAllRaw(): ChatSession[] {
  if (typeof localStorage === 'undefined') return []
  try {
    const raw = localStorage.getItem(CHATS_KEY)
    if (!raw) return []
    const arr = JSON.parse(raw) as unknown
    if (!Array.isArray(arr)) return []
    const out: ChatSession[] = []
    for (const x of arr) {
      if (!x || typeof x !== 'object') continue
      const s = x as Record<string, unknown>
      if (typeof s.id !== 'string' || !Array.isArray(s.messages)) continue
      out.push({
        id: s.id,
        title: typeof s.title === 'string' ? s.title : 'Chat',
        createdAt: typeof s.createdAt === 'string' ? s.createdAt : new Date().toISOString(),
        messages: (s.messages as unknown[]).filter(
          (m): m is ChatMessage =>
            !!m &&
            typeof m === 'object' &&
            ((m as ChatMessage).role === 'user' || (m as ChatMessage).role === 'assistant') &&
            typeof (m as ChatMessage).content === 'string',
        ),
      })
    }
    return out
  } catch {
    return []
  }
}

function migrateLegacy(): ChatSession[] {
  if (typeof localStorage === 'undefined') return []
  try {
    const raw = localStorage.getItem(LEGACY_KEY)
    if (!raw) return []
    const j = JSON.parse(raw) as unknown
    if (!Array.isArray(j) || j.length === 0) return []
    const messages: ChatMessage[] = []
    for (const x of j) {
      if (!x || typeof x !== 'object') continue
      const role = (x as { role: unknown }).role
      const content = (x as { content: unknown }).content
      if ((role === 'user' || role === 'assistant') && typeof content === 'string')
        messages.push({ role, content })
    }
    if (messages.length === 0) return []
    localStorage.removeItem(LEGACY_KEY)
    return [
      {
        id: generateId(),
        title: titleFromMessages(messages),
        createdAt: new Date().toISOString(),
        messages,
      },
    ]
  } catch {
    return []
  }
}

function saveAllRaw(chats: ChatSession[]): void {
  if (typeof localStorage === 'undefined') return
  try {
    const ser = JSON.stringify(chats)
    if (ser.length > MAX_JSON_CHARS) return
    localStorage.setItem(CHATS_KEY, ser)
  } catch {
    /* quota */
  }
}

export function loadAllChats(): ChatSession[] {
  let chats = loadAllRaw()
  if (chats.length === 0) {
    const legacy = migrateLegacy()
    if (legacy.length > 0) {
      chats = legacy
      saveAllRaw(chats)
    }
  }
  return chats
}

export function loadActiveChatId(): string | null {
  if (typeof localStorage === 'undefined') return null
  return localStorage.getItem(ACTIVE_KEY) || null
}

export function saveActiveChatId(id: string): void {
  if (typeof localStorage === 'undefined') return
  localStorage.setItem(ACTIVE_KEY, id)
}

export function loadAgentChatMessages(): ChatMessage[] {
  const chats = loadAllChats()
  const activeId = loadActiveChatId()
  const active = chats.find((c) => c.id === activeId) ?? chats[0]
  return active?.messages ?? []
}

export function saveAgentChatMessages(_messages: ChatMessage[]): void {
  // kept for debounce usage in AgentPanel — saves to active chat
}

export function saveChats(chats: ChatSession[]): void {
  saveAllRaw(chats)
}

export function createNewChat(): ChatSession {
  return {
    id: generateId(),
    title: 'New chat',
    createdAt: new Date().toISOString(),
    messages: [],
  }
}

export function updateChatTitle(chat: ChatSession): ChatSession {
  const title = titleFromMessages(chat.messages)
  if (title !== chat.title) return { ...chat, title }
  return chat
}

export function buildAgentChatExport(messages: ChatMessage[]): string {
  return JSON.stringify(
    { version: 1, exportedAt: new Date().toISOString(), messages },
    null,
    2,
  )
}

export function buildAllChatsExport(chats: ChatSession[]): string {
  return JSON.stringify(
    { version: 2, exportedAt: new Date().toISOString(), chats },
    null,
    2,
  )
}

export function parseAgentChatImport(raw: string): ChatMessage[] | null {
  try {
    const j = JSON.parse(raw) as unknown
    if (!j || typeof j !== 'object') return null
    const root = j as { messages?: unknown }
    const arr = Array.isArray(root.messages) ? root.messages : Array.isArray(j) ? (j as unknown[]) : null
    if (!arr) return null
    const out: ChatMessage[] = []
    for (const x of arr) {
      if (!x || typeof x !== 'object') continue
      const role = (x as { role: unknown }).role
      const content = (x as { content: unknown }).content
      if ((role === 'user' || role === 'assistant') && typeof content === 'string') out.push({ role, content })
    }
    return out.length > 0 ? out : []
  } catch {
    return null
  }
}
