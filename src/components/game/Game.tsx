import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { Engine } from '@/game/engine'
import { Hud } from './Hud'
import { InstallButton } from './Install'
import { Panel } from './Panel'
import './game.css'

export function Game() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [engine, setEngine] = useState<Engine | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let e: Engine | null = null
    let gone = false
    // the engine needs WebGL and a worker, so it never enters the server bundle
    if (!import.meta.env.SSR)
      import('@/game/engine')
        .then((m) => {
          if (gone || !canvas.current) return
          e = new m.Engine(canvas.current)
          setEngine(e)
        })
        .catch((err: unknown) => {
          console.error(err)
          setFailed(true)
        })
    return () => {
      gone = true
      e?.dispose()
    }
  }, [])

  return (
    <main className="mitti">
      <canvas ref={canvas} aria-label="Mitti ki 3D duniya" />
      {failed ? <Trouble /> : engine ? <Screens engine={engine} /> : <Title progress={0} />}
    </main>
  )
}

function Screens({ engine }: { engine: Engine }) {
  const s = useSyncExternalStore(engine.subscribe, engine.snapshot, engine.snapshot)
  if (s.phase === 'error') return <Trouble />
  if (s.phase === 'loading' || s.phase === 'menu')
    return <Title progress={s.phase === 'menu' ? 1 : s.progress} saved={s.saved} touch={s.touch} onPlay={() => engine.play()} onNew={() => engine.newWorld()} />
  return (
    <>
      <Hud engine={engine} s={s} />
      {s.panel && <Panel engine={engine} s={s} />}
      {s.phase === 'dead' && (
        <div className="death-screen" role="dialog" aria-modal="true" aria-labelledby="death-title">
          <div className="death-panel">
            <h2 id="death-title">You Died!</h2>
            <p className="death-score">Score: {engine.score}</p>
            <button className="death-primary" onClick={() => engine.respawn()}>Respawn</button>
            <button className="death-secondary" onClick={() => engine.returnToTitle()}>Title screen</button>
          </div>
        </div>
      )}
    </>
  )
}

function Trouble() {
  return (
    <div className="over">
      <h2>Duniya nahi khul payi</h2>
      <p>Is browser mein WebGL 2 chahiye. Chrome ya Safari ka naya version try karein, phir page reload karein.</p>
      <button className="big" onClick={() => location.reload()}>Reload karo</button>
    </div>
  )
}

interface TitleProps {
  progress: number
  saved?: boolean
  touch?: boolean
  onPlay?: () => void
  onNew?: () => void
}
function Title({ progress, saved, touch, onPlay, onNew }: TitleProps) {
  const [sure, setSure] = useState(false)
  const ready = progress >= 1
  return (
    <div className="title">
      <div className="title-in">
        <h1>Mitti</h1>
        <p className="lede">Haath se bani ek poori duniya. Todo, banao, ghoomo, aur raat hone se pehle ghar bana lo.</p>
        {ready ? (
          <div className="row">
            <button className="big" onClick={onPlay}>{saved ? 'Khel jaari rakho' : 'Khelna shuru karo'}</button>
            {saved && (
              <button className="plain" onClick={() => (sure ? onNew?.() : setSure(true))}>
                {sure ? 'Pakka? Purani duniya mit jayegi' : 'Nayi duniya'}
              </button>
            )}
            <InstallButton />
          </div>
        ) : (
          <div className="load" role="progressbar" aria-label="Duniya ban rahi hai" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
            <i style={{ transform: `scaleX(${0.04 + progress * 0.96})` }} />
            <span>Duniya ban rahi hai</span>
          </div>
        )}
        {ready && (
          <p className="how">
            {touch
              ? 'Tap: rakho ya maaro. Daba ke rakho: todo. Ungli ghumao: chaaron taraf dekho. Kaali Shila se chaukhat bana kar Agni Paththar se narak ka dwar jalao.'
              : 'WASD chalo, Space koodo, Shift jhuko, V camera, E saamaan. Left click todo, right click rakho. Kaali Shila ka chaukhat bana kar Agni Paththar se Narak dwar jalao; Ant Netra se stronghold dhoondho.'}
          </p>
        )}
      </div>
    </div>
  )
}
