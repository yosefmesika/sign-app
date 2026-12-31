import { useState } from 'react'
import { Copy, Info, Puzzle, Trash2 } from 'lucide-react'
import type { Scene } from '@/lib/types'
import { useProject } from '@/store/useProject'
import { useT } from '@/i18n'
import { isActive } from '@/lib/schedule'
import { Badge, Button, Card, Field, Input } from './ui'
import { Switch } from './inputs'
import { ConfirmDialog } from './Modal'
import { SignPreview } from './SignPreview'
import { TextEditor } from './TextEditor'
import { ImageEditor } from './ImageEditor'
import { ScheduleEditor } from './ScheduleEditor'

export function SceneEditor({ scene }: { scene: Scene }) {
  const { t } = useT()
  const project = useProject((s) => s.project)!
  const patchScene = useProject((s) => s.patchScene)
  const duplicate = useProject((s) => s.duplicate)
  const remove = useProject((s) => s.remove)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [dots, setDots] = useState(true)
  const c = scene.content
  const active = scene.enabled && isActive(scene.schedule)

  return (
    <div className="space-y-4">
      <Card className="p-4 sm:p-5">
        <div className="rounded-xl bg-neutral-950 p-2 sm:p-3">
          <SignPreview scene={scene} width={project.width} height={project.height} dots={dots} />
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span><bdi dir="ltr">{project.width}×{project.height}</bdi> · {t(`kind.${c.kind}`)}</span>
            {active && (
              <Badge className="bg-emerald-50 px-2 py-0.5 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/30">
                {t('list.now')}
              </Badge>
            )}
          </div>
          <Switch checked={dots} onChange={setDots} label={t('preview.dots')} />
        </div>

        <div className="mt-4 flex flex-wrap items-end gap-3">
          <Field label={t('scene.name')} className="min-w-[200px] flex-1">
            <Input value={scene.name} onChange={(e) => patchScene(scene.id, { name: e.target.value })} />
          </Field>
          <Switch
            checked={scene.enabled}
            onChange={(enabled) => patchScene(scene.id, { enabled })}
            label={t('scene.enabled')}
            className="h-11"
          />
          <Button variant="outline" onClick={() => duplicate(scene.id)}>
            <Copy className="h-4 w-4" />
            {t('scene.duplicate')}
          </Button>
          <Button variant="outline" className="text-rose-600 dark:text-rose-400" onClick={() => setConfirmOpen(true)}>
            <Trash2 className="h-4 w-4" />
            {t('common.delete')}
          </Button>
        </div>
      </Card>

      {scene.useOriginal && scene.original && c.kind !== 'native' && (
        <Card className="flex flex-wrap items-start gap-3 border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1 leading-relaxed">
            {t(c.kind === 'image'
              ? 'scene.original_note_image'
              : !scene.original.includes('<ListItem ')
                ? 'scene.original_note_unrendered'
                : 'scene.original_note')}
          </span>
          <button
            onClick={() => patchScene(scene.id, { useOriginal: false })}
            className="py-1 text-xs font-semibold underline underline-offset-2"
          >
            {t('scene.original_drop')}
          </button>
        </Card>
      )}

      {c.kind === 'text' && <TextEditor sceneId={scene.id} content={c} />}
      {c.kind === 'image' && <ImageEditor sceneId={scene.id} content={c} />}
      {c.kind === 'native' && (
        <Card className="flex items-start gap-3 p-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          <Puzzle className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
          <span>{t('scene.native_note', { type: c.label })}</span>
        </Card>
      )}

      <ScheduleEditor sceneId={scene.id} schedule={scene.schedule} locked={Boolean(scene.rawScene)} />

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => remove(scene.id)}
        title={t('scene.delete_title')}
        message={t('scene.delete_msg', { name: scene.name })}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        danger
      />
    </div>
  )
}
