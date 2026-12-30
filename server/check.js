// node server/check.js <file.boo>
//
// Reads a .boo the way the import does and prints what it found - the quick
// way to see why a scene came in as an "HDPlayer item" instead of text.

import { readFile } from 'node:fs/promises'
import { parseBoo } from './boo.js'

const file = process.argv[2]
if (!file) {
  console.log('usage: node server/check.js <file.boo>')
  process.exit(1)
}

const { project, report } = parseBoo((await readFile(file, 'utf8')).replace(/^\uFEFF/, ''))
const devices = project.devices.map((d) => d.id).join(', ') || '-'
console.log(`${project.name}  ${project.width}x${project.height}  controller: ${devices}`)

for (const s of project.scenes) {
  const { dates, week, hours } = s.schedule
  const when = [
    dates.on && `${dates.from}..${dates.to}`,
    week.on && `days ${week.days.map((on, i) => (on ? 'SMTWTFS'[i] : '-')).join('')}`,
    hours.on && `${hours.from}-${hours.to}`,
  ].filter(Boolean).join(', ') || 'always'
  console.log(`\n[${s.content.kind}] ${s.name}   ${s.schedule.seconds}s, ${when}`)
  if (s.content.kind === 'text') {
    for (const l of s.content.lines) {
      const value = l.value ? `  |  ${l.value}` : ''
      console.log(`    ${l.text}${value}    ${l.color} ${l.size}px${l.bold ? ' bold' : ''} ${l.align}`)
    }
  }
  if (s.content.kind === 'image') console.log(`    ${s.content.file}`)
  if (s.content.kind === 'native') console.log(`    ${s.content.label}`)
}

const { warnings, ...counts } = report
console.log('\n', counts)
for (const w of warnings) console.log(`  ! ${w.code}: ${w.name}`)
