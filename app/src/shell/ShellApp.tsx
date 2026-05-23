import { memo, useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Bot,
  ChevronLeft,
  ChevronRight,
  FolderPlus,
  Plus,
  RotateCw,
  Search,
  Settings as SettingsIcon,
  Sparkles,
  X,
} from 'lucide-react'
import { formatAddressBarDisplay } from '../addressBarFormat'
import { useI18n } from '../i18n/context'
import type { GroupDto, TabDto, TabsSnapshot } from '../liquid'
import AgentPanel from './AgentPanel'

function applyTheme(theme: string) {
  requestAnimationFrame(() => {
    const root = document.documentElement
    if (theme === 'system') {
      const dark = window.matchMedia('(prefers-color-scheme: dark)').matches
      root.dataset.theme = dark ? 'dark' : 'light'
    } else {
      root.dataset.theme = theme
    }
  })
}

const iconSm = 'h-4 w-4 shrink-0'

export default function ShellApp() {
  const { t } = useI18n()
  const li = typeof window !== 'undefined' ? window.liquid : undefined
  const [snap, setSnap] = useState<TabsSnapshot | null>(null)
  const [omnibox, setOmnibox] = useState('')
  const [agentOpen, setAgentOpen] = useState(false)

  useEffect(() => {
    if (!li) return
    void li.getPrefs().then((p) => {
      applyTheme(p.theme)
      setAgentOpen(!!p.agentOpen)
    })
    const offTabs = li.onTabsUpdate((s) => {
      setSnap(s)
      const a = s.tabs.find((tab) => tab.active)
      if (a?.url) setOmnibox(formatAddressBarDisplay(a.url))
    })
    const offPanel = li.onAgentPanel?.((open) => setAgentOpen(open))
    return () => {
      offTabs()
      offPanel?.()
    }
  }, [li])

  const submitNav = useCallback(async () => {
    if (!li) return
    await li.tabsNavigate(omnibox)
  }, [li, omnibox])

  const grouped = useMemo(() => {
    if (!snap)
      return {
        groups: [] as GroupDto[],
        byGroup: new Map<string, TabDto[]>(),
        loose: [] as TabDto[],
      }
    const byGroup = new Map<string, TabDto[]>()
    for (const g of snap.groups) {
      byGroup.set(
        g.id,
        snap.tabs.filter((tab) => tab.groupId === g.id),
      )
    }
    const loose = snap.tabs.filter((tab) => !tab.groupId)
    return { groups: snap.groups, byGroup, loose }
  }, [snap])

  if (!li) {
    return (
      <div className="lb-gradient flex h-full items-center justify-center p-8 text-center">
        <div className="glass-panel-strong lb-animate-fade-up max-w-md rounded-2xl p-8">
          <h1 className="text-xl font-light text-lb-on-surface">MATRIXON Agentic Browser</h1>
          <p className="mt-3 text-sm text-lb-on-surface-variant">{t('shell.outsideHint')}</p>
        </div>
    </div>
  )
}

  return (
    <div className="lb-gradient flex h-full min-h-0 flex-col">
      <header className="lb-transition-surface shrink-0 border-b border-lb-outline-variant/40 bg-[rgba(247,249,251,0.85)] backdrop-blur-xl dark:border-white/10 dark:bg-[rgba(6,7,10,0.92)]">
        <div className="flex max-w-full items-center gap-2 overflow-x-auto px-2.5 py-2">
          {grouped.groups.map((g) => (
            <div
              key={g.id}
              className="lb-transition-surface flex shrink-0 items-center gap-1.5 rounded-2xl border border-lb-outline-variant/45 bg-white/35 px-2 py-1.5 shadow-sm backdrop-blur-md dark:border-white/12 dark:bg-zinc-900/40"
              style={{ borderLeftWidth: 3, borderLeftColor: g.color }}
            >
              <span className="max-w-[100px] truncate text-[11px] font-medium text-lb-on-surface-variant">
                {g.name}
              </span>
              <button
                type="button"
                className="lb-pressable lb-transition-surface flex items-center rounded p-0.5 text-red-600 hover:bg-red-500/10"
                title={t('shell.deleteGroup')}
                onClick={() => void li.groupsDelete(g.id)}
              >
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
              {grouped.byGroup.get(g.id)?.map((tab) => (
                <TabPill key={tab.id} tab={tab} groups={snap?.groups ?? []} />
              ))}
            </div>
          ))}
          {grouped.loose.map((tab) => (
            <TabPill key={tab.id} tab={tab} groups={snap?.groups ?? []} />
          ))}
          <button
            type="button"
            onClick={() => void li.tabsCreate('')}
            className="lb-pressable lb-transition-surface ml-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-dashed border-lb-outline-variant/60 text-lb-primary transition-transform duration-200 hover:scale-105 hover:border-lb-primary/50 hover:bg-lb-primary/10 active:scale-95 dark:border-white/18"
            title={t('shell.newTab')}
          >
            <Plus className={iconSm} aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => void li.groupsCreate()}
            className="lb-pressable lb-transition-surface flex shrink-0 items-center gap-1 rounded-xl border border-lb-outline-variant/45 bg-white/30 px-2.5 py-1.5 text-[11px] text-lb-on-surface-variant shadow-sm backdrop-blur-sm transition-transform duration-200 hover:-translate-y-0.5 hover:bg-black/[0.04] dark:border-white/12 dark:bg-white/[0.05] dark:hover:bg-white/10"
          >
            <FolderPlus className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden />
            {t('shell.group')}
          </button>
        </div>

        <div className="flex items-center gap-2 px-2 pb-2 pt-0.5">
          <div className="flex gap-0.5">
            <button
              type="button"
              disabled={!snap?.canBack}
              onClick={() => void li.navBack()}
              className="lb-pressable lb-transition-surface flex items-center justify-center rounded-lg border border-lb-outline-variant/60 p-1.5 disabled:opacity-30 dark:border-white/12"
              title={t('shell.back')}
            >
              <ChevronLeft className={iconSm} aria-hidden />
            </button>
            <button
              type="button"
              disabled={!snap?.canForward}
              onClick={() => void li.navForward()}
              className="lb-pressable lb-transition-surface flex items-center justify-center rounded-lg border border-lb-outline-variant/60 p-1.5 disabled:opacity-30 dark:border-white/12"
              title={t('shell.forward')}
            >
              <ChevronRight className={iconSm} aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => void li.navReload()}
              className="lb-pressable lb-transition-surface flex items-center justify-center rounded-lg border border-lb-outline-variant/60 p-1.5 dark:border-white/12"
              title={t('shell.reload')}
            >
              <RotateCw className={iconSm} aria-hidden />
            </button>
          </div>
          <form
            className="group lb-transition-surface relative flex min-w-0 flex-1 items-center gap-0 rounded-2xl border border-lb-outline-variant/55 bg-gradient-to-r from-white/90 to-white/60 px-0.5 py-0.5 shadow-[0_1px_0_rgba(255,255,255,0.85)_inset,0_8px_28px_rgba(15,23,42,0.06)] backdrop-blur-md dark:border-white/14 dark:from-zinc-900/95 dark:to-zinc-950/90 dark:shadow-[0_1px_0_rgba(255,255,255,0.06)_inset,0_12px_40px_rgba(0,0,0,0.45)]"
            onSubmit={(e) => {
              e.preventDefault()
              void submitNav()
            }}
          >
            <Search
              className="pointer-events-none ml-2.5 h-4 w-4 shrink-0 text-lb-primary/80 opacity-90 dark:text-lb-primary"
              aria-hidden
            />
            <input
              value={omnibox}
              onChange={(e) => setOmnibox(e.target.value)}
              aria-label={t('shell.omniboxAria')}
              className="lb-transition-surface min-w-0 flex-1 border-0 bg-transparent px-2 py-2 text-sm text-lb-on-surface outline-none ring-0 placeholder:text-lb-on-surface-variant/50 focus:ring-0 dark:text-lb-on-surface"
              placeholder={t('shell.searchPlaceholder')}
            />
            <button
              type="submit"
              className="lb-pressable lb-transition-surface mr-1 flex shrink-0 items-center gap-1.5 rounded-xl bg-lb-inverse-surface px-3 py-1.5 text-sm font-medium text-lb-inverse-on-surface dark:bg-lb-inverse-on-surface dark:text-lb-inverse-surface"
            >
              <ArrowRight className="h-4 w-4" aria-hidden />
              {t('shell.open')}
            </button>
          </form>
          <button
            type="button"
            onClick={() => void li.tabsCreate('matrixon://ai')}
            className="lb-pressable lb-transition-surface flex shrink-0 items-center gap-1.5 rounded-xl border border-lb-primary/40 bg-lb-primary/10 px-3 py-1.5 text-xs font-semibold text-lb-primary transition-colors hover:bg-lb-primary/20 dark:border-lb-primary/30"
          >
            <Sparkles className="h-4 w-4 shrink-0" aria-hidden />
            AI Chat
          </button>
          <button
            type="button"
            onClick={async () => {
              const next = !agentOpen
              setAgentOpen(next)
              await li.setAgentPanel(next)
            }}
            className={`lb-pressable lb-transition-surface flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium ${
              agentOpen ? 'bg-lb-inverse-surface text-lb-inverse-on-surface' : 'glass-panel text-lb-on-surface'
            }`}
          >
            <Bot className="h-4 w-4 shrink-0" aria-hidden />
            {t('shell.agent')}
          </button>
          <Link
            to="/settings"
            className="lb-pressable lb-transition-surface flex shrink-0 items-center gap-1.5 rounded-xl border border-lb-outline-variant/70 px-3 py-1.5 text-xs font-medium text-lb-on-surface dark:border-white/12"
          >
            <SettingsIcon className="h-4 w-4 shrink-0" aria-hidden />
            {t('shell.settings')}
          </Link>
        </div>
      </header>

      <div className="relative flex min-h-0 flex-1 flex-row">
        <div className="min-w-0 flex-1 bg-lb-background/30" aria-hidden />
        {agentOpen && (
          <aside className="lb-animate-agent-slide w-[min(100%,380px)] shrink-0 sm:w-[380px]">
            <AgentPanel />
          </aside>
        )}
        {!agentOpen && (
          <button
            type="button"
            onClick={() => {
              setAgentOpen(true)
              void li.setAgentPanel(true)
            }}
            className="lb-pressable lb-animate-fade-up absolute bottom-6 right-5 z-20 flex items-center gap-2 rounded-full border border-white/15 bg-lb-inverse-surface px-4 py-2.5 text-sm font-medium text-lb-inverse-on-surface shadow-[0_12px_40px_rgba(0,0,0,0.35)] dark:border-white/20 dark:bg-lb-inverse-on-surface dark:text-lb-inverse-surface"
            title={t('shell.showAgent')}
          >
            <Bot className="h-5 w-5 shrink-0" aria-hidden />
            {t('shell.showAgent')}
          </button>
        )}
      </div>
    </div>
  )
}

