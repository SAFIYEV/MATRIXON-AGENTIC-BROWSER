import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Download, History, Loader2, MessageSquarePlus, PanelRightClose, Send, Settings, Sparkles, Square, Trash2, Upload } from 'lucide-react'
import {
  buildAgentChatExport,
  buildAllChatsExport,
  createNewChat,
  loadActiveChatId,
  loadAllChats,
  parseAgentChatImport,
  saveActiveChatId,
  saveChats,
  updateChatTitle,
  type ChatSession,
} from '../agentChatStorage'
import { streamChatCompletions, type ChatMessage } from '../chatCompletions'
import { runAgentLoop } from '../agentLoop'
import { useI18n } from '../i18n/context'
import { msg, type AppLocale } from '../i18n/messages'
import { loadSettings, saveSettings, type AppSettings } from '../settingsStorage'
import type { AgentBootstrapDto } from '../liquid'
import AgentSetupPanel from './AgentSetupPanel'

function humanizeAgentError(rawMsg: string, locale: AppLocale): string {
  const clean = String(rawMsg)
    .replace(/https?:\/\/[^\s]+/g, '')
    .replace(/\b127\.0\.0\.1(?::\d+)?\b/g, '')
    .replace(/\blocalhost(?::\d+)?\b/gi, '')
    .trim()
  const m = clean.toLowerCase()
  if (m.includes('failed to fetch') || m.includes('networkerror') || m.includes('load failed'))
    return msg(locale, 'agent.errNetwork')
  if (m.includes('abort')) return msg(locale, 'agent.errAbort')
  if (m.includes('404')) return msg(locale, 'agent.err404')
  if (!clean || clean.length < 3) return msg(locale, 'agent.errShort')
  return clean
}

function initialAgentBoot(): AgentBootstrapDto | null {
  return null
}


