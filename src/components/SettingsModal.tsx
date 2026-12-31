import { useEffect, useState } from 'react'
import { CheckCircle2, XCircle } from 'lucide-react'
import { useProject } from '@/store/useProject'
import { useT } from '@/i18n'
import { api } from '@/lib/api'
import type { HdplayerInfo } from '@/lib/types'
import { Modal } from './Modal'
import { Button, Field, Input } from './ui'
import { toast } from './Toast'

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(n) || lo))

export function SettingsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, te } = useT()
  const project = useProject((s) => s.project)
  const setMeta = useProject((s) => s.setMeta)
  const [name, setName] = useState('')
  const [width, setWidth] = useState(192)
  const [height, setHeight] = useState(96)
  const [deviceId, setDeviceId] = useState('')
  const [dir, setDir] = useState('')
  const [info, setInfo] = useState<HdplayerInfo | null>(null)

  useEffect(() => {
    if (!open || !project) return
    setName(project.name)
    setWidth(project.width)
    setHeight(project.height)
    setDeviceId(project.devices[0]?.id ?? '')
    api.settings().then((r) => setDir(r.settings.hdplayerDir || '')).catch(() => {})
    api.hdplayer().then(setInfo).catch(() => setInfo(null))
    // Only when opened - not on every keystroke of the project.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const save = async () => {
    if (!project) return
    setMeta({
      name: name.trim() || 'Sign',
      width: clamp(width, 16, 4096),
      height: clamp(height, 16, 4096),
      devices: deviceId.trim()
        ? [{ id: deviceId.trim(), name: project.devices[0]?.name || 'BoxPlayer' }]
        : [],
    })
    try {
      const r = await api.saveSettings({ hdplayerDir: dir })
      if (!r.ok) throw new Error(r.error)
      toast.success(t('settings.saved'))
      onClose()
    } catch (e) {
      toast.error(te((e as Error).message))
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={t('settings.title')} className="max-w-lg">
      <div className="max-h-[75vh] space-y-4 overflow-y-auto p-5">
        <Field label={t('settings.name')}>
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('settings.width')}>
            <Input type="number" dir="ltr" value={width} onChange={(e) => setWidth(Number(e.target.value))} />
          </Field>
          <Field label={t('settings.height')}>
            <Input type="number" dir="ltr" value={height} onChange={(e) => setHeight(Number(e.target.value))} />
          </Field>
        </div>
        <Field label={t('settings.device')} hint={t('settings.device_hint')}>
          <Input dir="ltr" value={deviceId} onChange={(e) => setDeviceId(e.target.value)} className="text-left" />
        </Field>
        <Field label={t('settings.dir')} hint={t('settings.dir_hint')}>
          <Input dir="ltr" value={dir} placeholder="C:\Program Files\HDPlayer" onChange={(e) => setDir(e.target.value)} className="text-left" />
        </Field>
        {info && (
          <p className="flex items-start gap-1.5 text-xs leading-relaxed">
            {info.dir ? (
              <>
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                <span className="text-slate-600 dark:text-slate-300">
                  {t('settings.found')} <span dir="ltr">{info.dir}</span>
                </span>
              </>
            ) : (
              <>
                <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
                <span className="text-slate-600 dark:text-slate-300">{t('settings.not_found')}</span>
              </>
            )}
          </p>
        )}
        <div className="flex gap-2 pt-1">
          <Button onClick={save}>{t('common.save')}</Button>
          <Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
        </div>
      </div>
    </Modal>
  )
}
