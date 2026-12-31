import { useEffect, useRef, useState } from 'react'
import { AlertCircle, Clock, FileDown, FileUp, Loader2, MonitorPlay, Play, Search, Send, Settings } from 'lucide-react'
import { useProject } from '@/store/useProject'
import { useSign } from '@/store/useSign'
import { SignDialog, type SignMode } from '@/components/SignDialog'
import { SignStatus } from '@/components/SignStatus'
import { usePrefs } from '@/store/usePrefs'
import { useT } from '@/i18n'
import { isActive } from '@/lib/schedule'
import { SceneList } from '@/components/SceneList'
import { SceneEditor } from '@/components/SceneEditor'
import { ImportModal } from '@/components/ImportModal'
import { PublishDialog } from '@/components/PublishDialog'
import { SettingsModal } from '@/components/SettingsModal'
import { PlayerModal } from '@/components/PlayerModal'
import { ConflictDialog } from '@/components/ConflictDialog'
import { Toaster, toast } from '@/components/Toast'
import { ThemeToggle, LangToggle } from '@/components/controls'
import { Button, Card } from '@/components/ui'
import { cn } from '@/lib/utils'

// How long an edit made on another device takes to show up here.
const SYNC_EVERY = 5000

export default function App() {
  const { t } = useT()
  const theme = usePrefs((s) => s.theme)
  const lang = usePrefs((s) => s.lang)

  const project = useProject((s) => s.project)
  const loadError = useProject((s) => s.loadError)
  const status = useProject((s) => s.status)
  const selectedId = useProject((s) => s.selectedId)
  const load = useProject((s) => s.load)
  const sync = useProject((s) => s.sync)
  const leave = useProject((s) => s.leave)
  const setAside = useProject((s) => s.setAside)

  const [importOpen, setImportOpen] = useState(false)
  const [publishOpen, setPublishOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [playerOpen, setPlayerOpen] = useState(false)
  const [signMode, setSignMode] = useState<SignMode | null>(null)
  const sign = useSign()
  const editor = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle('dark', theme === 'dark')
    root.lang = lang
    root.dir = lang === 'he' ? 'rtl' : 'ltr'
    document.title = t('app.page_title')
    const meta = document.querySelector('meta[name="theme-color"]:not([media])')
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#0b0a09' : '#f5f4f2')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme, lang])

  useEffect(() => {
    void load()
  }, [load])

  const conflict = status === 'conflict'
  const dialogOpen = conflict || importOpen || publishOpen || settingsOpen || playerOpen || Boolean(signMode)

  useEffect(() => {
    if (dialogOpen) return
    const check = async () => {
      if (document.visibilityState === 'visible' && await sync()) toast.info(t('state.updated'))
    }
    const timer = setInterval(check, SYNC_EVERY)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dialogOpen, lang, sync])

  useEffect(() => {
    // Phones close a page without beforeunload, so going out of sight counts too.
    const onHide = () => {
      if (document.visibilityState === 'hidden') leave()
    }
    const onClose = (e: BeforeUnloadEvent) => {
      if (!leave()) e.preventDefault()
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('beforeunload', onClose)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('beforeunload', onClose)
    }
  }, [leave])

  useEffect(() => {
    for (const { what, file } of setAside) toast.error(t(`load.damaged_${what}`, { file }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setAside])

  if (!project) {
    return (
      <div className="grid min-h-screen min-h-[100dvh] place-items-center p-4">
        {loadError ? (
          <Card className="max-w-md p-6">
            <div className="flex items-center gap-2 font-bold text-rose-600">
              <AlertCircle className="h-5 w-5" />
              {t('err.load')}
            </div>
            <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{t('err.load_hint')}</p>
            <pre dir="ltr" className="mt-3 overflow-auto text-left text-xs text-slate-600 dark:text-slate-400">{loadError}</pre>
            <Button className="mt-4" onClick={load}>{t('common.retry')}</Button>
          </Card>
        ) : (
          <Loader2 className="h-8 w-8 animate-spin text-brand-600" aria-label={t('common.loading')} />
        )}
      </div>
    )
  }

  const selected = project.scenes.find((s) => s.id === selectedId) ?? null
  const activeNow = project.scenes.filter((s) => s.enabled && isActive(s.schedule)).length

  // On a phone the editor sits under the list; bring it into view on a pick.
  const onPick = () => {
    if (window.innerWidth < 1024) {
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches
      setTimeout(() => editor.current?.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' }), 50)
    }
  }

  return (
    <div className="min-h-screen min-h-[100dvh] pb-40 sm:pb-28">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-[60] focus:rounded-xl focus:bg-brand-700 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg"
      >
        {t('a11y.skip')}
      </a>
      <header className="border-b border-slate-200/70 bg-white/80 backdrop-blur dark:border-slate-800 dark:bg-slate-900/70">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-brand-600 text-white" aria-hidden="true">
              <MonitorPlay className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-lg font-extrabold leading-tight text-slate-900 dark:text-white">
                {t('app.title')}
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-400">{t('app.sub')}</p>
            </div>
          </div>
          <nav aria-label={t('app.title')} className="flex items-center gap-2">
            <Button variant="outline" onClick={() => setPlayerOpen(true)} title={t('player.title')} aria-label={t('player.open')}>
              <Play className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">{t('player.open')}</span>
            </Button>
            <Button variant="outline" onClick={() => setImportOpen(true)} title={t('import.title')} aria-label={t('import.title')}>
              <FileUp className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">{t('import.open')}</span>
            </Button>
            <Button variant="outline" size="icon" onClick={() => setSettingsOpen(true)} title={t('settings.title')} aria-label={t('settings.title')}>
              <Settings className="h-4 w-4" aria-hidden="true" />
            </Button>
            <ThemeToggle />
            <LangToggle />
          </nav>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="mx-auto grid max-w-6xl gap-5 px-4 py-5 outline-none lg:grid-cols-[340px_1fr] lg:items-start">
        <div className="min-w-0 lg:sticky lg:top-5">
          <SceneList onPick={onPick} />
        </div>
        <div ref={editor} className="min-w-0 scroll-mt-4">
          {selected ? (
            <SceneEditor key={selected.id} scene={selected} />
          ) : (
            <Card className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">{t('scene.none')}</Card>
          )}
        </div>
      </main>

      <footer className="fixed inset-x-0 bottom-0 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0 text-sm">
            <div className="text-slate-700 dark:text-slate-300">
              {t('state.scenes', { n: project.scenes.length })} · {t('state.showing', { n: activeNow })}
            </div>
            <div className={cn(
              'text-xs',
              status === 'error' || conflict ? 'font-semibold text-rose-600 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400',
            )}>
              {t(`state.${status}`)}
            </div>
            <SignStatus />
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button variant="outline" onClick={() => setPublishOpen(true)} title={t('publish.open')} aria-label={t('publish.open')}>
              <FileDown className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">{t('publish.open')}</span>
            </Button>
            <Button variant="outline" onClick={() => setSignMode('check')} disabled={Boolean(sign.busy)} title={t('sign.check')} aria-label={t('sign.check')}>
              <Search className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">{t('sign.check')}</span>
            </Button>
            <Button
              variant="outline"
              onClick={() => setSignMode('clock')}
              disabled={Boolean(sign.busy) || !sign.state.checkedAt}
              title={t('sign.clock')}
              aria-label={t('sign.clock')}
            >
              <Clock className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">{t('sign.clock')}</span>
            </Button>
            <Button
              size="lg"
              onClick={() => setSignMode('send')}
              disabled={Boolean(sign.busy) || !sign.state.checkedAt || !sign.state.clockAt}
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              {t('sign.send')}
            </Button>
          </div>
        </div>
      </footer>

      <ImportModal open={importOpen && !conflict} onClose={() => setImportOpen(false)} />
      <PublishDialog open={publishOpen && !conflict} onClose={() => setPublishOpen(false)} />
      <SignDialog mode={conflict ? null : signMode} onClose={() => setSignMode(null)} />
      <SettingsModal open={settingsOpen && !conflict} onClose={() => setSettingsOpen(false)} />
      <PlayerModal open={playerOpen && !conflict} onClose={() => setPlayerOpen(false)} />
      <ConflictDialog open={conflict} />
      <Toaster />
    </div>
  )
}
