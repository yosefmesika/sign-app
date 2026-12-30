import type { ReactNode } from 'react'
import { PALETTE } from '@/lib/fonts'
import { cn } from '@/lib/utils'

/**
 * A labelled group that is not a <label>: a label forwards clicks on its text
 * to the first control inside, which for a row of buttons means changing a
 * value nobody clicked.
 */
export function Group({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <span className="block text-[13px] font-semibold text-slate-600 dark:text-slate-300">{label}</span>
      {children}
    </div>
  )
}

export function Switch({
  checked,
  onChange,
  label,
  className,
}: {
  checked: boolean
  onChange: (value: boolean) => void
  label?: string
  className?: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={cn('inline-flex select-none items-center gap-2.5 text-start', className)}
    >
      <span
        className={cn(
          'relative h-6 w-11 shrink-0 rounded-full transition-colors',
          checked ? 'bg-brand-600' : 'bg-slate-300 dark:bg-slate-700',
        )}
      >
        <span
          className={cn(
            'absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all',
            checked ? 'start-[22px]' : 'start-0.5',
          )}
        />
      </span>
      {label && <span className="text-sm font-medium text-slate-700 dark:text-slate-200">{label}</span>}
    </button>
  )
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  className,
}: {
  value: T
  options: { value: T; label: ReactNode; title?: string }[]
  onChange: (value: T) => void
  className?: string
}) {
  return (
    <div className={cn('inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          title={o.title}
          aria-label={o.title}
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'flex h-8 min-w-8 items-center justify-center gap-1 rounded-lg px-2.5 text-sm font-semibold transition-colors',
            value === o.value
              ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
              : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function ColorPicker({
  value,
  onChange,
  title,
}: {
  value: string
  onChange: (value: string) => void
  title?: string
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5" title={title}>
      {PALETTE.map((c) => (
        <button
          key={c}
          type="button"
          aria-label={c}
          onClick={() => onChange(c)}
          className={cn(
            'h-6 w-6 rounded-full ring-1 ring-slate-300 transition-transform dark:ring-slate-600',
            value.toLowerCase() === c && 'scale-110 ring-2 ring-brand-500 ring-offset-1 dark:ring-offset-slate-900',
          )}
          style={{ background: c }}
        />
      ))}
      <input
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-7 w-8 cursor-pointer rounded border-0 bg-transparent p-0"
      />
    </div>
  )
}
