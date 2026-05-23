import { completeChatCompletions, type ChatMessage } from '../chatCompletions'
import { AGENT_TOOLS_EXTRA } from './agentSystemPrompt'
import { parseToolCallsFromAssistantText, stripToolFenceFromAssistantText } from './toolCalls'

export type AgentInvokeFn = (tool: string, args: Record<string, unknown>) => Promise<unknown>

export type AgentLoopCallbacks = {
  onAssistantChunk?: (fullSoFar: string) => void
  onToolStart?: (tool: string) => void
  onToolDone?: (tool: string, ok: boolean) => void
  onTurn?: (turn: number, phase: 'model' | 'tools') => void
}

/**
 * Цикл: модель → опционально JSON с tool calls → исполнение → снова модель.
 * Останавливается при отсутствии вызовов инструментов, abort или ошибке.
 */
export async function runAgentLoop(
  baseUrl: string,
  model: string,
  temperature: number,
  baseSystemPrompt: string,
  conversationForModel: ChatMessage[],
  invoke: AgentInvokeFn,
  signal: AbortSignal,
  callbacks?: AgentLoopCallbacks,
): Promise<{ finalAssistantText: string; messagesForHistory: ChatMessage[] }> {
  const systemPrompt = `${baseSystemPrompt.trim()}\n\n${AGENT_TOOLS_EXTRA}`
  const working: ChatMessage[] = [...conversationForModel]
  let turn = 0
  let lastAssistantVisible = ''

  while (!signal.aborted) {
    turn += 1
    callbacks?.onTurn?.(turn, 'model')

    const raw = await completeChatCompletions(
      baseUrl,
      {
        model,
        messages: working,
        temperature,
        systemPrompt,
      },
      signal,
    )

    if (signal.aborted) break

    const calls = parseToolCallsFromAssistantText(raw.content)
    let visible = stripToolFenceFromAssistantText(raw.content).trim()
    if (!visible) visible = raw.content.trim()

    if (calls.length === 0) {
      lastAssistantVisible = visible
      working.push({ role: 'assistant', content: visible })
      callbacks?.onAssistantChunk?.(visible)
      break
    }

    lastAssistantVisible = visible
      ? `${visible}\n\n_(выполняю инструменты…)_`
      : '_(выполняю инструменты…)_'
    callbacks?.onAssistantChunk?.(lastAssistantVisible)

    working.push({
      role: 'assistant',
      content: visible || 'Запрашиваю данные через инструменты.',
    })

    const toolLines: string[] = []
    for (const call of calls) {
      if (signal.aborted) break
      callbacks?.onToolStart?.(call.tool)
      try {
        const data = await invoke(call.tool, call.args ?? {})
        toolLines.push(`Инструмент ${call.tool}:\n${JSON.stringify(data, null, 2).slice(0, 120_000)}`)
        callbacks?.onToolDone?.(call.tool, true)
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e)
        toolLines.push(`Инструмент ${call.tool} завершился с ошибкой: ${msg}`)
        callbacks?.onToolDone?.(call.tool, false)
      }
    }

    if (toolLines.length === 0) break

    working.push({
      role: 'user',
      content: `Результаты инструментов:\n\n${toolLines.join('\n\n---\n\n')}`,
    })
  }

  const finalAssistantText =
    working.length > 0 && working[working.length - 1].role === 'assistant'
      ? working[working.length - 1].content
      : lastAssistantVisible

  return {
    finalAssistantText,
    messagesForHistory: working.slice(conversationForModel.length),
  }
}
