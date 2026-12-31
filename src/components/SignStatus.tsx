import { useEffect } from 'react'
import { useSign } from '@/store/useSign'
import { useT } from '@/i18n'
import { cn } from '@/lib/utils'

// Looking takes about two seconds and ties up the port HDPlayer listens on,
// so it only runs every half minute.
const EVERY = 30_000

/** One line under the save status: is the sign on the cable, and what is left to do the first time. */
export function SignStatus() {
  const { t, te } = useT()
  const { found, state, looking, busy, error, refresh } = useSign()

  useEffect(() => {
    void refresh()
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void refresh()
    }, EVERY)
    return () => clearInterval(timer)
  }, [refresh])

  let text: string
  let tone = 'text-slate-500 dark:text-slate-400'
  if (busy) text = t('sign.busy')
  else if (found === undefined) text = looking ? t('sign.looking') : t('sign.not_looked')
  else if (found === null) {
    text = t('sign.not_found')
    tone = 'text-amber-700 dark:text-amber-400'
  } else {
    text = found.via === 'udp' ? t('sign.found') : t('sign.found_tcp', { address: found.address })
    tone = 'text-emerald-700 dark:text-emerald-400'
  }
  const next = !state.checkedAt ? t('sign.need_check') : !state.clockAt ? t('sign.need_clock') : null

  return (
    <div className="flex items-start gap-x-2 text-xs">
      <span className={cn('mt-1 inline-block h-2 w-2 shrink-0 rounded-full', found ? 'bg-emerald-500' : found === null ? 'bg-amber-500' : 'bg-slate-400')} aria-hidden="true" />
      <div className="flex min-w-0 flex-wrap items-center gap-x-2">
        <span className={tone}>{text}</span>
        {found === null && !looking && !busy && (
          <button type="button" onClick={() => void refresh()} className="py-1 font-semibold text-brand-700 hover:underline dark:text-brand-400">
            {t('sign.retry')}
          </button>
        )}
        {looking && found !== undefined && <span className="text-slate-500 dark:text-slate-400">{t('sign.looking')}</span>}
        {next && found && <span className="text-slate-500 dark:text-slate-400">· {next}</span>}
        {error && <span className="text-rose-600 dark:text-rose-400">{te(error)}</span>}
      </div>
    </div>
  )
}
