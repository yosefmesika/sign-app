import {
  AlignCenter, AlignLeft, AlignRight, ArrowDown, ArrowUp, Bold, Minus, Plus, Trash2,
} from 'lucide-react'
import type { Align, TextContent, VAlign } from '@/lib/types'
import { useProject } from '@/store/useProject'
import { useT } from '@/i18n'
import { FONTS } from '@/lib/fonts'
import { Button, Card, Field, Input, Select } from './ui'
import { ColorPicker, Group, Segmented, Switch } from './inputs'

export function TextEditor({ sceneId, content }: { sceneId: string; content: TextContent }) {
  const { t } = useT()
  const patchContent = useProject((s) => s.patchContent)
  const updateLine = useProject((s) => s.updateLine)
  const addLine = useProject((s) => s.addLine)
  const removeLine = useProject((s) => s.removeLine)
  const moveLine = useProject((s) => s.moveLine)

  const fonts = FONTS.some((f) => f.id === content.font)
    ? FONTS
    : [...FONTS, { id: content.font, system: true }]

  return (
    <Card className="p-4 sm:p-5">
      <h2 className="mb-4 font-display text-base font-bold text-slate-900 dark:text-white">
        {t('text.title')}
      </h2>

      <div className="space-y-3">
        {content.lines.map((line, i) => (
          <div key={line.id} role="group" aria-label={t('text.line_n', { i: i + 1 })} className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
            <div className="flex gap-2">
              <Input
                dir="rtl"
                value={line.text}
                placeholder={t('text.line_placeholder')}
                aria-label={t('text.line_placeholder')}
                onChange={(e) => updateLine(sceneId, line.id, { text: e.target.value })}
                className="min-w-0 flex-1"
              />
              <Input
                dir="ltr"
                value={line.value}
                placeholder={t('text.value_placeholder')}
                aria-label={t('text.value_placeholder')}
                title={t('text.value_hint')}
                onChange={(e) => updateLine(sceneId, line.id, { value: e.target.value })}
                className="w-20 text-center sm:w-28"
              />
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2">
              <ColorPicker
                value={line.color}
                label={t('text.color')}
                onChange={(color) => updateLine(sceneId, line.id, { color })}
              />
              {line.value.trim() && (
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-slate-500 dark:text-slate-400">{t('text.value_color')}</span>
                  <ColorPicker
                    value={line.valueColor}
                    label={t('text.value_color')}
                    onChange={(valueColor) => updateLine(sceneId, line.id, { valueColor })}
                  />
                </div>
              )}

              <div className="flex items-center gap-1" title={t('text.size')}>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-8 w-8"
                  title={t('text.smaller')}
                  aria-label={t('text.smaller')}
                  onClick={() => updateLine(sceneId, line.id, { size: Math.max(6, line.size - 1) })}
                >
                  <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
                <span className="w-11 text-center text-sm font-semibold tabular-nums">{line.size}px</span>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-8 w-8"
                  title={t('text.bigger')}
                  aria-label={t('text.bigger')}
                  onClick={() => updateLine(sceneId, line.id, { size: Math.min(96, line.size + 1) })}
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </div>

              <Button
                type="button"
                variant={line.bold ? 'secondary' : 'outline'}
                size="icon"
                className="h-8 w-8"
                title={t('text.bold')}
                aria-label={t('text.bold')}
                aria-pressed={line.bold}
                onClick={() => updateLine(sceneId, line.id, { bold: !line.bold })}
              >
                <Bold className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>

              {!line.value.trim() && (
                <Segmented<Align>
                  value={line.align}
                  onChange={(align) => updateLine(sceneId, line.id, { align })}
                  options={[
                    { value: 'right', label: <AlignRight className="h-4 w-4" aria-hidden="true" />, title: t('text.right') },
                    { value: 'center', label: <AlignCenter className="h-4 w-4" aria-hidden="true" />, title: t('text.center') },
                    { value: 'left', label: <AlignLeft className="h-4 w-4" aria-hidden="true" />, title: t('text.left') },
                  ]}
                />
              )}

              <div className="ms-auto flex items-center">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 aria-disabled:opacity-50"
                  aria-disabled={i === 0}
                  title={t('common.up')}
                  aria-label={t('common.up')}
                  onClick={() => i > 0 && moveLine(sceneId, line.id, -1)}
                >
                  <ArrowUp className="h-4 w-4" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 aria-disabled:opacity-50"
                  aria-disabled={i === content.lines.length - 1}
                  title={t('common.down')}
                  aria-label={t('common.down')}
                  onClick={() => i < content.lines.length - 1 && moveLine(sceneId, line.id, 1)}
                >
                  <ArrowDown className="h-4 w-4" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-rose-600 dark:text-rose-400"
                  title={t('common.delete')}
                  aria-label={t('common.delete')}
                  onClick={() => removeLine(sceneId, line.id)}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
          </div>
        ))}

        <Button variant="outline" onClick={() => addLine(sceneId)}>
          <Plus className="h-4 w-4" />
          {t('text.add_line')}
        </Button>
      </div>

      <div className="mt-6 grid gap-5 border-t border-slate-100 pt-5 sm:grid-cols-2 dark:border-slate-800">
        <Field label={t('text.font')}>
          <Select value={content.font} onChange={(e) => patchContent(sceneId, { font: e.target.value })}>
            {fonts.map((f) => (
              <option key={f.id} value={f.id}>
                {f.id}{f.system ? ` (${t('text.font_system')})` : ''}
              </option>
            ))}
          </Select>
        </Field>
        <Group label={t('text.bg')}>
          <ColorPicker value={content.bg} onChange={(bg) => patchContent(sceneId, { bg })} />
        </Group>
        <Group label={t('text.valign')}>
          <Segmented<VAlign>
            value={content.valign}
            onChange={(valign) => patchContent(sceneId, { valign })}
            options={[
              { value: 'top', label: t('text.top') },
              { value: 'middle', label: t('text.middle') },
              { value: 'bottom', label: t('text.bottom') },
            ]}
          />
        </Group>
        <Field label={t('text.gap')}>
          <Input
            type="number"
            dir="ltr"
            min={0}
            max={30}
            value={content.gap}
            onChange={(e) => patchContent(sceneId, { gap: Math.max(0, Math.min(30, Number(e.target.value) || 0)) })}
            className="block w-24 text-center"
          />
        </Field>
        <div className="space-y-1 sm:col-span-2">
          <Switch
            checked={content.autoFit}
            onChange={(autoFit) => patchContent(sceneId, { autoFit })}
            label={t('text.autofit')}
          />
          <p className="text-xs text-slate-500 dark:text-slate-400">{t('text.autofit_hint')}</p>
        </div>
      </div>
    </Card>
  )
}
