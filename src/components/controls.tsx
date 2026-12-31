import { Moon, Sun, Languages } from 'lucide-react'
import { usePrefs } from '@/store/usePrefs'
import { useT } from '@/i18n'

export function ThemeToggle({ className = '' }: { className?: string }) {
  const { theme, toggleTheme } = usePrefs()
  const { t } = useT()
  const label = theme === 'light' ? t('a11y.theme_dark') : t('a11y.theme_light')
  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      className={`flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300 dark:hover:text-white ${className}`}
    >
      {theme === 'light' ? (
        <Moon className="h-[18px] w-[18px]" aria-hidden="true" />
      ) : (
        <Sun className="h-[18px] w-[18px]" aria-hidden="true" />
      )}
    </button>
  )
}

export function LangToggle({ className = '' }: { className?: string }) {
  const { lang, toggleLang } = usePrefs()
  const { t } = useT()
  const label = t('a11y.lang')
  return (
    <button
      type="button"
      onClick={toggleLang}
      title={label}
      className={`flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-700 transition-colors hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300 dark:hover:text-white ${className}`}
    >
      <Languages className="h-[18px] w-[18px]" aria-hidden="true" />
      <span lang={lang === 'he' ? 'en' : 'he'}>{lang === 'he' ? 'EN' : 'עב'}</span>
      <span className="sr-only">{label}</span>
    </button>
  )
}
