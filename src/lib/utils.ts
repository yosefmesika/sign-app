import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function uid(): string {
  return (
    Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
  ).toUpperCase()
}

/**
 * Copy text to the clipboard, on a phone as well as on this machine.
 *
 * `navigator.clipboard` only exists in a secure context, and the phone opens
 * this over plain http on the house network - so there it is simply not
 * there. The old execCommand path still works in that case. Returns false if
 * neither did, so the caller can show the text to be copied by hand instead
 * of just saying it failed.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    /* fall through to the old way */
  }
  try {
    const box = document.createElement('textarea')
    box.value = text
    // Keep it on screen but invisible: iOS refuses to copy from a hidden node.
    box.setAttribute('readonly', '')
    box.style.position = 'fixed'
    box.style.top = '0'
    box.style.opacity = '0'
    document.body.appendChild(box)
    box.select()
    box.setSelectionRange(0, text.length)
    const ok = document.execCommand('copy')
    document.body.removeChild(box)
    return ok
  } catch {
    return false
  }
}

/** Wait for typing to stop before asking the server anything. */
export function debounce<A extends unknown[]>(fn: (...a: A) => void, ms: number) {
  let timer: ReturnType<typeof setTimeout>
  return (...args: A) => {
    clearTimeout(timer)
    timer = setTimeout(() => fn(...args), ms)
  }
}
