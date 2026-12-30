// Fonts offered for the sign. The web ones ship with the app (src/fonts.ts)
// so every computer and phone draws alike, with or without internet; the
// system ones exist only on Windows, and a phone previews them in Arial.

export const FONTS: { id: string; system?: boolean }[] = [
  { id: 'Heebo' },
  { id: 'Assistant' },
  { id: 'Rubik' },
  { id: 'Secular One' },
  { id: 'Suez One' },
  { id: 'Frank Ruhl Libre' },
  { id: 'Noto Sans Hebrew' },
  { id: 'Arial', system: true },
  { id: 'David', system: true },
]

/** Colours that look like themselves on LEDs - full channels, nothing muddy. */
export const PALETTE = ['#ffffff', '#ffff00', '#ff8000', '#ff0000', '#ff00ff', '#00ff00', '#00ffff', '#0080ff']
