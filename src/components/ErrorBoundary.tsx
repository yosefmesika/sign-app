import { Component, type ReactNode } from 'react'
import { useT } from '@/i18n'
import { Button } from './ui'

function Crash({ error }: { error: Error }) {
  const { t, lang } = useT()
  return (
    <div dir={lang === 'he' ? 'rtl' : 'ltr'} className="min-h-screen min-h-[100dvh] px-4 py-10">
      <div className="mx-auto max-w-2xl rounded-2xl border border-rose-200 bg-white p-6 shadow-sm dark:border-rose-500/30 dark:bg-slate-900">
        <h1 className="font-display text-xl font-extrabold text-rose-600 dark:text-rose-400">{t('crash.title')}</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{t('crash.what')}</p>
        <pre
          dir="ltr"
          className="mt-4 max-h-64 overflow-auto rounded-xl bg-slate-50 p-3 text-left font-mono text-xs leading-relaxed text-slate-700 dark:bg-slate-800/60 dark:text-slate-200"
        >
          {error.message}
          {error.stack ? '\n\n' + error.stack : ''}
        </pre>
        <Button className="mt-4" onClick={() => location.reload()}>{t('crash.reload')}</Button>
      </div>
    </div>
  )
}

/**
 * A crash during render leaves a blank page with not one word about why. Catch
 * it and say what happened - and that the sign was not touched.
 */
export class ErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error, info: unknown) {
    console.error('[sign-app] render failed', error, info)
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    return <Crash error={error} />
  }
}
