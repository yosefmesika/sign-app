import { CalendarClock, ChevronDown, ChevronUp, Clock, Image as ImageIcon, Type } from 'lucide-react'
import { useProject } from '@/store/useProject'
import { useT } from '@/i18n'
import { hasRules, isActive, isExpired } from '@/lib/schedule'
import { newScene, type Template } from '@/lib/templates'
import { Badge, Button, Card } from './ui'
import { Thumb } from './SignPreview'
import { cn } from '@/lib/utils'

const badge = 'px-1.5 py-0 text-[11px]'

export function SceneList({ onPick }: { onPick?: () => void }) {
  const { t } = useT()
  const project = useProject((s) => s.project)!
  const selectedId = useProject((s) => s.selectedId)
  const select = useProject((s) => s.select)
  const move = useProject((s) => s.move)
  const addScene = useProject((s) => s.addScene)
  const now = new Date()

  const add = (template: Template) => {
    addScene(newScene(template, t))
    onPick?.()
  }

  return (
    <Card className="p-3">
      <div className="mb-3 flex flex-wrap gap-2 px-1">
        <Button size="sm" variant="outline" onClick={() => add('message')}>
          <Type className="h-4 w-4" />
          {t('tpl.message')}
        </Button>
        <Button size="sm" variant="outline" onClick={() => add('times')}>
          <Clock className="h-4 w-4" />
          {t('tpl.times')}
        </Button>
        <Button size="sm" variant="outline" onClick={() => add('image')}>
          <ImageIcon className="h-4 w-4" />
          {t('tpl.image')}
        </Button>
      </div>

      {project.scenes.length === 0 && (
        <p className="p-6 text-center text-sm text-slate-500 dark:text-slate-400">{t('list.empty')}</p>
      )}

      <ul className="space-y-1">
        {project.scenes.map((s, i) => {
          const expired = isExpired(s.schedule, now)
          const active = s.enabled && isActive(s.schedule, now)
          return (
            <li
              key={s.id}
              className={cn(
                'flex items-center gap-1 rounded-xl pe-1.5 transition-colors',
                s.id === selectedId
                  ? 'bg-brand-50 ring-1 ring-brand-300 dark:bg-brand-500/10 dark:ring-brand-500/40 forced-colors:outline'
                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/60',
              )}
            >
              <button
                type="button"
                aria-current={s.id === selectedId}
                onClick={() => {
                  select(s.id)
                  onPick?.()
                }}
                className="flex min-w-0 flex-1 items-center gap-3 rounded-xl p-2 text-start"
              >
                <span className={cn(!s.enabled && 'opacity-40')}>
                  <Thumb scene={s} width={project.width} height={project.height} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cn(
                    'block truncate text-sm font-semibold text-slate-800 dark:text-slate-100',
                    !s.enabled && 'text-slate-500 line-through dark:text-slate-400',
                  )}>
                    {s.name || t('scene.unnamed')}
                  </span>
                  <span className="mt-1 flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-slate-600 tabular-nums dark:text-slate-400">{t('list.seconds', { n: s.schedule.seconds })}</span>
                    {!s.enabled ? (
                      <Badge className={cn(badge, 'bg-slate-100 text-slate-600 ring-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:ring-slate-700')}>{t('list.off')}</Badge>
                    ) : expired ? (
                      <Badge className={cn(badge, 'bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:ring-rose-500/30')}>{t('list.expired')}</Badge>
                    ) : active ? (
                      <Badge className={cn(badge, 'bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/30')}>{t('list.now')}</Badge>
                    ) : (
                      <Badge className={cn(badge, 'bg-slate-50 text-slate-600 ring-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:ring-slate-700')}>{t('list.not_now')}</Badge>
                    )}
                    {hasRules(s.schedule) && <CalendarClock className="h-3 w-3 text-slate-500 dark:text-slate-400" aria-hidden="true" />}
                  </span>
                </span>
              </button>
              {/* aria-disabled and not disabled: a scene that reaches the end keeps the focus on its arrow. */}
              <div className="flex flex-col">
                <button
                  type="button"
                  onClick={() => i > 0 && move(s.id, -1)}
                  aria-disabled={i === 0}
                  title={t('common.up')}
                  aria-label={t('list.move_up', { name: s.name || t('scene.unnamed') })}
                  className="grid h-7 w-8 place-items-center rounded-lg text-slate-500 hover:text-slate-800 aria-disabled:opacity-25 dark:text-slate-400 dark:hover:text-slate-200"
                >
                  <ChevronUp className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => i < project.scenes.length - 1 && move(s.id, 1)}
                  aria-disabled={i === project.scenes.length - 1}
                  title={t('common.down')}
                  aria-label={t('list.move_down', { name: s.name || t('scene.unnamed') })}
                  className="grid h-7 w-8 place-items-center rounded-lg text-slate-500 hover:text-slate-800 aria-disabled:opacity-25 dark:text-slate-400 dark:hover:text-slate-200"
                >
                  <ChevronDown className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}
