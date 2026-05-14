import { Loader2, RefreshCw, Wrench } from 'lucide-react'
import { useI18n } from '../i18n/context'

type Props = {
  installed: boolean
  setupHint?: string
  onCheckAgain: () => void
}

export default function AgentSetupPanel({ installed, setupHint, onCheckAgain }: Props) {
  const { t } = useI18n()

  if (!installed) {
    return (
      <div className="lb-animate-fade-up flex min-h-0 flex-1 flex-col justify-center gap-4 px-4 py-6 text-center">
        <div
          className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-lb-primary/15 text-lb-primary"
          aria-hidden
        >
          <Wrench className="h-7 w-7" />
        </div>
        <p className="text-sm font-medium text-lb-on-surface">{t('agentSetup.unavailable')}</p>
        {setupHint ? (
          <p className="text-[12px] leading-relaxed text-lb-on-surface-variant">{setupHint}</p>
        ) : (
          <p className="text-[12px] leading-relaxed text-lb-on-surface-variant">{t('agentSetup.checkFolder')}</p>
        )}
        <button
          type="button"
          onClick={() => void onCheckAgain()}
          className="lb-pressable lb-transition-surface mx-auto flex items-center justify-center gap-2 rounded-xl border border-lb-outline-variant/60 px-4 py-2 text-[12px] text-lb-primary dark:border-white/15"
        >
          <RefreshCw className="h-4 w-4" aria-hidden />
          {t('agentSetup.retry')}
        </button>
      </div>
    )
  }

  return (
    <div className="lb-animate-fade-up flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-4 py-8 text-center">
      <Loader2 className="h-9 w-9 animate-spin text-lb-primary" aria-hidden />
      <p className="text-sm font-medium text-lb-on-surface">{t('agentSetup.connecting')}</p>
      <p className="max-w-[260px] text-[11px] leading-relaxed text-lb-on-surface-variant">
        {t('agentSetup.firstLoadHint')}
      </p>
      <button
        type="button"
        onClick={() => void onCheckAgain()}
        className="lb-pressable lb-transition-surface mt-1 flex items-center gap-1.5 text-[11px] text-lb-primary underline"
      >
        <RefreshCw className="h-3 w-3" aria-hidden />
        {t('agentSetup.checkNow')}
      </button>
    </div>
  )
}
