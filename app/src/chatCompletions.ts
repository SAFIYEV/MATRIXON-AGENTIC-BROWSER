import type { ToolDef } from './agentToolDefs'

export type ChatRole = 'user' | 'assistant' | 'system' | 'tool'

export type ChatMessage = {
  role: ChatRole
  content: string
  tool_calls?: ToolCallResult[]
  tool_call_id?: string
  name?: string
}

export type ToolCallResult = {
  id: string
  type: 'function'
  function: { name: string; arguments: string }
}

export type StreamChunk =
  | { type: 'content'; text: string }
  | { type: 'tool_calls'; calls: ToolCallResult[] }

/** Single non-streaming completion (agent loop fallback). */
export async function completeChatCompletions(
  baseUrl: string,
  payload: {
    model: string
    messages: ChatMessage[]
    temperature: number
    systemPrompt: string
    tools?: ToolDef[]
  },
  signal?: AbortSignal,
): Promise<{ content: string; tool_calls?: ToolCallResult[] }> {
  const root = baseUrl.replace(/\/$/, '')
  const url = `${root}/chat/completions`
  const messages: Record<string, unknown>[] = [
    { role: 'system', content: payload.systemPrompt },
    ...payload.messages.map(msgToApi),
  ]
  const body: Record<string, unknown> = {
    model: payload.model,
    messages,
    stream: false,
    temperature: payload.temperature,
  }
  if (payload.tools?.length) {
    body.tools = payload.tools
    body.tool_choice = 'auto'
  }
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`HTTP ${res.status}: ${text || res.statusText}`)
  }
  const json = (await res.json()) as {
    choices?: {
      message?: {
        content?: string | null
        tool_calls?: ToolCallResult[]
      }
    }[]
  }
  const msg = json.choices?.[0]?.message
  return {
    content: typeof msg?.content === 'string' ? msg.content : '',
    tool_calls: msg?.tool_calls?.length ? msg.tool_calls : undefined,
  }
}

/** Streaming /v1/chat/completions with tool_calls support. */
export async function* streamChatCompletions(
  baseUrl: string,
  payload: {
    model: string
    messages: ChatMessage[]
    temperature: number
    systemPrompt: string
    tools?: ToolDef[]
  },
  signal?: AbortSignal,
): AsyncGenerator<StreamChunk, void, unknown> {
  const root = baseUrl.replace(/\/$/, '')
  const url = `${root}/chat/completions`
  const messages: Record<string, unknown>[] = [
    { role: 'system', content: payload.systemPrompt },
    ...payload.messages.map(msgToApi),
  ]
  const reqBody: Record<string, unknown> = {
    model: payload.model,
    messages,
    stream: true,
    temperature: payload.temperature,
  }
  if (payload.tools?.length) {
    reqBody.tools = payload.tools
    reqBody.tool_choice = 'auto'
  }
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(reqBody),
    signal,
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`HTTP ${res.status}: ${text || res.statusText}`)
  }
  const reader = res.body?.getReader()
  if (!reader) throw new Error('Empty response stream')

  const decoder = new TextDecoder()
  let buffer = ''
  const toolAccum = new Map<number, { id: string; name: string; args: string }>()

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let idx
    while ((idx = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, idx)
      buffer = buffer.slice(idx + 1)
      const trimmed = line.trim()
      if (!trimmed.startsWith('data:')) continue
      const data = trimmed.slice('data:'.length).trim()
      if (data === '[DONE]') {
        if (toolAccum.size > 0) {
          yield { type: 'tool_calls', calls: buildToolCalls(toolAccum) }
          toolAccum.clear()
        }
        return
      }
      try {
        const json = JSON.parse(data) as {
          choices?: {
            delta?: {
              content?: string | null
              tool_calls?: {
                index?: number
                id?: string
                function?: { name?: string; arguments?: string }
              }[]
            }
          }[]
        }
        const delta = json.choices?.[0]?.delta
        if (!delta) continue
        if (delta.content) {
          yield { type: 'content', text: delta.content }
        }
        if (delta.tool_calls) {
          for (const tc of delta.tool_calls) {
            const idx = tc.index ?? 0
            let entry = toolAccum.get(idx)
            if (!entry) {
              entry = { id: tc.id ?? `call_${idx}`, name: '', args: '' }
              toolAccum.set(idx, entry)
            }
            if (tc.id) entry.id = tc.id
            if (tc.function?.name) entry.name += tc.function.name
            if (tc.function?.arguments) entry.args += tc.function.arguments
          }
        }
      } catch {
        // incomplete JSON between chunks
      }
    }
  }
  if (toolAccum.size > 0) {
    yield { type: 'tool_calls', calls: buildToolCalls(toolAccum) }
  }
}

function buildToolCalls(
  accum: Map<number, { id: string; name: string; args: string }>,
): ToolCallResult[] {
  return [...accum.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, v]) => ({
      id: v.id,
      type: 'function' as const,
      function: { name: v.name, arguments: v.args },
    }))
}

function msgToApi(m: ChatMessage): Record<string, unknown> {
  const out: Record<string, unknown> = { role: m.role, content: m.content }
  if (m.tool_calls?.length) out.tool_calls = m.tool_calls
  if (m.tool_call_id) out.tool_call_id = m.tool_call_id
  if (m.name) out.name = m.name
  return out
}
