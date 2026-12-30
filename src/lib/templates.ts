import type { Line, Scene, Schedule } from './types'
import { uid } from './utils'

export type Template = 'message' | 'times' | 'image'

export const defaultSchedule = (): Schedule => ({
  seconds: 7,
  dates: { on: false, from: '', to: '' },
  week: { on: false, days: [true, true, true, true, true, true, true] },
  hours: { on: false, from: '00:00', to: '23:59' },
})

export const newLine = (patch: Partial<Line> = {}): Line => ({
  id: uid(),
  text: '',
  value: '',
  color: '#ffffff',
  valueColor: '#ffff00',
  size: 16,
  bold: false,
  align: 'center',
  ...patch,
})

type T = (key: string) => string

export function newScene(template: Template, t: T): Scene {
  const base = { id: uid(), enabled: true, useOriginal: false, schedule: defaultSchedule() }
  if (template === 'image') {
    return { ...base, name: t('tpl.image'), content: { kind: 'image', file: '', fit: 'stretch', bg: '#000000' } }
  }
  const lines = template === 'times'
    ? [
        newLine({ text: t('tpl.times_title'), color: '#00ff00', size: 16, bold: true }),
        newLine({ text: t('tpl.slot_1'), value: '08:00', size: 14 }),
        newLine({ text: t('tpl.slot_2'), value: '13:00', size: 14 }),
        newLine({ text: t('tpl.slot_3'), value: '18:00', size: 14 }),
      ]
    : [
        newLine({ text: t('tpl.message_1'), color: '#ffff00', size: 20, bold: true }),
        newLine({ text: t('tpl.message_2'), size: 16 }),
      ]
  return {
    ...base,
    name: t(`tpl.${template}`),
    content: { kind: 'text', font: 'Heebo', bg: '#000000', valign: 'middle', autoFit: true, gap: 2, lines },
  }
}
