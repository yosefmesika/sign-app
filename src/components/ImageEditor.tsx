import { useRef, useState } from 'react'
import { Loader2, Upload } from 'lucide-react'
import type { Fit, ImageContent } from '@/lib/types'
import { useProject } from '@/store/useProject'
import { useT } from '@/i18n'
import { api } from '@/lib/api'
import { Button, Card } from './ui'
import { Group, Segmented } from './inputs'
import { toast } from './Toast'

const readAsDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })

export function ImageEditor({ sceneId, content }: { sceneId: string; content: ImageContent }) {
  const { t, te } = useT()
  const patchContent = useProject((s) => s.patchContent)
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)

  const pick = async (file: File) => {
    setBusy(true)
    try {
      const r = await api.uploadMedia(file.name, await readAsDataUrl(file))
      if (!r.ok || !r.file) {
        toast.error(r.error ? te(r.error, r.detail) : t('image.upload_failed'))
        return
      }
      patchContent(sceneId, { file: r.file })
      toast.success(t('image.uploaded'))
    } catch {
      toast.error(t('image.upload_failed'))
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }

  const shown = !content.file
    ? t('image.none')
    : content.file.startsWith('media:')
      ? content.file.slice(6).replace(/^[a-z0-9]+-/, '')
      : content.file

  return (
    <Card className="p-4 sm:p-5">
      <h3 className="mb-4 font-display text-base font-bold text-slate-900 dark:text-white">
        {t('image.title')}
      </h3>
      <div className="flex flex-wrap items-center gap-3">
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/gif,image/bmp"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) void pick(file)
          }}
        />
        <Button onClick={() => input.current?.click()} disabled={busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
          {t('image.choose')}
        </Button>
        <span dir="auto" className="min-w-0 flex-1 truncate text-sm text-slate-500">{shown}</span>
      </div>
      <Group label={t('image.fit')} className="mt-5">
        <Segmented<Fit>
          value={content.fit}
          onChange={(fit) => patchContent(sceneId, { fit })}
          options={[
            { value: 'stretch', label: t('image.stretch') },
            { value: 'contain', label: t('image.contain') },
          ]}
        />
      </Group>
      <p className="mt-4 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{t('image.hint')}</p>
    </Card>
  )
}
