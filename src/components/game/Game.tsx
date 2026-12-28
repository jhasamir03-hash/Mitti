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
      <canvas ref={canvas} aria-label="Mitti 3D world" />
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
      <h2>The world could not load</h2>
      <p>This browser needs WebGL 2. Try a newer version of Chrome or Safari, then reload the page.</p>
      <button className="big" onClick={() => location.reload()}>Reload</button>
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
        <p className="lede">A whole world shaped by hand. Break, build, explore — and put a roof over your head before night falls.</p>
        {ready ? (
          <div className="row">
            <button className="big" onClick={onPlay}>{saved ? 'Continue playing' : 'Start playing'}</button>
            {saved && (
              <button className="plain" onClick={() => (sure ? onNew?.() : setSure(true))}>
                {sure ? 'Sure? Your old world will be deleted' : 'New world'}
              </button>
            )}
            <InstallButton />
          </div>
        ) : (
          <div className="load" role="progressbar" aria-label="Building the world" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
            <i style={{ transform: `scaleX(${0.04 + progress * 0.96})` }} />
            <span>Building the world</span>
          </div>
        )}
        {ready && (
          <p className="how">
            {touch
              ? 'Tap: place or hit. Hold: mine. Drag: look around. You start with empty hands — gather wood, craft tools, then build an obsidian frame and light it with a Fire Starter to open the Nether.'
              : 'WASD to move, Space to jump, Shift to crouch, V to change camera, E for inventory. Left click to break, right click to place. You start with empty hands — gather wood and craft your first tools. Build an obsidian frame and light it with a Fire Starter to open the Nether; use an Eye of Ender to find the stronghold.'}
          </p>
        )}
      </div>
    </div>
  )
}
