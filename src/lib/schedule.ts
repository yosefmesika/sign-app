// When a scene plays, as the controller decides it: every rule that is on must
// hold. The preview uses this to say what the sign is showing right now.

import type { Schedule } from './types'

const pad = (n: number) => String(n).padStart(2, '0')

export const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export function isActive(s: Schedule, now = new Date()): boolean {
  if (s.dates.on) {
    const today = isoDate(now)
    if (s.dates.from && today < s.dates.from) return false
    if (s.dates.to && today > s.dates.to) return false
  }
  if (s.week.on && !s.week.days[now.getDay()]) return false
  if (s.hours.on) {
    const hm = `${pad(now.getHours())}:${pad(now.getMinutes())}`
    const { from, to } = s.hours
    // A window like 22:00-02:00 runs across midnight.
    const inside = from <= to ? hm >= from && hm <= to : hm >= from || hm <= to
    if (!inside) return false
  }
  return true
}

/** The date range is over: the scene will never play again as it stands. */
export const isExpired = (s: Schedule, now = new Date()) =>
  s.dates.on && Boolean(s.dates.to) && isoDate(now) > s.dates.to

export const hasRules = (s: Schedule) => s.dates.on || s.week.on || s.hours.on
