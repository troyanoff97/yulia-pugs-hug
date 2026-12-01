import story from './data/story.json'
import voices from './data/voices.json'

export const url = (file: string) => import.meta.env.BASE_URL + file
export const art = (name: string) => url('art/' + name + '.webp')
export const scenes = story.scenes
export const recordings: Record<string, { duration: number; envelope?: number[] }> = voices
export type Line = typeof scenes[number]['lines'][number]
export type Phase = 'home' | 'loading' | 'line' | 'gap' | 'choice' | 'hug' | 'afterhug' | 'finale' | 'stay' | 'error'
type Segment = 'main' | 'quiet' | 'silly' | 'done'
interface State {
  phase: Phase
  scene: number
  index: number
  segment: Segment
  paused: boolean
  muted: boolean
  reduced: boolean
  silent: boolean
  repeatHug: boolean
  run: number
  error: string
}

const prefs = matchMedia('(prefers-reduced-motion: reduce)')
const initial: State = { phase:'home', scene:0, index:0, segment:'main', paused:false, muted:false,
  reduced:prefs.matches, silent:false, repeatHug:false, run:0, error:'' }

function sequence(s: State): Line[] {
  const scene = scenes[s.scene]
  if (s.segment === 'done') return scene.interaction!.completionLines!
  if (s.segment !== 'main') return scene.interaction!.choices!.find(choice => choice.id === s.segment)!.lines
  return scene.lines
}
export const lineOf = (s: State) => sequence(s)[s.index]
export const lengthOf = (line: Line) => recordings[line.id]?.duration ?? Math.max(1.4, line.text.length / 13)

let decodedArt: Promise<unknown> | undefined
export function warmArt() {
  const names = ['cozy-room', 'pugs-hug', ...['bublik','ugolyok'].flatMap(id => ['idle','talk','blink'].map(frame => id + '-' + frame))]
  return decodedArt ??= Promise.all(names.map(name => {
    const img = new Image()
    img.src = art(name)
    return img.decode()
  })).catch(error => { decodedArt = undefined; throw error })
}

class Film {
  private state = initial
  private listeners = new Set<() => void>()
  private context?: AudioContext
  private master?: GainNode
  private score?: GainNode
  private voice?: AudioBufferSourceNode
  private accents = new Set<AudioScheduledSourceNode>()
  private buffers = new Map<string, Promise<AudioBuffer>>()
  private revision = 0
  private lineStart = 0
  private wallStart = 0
  private wallPaused = 0
  private gapMs = 0
  private clock = 0
  private prefOverride = false

