// The project as the server stores it (data/project.json) and the UI edits it.
// server/boo.js produces and consumes the same shape.

export type Align = 'right' | 'center' | 'left'
export type VAlign = 'top' | 'middle' | 'bottom'
export type Fit = 'stretch' | 'contain'

export interface Line {
  id: string
  text: string
  /** Optional second part - usually a time - drawn at the other end of the line. */
  value: string
  color: string
  valueColor: string
  size: number
  bold: boolean
  align: Align
}

export interface TextContent {
  kind: 'text'
  font: string
  bg: string
  valign: VAlign
  autoFit: boolean
  gap: number
  lines: Line[]
}

export interface ImageContent {
  kind: 'image'
  /** "media:<name>" for an upload, or an absolute path on the HDPlayer computer. */
  file: string
  fit: Fit
  bg: string
}

/** Something HDPlayer made that this app keeps but does not edit (a clock, say). */
export interface NativeContent {
  kind: 'native'
  label: string
}

export type Content = TextContent | ImageContent | NativeContent

export interface Schedule {
  seconds: number
  dates: { on: boolean; from: string; to: string }
  /** days[0] is Sunday */
  week: { on: boolean; days: boolean[] }
  hours: { on: boolean; from: string; to: string }
}

export interface Scene {
  id: string
  name: string
  enabled: boolean
  content: Content
  schedule: Schedule
  /** Imported and not edited since: export writes HDPlayer's original XML. */
  useOriginal: boolean
  original?: string
  rawScene?: string
  sceneAttrs?: Record<string, string>
}

export interface Device {
  id: string
  name: string
}

export interface Project {
  name: string
  width: number
  height: number
  devices: Device[]
  controllerAttrs?: Record<string, string>
  source?: string
  scenes: Scene[]
}

/** A scene the server already has as it is. */
export interface KeptScene {
  id: string
  keep: true
}

export interface ProjectSave {
  project: Omit<Project, 'scenes'> & { scenes: (Scene | KeptScene)[] }
  /** The revision the edits started from. */
  rev?: string | null
  /** Save over whatever is there. The server backs it up first. */
  replace?: boolean
}

/** A damaged file the server moved to the backups when it started. */
export interface SetAside {
  what: 'project' | 'settings'
  file: string
}

export interface ImportReport {
  scenes: number
  text: number
  image: number
  native: number
  warnings: { code: string; name: string }[]
}

export interface BooFile {
  name: string
  size: number
  mtime: string
  last: boolean
}

export interface HdplayerInfo {
  ok: boolean
  dir: string | null
  last: string | null
  files: BooFile[]
  candidates: string[]
}

export interface Settings {
  hdplayerDir: string
  fileName: string
}

/** How far this computer got with the sign (the first time, the order is fixed). */
export interface SignState {
  id?: string
  checkedAt?: string
  clockAt?: string
  sentAt?: string
  screen?: { width: number; height: number; rotation: number } | null
  firmware?: string
}

export interface SignFound {
  id: string | null
  address: string
  /** udp: answered the search. tcp: only answered a connection at its known address. */
  via: 'udp' | 'tcp'
  others: number
}

export interface SignClock {
  timezone: string | null
  summer: boolean
  sync: string | null
  time: string | null
}

export interface SignInfo {
  id: string | null
  address: string
  ifVersion: string | null
  name: string | null
  firmware: string | null
  fpga: string | null
  playing: boolean
  clock: SignClock | null
  screen: { width: number; height: number; rotation: number } | null
  ip: string | null
}

export interface SignJob {
  id: string
  step: 'finding' | 'connecting' | 'files' | 'finishing' | 'done'
  sent: number
  size: number
  done: boolean
  error: { error: string; detail?: string } | null
  result: {
    deleted: number
    uploaded: number
    bytes: number
    scenes: number
    missing: { scene: string; file: string }[]
    drawn: string[]
  } | null
}

export interface SignPlanItem {
  id: string
  name: string
  kind: 'text' | 'image' | 'native'
  unedited?: boolean
  isGif?: boolean
}

export interface SignPlan {
  drawn: SignPlanItem[]
  kept: SignPlanItem[]
}

export interface PublishResult {
  ok: boolean
  error?: string
  detail?: string
  fileName?: string
  path?: string
  backup?: string | null
  inHdplayer?: boolean
  scenes?: number
  skipped?: number
}
