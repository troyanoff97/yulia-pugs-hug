import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { CSSProperties } from 'react'
import { createRoot } from 'react-dom/client'
import { film, art, scenes, lineOf, lengthOf, warmArt } from './film'
import type { FilmState } from './film'
import story from './data/story.json'
import design from './data/art-direction.json'
import { Stage } from './Stage'
import './style.css'

const paths = {
  film:<><rect x="2" y="4" width="20" height="16" rx="2"/><path d="M6 4v16m12-16v16M2 9h4m-4 6h4m12-6h4m-4 6h4"/><path d="m10 9 4 3-4 3z" fill="currentColor" strokeWidth=".5"/></>,
  play:<path d="M7 4.5c0-.7.6-1 1.2-.7l12 7.4a1 1 0 0 1 0 1.6l-12 7.4c-.6.3-1.2 0-1.2-.7z" fill="currentColor" stroke="none"/>,
  pause:<><path d="M8 5v14m8-14v14" strokeWidth="3.8"/></>,
  on:<><path d="M11 4 5.8 8.5H3v7h2.8L11 20z"/><path d="M15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/></>,
  off:<><path d="M11 4 5.8 8.5H3v7h2.8L11 20zM16 9l6 6m0-6-6 6"/></>,
  cc:<><rect x="2" y="4" width="20" height="16" rx="3"/><path d="M10 9c-4-3-6 6-1 6l1-.6m8-5.4c-4-3-6 6-1 6l1-.6"/></>,
  calm:<><path d="M20 3C8 3 3 7 5.5 14.5c6 4.5 13-.2 14.5-11.5ZM4 21c1-5 4-8 10-12"/></>,
  heart:<path d="M20.3 5.7C18 3.4 14 3.9 12 7c-2-3.1-6-3.6-8.3-1.3-4.5 4.7 1.7 10.1 8.3 15.1 6.6-5 12.8-10.4 8.3-15.1Z"/>,
  repeat:<><path d="M4 9a8 8 0 1 1 .7 7M4 3v6h6"/></>,
  headphones:<><path d="M3 14v-3a9 9 0 0 1 18 0v3"/><rect x="3" y="12" width="4" height="8" rx="1.5"/><rect x="17" y="12" width="4" height="8" rx="1.5"/></>,
  clock:<><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></>,
  paw:<><path d="M7 14c1.4-1 2.2-4 5-4s3.8 3 5 4c3.6 3.4.5 7.2-3 5.5-1.6-.7-2.4-.7-4 0C6.2 21.2 3.6 17.4 7 14Z"/><ellipse cx="4.5" cy="9" rx="1.7" ry="2.4" transform="rotate(-25 4.5 9)"/><ellipse cx="9.5" cy="5" rx="1.6" ry="2.4"/><ellipse cx="15" cy="5" rx="1.6" ry="2.4"/><ellipse cx="20" cy="9" rx="1.7" ry="2.4" transform="rotate(25 20 9)"/></>,
}
function Icon({name, size=20}: {name: keyof typeof paths, size?:number}) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>
}
const pretty = design.start_screen
function Poster() {
  const title = pretty.title.split('. ')
  return <main className="poster shell">
    <div className="poster-screen">
      <img className="cover" src={art('cover-pugs')} alt="Бублик с оранжевым сердечком и Уголёк под одним пледом" fetchPriority="high"/>
      <div className="poster-fade"/>
      <div className="poster-copy">
        <div className="eyebrow"><i/>Романтическая кинокомедия</div>
        <h1>{title[0]}.<br/><em>{title[1]}</em></h1>
        <p className="description">{pretty.subtitle}.</p>
        <div className="start-actions">
          <button className="primary" onClick={() => film.start()}><Icon name="play" size={19}/>{pretty.primary_action}</button>
          <button className="silent-action" onClick={() => film.start(true)}><Icon name="cc" size={19}/>{pretty.silent_action}</button>
        </div>
        <p className="tip"><Icon name="headphones" size={16}/>{pretty.sound_hint}.</p>
      </div>
      <i className="corner tl"/><i className="corner tr"/><i className="corner bl"/><i className="corner br"/>
    </div>
    <div className="ticket">
      <div className="ticket-main"><div className="ticket-title"><Icon name="film" size={24}/><span className="micro">В главных ролях</span></div>
        <div className="credits">{story.characters.map(c => <span className="credit" key={c.id}><i className={'cast-dot '+c.id}/>{c.name}</span>)}</div>
      </div>
      <div className="ticket-stub"><Icon name="heart" size={23}/><div><span className="micro">Билет для</span><strong>{design.recipient==='Юленька' ? 'Юленьки' : design.recipient}</strong></div><span className="barcode" aria-hidden="true"/></div>
    </div>
  </main>
}

