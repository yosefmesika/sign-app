// Reading the words out of an HDPlayer text item.
//
// HDPlayer's text editor is a Delphi TRichView, and a text item keeps what was
// typed as a base64 RVF blob in its `Html` attribute (the name notwithstanding).
// Two parts of that blob matter here: the text and paragraph style tables
// (colour, size, bold, BiDiMode), stored as Delphi component streams, and the
// items that follow them - each a header line "style count para options 0 0"
// and then UTF-16 text ending in U+2029.
//
// Unrendered imported text scenes (those with an empty __FileList__) are drawn
// from these lines when sent straight to the sign, so paragraph BiDiMode and
// fragment separators must be read accurately.

const COLORS = {
  clBlack: '#000000', clMaroon: '#800000', clGreen: '#008000', clOlive: '#808000',
  clNavy: '#000080', clPurple: '#800080', clTeal: '#008080', clGray: '#808080',
  clSilver: '#c0c0c0', clRed: '#ff0000', clLime: '#00ff00', clYellow: '#ffff00',
  clBlue: '#0000ff', clFuchsia: '#ff00ff', clAqua: '#00ffff', clWhite: '#ffffff',
}

const HEBREW = /[\u0590-\u05ff]/
const VALUE = /^[\s\d:.\-–/]+$/
const EDGES = /^(\s*)([:.,;!?\-–—]*)([\s\S]*?)(\s*)$/
const HEADER = /(\d+) (\d+) (-?\d+) (\d+) (\d+) (\d+)\r\n/g

class Reader {
  constructor(buf, pos) {
    this.buf = buf
    this.pos = pos
  }
  u8() { return this.buf[this.pos++] }
  peek() { return this.buf[this.pos] }
  i32() {
    const v = this.buf.readInt32LE(this.pos)
    this.pos += 4
    return v
  }
  str(n, encoding = 'latin1') {
    const s = this.buf.toString(encoding, this.pos, this.pos + n)
    this.pos += n
    return s
  }
}

/** One value of a Delphi binary component stream (TValueType). */
function value(r) {
  const type = r.u8()
  switch (type) {
    case 0x00: case 0x0d: return null
    case 0x01: {
      const out = []
      while (r.peek() !== 0) out.push(value(r))
      r.u8()
      return out
    }
    case 0x02: { const v = r.buf.readInt8(r.pos); r.pos += 1; return v }
    case 0x03: { const v = r.buf.readInt16LE(r.pos); r.pos += 2; return v }
    case 0x04: return r.i32()
    case 0x05: r.pos += 10; return 0
    case 0x06: case 0x07: return r.str(r.u8())
    case 0x08: return false
    case 0x09: return true
    case 0x0a: { const n = r.i32(); r.pos += n; return null }
    case 0x0b: {
      const out = []
      for (let n = r.u8(); n; n = r.u8()) out.push(r.str(n))
      return out
    }
    case 0x0c: return r.str(r.i32())
    case 0x0e: {
      const items = []
      while (r.peek() !== 0) {
        if (r.peek() !== 0x01) value(r) // an explicit item index
        if (r.u8() !== 0x01) throw new Error('rvf: bad collection item')
        const props = {}
        while (r.peek() !== 0) props[r.str(r.u8())] = value(r)
        r.u8()
        items.push(props)
      }
      r.u8()
      return items
    }
    case 0x0f: r.pos += 4; return 0
    case 0x10: case 0x11: case 0x13: r.pos += 8; return 0
    case 0x12: return r.str(r.i32() * 2, 'utf16le')
    case 0x14: return r.str(r.i32(), 'utf8')
    default: throw new Error(`rvf: value type ${type}`)
  }
}

/** The style sections, in order: text styles, paragraph styles, list styles. */
function styleTables(buf) {
  const text = buf.toString('latin1')
  const tables = []
  for (let at = text.indexOf('rveStyle_\r\n'); at >= 0; at = text.indexOf('rveStyle_\r\n', at + 1)) {
    try {
      const r = new Reader(buf, at + 11 + 4) // the marker, then a 4-byte size
      tables.push(r.peek() === 0x0e ? value(r) : [])
    } catch {
      tables.push([])
    }
  }
  return tables
}

function hex(n) {
  return n.toString(16).padStart(2, '0')
}

function textStyle(p = {}) {
  let color = '#ffffff'
  if (typeof p.Color === 'string' && COLORS[p.Color]) color = COLORS[p.Color]
  // A TColor number is 0x00BBGGRR; negative ones are system colours.
  else if (typeof p.Color === 'number' && p.Color >= 0) {
    color = `#${hex(p.Color & 255)}${hex((p.Color >> 8) & 255)}${hex((p.Color >> 16) & 255)}`
  }
  // Black text was only ever readable over a highlight; on the sign it is not.
  if (color === '#000000') color = '#ffffff'
  const points = typeof p.SizeDouble === 'number' ? p.SizeDouble / 2
    : typeof p.Size === 'number' ? p.Size : 10
  return {
    color,
    px: Math.max(6, Math.round((points * 96) / 72)),
    bold: Array.isArray(p.Style) && p.Style.includes('fsBold'),
    rtl: p.BiDiMode === 'rvbdRightToLeft',
  }
}