const TabPill = memo(function TabPill({ tab, groups }: { tab: TabDto; groups: GroupDto[] }) {
  const { t } = useI18n()
  const li = window.liquid!
  const active = tab.active
  return (
    <div className="lb-tab-pill-shell flex shrink-0 items-center gap-0.5 rounded-2xl border border-white/35 bg-white/55 px-1 py-1 shadow-[0_2px_12px_rgba(15,23,42,0.06)] backdrop-blur-md dark:border-white/12 dark:bg-zinc-900/55 dark:shadow-[0_4px_20px_rgba(0,0,0,0.35)]">
      <button
        type="button"
        data-active={active ? 'true' : 'false'}
        onClick={() => void li.tabsSwitch(tab.id)}
        className={`lb-tab-title-btn max-w-[min(200px,28vw)] truncate rounded-xl px-2.5 py-1 text-left text-[11px] font-medium ${
          active
            ? 'bg-lb-inverse-surface text-lb-inverse-on-surface shadow-[0_2px_14px_rgba(0,0,0,0.18)] dark:shadow-[0_4px_22px_rgba(0,0,0,0.5)]'
            : 'text-lb-on-surface hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
        }`}
        title={tab.title || t('shell.tabPageTitle')}
      >
        {tab.loading ? (
          <span className="inline-block animate-pulse">… </span>
        ) : null}
        {tab.title || t('shell.tabUntitled')}
      </button>
      <select
        className="lb-transition-surface max-w-[76px] cursor-pointer rounded-lg border border-transparent bg-black/[0.04] px-1 py-0.5 text-[9px] text-lb-on-surface-variant outline-none hover:border-lb-outline-variant/50 hover:bg-black/[0.06] dark:bg-white/[0.06] dark:hover:border-white/15 dark:hover:bg-white/[0.1]"
        title={t('shell.groupTitle')}
        value={tab.groupId ?? ''}
        onChange={(e) => {
          const v = e.target.value
          void li.groupsAssign(tab.id, v === '' ? null : v)
        }}
      >
        <option value="">{t('shell.noGroup')}</option>
        {groups.map((g) => (
          <option key={g.id} value={g.id}>
            {g.name}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="lb-pressable lb-transition-surface flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-lb-on-surface-variant transition-colors hover:bg-red-500/10 hover:text-red-600"
        onClick={() => void li.tabsClose(tab.id)}
        title={t('shell.closeTab')}
      >
        <X className="h-3.5 w-3.5" aria-hidden />
      </button>
    </div>
  )
})