function chunks(text:string) {
  const phrases=text.match(/[^.!?…]+[.!?…]*[»”]?/gu) ?? [text]
  const result:string[]=[]
  for (const phrase of phrases) {
    let part=''
    for (const word of phrase.trim().split(/\s+/)) {
      if (part.length + word.length > 62) { result.push(part); part='' }
      part += (part ? ' ' : '') + word
    }
    if (part) {
      const prev=result[result.length-1]
      if (prev && prev.length+part.length<56) result[result.length-1]+=' '+part
      else result.push(part)
    }
  }
  return result
}
function Subtitle({s}: {s:FilmState}) {
  const line=lineOf(s)
  const parts=chunks(line.text)
  const [position,setPosition]=useState(0)
  useEffect(() => {
    const update=() => setPosition(Math.min(.999,film.elapsed()/lengthOf(line)))
    update()
    if (s.phase!=='line' || s.paused) return
    const timer=window.setInterval(update,80)
    return () => clearInterval(timer)
  },[s.phase,line,s.paused])
  let limit=0
  const total=parts.reduce((n,p)=>n+p.length,0)
  const caption=parts.find(p => {limit+=p.length;return position<limit/total}) ?? parts.at(-1)
  return <div className="subtitle" data-line={line.id}>
    <span className="speaker"><i className={'cast-dot '+line.speaker}/>{story.characters.find(c=>c.id===line.speaker)?.name}</span>
    <p aria-hidden="true">{caption}</p><span className="sr" aria-live="polite">{line.text}</span>
  </div>
}
function Hold({setHold}: {setHold:(value:number)=>void}) {
  const frame=useRef(0)
  const cancel=() => {cancelAnimationFrame(frame.current);frame.current=0;setHold(0)}
  useEffect(() => cancel,[])
  return <div className="interaction">
    <h3>{scenes[5].interaction!.prompt}</h3>
    <div className="options"><button className="holdbtn" onContextMenu={e=>e.preventDefault()}
      onPointerDown={e=>{
        if (frame.current || e.button!==0) return
        e.currentTarget.setPointerCapture(e.pointerId)
        const start=performance.now()
        const tick=()=>{const n=Math.min(1,(performance.now()-start)/2000);setHold(n)
          if(n>=1){frame.current=0;film.hug()}else frame.current=requestAnimationFrame(tick)}
        frame.current=requestAnimationFrame(tick)
      }} onKeyDown={e=>{if (e.key==='Enter' || e.key===' ') {e.preventDefault();film.hug()}}}
      onPointerUp={cancel} onPointerCancel={cancel} onLostPointerCapture={cancel}>
      <Icon name="paw"/>Удерживать 2 секунды</button>
      <button className="secondary" onClick={film.hug}>Обними меня</button></div>
  </div>
}
function Player({s}: {s:FilmState}) {
  const [hold,setHold]=useState(0)
  const isEnd=['finale','stay','afterhug'].includes(s.phase) || s.repeatHug
  const scene=scenes[s.scene]
  const host=useRef<HTMLElement>(null)
  useEffect(()=>{
    if (s.paused || ['choice','hug','finale','stay','error'].includes(s.phase)) host.current?.querySelector<HTMLButtonElement>('.panel button')?.focus({preventScroll:true})
  },[s.phase,s.paused])
  return <main className="player shell" ref={host} style={{'--hold':hold} as CSSProperties}>
    <div className="scene-heading">
      <div><span className="micro">{isEnd ? 'После титров' : 'Сцена '+String(s.scene+1).padStart(2,'0')+' / 08'}</span>
        <h2>{isEnd ? (s.phase==='stay'?'Посидеть с мопсами':'Под одним пледом') : scene.title}</h2></div>
      <div className="progress" aria-label={'Сцена '+(isEnd?8:s.scene+1)+' из 8'}>{scenes.map((sc,i)=><i key={sc.id} className={i<=(isEnd?7:s.scene)?'lit':''}/>)}</div>
    </div>
    <Stage s={s} hold={hold}/>
    <section className="panel" aria-label="Субтитры и действия">
      {s.paused ? <div className="interaction"><h3>На паузе</h3><button className="primary" onClick={film.resume}><Icon name="play"/>Продолжить</button></div>
      : s.phase==='error' ? <div className="interaction" role="alert"><h3>{s.error}</h3><div className="options"><button className="secondary" onClick={film.retry}>Попробовать снова</button>
        {!s.error.includes('рисунки') && <button className="secondary" onClick={film.withoutSound}>Продолжить с субтитрами</button>}</div></div>
      : s.phase==='choice' ? <div className="interaction"><h3>{scene.interaction!.prompt}</h3><div className="options">{scene.interaction!.choices!.map(c=>
        <button className="secondary" key={c.id} onClick={()=>film.choose(c.id as 'quiet'|'silly')}>{c.label}</button>)}</div></div>
      : s.phase==='hug' ? <Hold setHold={setHold}/>
      : s.phase==='finale' ? <div className="letter"><h3>{story.finale.headline}</h3><p>{story.finale.text}</p><em>{story.finale.signature}</em>
        <div className="options">{story.finale.buttons.map((b,i)=><button className={i===0?'primary':'secondary'} onClick={[film.hugAgain,film.stay,()=>film.start()][i]} key={b.id}>{b.label}</button>)}</div></div>
      : s.phase==='stay' ? <div className="interaction"><button className="secondary" onClick={film.leaveStay}>К письму Дани</button></div>
      : s.phase==='afterhug' ? <div className="interaction"><Icon name="heart" size={28}/></div>
      : s.phase==='loading' ? <div className="loading"><i/>Готовим кадр…</div>
      : <Subtitle key={lineOf(s).id} s={s}/>}
    </section>
    <div className="transport"><button onClick={s.paused ? film.resume : film.pause}><Icon name={s.paused?'play':'pause'} size={17}/>{s.paused?'Продолжить':'Пауза'}</button>
      <button onClick={()=>film.start()}><Icon name="repeat" size={17}/>Сначала</button></div>
  </main>
}
function App() {
  const s=useSyncExternalStore(film.subscribe,film.snapshot)
  useEffect(()=>{void warmArt().catch(()=>{})},[])
  return <div className="app" data-reduced={s.reduced} data-paused={s.paused}>
    <header className="mast shell"><div className="brand"><span className="brandmark"><Icon name="film" size={22}/></span>Домашний кинотеатр</div>
      <div className="tools"><button aria-label="Спокойный режим" title="Спокойный режим" aria-pressed={s.reduced} onClick={film.toggleMotion}><Icon name="calm" size={18}/></button>
        <button className="sound" onClick={film.toggleMute} aria-pressed={!s.muted} aria-label={s.muted?'Включить звук':'Выключить звук'}><Icon name={s.muted?'off':'on'} size={17}/><span>Звук {s.muted?'выкл.':'вкл.'}</span></button></div>
    </header>
    {s.phase==='home'?<Poster/>:<Player s={s}/>}
    <footer className="shell footer"><span><i className="footer-line"/>Маленькое кино от Дани</span>
      <span>{['finale','stay'].includes(s.phase)?'Голоса синтетические. Соскучился по-настоящему.':<><Icon name="film" size={15}/>8 сцен</>}</span></footer>
  </div>
}
createRoot(document.getElementById('root')!).render(<App/>)
