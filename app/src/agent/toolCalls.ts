export type ToolInvocation = { tool: string; args?: Record<string, unknown> }

/** Извлекает JSON-массив вызовов инструментов из ответа модели. */
export function parseToolCallsFromAssistantText(text: string): ToolInvocation[] {
  const fence = text.match(/```json\s*([\s\S]*?)```/)
  const candidate = fence ? fence[1].trim() : ''
  if (candidate) {
    try {
      const parsed = JSON.parse(candidate) as unknown
      if (Array.isArray(parsed)) {
        return parsed
          .filter((x): x is ToolInvocation => Boolean(x && typeof x === 'object' && typeof (x as ToolInvocation).tool === 'string'))
          .map((x) => ({ tool: x.tool, args: typeof x.args === 'object' && x.args ? (x.args as Record<string, unknown>) : {} }))
      }
      if (parsed && typeof parsed === 'object' && 'tool' in parsed && typeof (parsed as ToolInvocation).tool === 'string') {
        const p = parsed as ToolInvocation
        return [{ tool: p.tool, args: p.args }]
      }
    } catch {
      /* fallthrough */
    }
  }
  const idx = text.lastIndexOf('[{')
  if (idx >= 0) {
    const tail = text.slice(idx)
    let depth = 0
    let end = -1
    for (let i = 0; i < tail.length; i++) {
      const c = tail[i]
      if (c === '[') depth++
      else if (c === ']') {
        depth--
        if (depth === 0) {
          end = i
          break
        }
      }
    }
    if (end > 0) {
      try {
        const parsed = JSON.parse(tail.slice(0, end + 1)) as unknown
        if (Array.isArray(parsed)) {
          return parsed
            .filter((x): x is ToolInvocation => Boolean(x && typeof x === 'object' && typeof (x as ToolInvocation).tool === 'string'))
            .map((x) => ({ tool: x.tool, args: typeof x.args === 'object' && x.args ? (x.args as Record<string, unknown>) : {} }))
        }
      } catch {
        /* ignore */
      }
    }
  }
  return []
}

/** Убирает финальный fenced JSON из текста для показа пользователю. */
export function stripToolFenceFromAssistantText(text: string): string {
  let s = text.replace(/\s*```json\s*[\s\S]*?```\s*$/m, '').trim()
  const idx = s.lastIndexOf('[{')
  if (idx > 0) {
    const maybe = s.slice(idx)
    if (/^\[\s*\{\s*"tool"/.test(maybe)) {
      try {
        JSON.parse(maybe.match(/^\[[\s\S]*\]/)?.[0] || '')
        const lineStart = s.lastIndexOf('\n', idx)
        if (lineStart >= 0) s = s.slice(0, lineStart).trim()
      } catch {
        /* keep */
      }
    }
  }
  return s
}