const Chip = memo(function Chip({ children, pulse }: { children: React.ReactNode; pulse?: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] ${
        pulse
          ? 'border-lb-primary/45 bg-lb-primary/12 text-lb-primary shadow-[0_0_20px_rgba(74,94,112,0.15)] lb-chip-pulse dark:border-lb-primary/35 dark:bg-lb-primary/14 dark:shadow-[0_0_24px_rgba(255,255,255,0.06)]'
          : 'border-lb-outline-variant/45 bg-white/75 text-lb-on-surface shadow-sm dark:border-white/12 dark:bg-zinc-900/85 dark:text-lb-on-surface'
      }`}
    >
      <span
        className={`h-2 w-2 shrink-0 rounded-full ${pulse ? 'bg-lb-primary animate-pulse' : 'bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.5)]'}`}
        aria-hidden
      />
      {children}
    </span>
  )
})

const MessageBubble = memo(function MessageBubble({ message, isUser }: { message: ChatMessage; isUser: boolean }) {
  const { t } = useI18n()
  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`lb-animate-msg-in max-w-[min(95%,20rem)] rounded-2xl px-3 py-2 shadow-md ring-1 ring-black/[0.04] dark:ring-white/[0.06] ${
          isUser
            ? 'rounded-br-md bg-gradient-to-br from-lb-primary/22 to-lb-primary/10 text-lb-on-surface dark:from-lb-primary/25 dark:to-lb-primary/10'
            : 'rounded-bl-md border border-lb-outline-variant/35 bg-white/90 text-lb-on-surface dark:border-white/10 dark:bg-zinc-900/85'
        }`}
      >
        <div className="mb-1 text-[9px] font-semibold uppercase tracking-wider text-lb-on-surface-variant/90">
          {isUser ? t('agent.roleUser') : t('agent.roleAssistant')}
        </div>
        <div className="whitespace-pre-wrap text-[13px] leading-relaxed">{message.content}</div>
      </div>
    </div>
  )
})


export default function AgentPanel() {
  const { locale, t } = useI18n()
  const li = typeof window !== 'undefined' ? window.liquid : undefined
  const [boot, setBoot] = useState<AgentBootstrapDto | null>(initialAgentBoot)
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings())
  const [draft, setDraft] = useState<AppSettings>(() => loadSettings())
  const [showCfg, setShowCfg] = useState(false)
  const [allChats, setAllChats] = useState<ChatSession[]>(() => {
    const loaded = loadAllChats()
    return loaded.length > 0 ? loaded : [createNewChat()]
  })
  const [activeChatId, setActiveChatId] = useState<string>(() => {
    const saved = loadActiveChatId()
    const loaded = loadAllChats()
    const first = loaded.length > 0 ? loaded : [createNewChat()]
    if (saved && first.some((c) => c.id === saved)) return saved
    return first[0]?.id ?? ''
  })
  const activeChat = useMemo(() => allChats.find((c) => c.id === activeChatId) ?? allChats[0], [allChats, activeChatId])
  const messages = activeChat?.messages ?? []
  const setMessages = useCallback((updater: ChatMessage[] | ((prev: ChatMessage[]) => ChatMessage[])) => {
    setAllChats((prev) => prev.map((c) => {
      if (c.id !== activeChatId) return c
      const next = typeof updater === 'function' ? updater(c.messages) : updater
      return updateChatTitle({ ...c, messages: next })
    }))
  }, [activeChatId])
  const [input, setInput] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [bootstrapKey, setBootstrapKey] = useState(0)
  const [agencyMode, setAgencyMode] = useState(true)
  const [agentAiSearch, setAgentAiSearch] = useState(false)
  const abortRef = useRef<AbortController | null>(null)
  const [researchPhase, setResearchPhase] = useState<'idle' | 'serp' | 'llm'>('idle')
  const [sourceUrls, setSourceUrls] = useState<string[]>([])
  const importRef = useRef<HTMLInputElement>(null)
  const streamTextRef = useRef('')
  const streamFlushRef = useRef<number | null>(null)
  const flushStream = useCallback(() => {
    if (streamFlushRef.current) { cancelAnimationFrame(streamFlushRef.current); streamFlushRef.current = null }
    const text = streamTextRef.current
    if (!text) return
    streamTextRef.current = ''
    setAllChats((prev) => prev.map((c) => {
      if (c.id !== activeChatId) return c
      return updateChatTitle({ ...c, messages: c.messages.map((m, i) =>
        i === c.messages.length - 1 && m.role === 'assistant'
          ? { role: 'assistant', content: text } as ChatMessage
          : m
      ) })
    }))
  }, [activeChatId])
  const [historyOpen, setHistoryOpen] = useState(false)
  const [historyNotice, setHistoryNotice] = useState<string | null>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  const [localAiRequested, setLocalAiRequested] = useState(true)

  useEffect(() => {
    if (!li?.getPrefs) return
    void li.getPrefs().then((p) => setAgentAiSearch(!!p.agentAiSearch))
  }, [li])

  useEffect(() => {
    if (!li?.wakeLocalAi) return
    void li.wakeLocalAi()
  }, [li])

  useEffect(() => {
    const id = window.setTimeout(() => {
      saveChats(allChats)
      saveActiveChatId(activeChatId)
    }, 480)
    return () => window.clearTimeout(id)
  }, [allChats, activeChatId])

  const aiReady = boot?.running === true

  const requestWakeLocalAi = useCallback(async () => {
    setLocalAiRequested(true)
    await li?.wakeLocalAi?.()
  }, [li])

  useEffect(() => {
    if (!li?.onAgentDraft) return
    const off = li.onAgentDraft((text) => {
      setAgentAiSearch(true)
      setInput(text)
      void requestWakeLocalAi()
      queueMicrotask(() => {
        const el = inputRef.current
        if (!el) return
        el.focus()
        try { el.setSelectionRange(text.length, text.length) } catch { /* */ }
      })
    })
    return off
  }, [li, requestWakeLocalAi])

  useEffect(() => {
    if (!localAiRequested) return
    const bridge = window.liquid
    if (bridge == null || typeof bridge.agentBootstrap !== 'function') return
    const getBootstrap = bridge.agentBootstrap
    let cancelled = false
    async function poll() {
      while (!cancelled) {
        const s = await getBootstrap()
        if (cancelled) return
        setBoot(s)
        if (s.running) return
        if (s.engine === 'none') return
        await new Promise((r) => setTimeout(r, 2800))
      }
    }
    void poll()
    return () => {
      cancelled = true
    }
  }, [localAiRequested, bootstrapKey])

  const refreshBootstrap = useCallback(async () => {
    await requestWakeLocalAi()
    if (!li?.agentBootstrap) return
    setBoot(await li.agentBootstrap())
    setBootstrapKey((k) => k + 1)
  }, [li, requestWakeLocalAi])

  const canSend = useMemo(
    () => input.trim().length > 0 && !streaming && researchPhase === 'idle',
    [input, streaming, researchPhase],
  )

  const stop = useCallback(() => {
    abortRef.current?.abort()
    abortRef.current = null
    if (streamFlushRef.current) { cancelAnimationFrame(streamFlushRef.current); streamFlushRef.current = null }
    flushStream()
    setStreaming(false)
    setResearchPhase('idle')
  }, [flushStream])

  const send = useCallback(async () => {
    const text = input.trim()
    if (!text || streaming || researchPhase !== 'idle') return

    if (!agentAiSearch) {
      setError(null)
      setInput('')
      setMessages((prev) => [
        ...prev,
        { role: 'user', content: text },
        { role: 'assistant', content: t('agent.enableAiForAnswers') },
      ])
      return
    }

    await requestWakeLocalAi()
    if (!li?.agentBootstrap) return
    const s = await li.agentBootstrap()
    setBoot(s)
    if (!s.running) {
      setError(s.engine === 'none' ? msg(locale, 'agent.modelNone') : msg(locale, 'agent.modelLoading'))
      return
    }

    setError(null)
    setSourceUrls([])
    setInput('')
    const nextMessages: ChatMessage[] = [...messages, { role: 'user', content: text }]
    setMessages(nextMessages)

    const ac = new AbortController()
    abortRef.current = ac

    streamTextRef.current = ''
    setMessages((prev) => [...prev, { role: 'assistant', content: '' }])

    const baseUrl = s.searchInference?.baseUrl ?? s.inference?.baseUrl ?? settings.baseUrl
    const model = s.searchInference?.model ?? s.inference?.model ?? (settings.model.trim() || 'Llama-3.2-1B-Instruct-q4_k_m')

    const useAgentLoop = agencyMode && li?.agentInvoke

    setStreaming(true)
    setResearchPhase('llm')

    try {
      if (useAgentLoop) {
        const loop = runAgentLoop({
          baseUrl,
          model,
          temperature: settings.temperature,
          systemPrompt: settings.systemPrompt,
          messages: nextMessages,
          signal: ac.signal,
          agentInvoke: li.agentInvoke,
        })

        for await (const event of loop) {
          if (event.type === 'content') {
            streamTextRef.current += event.text
            if (!streamFlushRef.current) {
              streamFlushRef.current = requestAnimationFrame(flushStream)
            }
          } else if (event.type === 'status') {
            setResearchPhase('serp')
          } else if (event.type === 'sources') {
            setSourceUrls(event.urls)
          } else if (event.type === 'error') {
            setError(event.message)
          }
        }
      } else if (agencyMode && !li?.agentInvoke) {
        setError(msg(locale, 'agent.errInvoke'))
        setMessages((prev) => {
          const copy = [...prev]
          if (copy.at(-1)?.role === 'assistant') copy.pop()
          return copy
        })
        setInput(text)
      } else {
        const gen = streamChatCompletions(
          baseUrl,
          {
            model,
            messages: nextMessages,
            temperature: settings.temperature,
            systemPrompt: settings.systemPrompt,
          },
          ac.signal,
        )

        for await (const chunk of gen) {
          if (chunk.type === 'content') {
            streamTextRef.current += chunk.text
            if (!streamFlushRef.current) {
              streamFlushRef.current = requestAnimationFrame(flushStream)
            }
          }
        }
      }
    } catch (e) {
      if (streamFlushRef.current) { cancelAnimationFrame(streamFlushRef.current); streamFlushRef.current = null }
      const err = e instanceof Error ? e.message : String(e)
      setError(humanizeAgentError(err, locale))
      if (!streamTextRef.current) {
        setMessages((prev) => {
          const copy = [...prev]
          const last = copy.at(-1)
          if (last?.role === 'assistant' && last.content.length === 0) copy.pop()
          return copy
        })
      }
    } finally {
      flushStream()
      setStreaming(false)
      setResearchPhase('idle')
      abortRef.current = null
    }
  }, [
    input,
    messages,
    settings,
    streaming,
    researchPhase,
    li,
    requestWakeLocalAi,
    agencyMode,
    locale,
    agentAiSearch,
    t,
  ])

  const saveLastReport = useCallback(async () => {
    const last = [...messages].reverse().find((m) => m.role === 'assistant')
    if (!last?.content?.trim() || !li?.saveTextFile) return
    await li.saveTextFile({
      content: last.content,
      title: 'matrixon-agent-report',
    })
  }, [messages, li])

  const exportAgentChat = useCallback(() => {
    const json = buildAgentChatExport(messages)
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `agentpanel-chat-${new Date().toISOString().slice(0, 10)}.json`
    a.rel = 'noopener'
    a.click()
    URL.revokeObjectURL(url)
  }, [messages])

  const exportAllChats = useCallback(() => {
    const json = buildAllChatsExport(allChats)
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `agentpanel-all-chats-${new Date().toISOString().slice(0, 10)}.json`
    a.rel = 'noopener'
    a.click()
    URL.revokeObjectURL(url)
  }, [allChats])

  const onImportChatPick = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0]
      e.target.value = ''
      if (!file) return
      const reader = new FileReader()
      reader.onload = () => {
        const text = String(reader.result ?? '')
        const parsed = parseAgentChatImport(text)
        if (parsed === null) {
          setHistoryNotice(null)
          setError(t('agent.historyImportFail'))
          return
        }
        setMessages(parsed)
        setSourceUrls([])
        setError(null)
        setHistoryNotice(t('agent.historyImportedOk'))
        window.setTimeout(() => setHistoryNotice(null), 3200)
      }
      reader.readAsText(file, 'utf-8')
    },
    [t],
  )

  const clearAgentChat = useCallback(() => {
    setMessages([])
    setSourceUrls([])
    setHistoryNotice(null)
  }, [setMessages])

  const startNewChat = useCallback(() => {
    const nc = createNewChat()
    setAllChats((prev) => [nc, ...prev])
    setActiveChatId(nc.id)
    setSourceUrls([])
    setInput('')
    setError(null)
  }, [])

  const switchChat = useCallback((id: string) => {
    setActiveChatId(id)
    setSourceUrls([])
    setInput('')
    setError(null)
  }, [])

  const deleteChat = useCallback((id: string) => {
    setAllChats((prev) => {
      const next = prev.filter((c) => c.id !== id)
      if (next.length === 0) {
        const nc = createNewChat()
        setActiveChatId(nc.id)
        return [nc]
      }
      if (id === activeChatId) {
        setActiveChatId(next[0].id)
      }
      return next
    })
    setSourceUrls([])
  }, [activeChatId])


  const saveDraft = useCallback(() => {
    saveSettings(draft)
    setSettings({ ...draft })
    setShowCfg(false)
  }, [draft])

  return (
    <div className="lb-agent-panel-root lb-transition-surface flex h-full min-h-0 flex-row border-l border-lb-outline-variant/40 bg-gradient-to-b from-white/[0.98] via-[#f4f6f9] to-[#eef1f5] backdrop-blur-xl dark:border-white/[0.08] dark:from-[#0e0f14] dark:via-[#08090d] dark:to-[#030305]">
      {historyOpen && (
        <aside className="lb-animate-fade-up m-2 mr-0 flex w-[min(150px,36vw)] shrink-0 flex-col gap-2 overflow-hidden rounded-2xl border border-lb-outline-variant/40 bg-white/70 p-2.5 shadow-lg backdrop-blur-md dark:border-white/10 dark:bg-zinc-900/80 dark:shadow-[0_12px_40px_rgba(0,0,0,0.5)]">
          <div className="flex items-center justify-between">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-lb-on-surface-variant">
              {t('agent.historyOpen')}
            </div>
            <button
              type="button"
              onClick={startNewChat}
              title={t('agent.newChat')}
              className="lb-pressable flex h-6 w-6 items-center justify-center rounded-lg text-lb-primary hover:bg-lb-primary/10"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden />
            </button>
          </div>
          {historyNotice && (
            <p
              key={historyNotice}
              className="lb-animate-fade-up text-[9px] font-medium text-emerald-600 dark:text-emerald-400"
            >
              {historyNotice}
            </p>
          )}
          <div className="min-h-0 flex-1 overflow-y-auto">
            <ul className="space-y-1">
              {allChats.map((chat) => (
                <li key={chat.id} className="group flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => switchChat(chat.id)}
                    className={`lb-pressable min-w-0 flex-1 truncate rounded-lg px-2 py-1.5 text-left text-[10px] leading-snug transition-colors ${
                      chat.id === activeChatId
                        ? 'bg-lb-primary/14 font-semibold text-lb-primary dark:bg-lb-primary/18'
                        : 'text-lb-on-surface-variant hover:bg-black/[0.05] dark:hover:bg-white/[0.08]'
                    }`}
                  >
                    {chat.title || 'New chat'}
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteChat(chat.id)}
                    className="lb-pressable flex h-5 w-5 shrink-0 items-center justify-center rounded text-lb-on-surface-variant/50 opacity-0 transition-opacity hover:text-red-500 group-hover:opacity-100"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div className="space-y-1.5 border-t border-lb-outline-variant/30 pt-2 dark:border-white/[0.08]">
            <button
              type="button"
              onClick={exportAgentChat}
              className="lb-pressable lb-transition-surface flex w-full items-center justify-center gap-1.5 rounded-xl border border-lb-outline-variant/50 bg-white/80 py-1.5 text-[10px] font-medium text-lb-on-surface shadow-sm hover:border-lb-primary/30 dark:border-white/12 dark:bg-white/[0.06]"
            >
              <Download className="h-3 w-3 shrink-0" aria-hidden />
              {t('agent.historyExportCurrent')}
            </button>
            <button
              type="button"
              onClick={exportAllChats}
              className="lb-pressable lb-transition-surface flex w-full items-center justify-center gap-1.5 rounded-xl border border-lb-outline-variant/50 bg-white/80 py-1.5 text-[10px] font-medium text-lb-on-surface shadow-sm hover:border-lb-primary/30 dark:border-white/12 dark:bg-white/[0.06]"
            >
              <Download className="h-3 w-3 shrink-0" aria-hidden />
              {t('agent.historyExportAll')}
            </button>
            <button
              type="button"
              onClick={() => importRef.current?.click()}
              className="lb-pressable lb-transition-surface flex w-full items-center justify-center gap-1.5 rounded-xl border border-lb-outline-variant/50 bg-white/80 py-1.5 text-[10px] font-medium text-lb-on-surface shadow-sm hover:border-lb-primary/30 dark:border-white/12 dark:bg-white/[0.06]"
            >
              <Upload className="h-3 w-3 shrink-0" aria-hidden />
              {t('agent.historyImport')}
            </button>
            <input
              ref={importRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={onImportChatPick}
            />
            <button
              type="button"
              onClick={clearAgentChat}
              className="lb-pressable lb-transition-surface w-full rounded-xl border border-red-500/30 bg-red-500/[0.08] py-1.5 text-[10px] font-medium text-red-600 shadow-sm hover:bg-red-500/15 dark:text-red-400"
            >
              {t('agent.historyClear')}
            </button>
          </div>
        </aside>
      )}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <div className="border-b border-lb-outline-variant/35 bg-white/50 px-4 py-3 backdrop-blur-md dark:border-white/[0.07] dark:bg-zinc-950/35">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1 pr-2">
              <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-lb-on-surface-variant/80">
                {t('agent.brandEyebrow')}
              </p>
              <h2 className="mt-0.5 text-lg font-bold leading-tight tracking-tight text-lb-on-surface">
                {t('agent.brandTitle')}
              </h2>
              <p className="mt-0.5 text-[11px] leading-snug text-lb-on-surface-variant/75">{t('agent.tagline')}</p>
            </div>
            <div className="flex shrink-0 gap-1">
              <button
                type="button"
                aria-expanded={historyOpen}
                title={historyOpen ? t('agent.historyClose') : t('agent.historyOpen')}
                onClick={() => setHistoryOpen((v) => !v)}
                className={`lb-pressable lb-transition-surface flex h-9 w-9 items-center justify-center rounded-xl border transition-shadow ${
                  historyOpen
                    ? 'border-lb-primary/45 bg-lb-primary/14 text-lb-primary shadow-sm dark:border-lb-primary/40 dark:bg-lb-primary/18'
                    : 'border-lb-outline-variant/40 text-lb-on-surface-variant hover:border-lb-outline-variant/60 hover:bg-black/[0.05] hover:text-lb-on-surface dark:border-white/10 dark:hover:bg-white/[0.08]'
                }`}
              >
                <History className="h-[1.05rem] w-[1.05rem]" aria-hidden />
              </button>
              <button
                type="button"
                title={t('agent.closePanel')}
                onClick={() => void li?.setAgentPanel(false)}
                className="lb-pressable lb-transition-surface flex h-9 w-9 items-center justify-center rounded-xl border border-lb-outline-variant/40 text-lb-on-surface-variant transition-shadow hover:border-lb-outline-variant/60 hover:bg-black/[0.05] hover:text-lb-on-surface dark:border-white/10 dark:hover:bg-white/[0.08]"
              >
                <PanelRightClose className="h-[1.05rem] w-[1.05rem]" aria-hidden />
              </button>
            </div>
          </div>

          <div className="mt-3 flex flex-col gap-2.5 rounded-xl border border-lb-outline-variant/40 bg-black/[0.025] p-3 dark:border-white/[0.09] dark:bg-white/[0.04]">
            <label className="flex min-w-0 cursor-pointer items-center gap-2.5 rounded-lg px-1 py-0.5">
              <input
                type="checkbox"
                checked={agencyMode}
                onChange={(e) => setAgencyMode(e.target.checked)}
                className="h-3.5 w-3.5 shrink-0 rounded border-lb-outline-variant text-lb-primary accent-lb-primary"
              />
              <span className="text-[11px] font-medium leading-snug text-lb-on-surface/90">{t('agent.agencyMode')}</span>
            </label>
            <button
              type="button"
              onClick={() => {
                void requestWakeLocalAi()
                setDraft(loadSettings())
                setShowCfg((v) => !v)
              }}
              className={`lb-pressable lb-transition-surface flex w-full items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-shadow ${
                showCfg
                  ? 'border-lb-primary/45 bg-lb-primary/14 text-lb-primary shadow-sm dark:border-lb-primary/40 dark:bg-lb-primary/16'
                  : 'border-lb-outline-variant/45 bg-white/70 text-lb-on-surface hover:border-lb-primary/30 hover:bg-white dark:border-white/12 dark:bg-zinc-900/60 dark:text-lb-on-surface dark:hover:border-white/20 dark:hover:bg-zinc-900/90'
              }`}
            >
              <Settings className="h-4 w-4 shrink-0 opacity-90" aria-hidden />
              {showCfg ? t('agent.settingsCollapse') : t('agent.settingsOpen')}
            </button>
          </div>
        </div>

      <div
        className={`overflow-hidden border-b transition-[max-height,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          showCfg
            ? 'max-h-80 border-lb-outline-variant/35 opacity-100 dark:border-white/[0.08]'
            : 'pointer-events-none max-h-0 border-transparent opacity-0'
        }`}
      >
        <div className="max-h-80 space-y-4 overflow-y-auto border-b border-lb-outline-variant/25 bg-gradient-to-b from-lb-primary/[0.04] to-transparent px-4 py-3.5 text-xs dark:border-white/[0.06] dark:from-lb-primary/[0.06]">
          <label className="flex flex-col gap-1.5 text-[11px] font-medium text-lb-on-surface-variant">
            {t('agent.temperature')}
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={draft.temperature}
              onChange={(e) => setDraft((d: AppSettings) => ({ ...d, temperature: Number.parseFloat(e.target.value) }))}
              className="w-full accent-lb-primary"
            />
            <span className="font-mono text-[10px] text-lb-on-surface/80">{draft.temperature.toFixed(2)}</span>
          </label>
          <label
            className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-lb-outline-variant/35 bg-white/60 px-3 py-2.5 text-[11px] leading-snug text-lb-on-surface-variant dark:border-white/[0.08] dark:bg-white/[0.05]"
            title={agentAiSearch ? t('agent.aiSearchOnTitle') : t('agent.aiSearchOffTitle')}
          >
            <input
              type="checkbox"
              checked={agentAiSearch}
              onChange={(e) => {
                const next = e.target.checked
                setAgentAiSearch(next)
                void li?.setPrefs?.({ agentAiSearch: next })
              }}
              className="mt-0.5 rounded border-lb-outline-variant"
            />
            <span>{t('agent.useAiSearchLabel')}</span>
          </label>
          <button
            type="button"
            onClick={saveDraft}
            className="lb-pressable lb-transition-surface w-full rounded-xl bg-lb-inverse-surface py-2.5 text-sm font-medium text-lb-inverse-on-surface shadow-sm dark:shadow-[0_4px_20px_rgba(0,0,0,0.35)]"
          >
            {t('agent.save')}
          </button>
        </div>
      </div>

      {error && (
        <div
          key={error}
          className="lb-animate-fade-up mx-3 mt-2 rounded-xl border border-red-500/25 bg-red-500/[0.08] px-3 py-2 text-[11px] font-medium leading-snug text-red-700 dark:text-red-400"
        >
          {error}
        </div>
      )}

      <div className="lb-agent-chat-scroll min-h-0 flex-1 overflow-y-auto">
        {localAiRequested && !boot && (
          <div className="lb-animate-fade-up flex flex-col items-center justify-center gap-3 py-10">
            <Loader2 className="h-8 w-8 animate-spin text-lb-primary" aria-hidden />
            <p className="text-[12px] text-lb-on-surface-variant">{t('agent.connecting')}</p>
          </div>
        )}

        {localAiRequested && boot && !aiReady && (
          <AgentSetupPanel
            installed={boot.installed}
            setupHint={boot.setupHint}
            onCheckAgain={refreshBootstrap}
          />
        )}

        {aiReady && (
          <div className="space-y-3 px-4 pb-3 pt-3">
            <div className="flex items-center justify-between gap-2">
              <Chip pulse={researchPhase === 'serp' || streaming}>
                {researchPhase === 'serp'
                  ? t('agent.statusResearch')
                  : streaming
                    ? t('agent.statusThinking')
                    : t('agent.statusReady')}
              </Chip>
              <div className="flex items-center gap-2">
                {li?.saveTextFile && messages.some((m) => m.role === 'assistant' && m.content.trim()) && (
                  <button
                    type="button"
                    onClick={() => void saveLastReport()}
                    className="lb-pressable lb-transition-surface flex items-center gap-1 rounded-lg border border-transparent px-2 py-1 text-[11px] font-medium text-lb-primary hover:border-lb-primary/25 hover:bg-lb-primary/10"
                  >
                    <Download className="h-3 w-3 shrink-0" aria-hidden />
                    {t('agent.saveReport')}
                  </button>
                )}
                {(streaming || researchPhase !== 'idle') && (
                  <button
                    type="button"
                    onClick={stop}
                    className="lb-pressable lb-transition-surface flex items-center gap-1 rounded-lg border border-red-500/20 px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-500/10 dark:text-red-400"
                  >
                    <Square className="h-3 w-3 shrink-0" aria-hidden />
                    {t('agent.stop')}
                  </button>
                )}
              </div>
            </div>
            {researchPhase === 'serp' && (
              <p className="rounded-xl border border-lb-primary/20 bg-lb-primary/[0.06] px-3 py-2 text-[11px] leading-relaxed text-lb-on-surface dark:border-lb-primary/25 dark:bg-lb-primary/[0.08]">
                {t('agent.researchBanner')}
              </p>
            )}
            {messages.length === 0 && (
              <div className="lb-animate-fade-up flex flex-col items-center justify-center gap-3 px-4 py-12 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-lb-outline-variant/40 bg-white/60 shadow-md dark:border-white/10 dark:bg-zinc-900/80">
                  <Sparkles className="h-7 w-7 text-lb-primary opacity-90" aria-hidden />
                </div>
                <p className="max-w-[18rem] text-[12px] leading-relaxed text-lb-on-surface-variant">{t('agent.emptyHint')}</p>
              </div>
            )}
            {messages.map((m, i) => (
              <MessageBubble key={`${i}-${m.role}`} message={m} isUser={m.role === 'user'} />
            ))}
            {sourceUrls.length > 0 && (
              <div className="mt-1 rounded-xl border border-lb-outline-variant/35 bg-white/50 p-3 dark:border-white/10 dark:bg-zinc-900/50">
                <div className="mb-2 text-[9px] font-semibold uppercase tracking-wider text-lb-on-surface-variant">
                  {t('agent.sourcesHeading')}
                </div>
                <ul className="space-y-1.5">
                  {sourceUrls.slice(0, 14).map((url, idx) => (
                    <li key={url} className="text-[10px] leading-snug text-lb-on-surface">
                      <span className="font-mono text-lb-primary">[{idx + 1}]</span>{' '}
                      <button
                        type="button"
                        className="lb-transition-surface text-left text-lb-primary underline decoration-lb-primary/35 underline-offset-2 hover:decoration-lb-primary"
                        onClick={() => void li?.tabsNavigate?.(url)}
                      >
                        {url}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="shrink-0 border-t border-lb-outline-variant/35 bg-gradient-to-t from-white/80 to-transparent p-3 dark:border-white/[0.07] dark:from-zinc-950/90 dark:to-transparent">
        <div className="flex flex-col gap-2 rounded-2xl border border-lb-outline-variant/45 bg-white/75 p-2.5 shadow-[0_-4px_24px_rgba(15,23,42,0.06),0_8px_32px_rgba(15,23,42,0.04)] backdrop-blur-md dark:border-white/12 dark:bg-zinc-900/75 dark:shadow-[0_-8px_40px_rgba(0,0,0,0.4),0_12px_40px_rgba(0,0,0,0.25)]">
          <div className="flex items-end gap-2">
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => {
                const v = e.target.value
                if (v.length > 0 && input.length === 0) void requestWakeLocalAi()
                setInput(v)
              }}
              onFocus={() => void requestWakeLocalAi()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  void send()
                }
              }}
              rows={2}
              placeholder={t('agent.messagePlaceholder')}
              className="lb-transition-surface min-h-[44px] min-w-0 flex-1 resize-none rounded-xl border border-transparent bg-black/[0.03] px-3 py-2.5 text-[13px] leading-snug text-lb-on-surface outline-none transition-shadow duration-200 placeholder:text-lb-on-surface-variant/55 focus-visible:border-lb-primary/30 focus-visible:bg-white/90 focus-visible:ring-2 focus-visible:ring-lb-primary/20 dark:bg-white/[0.05] dark:focus-visible:border-lb-primary/35 dark:focus-visible:bg-zinc-900/90"
            />
            <div className="flex shrink-0 gap-1 pb-px">
              <button
                type="button"
                disabled={!canSend}
                onClick={() => void send()}
                aria-label={t('agent.send')}
                title={t('agent.send')}
                className="lb-icon-action lb-pressable lb-transition-surface flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-lb-inverse-surface text-lb-inverse-on-surface shadow-sm disabled:opacity-40 dark:bg-lb-inverse-on-surface dark:text-lb-inverse-surface"
              >
                <Send className="h-3.5 w-3.5 shrink-0" aria-hidden />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
    </div>
  )
}