  constructor() {
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.pause() })
    document.addEventListener('freeze', () => this.pause())
    window.addEventListener('pagehide', () => this.pause())
    prefs.addEventListener('change', () => { if (!this.prefOverride) this.patch({ reduced: prefs.matches }) })
  }
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn) } }
  snapshot = () => this.state
  private patch(update: Partial<State>) {
    this.state = { ...this.state, ...update }
    this.listeners.forEach(fn => fn())
  }
  private async enableAudio() {
    if (!this.context) {
      this.context = new AudioContext()
      this.master = this.context.createGain()
      this.master.connect(this.context.destination)
      this.score = this.context.createGain()
      this.score.connect(this.master)
      this.context.addEventListener('statechange', () => {
        if (String(this.context?.state) === 'interrupted') this.pause()
      })
    }
    this.master!.gain.value = this.state.muted ? 0 : 1
    let timer = 0
    try {
      await Promise.race([this.context.resume(), new Promise<void>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error('audio activation')), 4500)
      })])
    } finally { window.clearTimeout(timer) }
  }
  private buffer(path: string) {
    let found = this.buffers.get(path)
    if (!found) {
      const abort = new AbortController()
      const timeout = window.setTimeout(() => abort.abort(), 15000)
      found = fetch(url(path), { signal:abort.signal }).then(async response => {
        if (!response.ok) throw new Error('media ' + response.status)
        return this.context!.decodeAudioData(await response.arrayBuffer())
      }).finally(() => window.clearTimeout(timeout))
      this.buffers.set(path, found)
      found.catch(() => this.buffers.delete(path))
      if (this.buffers.size > 10) this.buffers.delete(this.buffers.keys().next().value!)
    }
    return found
  }
  private stopSounds() {
    if (this.voice) { this.voice.onended = null; this.voice.stop(); this.voice.disconnect(); this.voice = undefined }
    for (const note of this.accents) { note.stop(); note.disconnect() }
    this.accents.clear()
  }
  toggleMotion = () => { this.prefOverride = true; this.patch({ reduced: !this.state.reduced }) }
  toggleMute = () => {
    if (this.state.silent && this.state.phase !== 'home') {
      const id = this.revision
      void this.enableAudio().then(() => {
        if (id !== this.revision) return
        this.patch({ muted:false, silent:false })
        this.master!.gain.value = 1
        if (this.state.paused) void this.context!.suspend()
        if (this.state.phase === 'line' || this.state.phase === 'error') void this.playLine()
      }).catch(() => { /* The silent screening can continue without an audio output. */ })
      return
    }
    this.patch({ muted:!this.state.muted })
    if (this.master) this.master.gain.value = this.state.muted ? 0 : 1
  }
  start = (silent = this.state.muted) => {
    ++this.revision
    this.stopSounds()
    cancelAnimationFrame(this.clock)
    this.patch({ ...initial, run:this.state.run+1, reduced:this.state.reduced, muted:silent, phase:'loading' })
    void this.activate()
  }
  private async activate() {
    const id = ++this.revision
    this.stopSounds()
    this.patch({ phase:'loading', error:'', paused:false })
    const sound = this.state.silent ? Promise.resolve() : this.enableAudio()
    const [images, audio] = await Promise.allSettled([warmArt(), sound])
    if (id !== this.revision) return
    if (images.status === 'rejected') return this.fail('Не удалось загрузить рисунки.')
    if (audio.status === 'rejected') {
      if (this.state.muted) this.patch({silent:true})
      else return this.fail('Браузер не открыл звук.')
    }
    await this.playLine()
  }
  private fail(message: string) { this.stopSounds(); this.patch({ phase:'error', error:message }) }
  retry = () => { void this.activate() }
  withoutSound = () => {
    this.patch({ muted:true, silent:true })
    void this.activate()
  }
  private soundPath(line: Line) { return 'audio/voice/' + line.id + '.mp3' }
  private resetWall() { this.wallStart = performance.now(); this.wallPaused = this.wallStart }
  private wallSeconds() { return ((this.state.paused ? this.wallPaused : performance.now()) - this.wallStart) / 1000 }
  elapsed = () => {
    if (this.state.phase !== 'line') return this.state.phase === 'gap' ? lengthOf(lineOf(this.state)) : 0
    return this.state.silent ? this.wallSeconds() : Math.max(0, (this.context?.currentTime ?? 0) - this.lineStart)
  }
  private tick = () => {
    cancelAnimationFrame(this.clock)
    if (this.state.paused) return
    if (this.state.phase === 'line' && this.state.silent && this.wallSeconds() >= lengthOf(lineOf(this.state))) this.endLine()
    else if (this.state.phase === 'gap' && this.wallSeconds()*1000 >= this.gapMs) this.advance()
    else if (this.state.phase === 'afterhug' && this.wallSeconds() >= 2.5) this.patch({ phase:'finale', repeatHug:false })
    if (['gap','afterhug'].includes(this.state.phase) || (this.state.silent && this.state.phase === 'line')) {
      cancelAnimationFrame(this.clock)
      this.clock = requestAnimationFrame(this.tick)
    }
  }
  private async playLine() {
    const id = ++this.revision
    const line = lineOf(this.state)
    this.patch({ phase:'loading' })
    try {
      if (!this.state.silent) {
        const recording = await this.buffer(this.soundPath(line))
        if (id !== this.revision) return
        const source = this.context!.createBufferSource()
        source.buffer = recording
        source.connect(this.master!)
        source.onended = () => {
          source.disconnect()
          if (this.voice !== source || id !== this.revision) return
          this.voice = undefined
          this.endLine()
        }
        this.lineStart = this.context!.currentTime
        this.voice = source
        this.score!.gain.setTargetAtTime(.56,this.lineStart,.05)
        source.start(this.lineStart)
      }
      this.resetWall()
      this.patch({ phase:'line' })
      this.tick()
      if (!this.state.silent) {
        const next = sequence(this.state)[this.state.index + 1] ?? scenes[this.state.scene+1]?.lines[0]
        if (next) void this.buffer(this.soundPath(next)).catch(() => {})
        this.scoreLine(line.id)
      }
    } catch { if (id === this.revision) this.fail('Не удалось загрузить голос мопса.') }
  }
  private endLine() {
    if (this.context && this.score) this.score.gain.setTargetAtTime(.9,this.context.currentTime,.18)
    this.gapMs = lineOf(this.state).pause_after_ms
    this.resetWall()
    this.patch({ phase:'gap' })
    this.tick()
  }
  private advance() {
    const s = this.state
    if (s.index + 1 < sequence(s).length) this.patch({ index:s.index+1 })
    else if (s.scene === 3 && s.segment === 'main') { this.patch({ phase:'choice' }); return }
    else if (s.scene === 5 && s.segment === 'main') { this.patch({ phase:'hug' }); return }
    else if (s.scene === scenes.length-1) { this.patch({ phase:'finale' }); this.accent('final-warm-chord', .50); return }
    else this.patch({ scene:s.scene+1, index:0, segment:'main' })
    void this.playLine()
  }
  choose = (value: 'quiet' | 'silly') => {
    if (this.state.phase !== 'choice' || this.state.paused) return
    this.patch({ segment:value, index:0 })
    void this.playLine()
    this.accent('warm-chime', .37)
  }
  hug = () => {
    if (this.state.phase !== 'hug' || this.state.paused) return
    if (this.state.repeatHug) {
      this.resetWall()
      this.patch({ phase:'afterhug' })
      this.tick()
    } else {
      this.patch({ segment:'done', index:0 })
      void this.playLine()
    }
    this.accent('final-warm-chord', .48)
  }
  hugAgain = () => { if (this.state.phase === 'finale') this.patch({ phase:'hug', repeatHug:true, scene:5, segment:'main', index:0 }) }
  stay = () => { if (this.state.phase === 'finale') this.patch({ phase:'stay' }) }
  leaveStay = () => { if (this.state.phase === 'stay') this.patch({ phase:'finale' }) }
  pause = () => {
    if (this.state.phase === 'home' || this.state.paused) return
    this.wallPaused = performance.now()
    this.patch({ paused:true })
    cancelAnimationFrame(this.clock)
    if (this.context) void this.context.suspend().catch(() => {})
  }
  resume = async () => {
    if (!this.state.paused || document.hidden) return
    const id = this.revision
    try {
      if (!this.state.silent && this.context) await this.enableAudio()
      if (document.hidden || !this.state.paused || id !== this.revision) return
      this.wallStart += performance.now() - this.wallPaused
      this.patch({ paused:false })
      this.tick()
    } catch { this.patch({ paused:false }); this.fail('Браузер приостановил звук.') }
  }
  private async accent(name: string, volume: number) {
    if (!this.context || this.state.silent || this.state.muted || this.state.paused) return
    const id = this.revision
    try {
      const buffer = await this.buffer('audio/sfx/' + name + '.wav')
      if (id !== this.revision || this.state.paused) return
      const source = this.context.createBufferSource()
      const gain = this.context.createGain()
      gain.gain.value = volume
      source.buffer = buffer
      source.connect(gain).connect(this.score!)
      this.accents.add(source)
      source.onended = () => { this.accents.delete(source); source.disconnect(); gain.disconnect() }
      source.start()
    } catch { /* The voice carries the story when an optional effect is unavailable. */ }
  }
  private scoreLine(id: string) {
    if (this.state.paused || this.state.muted) return
    if (id === 's05_l01') void this.accent('soft-whoosh', .48)
    if (id === 's01_l04a' || id === 's02_l02') void this.accent('soft-pop', .55)
    // Original three-note motif. A short plucked answer for the cookies, a quiet open fifth for the hug.
    const motif = id === 's01_l01' ? [146.83,220,293.66] : id === 's02_l02' ? [392,329.63,293.66] : id === 's06_done_l01' ? [196,293.66] : []
    for (const [i, hz] of motif.entries()) {
      const ctx = this.context!
      const note = ctx.createOscillator(), gain = ctx.createGain()
      const t = ctx.currentTime + .04 + i*.19
      note.type = 'sine'
      note.frequency.value = hz
      gain.gain.setValueAtTime(.0001, t)
      gain.gain.exponentialRampToValueAtTime(.014, t+.04)
      gain.gain.exponentialRampToValueAtTime(.0001, t+1.1)
      note.connect(gain).connect(this.score!)
      this.accents.add(note)
      note.onended = () => { this.accents.delete(note); note.disconnect(); gain.disconnect() }
      note.start(t); note.stop(t+1.12)
    }
  }
}
export const film = new Film()
export type FilmState = ReturnType<typeof film.snapshot>
