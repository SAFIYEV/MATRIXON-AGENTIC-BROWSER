import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeft,
  Bot,
  Globe,
  History,
  KeyRound,
  LayoutGrid,
  Palette,
  Save,
  Search,
  Shield,
} from 'lucide-react'
import { formatSiteLabel } from '../addressBarFormat'
import { useI18n } from '../i18n/context'
import type { HistoryEntryDto } from '../liquid'

function backupFileName(p: string) {
  const i = Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\'))
  return i >= 0 ? p.slice(i + 1) : p
}

type SettingsSectionId = 'general' | 'passwords' | 'history'

export default function SettingsPage() {
  const li = window.liquid
  const { t, locale, setLocale } = useI18n()

  const [theme, setTheme] = useState<'light' | 'dark' | 'system'>('light')
  const [agentOpenDefault, setAgentOpenDefault] = useState(true)
  const [autofillAuto, setAutofillAuto] = useState(false)
  const [vaultExists, setVaultExists] = useState(false)
  const [vaultUnlocked, setVaultUnlocked] = useState(false)
  const [masterIn, setMasterIn] = useState('')
  const [newMaster, setNewMaster] = useState('')
  const [creds, setCreds] = useState<{ id: number; origin: string; username: string; created_at: number }[]>([])
  const [newOrigin, setNewOrigin] = useState('')
  const [newUser, setNewUser] = useState('')
  const [newPass, setNewPass] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [hist, setHist] = useState<HistoryEntryDto[]>([])
  const [historyQuery, setHistoryQuery] = useState('')
  const [section, setSection] = useState<SettingsSectionId>('general')

  const refreshHist = useCallback(async () => {
    if (!li?.historyList) return
    setHist(await li.historyList(100))
  }, [li])

  useEffect(() => {
    if (!li) return
    void li.setBrowserHidden(true)
    void li
      .getPrefs()
      .then((p) => {
        setTheme((p.theme as 'light' | 'dark' | 'system') || 'light')
        setAgentOpenDefault(p.agentOpen !== false)
        setAutofillAuto(!!p.autofillAuto)
        requestAnimationFrame(() => {
          document.documentElement.dataset.theme =
            p.theme === 'system'
              ? window.matchMedia('(prefers-color-scheme: dark)').matches
                ? 'dark'
                : 'light'
              : p.theme
        })
      })
    void li.vaultStatus().then((s) => setVaultExists(s.exists))
    void li.vaultIsUnlocked().then(async (unlocked) => {
      setVaultUnlocked(unlocked)
      if (unlocked) setCreds(await li.vaultList())
    })
    return () => {
      void li.setBrowserHidden(false)
    }
  }, [li])

  useEffect(() => {
    void refreshHist()
  }, [refreshHist])

  const applyTheme = async (nextTheme: 'light' | 'dark' | 'system') => {
    setTheme(nextTheme)
    if (!li) return
    await li.setPrefs({ theme: nextTheme })
    requestAnimationFrame(() => {
      if (nextTheme === 'system') {
        document.documentElement.dataset.theme = window.matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light'
      } else {
        document.documentElement.dataset.theme = nextTheme
      }
    })
  }

  const unlock = async () => {
    if (!li) return
    setMsg(null)
    const r = await li.vaultUnlock(masterIn)
    if (r.ok) {
      setVaultUnlocked(true)
      setCreds(await li.vaultList())
      setMsg(t('settings.msg.vaultUnlocked'))
    } else setMsg(t('settings.msg.vaultWrong'))
  }

  const setup = async () => {
    if (!li) return
    setMsg(null)
    if (newMaster.length < 6) {
      setMsg(t('settings.msg.vaultMin'))
      return
    }
    try {
      const r = await li.vaultSetup(newMaster)
      if (r.ok) {
        setVaultExists(true)
        setVaultUnlocked(true)
        setNewMaster('')
        setCreds(await li.vaultList())
        setMsg(t('settings.msg.vaultCreated'))
      } else {
        setMsg(r.error ?? t('settings.msg.vaultCreateErr'))
      }
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e))
    }
  }

  const lock = async () => {
    if (!li) return
    await li.vaultLock()
    setVaultUnlocked(false)
    setMasterIn('')
    setCreds([])
  }

  const addCred = async () => {
    if (!li) return
    setMsg(null)
    try {
      await li.vaultAdd(newOrigin, newUser, newPass)
      setNewOrigin('')
      setNewUser('')
      setNewPass('')
      setCreds(await li.vaultList())
      setMsg(t('settings.msg.credAdded'))
    } catch {
      setMsg(t('settings.msg.credErr'))
    }
  }

  const exportZip = async () => {
    if (!li) return
    const r = await li.exportDataZip()
    if (r.ok && r.path) setMsg(t('settings.msg.backupDone', { file: backupFileName(r.path) }))
    else if (r.canceled) setMsg(null)
    else setMsg(t('settings.msg.exportFail'))
  }

  if (!li) {
    return (
      <div className="p-8">
        <Link to="/" className="text-sm text-lb-primary hover:underline">
          {t('settings.onlyInAppBack')}
        </Link>
        <p className="mt-4 text-sm">{t('settings.onlyInApp')}</p>
      </div>
    )
  }

  const navItems: { id: SettingsSectionId; label: string; Icon: typeof LayoutGrid }[] = [
    { id: 'general', label: t('settings.sectionGeneral'), Icon: LayoutGrid },
    { id: 'passwords', label: t('settings.sectionPasswords'), Icon: KeyRound },
    { id: 'history', label: t('settings.sectionHistory'), Icon: History },
  ]

  return (
    <div className="lb-gradient min-h-full overflow-y-auto p-4 sm:p-6">
      <div className="mx-auto max-w-5xl">
        <header className="relative mb-8 flex min-h-[3.25rem] items-center justify-center sm:min-h-[3.5rem]">
          <Link
            to="/"
            className="lb-pressable lb-icon-action lb-transition-surface absolute left-0 top-1/2 z-10 flex max-w-[min(100%,11rem)] -translate-y-1/2 items-center gap-2 rounded-full border border-lb-outline-variant/55 bg-white/55 py-1.5 pl-1.5 pr-3 text-xs font-medium text-lb-on-surface shadow-[0_2px_12px_rgba(15,23,42,0.08)] backdrop-blur-md hover:border-lb-primary/35 hover:bg-white/80 sm:max-w-none sm:gap-2.5 sm:py-2 sm:pl-2 sm:pr-4 sm:text-sm dark:border-white/14 dark:bg-zinc-900/65 dark:shadow-[0_4px_24px_rgba(0,0,0,0.4)] dark:hover:border-white/25 dark:hover:bg-zinc-900/90"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-lb-inverse-surface text-lb-inverse-on-surface dark:bg-lb-inverse-on-surface dark:text-lb-inverse-surface">
              <ArrowLeft className="h-4 w-4" aria-hidden />
            </span>
            <span className="truncate sm:whitespace-nowrap">{t('settings.backToBrowser')}</span>
          </Link>
          <h1 className="w-full text-pretty px-[4.5rem] text-center text-xl font-semibold tracking-tight text-lb-on-surface sm:px-40 sm:text-2xl md:text-3xl">
            {t('shell.settings')}
          </h1>
        </header>

        <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-0">
          <nav
            className="flex shrink-0 gap-1 overflow-x-auto pb-1 lg:sticky lg:top-6 lg:w-60 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:pb-0 lg:pr-6 xl:w-64"
            aria-label={t('shell.settings')}
          >
            {navItems.map(({ id, label, Icon }) => {
              const active = section === id
              return (
                <button
                  key={id}
                  type="button"
                  aria-current={active ? 'true' : undefined}
                  onClick={() => setSection(id)}
                  className={`lb-pressable lb-transition-surface flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-medium sm:min-w-[11rem] lg:min-w-0 ${
                    active
                      ? 'bg-lb-inverse-surface text-lb-inverse-on-surface shadow-sm dark:shadow-[0_4px_20px_rgba(0,0,0,0.35)]'
                      : 'text-lb-on-surface-variant hover:bg-black/[0.06] hover:text-lb-on-surface dark:hover:bg-white/[0.08]'
                  }`}
                >
                  <Icon className={`h-4 w-4 shrink-0 ${active ? 'opacity-100' : 'opacity-70'}`} aria-hidden />
                  <span className="max-w-[11rem] truncate text-left leading-snug sm:max-w-[13rem] lg:max-w-none lg:whitespace-normal lg:break-words">
                    {label}
                  </span>
                </button>
              )
            })}
          </nav>

          <div className="min-h-[min(60vh,520px)] min-w-0 flex-1 lg:border-l lg:border-lb-outline-variant/40 lg:pl-8">
            <div key={section} className="lb-settings-stack lb-animate-fade-up">
              <section>
                {section === 'general' && (
                  <div className="glass-panel-strong divide-y divide-lb-outline-variant/45 overflow-hidden rounded-2xl border border-lb-outline-variant/35 dark:divide-white/10 dark:border-white/10">
                    <div className="flex gap-4 p-5 sm:p-6">
                      <Globe className="mt-0.5 h-5 w-5 shrink-0 text-lb-primary" aria-hidden />
                      <div className="min-w-0 flex-1">
                        <h2 className="text-lg font-medium text-lb-on-surface">{t('settings.language')}</h2>
                        <p className="mt-1 text-sm text-lb-on-surface-variant">{t('settings.languageHint')}</p>
                        <div className="mt-4 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => void setLocale('en')}
                            className={`lb-pressable lb-transition-surface rounded-full px-4 py-2 text-sm ${
                              locale === 'en' ? 'bg-lb-inverse-surface text-lb-inverse-on-surface' : 'glass-panel'
                            }`}
                          >
                            {t('settings.languageEn')}
                          </button>
                          <button
                            type="button"
                            onClick={() => void setLocale('ru')}
                            className={`lb-pressable lb-transition-surface rounded-full px-4 py-2 text-sm ${
                              locale === 'ru' ? 'bg-lb-inverse-surface text-lb-inverse-on-surface' : 'glass-panel'
                            }`}
                          >
                            {t('settings.languageRu')}
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="flex gap-4 p-5 sm:p-6">
                      <Palette className="mt-0.5 h-5 w-5 shrink-0 text-lb-primary" aria-hidden />
                      <div className="min-w-0 flex-1">
                        <h2 className="text-lg font-medium text-lb-on-surface">{t('settings.appearance')}</h2>
                        <p className="mt-1 text-sm text-lb-on-surface-variant">{t('settings.appearanceHint')}</p>
                        <div className="mt-4 flex flex-wrap gap-2">
                          {(['light', 'dark', 'system'] as const).map((th) => (
                            <button
                              key={th}
                              type="button"
                              onClick={() => void applyTheme(th)}
                              className={`lb-pressable lb-transition-surface rounded-full px-4 py-2 text-sm ${
                                theme === th ? 'bg-lb-inverse-surface text-lb-inverse-on-surface' : 'glass-panel'
                              }`}
                            >
                              {th === 'light'
                                ? t('settings.themeLight')
                                : th === 'dark'
                                  ? t('settings.themeDark')
                                  : t('settings.themeSystem')}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="flex gap-4 p-5 sm:p-6">
                      <Bot className="mt-0.5 h-5 w-5 shrink-0 text-lb-primary" aria-hidden />
                      <div className="min-w-0 flex-1">
                        <h2 className="text-lg font-medium text-lb-on-surface">{t('settings.generalAgentPanelTitle')}</h2>
                        <p className="mt-1 text-sm text-lb-on-surface-variant">{t('settings.generalAgentPanelHint')}</p>
                        <label className="mt-4 flex cursor-pointer items-start gap-3 text-sm text-lb-on-surface">
                          <input
                            type="checkbox"
                            className="mt-0.5 rounded border-lb-outline-variant"
                            checked={agentOpenDefault}
                            onChange={async (e) => {
                              const v = e.target.checked
                              setAgentOpenDefault(v)
                              await li.setPrefs({ agentOpen: v })
                              await li.setAgentPanel(v)
                            }}
                          />
                          <span>{t('settings.generalAgentPanelShow')}</span>
                        </label>
                      </div>
                    </div>
                  </div>
                )}

                {section === 'passwords' && (
                  <div className="glass-panel-strong divide-y divide-lb-outline-variant/45 overflow-hidden rounded-2xl border border-lb-outline-variant/35 dark:divide-white/10 dark:border-white/10">
                    <div className="flex gap-4 p-5 sm:p-6">
                      <Shield className="mt-0.5 h-5 w-5 shrink-0 text-lb-primary" aria-hidden />
                      <div className="min-w-0 flex-1">
                        <h2 className="text-lg font-medium text-lb-on-surface">{t('settings.autofill')}</h2>
                        <label className="mt-3 flex cursor-pointer items-start gap-3 text-sm text-lb-on-surface">
                          <input
                            type="checkbox"
                            className="mt-0.5 rounded border-lb-outline-variant"
                            checked={autofillAuto}
                            onChange={async (e) => {
                              const v = e.target.checked
                              setAutofillAuto(v)
                              await li.setPrefs({ autofillAuto: v })
                            }}
                          />
                          <span>{t('settings.autofillLabel')}</span>
                        </label>
                      </div>
                    </div>

                    <div className="flex gap-4 p-5 sm:p-6">
                      <KeyRound className="mt-0.5 h-5 w-5 shrink-0 text-lb-primary" aria-hidden />
                      <div className="min-w-0 flex-1">
                        <h2 className="text-lg font-medium text-lb-on-surface">{t('settings.passwords')}</h2>
                        <p className="mt-1 text-sm text-lb-on-surface-variant">{t('settings.passwordsHint')}</p>

                        {!vaultExists && (
                          <div className="mt-5 space-y-3">
                            <p className="text-sm text-lb-on-surface">{t('settings.vaultCreateMaster')}</p>
                            <input
                              type="password"
                              value={newMaster}
                              onChange={(e) => setNewMaster(e.target.value)}
                              className="w-full rounded-xl border border-lb-outline-variant/70 bg-white/50 px-3 py-2 dark:bg-white/[0.06]"
                              placeholder={t('settings.vaultMasterPlaceholder')}
                            />
                            <button
                              type="button"
                              onClick={() => void setup()}
                              className="lb-pressable lb-transition-surface rounded-full bg-lb-inverse-surface px-6 py-2 text-sm text-lb-inverse-on-surface"
                            >
                              {t('settings.vaultCreate')}
                            </button>
                          </div>
                        )}

                        {vaultExists && !vaultUnlocked && (
                          <div className="mt-5 flex flex-wrap gap-2">
                            <input
                              type="password"
                              value={masterIn}
                              onChange={(e) => setMasterIn(e.target.value)}
                              className="min-w-[200px] flex-1 rounded-xl border border-lb-outline-variant/70 bg-white/50 px-3 py-2 dark:bg-white/[0.06]"
                              placeholder={t('settings.vaultUnlockPlaceholder')}
                            />
                            <button
                              type="button"
                              onClick={() => void unlock()}
                              className="lb-pressable lb-transition-surface rounded-full bg-lb-inverse-surface px-6 py-2 text-sm text-lb-inverse-on-surface"
                            >
                              {t('settings.vaultUnlock')}
                            </button>
                          </div>
                        )}

                        {vaultUnlocked && (
                          <div className="mt-5 space-y-4">
                            <button
                              type="button"
                              onClick={() => void lock()}
                              className="text-sm text-lb-primary underline"
                            >
                              {t('settings.vaultLock')}
                            </button>
                            <div className="grid gap-2 sm:grid-cols-3">
                              <input
                                value={newOrigin}
                                onChange={(e) => setNewOrigin(e.target.value)}
                                className="rounded-xl border border-lb-outline-variant/70 bg-white/50 px-2 py-1.5 text-sm dark:bg-white/[0.06]"
                                placeholder={t('settings.vaultSitePlaceholder')}
                              />
                              <input
                                value={newUser}
                                onChange={(e) => setNewUser(e.target.value)}
                                className="rounded-xl border border-lb-outline-variant/70 bg-white/50 px-2 py-1.5 text-sm dark:bg-white/[0.06]"
                                placeholder={t('settings.vaultUserPlaceholder')}
                              />
                              <input
                                type="password"
                                value={newPass}
                                onChange={(e) => setNewPass(e.target.value)}
                                className="rounded-xl border border-lb-outline-variant/70 bg-white/50 px-2 py-1.5 text-sm dark:bg-white/[0.06]"
                                placeholder={t('settings.vaultPassPlaceholder')}
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() => void addCred()}
                              className="lb-pressable lb-transition-surface rounded-full bg-lb-inverse-surface px-6 py-2 text-sm text-lb-inverse-on-surface"
                            >
                              {t('settings.vaultAdd')}
                            </button>
                            <ul className="divide-y divide-lb-outline-variant/40 rounded-xl border border-lb-outline-variant/40 dark:divide-white/10 dark:border-white/12">
                              {creds.map((c) => (
                                <li key={c.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                                  <span className="shrink-0 font-medium text-lb-on-surface">{formatSiteLabel(c.origin)}</span>
                                  <span className="truncate text-lb-on-surface-variant">{c.username}</span>
                                  <button
                                    type="button"
                                    className="lb-pressable text-red-600"
                                    onClick={() => void li.vaultDelete(c.id).then(() => li.vaultList().then(setCreds))}
                                  >
                                    {t('settings.vaultDelete')}
                                  </button>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex gap-4 p-5 sm:p-6">
                      <Save className="mt-0.5 h-5 w-5 shrink-0 text-lb-primary" aria-hidden />
                      <div className="min-w-0 flex-1">
                        <h2 className="text-lg font-medium text-lb-on-surface">{t('settings.backup')}</h2>
                        <p className="mt-1 text-sm text-lb-on-surface-variant">{t('settings.backupHint')}</p>
                        <button
                          type="button"
                          onClick={() => void exportZip()}
                          className="lb-pressable lb-transition-surface mt-4 rounded-full border border-lb-outline-variant px-6 py-2 text-sm font-medium dark:border-white/15"
                        >
                          {t('settings.backupSave')}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {section === 'history' && (
                  <div className="glass-panel-strong overflow-hidden rounded-2xl border border-lb-outline-variant/35 dark:border-white/10">
                    <div className="flex gap-4 p-5 sm:p-6">
                      <History className="mt-0.5 h-5 w-5 shrink-0 text-lb-primary" aria-hidden />
                      <div className="min-w-0 flex-1">
                        <h2 className="text-lg font-medium text-lb-on-surface">{t('settings.history')}</h2>
                        <div className="mt-4 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              if (!li?.historyExportFile) return
                              const r = await li.historyExportFile()
                              if (r.ok && r.path) setMsg(t('settings.msg.historySaved', { file: backupFileName(r.path) }))
                              else if (!r.canceled) setMsg(t('settings.msg.historySaveFail'))
                            }}
                            className="lb-pressable lb-transition-surface rounded-full border border-lb-outline-variant px-5 py-2 text-sm dark:border-white/15"
                          >
                            {t('settings.historyExport')}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              if (!li?.historyImportFile) return
                              const r = await li.historyImportFile()
                              if (r.ok && r.path) {
                                setMsg(t('settings.msg.historyImported'))
                                await refreshHist()
                              } else if (!r.canceled) setMsg(t('settings.msg.historyImportFail'))
                            }}
                            className="lb-pressable lb-transition-surface rounded-full border border-lb-outline-variant px-5 py-2 text-sm dark:border-white/15"
                          >
                            {t('settings.historyImport')}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              if (!li?.historyClear) return
                              await li.historyClear()
                              setHist([])
                              setMsg(t('settings.msg.historyCleared'))
                            }}
                            className="lb-pressable lb-transition-surface rounded-full px-5 py-2 text-sm text-red-600 hover:bg-red-500/10"
                          >
                            {t('settings.historyClear')}
                          </button>
                        </div>
                        {hist.length > 0 && (
                          <div className="relative mt-4">
                            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-lb-on-surface-variant/60" aria-hidden />
                            <input
                              type="text"
                              value={historyQuery}
                              onChange={(e) => setHistoryQuery(e.target.value)}
                              placeholder={t('settings.historySearch')}
                              className="w-full rounded-xl border border-lb-outline-variant/70 bg-white/50 py-2 pl-9 pr-3 text-sm outline-none transition-shadow focus-visible:border-lb-primary/40 focus-visible:ring-2 focus-visible:ring-lb-primary/20 dark:bg-white/[0.06]"
                            />
                          </div>
                        )}
                        <ul className="mt-3 max-h-[min(50vh,320px)] divide-y divide-lb-outline-variant/40 overflow-y-auto rounded-xl border border-lb-outline-variant/40 dark:divide-white/10 dark:border-white/12">
                          {hist.length === 0 ? (
                            <li className="px-3 py-4 text-sm text-lb-on-surface-variant">{t('settings.historyEmpty')}</li>
                          ) : (
                            (() => {
                              const q = historyQuery.trim().toLowerCase()
                              const filtered = q
                                ? hist.filter((h) =>
                                    (h.title || '').toLowerCase().includes(q) ||
                                    h.url.toLowerCase().includes(q))
                                : hist
                              return filtered.length === 0 ? (
                                <li className="px-3 py-4 text-sm text-lb-on-surface-variant">{t('settings.historyEmpty')}</li>
                              ) : (
                                filtered.map((h) => (
                                  <li key={`${h.ts}-${h.url}`}>
                                    <button
                                      type="button"
                                      className="lb-transition-surface w-full px-3 py-2 text-left hover:bg-black/5 dark:hover:bg-white/[0.06]"
                                      onClick={() => {
                                        void li?.tabsNavigate(h.url)
                                        void li?.setBrowserHidden(false)
                                      }}
                                    >
                                      <div className="truncate text-sm font-medium text-lb-on-surface">{h.title || h.url}</div>
                                      <div className="truncate text-[11px] text-lb-on-surface-variant">{h.url}</div>
                                    </button>
                                  </li>
                                ))
                              )
                            })()
                          )}
                        </ul>
                      </div>
                    </div>
                  </div>
                )}
              </section>
            </div>

            {msg && (
              <p className="lb-animate-fade-up mt-6 text-sm text-lb-on-surface-variant lg:max-w-xl">{msg}</p>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
