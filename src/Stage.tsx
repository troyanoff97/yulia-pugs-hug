import { useEffect, useRef } from 'react'
import type { CSSProperties } from 'react'
import motion from './data/motion.json'
import { art, film, lineOf, recordings } from './film'
import type { FilmState } from './film'

const clips = new Map(motion.clips.map(clip => [clip.id, clip]))
type Clip = typeof motion.clips[number]
const actors = ['bublik','ugolyok'] as const
const petnames: Record<string,string[]> = { s03_l01:['солнышко'], s03_l03:['зая','пуська','писька'], s03_l05:['вредная жопа','моя любимая'] }

function frames(clip: Clip, width: number, mirror: number, amount: number, reduced: boolean): Keyframe[] {
  if (reduced) {
    const mode = clip.reduced_motion.mode
    if (mode === 'opacity_only') return [{opacity:.15},{opacity:1}]
    if (mode === 'minimal_transform') return clip.keyframes.map(k => ({offset:k.offset, transform:'translateY('+ k.translateY*.04 +'px)'}))
    return []
  }
  return clip.keyframes.map(k => {
    const x = k.translateX * width / 300 * mirror * amount, y = k.translateY * width / 300 * amount
    const scaleX = 1 + (k.scaleX - 1) * amount, scaleY = 1 + (k.scaleY - 1) * amount
    return {offset:k.offset, transform:`translate(${x}px,${y}px) rotate(${k.rotate * mirror * amount}deg) scale(${scaleX},${scaleY})`}
  })
}
function animate(el: HTMLElement | null | undefined, id: string, width: number, mirror: number, amount: number, reduced: boolean, delay = 0, loop = false) {
  if (!el) return
  el.getAnimations().forEach(a => a.cancel())
  const clip = clips.get(id)!
  const keys = frames(clip, width, mirror, amount, reduced)
  if (!keys.length) return
  return el.animate(keys, {duration:reduced ? clip.reduced_motion.duration_ms : clip.duration_ms,
    iterations:loop ? Infinity : 1, easing:'ease-in-out', delay, fill:delay ? 'backwards' : 'none'})
}
function Pug({name}: {name: typeof actors[number]}) {
  return <div className={'pug ' + name} data-actor={name}>
    <div className="ground-shadow" />
    <div className="pug-action"><div className="pug-breath"><div className="pug-talk" data-face="idle">
      {['idle','talk','blink'].map(frame => <img key={frame} className={'frame f-' + frame} src={art(name+'-'+frame)} alt="" draggable="false" />)}
    </div></div></div>
  </div>
}
export function Stage({s, hold}: {s: FilmState, hold: number}) {
  const root = useRef<HTMLDivElement>(null)
  const line = lineOf(s)
  const final = ['finale','stay','afterhug'].includes(s.phase)
  const joined = final || (s.scene === 5 && s.segment === 'done')
  const quiet = s.scene >= 6 || s.segment === 'quiet'
  const tags = petnames[line.id] ?? []
  useEffect(() => {
    const el = root.current!
    const amount = quiet ? .35 : 1
    for (const [i,name] of actors.entries()) {
      const pug = el.querySelector<HTMLElement>('.'+name)!
      const breathing = animate(pug.querySelector('.pug-breath'),quiet ? 'cozy_loop' : 'idle_breath',pug.clientWidth,1,amount,s.reduced,0,true)
      if (breathing && i) {breathing.currentTime=1270; breathing.playbackRate=.92}
    }
    if (joined) animate(el.querySelector('.shared-breath'),'cozy_loop',300,1,.65,s.reduced,0,true)
  }, [s.run,s.reduced,quiet,joined])

  useEffect(() => {
    const el = root.current!
    if (s.phase !== 'line' && s.phase !== 'gap' && s.phase !== 'afterhug') return
    const at = s.phase === 'gap' ? 'line_end' : 'line_start'
    const cues = motion.scene_cues.filter(cue => cue.line_id === line.id && cue.at === at)
    const width = el.querySelector<HTMLElement>('.pug')!.clientWidth
    if (s.phase === 'afterhug') animate(el.querySelector('.shared-action'),'hug_merge',width,1,1,s.reduced)
    for (const [i,name] of actors.entries()) {
      const pug = el.querySelector<HTMLElement>('.'+name)!
      const mouth = pug.querySelector<HTMLElement>('.pug-talk')!
      mouth.getAnimations().forEach(a => a.cancel())
      if (joined) continue
      const talk = cues.find(c => c.clip_id === 'talk' && c.target === name)
      if (talk) animate(mouth,'talk',width,1,quiet ? .2 : .65,s.reduced,0,true)
      const event = cues.find(c => [name,'both'].includes(c.target) && !['talk','idle_breath','blink'].includes(c.clip_id))
      let id = event?.clip_id
      if (!id && s.phase === 'line' && line.speaker !== name && !quiet) id = 'listener_reaction'
      const act = pug.querySelector<HTMLElement>('.pug-action')!
      if (id === 'comedic_freeze') {
        const freeze = act.animate([{outlineOffset:'0px'},{outlineOffset:'0px'}],{duration:clips.get(id)!.duration_ms})
        freeze.id = 'freeze'
      } else if (id) {
        const mirror = ['look_to_partner','waddle_entrance','listener_reaction'].includes(id) && i ? -1 : 1
        animate(act,id,width,mirror,quiet ? .42 : 1,s.reduced,id === 'waddle_entrance' && i ? 125 : id === 'listener_reaction' ? 220 : 0)
      }
      if (line.id === 's05_l03' && name === 'ugolyok' && s.phase === 'line' && !s.reduced) {
        act.animate([0,-1,1,-.6,0].map((n,i) => ({offset:i/4,transform:`translate(${n*4}px,${-Math.abs(n)*3}px) rotate(${n*2.8}deg)`})),{duration:780,easing:'ease-in-out'})
      }
    }
    for (const cue of cues) {
      if (cue.clip_id === 'cookie_toss') animate(el.querySelector('.cookie'),cue.clip_id,width,1,1,s.reduced)
      if (cue.clip_id === 'petname_float') el.querySelectorAll<HTMLElement>('.name-tag').forEach((tag,i) => animate(tag,cue.clip_id,width,1,1,s.reduced,i*135))
      if (cue.clip_id === 'hug_merge') animate(el.querySelector('.shared-action'),cue.clip_id,width,1,1,s.reduced)
    }
  },[line.id,s.phase,s.run,s.reduced,joined,quiet])

  useEffect(() => {
    const el = root.current!
    el.getAnimations({subtree:true}).forEach(a => { if (s.paused) a.pause(); else if (a.playState === 'paused') a.play() })
    if (s.paused) el.querySelectorAll<HTMLElement>('.pug-talk').forEach(face => { face.dataset.face = 'idle' })
  }, [s.paused,s.phase,s.reduced,quiet,joined])
  useEffect(() => {
    let raf = 0, t = 0, prev = performance.now()
    const pugs = actors.map((name, i) => {
      const actor = root.current!.querySelector<HTMLElement>('.'+name)!
      return {name, next:2500+i*1700, face:actor.querySelector<HTMLElement>('.pug-talk')!, breath:actor.querySelector<HTMLElement>('.pug-breath')!, act:actor.querySelector<HTMLElement>('.pug-action')!}
    })
    const draw = (now: number) => {
      const st = film.snapshot()
      if (!st.paused && !document.hidden) {
        t += Math.min(100,now-prev)
        const l = lineOf(st), time = film.elapsed()
        const env = recordings[l.id]?.envelope
        for (const pug of pugs) {
          const freeze = pug.act.getAnimations().some(a => a.id === 'freeze')
          const breath = pug.breath.getAnimations()[0]
          if (freeze && breath?.playState === 'running') breath.pause()
          if (!freeze && breath?.playState === 'paused') breath.play()
          if (t > pug.next+145) pug.next=t+3500+Math.random()*3000
          const syllable = env ? (env[Math.floor(time*20)] ?? 0) > .19 : true
          const cycle = time % .28
          const speaks = st.phase==='line' && l.speaker===pug.name && syllable && cycle < .176
          pug.face.dataset.face = t >= pug.next && !freeze ? 'blink' : speaks ? 'talk' : 'idle'
        }
      }
      prev=now
      raf=requestAnimationFrame(draw)
    }
    raf=requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  },[s.run])
  return <div className={'stage' + (joined ? ' joined' : '') + (quiet ? ' quiet' : '')} ref={root}
    style={{'--hold':hold,backgroundImage:'url("'+art('cozy-room')+'")'} as CSSProperties}
    role="img" aria-label={joined ? 'Бублик и Уголёк обнялись под общим пледом' : 'Бублик с сердечком и Уголёк в красном шарфе сидят на диване'}>
    <div className="stage-shade" /><div className="warmth" />
    <div className="cast">{actors.map(name => <Pug key={name} name={name} />)}</div>
    <div className="shared"><div className="shared-action"><div className="shared-breath"><img src={art('pugs-hug')} alt="" /></div></div></div>
    {s.scene === 1 && line.id >= 's02_l02' && <div className="saucer"><i className="cookie" /></div>}
    {!!tags.length && <div key={line.id} className="names">{tags.map(tag => <span className="name-tag" key={tag}>{tag}</span>)}</div>}
    {s.phase === 'line' && ['s05_l01','s05_l04','s06_l01'].includes(line.id) && <i key={line.id} className={'nuzzle '+line.speaker} />}
    <i className="corner tl"/><i className="corner tr"/><i className="corner bl"/><i className="corner br"/>
  </div>
}
