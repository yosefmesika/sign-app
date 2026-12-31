import type { ReactNode } from 'react'
import { AlertTriangle, CalendarClock } from 'lucide-react'
import type { Schedule } from '@/lib/types'
import { useProject } from '@/store/useProject'
import { useT } from '@/i18n'
import { isExpired, isoDate } from '@/lib/schedule'
import { Card, Input } from './ui'
import { Switch } from './inputs'
import { cn } from '@/lib/utils'

const DAYS = ['day.sun', 'day.mon', 'day.tue', 'day.wed', 'day.thu', 'day.fri', 'day.sat']

function Rule({ on, onToggle, label, children }: {
  on: boolean
  onToggle: (on: boolean) => void
  label: string
  children: ReactNode
}) {
  return (
    <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
      <Switch checked={on} onChange={onToggle} label={label} />
      {on && <div className="mt-3 ps-1">{children}</div>}
    </div>
  )
}

export function ScheduleEditor({ sceneId, schedule, locked }: {
  sceneId: string
  schedule: Schedule
  /** A scene kept whole from HDPlayer: its own timing goes out unchanged. */
  locked?: boolean
}) {
  const { t } = useT()
  const patch = useProject((s) => s.patchSchedule)
  const today = isoDate(new Date())
  const { dates, week, hours } = schedule

  return (
    <Card className="p-4 sm:p-5">
      <h2 className="mb-4 flex items-center gap-2 font-display text-base font-bold text-slate-900 dark:text-white">
        <CalendarClock className="h-4 w-4 text-brand-600" />
        {t('schedule.title')}
      </h2>

      {locked ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">{t('schedule.locked')}</p>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm font-semibold text-slate-600 dark:text-slate-300">{t('schedule.seconds')}</span>
            <Input
              type="number"
              dir="ltr"
              min={1}
              max={3600}
              aria-label={t('schedule.seconds')}
              value={schedule.seconds}
              onChange={(e) => patch(sceneId, { seconds: Math.min(3600, Math.max(1, Math.round(Number(e.target.value) || 1))) })}
              className="w-24 text-center"
            />
            <span className="text-sm text-slate-500 dark:text-slate-400">{t('schedule.seconds_unit', { n: schedule.seconds })}</span>
          </div>

          <Rule
            on={dates.on}
            label={t('schedule.dates')}
            onToggle={(on) => patch(sceneId, { dates: { on, from: dates.from || today, to: dates.to || dates.from || today } })}
          >
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span>{t('schedule.from')}</span>
              <Input type="date" aria-label={t('schedule.date_from')} value={dates.from} className="w-auto" onChange={(e) => patch(sceneId, { dates: { ...dates, from: e.target.value } })} />
              <span>{t('schedule.to')}</span>
              <Input type="date" aria-label={t('schedule.date_to')} value={dates.to} className="w-auto" onChange={(e) => patch(sceneId, { dates: { ...dates, to: e.target.value } })} />
            </div>
            {dates.on && (!dates.from || !dates.to || dates.from > dates.to) && (
              <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-300">
                <AlertTriangle className="h-3.5 w-3.5" />
                {t('schedule.dates_invalid')}
              </p>
            )}
            {isExpired(schedule) && (
              <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
                <AlertTriangle className="h-3.5 w-3.5" />
                {t('schedule.expired')}
              </p>
            )}
          </Rule>

          <Rule
            on={week.on}
            label={t('schedule.week')}
            // Imported scenes may carry all days off; turning the rule on with
            // nothing ticked would hide the scene for good.
            onToggle={(on) => patch(sceneId, { week: { on, days: week.days.some(Boolean) ? week.days : week.days.map(() => true) } })}
          >
            <div className="flex flex-wrap gap-1.5">
              {DAYS.map((key, i) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={week.days[i]}
                  onClick={() => patch(sceneId, { week: { ...week, days: week.days.map((d, j) => (j === i ? !d : d)) } })}
                  className={cn(
                    'h-9 w-11 rounded-lg text-sm font-bold transition-colors',
                    week.days[i]
                      ? 'bg-brand-700 text-white forced-colors:outline'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400',
                  )}
                >
                  {t(key)}
                </button>
              ))}
            </div>
            {week.on && !week.days.some(Boolean) && (
              <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
                <AlertTriangle className="h-3.5 w-3.5" />
                {t('schedule.week_empty')}
              </p>
            )}
          </Rule>

          <Rule
            on={hours.on}
            label={t('schedule.hours')}
            onToggle={(on) => patch(sceneId, { hours: { ...hours, on } })}
          >
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span>{t('schedule.from')}</span>
              <Input type="time" dir="ltr" aria-label={t('schedule.hour_from')} value={hours.from} className="w-auto" onChange={(e) => patch(sceneId, { hours: { ...hours, from: e.target.value } })} />
              <span>{t('schedule.to')}</span>
              <Input type="time" dir="ltr" aria-label={t('schedule.hour_to')} value={hours.to} className="w-auto" onChange={(e) => patch(sceneId, { hours: { ...hours, to: e.target.value } })} />
            </div>
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{t('schedule.hours_hint')}</p>
          </Rule>
        </div>
      )}
    </Card>
  )
}
