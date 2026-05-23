import { AGENT_TOOLS } from './agentToolDefs'
import {
  streamChatCompletions,
  type ChatMessage,
  type ToolCallResult,
} from './chatCompletions'
import type { AgentInvokePayload, AgentInvokeResult } from './liquid'

const MAX_ITERATIONS = 4
const MAX_TOOL_TEXT = 50_000

export type AgentEvent =
  | { type: 'status'; status: string }
  | { type: 'content'; text: string }
  | { type: 'sources'; urls: string[] }
  | { type: 'done' }
  | { type: 'error'; message: string }

export type AgentLoopOptions = {
  baseUrl: string
  model: string
  temperature: number
  systemPrompt: string
  messages: ChatMessage[]
  signal?: AbortSignal
  agentInvoke: (payload: AgentInvokePayload) => Promise<AgentInvokeResult>
}

const TOOL_TO_BACKEND: Record<string, string> = {
  web_search: 'research.run',
  read_page: 'tabs.readPage',
  open_url: 'tabs.agentNavigate',
  fetch_url: 'page.read',
}

const TOOL_STATUS: Record<string, [string, string]> = {
  web_search: ['Ищу в интернете…', 'Searching the web…'],
  read_page: ['Читаю страницу…', 'Reading the page…'],
  open_url: ['Открываю сайт…', 'Opening URL…'],
  fetch_url: ['Загружаю страницу…', 'Fetching page…'],
}

export async function* runAgentLoop(opts: AgentLoopOptions): AsyncGenerator<AgentEvent> {
  const { baseUrl, model, temperature, systemPrompt, signal, agentInvoke } = opts
  let messages: ChatMessage[] = [...opts.messages]
  const collectedUrls: string[] = []

  for (let iteration = 0; iteration < MAX_ITERATIONS; iteration++) {
    let assistantContent = ''
    let pendingToolCalls: ToolCallResult[] | null = null

    const gen = streamChatCompletions(
      baseUrl,
      { model, messages, temperature, systemPrompt, tools: AGENT_TOOLS },
      signal,
    )

    for await (const chunk of gen) {
      if (chunk.type === 'content') {
        assistantContent += chunk.text
        yield { type: 'content', text: chunk.text }
      } else if (chunk.type === 'tool_calls') {
        pendingToolCalls = chunk.calls
      }
    }

    if (!pendingToolCalls || pendingToolCalls.length === 0) {
      if (collectedUrls.length > 0) yield { type: 'sources', urls: collectedUrls }
      yield { type: 'done' }
      return
    }

    const assistantMsg: ChatMessage = {
      role: 'assistant',
      content: assistantContent || '',
      tool_calls: pendingToolCalls,
    }
    messages = [...messages, assistantMsg]

    for (const tc of pendingToolCalls) {
      const fnName = tc.function.name
      const statusPair = TOOL_STATUS[fnName]
      if (statusPair) {
        yield { type: 'status', status: statusPair[0] }
      }

      let result: string
      try {
        result = await executeToolCall(fnName, tc.function.arguments, agentInvoke, collectedUrls)
      } catch (e) {
        result = `Error: ${e instanceof Error ? e.message : String(e)}`
      }

      const toolMsg: ChatMessage = {
        role: 'tool',
        content: result.slice(0, MAX_TOOL_TEXT),
        tool_call_id: tc.id,
        name: fnName,
      }
      messages = [...messages, toolMsg]
    }

    yield { type: 'status', status: 'Думаю…' }
  }

  yield { type: 'error', message: 'Слишком много итераций, остановлено.' }
  yield { type: 'done' }
}

async function executeToolCall(
  fnName: string,
  rawArgs: string,
  agentInvoke: (p: AgentInvokePayload) => Promise<AgentInvokeResult>,
  collectedUrls: string[],
): Promise<string> {
  let args: Record<string, unknown> = {}
  try {
    args = JSON.parse(rawArgs || '{}')
  } catch {
    args = {}
  }

  const backendTool = TOOL_TO_BACKEND[fnName]
  if (!backendTool) return `Unknown tool: ${fnName}`

  if (fnName === 'web_search') {
    const query = typeof args.query === 'string' ? args.query : ''
    const inv = await agentInvoke({ tool: 'research.run', args: { query, mode: 'quick' } })
    if (!inv.ok) return `Search failed: ${(inv as any).message || 'unknown error'}`
    const data = inv.data as {
      chunks?: { url: string; title: string; excerpt: string; rank: number }[]
      sources?: { url: string; title: string; rank: number }[]
    }
    if (data.sources) {
      for (const s of data.sources) {
        if (s.url && !collectedUrls.includes(s.url)) collectedUrls.push(s.url)
      }
    }
    if (data.chunks?.length) {
      return data.chunks
        .map((c) => `[${c.rank}] ${c.title}\nURL: ${c.url}\n${c.excerpt}`)
        .join('\n\n')
    }
    if (data.sources?.length) {
      return data.sources.map((s) => `[${s.rank}] ${s.title} — ${s.url}`).join('\n')
    }
    return 'No results found.'
  }

  if (fnName === 'read_page') {
    const inv = await agentInvoke({ tool: 'tabs.readPage', args: {} })
    if (!inv.ok) return `Could not read page: ${(inv as any).message || 'unknown error'}`
    const data = inv.data as { url?: string; title?: string; text?: string }
    if (!data.text?.trim()) return 'Page appears to be empty or could not be read.'
    return `Title: ${data.title || '(none)'}\nURL: ${data.url || ''}\n\n${data.text}`
  }

  if (fnName === 'open_url') {
    const url = typeof args.url === 'string' ? args.url : ''
    const inv = await agentInvoke({ tool: 'tabs.agentNavigate', args: { input: url } })
    if (!inv.ok) return `Could not open URL: ${(inv as any).message || 'unknown error'}`
    return `Opened: ${url}`
  }

  if (fnName === 'fetch_url') {
    const url = typeof args.url === 'string' ? args.url : ''
    const inv = await agentInvoke({ tool: 'page.read', args: { url } })
    if (!inv.ok) return `Could not fetch URL: ${(inv as any).message || 'unknown error'}`
    const data = inv.data as { url?: string; title?: string; text?: string }
    return `Title: ${data.title || '(none)'}\nURL: ${data.url || url}\n\n${data.text || ''}`
  }

  return `Tool ${fnName} is not implemented.`
}