function alignOf(p) {
  if (p?.Alignment === 'rvaCenter') return 'center'
  if (p?.Alignment === 'rvaLeft') return 'left'
  return 'right'
}

function textItems(buf, styleCount) {
  const text = buf.toString('latin1')
  // The content comes after the last "-9 ..." section line.
  const last = text.lastIndexOf('-9 ')
  const lineEnd = last < 0 ? -1 : text.indexOf('\r\n', last)
  HEADER.lastIndex = lineEnd < 0 ? 0 : lineEnd + 2
  const found = []
  for (let m = HEADER.exec(text); m; m = HEADER.exec(text)) {
    // Each header is preceded by one byte; when that byte happens to be a
    // digit the regex swallows it into the style number.
    let style = Number(m[1])
    if (style >= styleCount && m[1].length > 1) style = Number(m[1].slice(1))
    found.push({ style, para: Number(m[3]), options: Number(m[4]), at: m.index, body: m.index + m[0].length })
  }
  return found.map((h, i) => {
    let chunk = buf.subarray(h.body, i + 1 < found.length ? found[i + 1].at : buf.length)
    let s
    if (h.options & 8) {
      if (chunk.length % 2) chunk = chunk.subarray(0, chunk.length - 1)
      s = chunk.toString('utf16le')
    } else {
      s = new TextDecoder('windows-1255').decode(chunk)
    }
    // Strip control bytes and TRichView's U+2028/U+2029 fragment separators,
    // which otherwise match \s and insert fake spaces between styled letters.
    return { ...h, text: s.replace(/[\x00-\x1f\u2028\u2029\ufffd]/g, '') }
  })
}

/**
 * HDPlayer's editor ran left-to-right, so Hebrew lines were typed back to
 * front to look right: ":פתיחה" after "08:00 ". Put such a fragment's
 * leading punctuation and spaces back at its end.
 */
function mirror(text, punctuation) {
  const [, lead, punct, body, trail] = EDGES.exec(text)
  return punctuation ? trail + body + punct + lead : trail + punct + body + lead
}

function toLine(para) {
  let frags = para.frags.filter((f) => f.text)
  if (!frags.some((f) => f.text.trim())) return null
  if (frags.some((f) => HEBREW.test(f.text)) && !para.rtl && !frags.some((f) => f.rtl)) {
    frags = frags.reverse().map((f) => ({ ...f, text: mirror(f.text, HEBREW.test(f.text)) }))
  }
  // A time at the end of a line with words becomes the line's value. A line of
  // nothing but digits ("19:" "16") stays whole.
  let value = null
  const last = frags.at(-1)
  const words = frags.slice(0, -1).some((f) => /\p{L}/u.test(f.text))
  if (words && VALUE.test(last.text) && /\d/.test(last.text)) {
    value = last
    frags = frags.slice(0, -1)
  }
  const all = value ? [...frags, value] : frags
  const main = frags.reduce((a, b) => (b.text.trim().length > a.text.trim().length ? b : a))
  let text = frags.map((f) => f.text).join('').replace(/\s+/g, ' ').trim()
    .replace(/^(\d{1,2}:) (\d{2})$/, '$1$2') // a time typed in two fragments
  let valueText = value ? value.text.replace(/^[\s:.\-–]+/, '').trim() : ''
  // The same back-to-front habit inside one fragment: "08:00 פתיחה:".
  const leading = !value && /^(\d{1,2}[:.]\d{2})\s+(.*\p{L}.*)$/u.exec(text)
  if (leading) [valueText, text] = [leading[1], leading[2]]
  return {
    text,
    value: valueText,
    color: main.color,
    valueColor: value ? value.color : '#ffff00',
    size: Math.max(...all.map((f) => f.px)),
    bold: all.some((f) => f.bold),
    align: para.align,
  }
}

/** The lines of a text item, from its base64 `Html` attribute. */
export function readText(html) {
  const buf = Buffer.from(html, 'base64')
  const [textStyles = [], paraStyles = []] = styleTables(buf)
  const styles = textStyles.map(textStyle)
  const paras = []
  for (const item of textItems(buf, styles.length)) {
    const frag = { ...(styles[item.style] ?? textStyle()), text: item.text }
    if (item.para === -1 && paras.length) paras.at(-1).frags.push(frag)
    else {
      const p = paraStyles[item.para]
      paras.push({ align: alignOf(p), rtl: p?.BiDiMode === 'rvbdRightToLeft', frags: [frag] })
    }
  }
  return paras.map(toLine).filter(Boolean)
}
