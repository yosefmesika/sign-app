import { useState } from 'react'
import { useProject } from '@/store/useProject'
import { useT } from '@/i18n'
import { Modal } from './Modal'
import { Button } from './ui'
import { toast } from './Toast'

/** Two pages changed the project at the same time, and only the user knows which copy is the right one. */
export function ConflictDialog({ open }: { open: boolean }) {
  const { t, te } = useT()
  const takeSaved = useProject((s) => s.takeSaved)
  const keepMine = useProject((s) => s.keepMine)
  const [working, setWorking] = useState(false)

  const choose = async (fn: () => Promise<void>) => {
    setWorking(true)
    try {
      await fn()
    } catch (error) {
      toast.error(te((error as Error).message))
    } finally {
      setWorking(false)
    }
  }

  return (
    <Modal open={open} title={t('conflict.title')}>
      <div className="p-6">
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">{t('conflict.what')}</p>
        <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{t('conflict.choice')}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button onClick={() => choose(takeSaved)} disabled={working}>{t('conflict.take_saved')}</Button>
          <Button variant="outline" onClick={() => choose(keepMine)} disabled={working}>{t('conflict.keep_mine')}</Button>
        </div>
      </div>
    </Modal>
  )
}
