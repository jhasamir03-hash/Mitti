import { ChevronsDown, ChevronsUp, Ellipsis, Moon, Sun, SwitchCamera } from 'lucide-react'
import { useRef, useState } from 'react'
import { ITEMS, TIER_USES } from '@/game/blocks'
import type { Engine, Snapshot } from '@/game/engine'
import type { Slot } from '@/game/inventory'

export function ItemIcon({ engine, slot }: { engine: Engine; slot: Slot | null }) {
  if (!slot) return null
  const it = ITEMS.get(slot.id)!
  const full = it.tool ? TIER_USES[it.tier!] : 0
  const left = full ? (slot.dur ?? full) / full : 1
  return (
    <>
      <img src={engine.icons[slot.id]} alt={it.name} draggable={false} />
      {slot.n > 1 && <b>{slot.n}</b>}
      {left < 1 && <em style={{ transform: `scaleX(${Math.max(0.05, left)})`, background: left > 0.4 ? '#8fbf4d' : '#e2572f' }} />}
    </>
  )
}

function Joystick({ engine }: { engine: Engine }) {
  const base = useRef<HTMLDivElement>(null)
  const id = useRef<number | null>(null)
  const [k, setK] = useState({ x: 0, y: 0 })
  const put = (e: React.PointerEvent) => {
    const r = base.current!.getBoundingClientRect(), R = r.width / 2
    let x = (e.clientX - r.left - R) / (R * 0.72), y = (e.clientY - r.top - R) / (R * 0.72)
    const l = Math.hypot(x, y)
    if (l > 1) {
      x /= l
      y /= l
    }
    setK({ x: x * R * 0.6, y: y * R * 0.6 })
    const dead = l < 0.14
    engine.setStick(dead ? 0 : x, dead ? 0 : -y)
  }
  const end = (e: React.PointerEvent) => {
    if (e.pointerId !== id.current) return
    id.current = null
    setK({ x: 0, y: 0 })
    engine.setStick(0, 0)
  }
  return (
    <div
      ref={base} className="stick" role="application" aria-label="Chalne ke liye joystick"
      onPointerDown={(e) => {
        if (id.current !== null) return
        id.current = e.pointerId
        e.currentTarget.setPointerCapture(e.pointerId)
        put(e)
      }}
      onPointerMove={(e) => e.pointerId === id.current && put(e)}
      onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
    >
      <i style={{ transform: `translate(${k.x}px, ${k.y}px)` }} />
    </div>
  )
}

function Bar({ v, max, kind, label }: { v: number; max: number; kind: string; label: string }) {
  return (
    <div className={`bar ${kind}`} role="meter" aria-label={label} aria-valuenow={v} aria-valuemin={0} aria-valuemax={max}>
      <i style={{ transform: `scaleX(${v / max})` }} />
      <span>{label}</span>
    </div>
  )
}

const DIM_NAMES = { overworld: 'Prithvi', nether: 'Narak', end: 'Ant Dweep' } as const

export function Hud({ engine, s }: { engine: Engine; s: Snapshot }) {
  const stop = (e: React.SyntheticEvent) => e.preventDefault()
  return (
    <div className={`hud ${s.panel ? 'is-under' : ''}`} onContextMenu={stop}>
      <div className="portal-veil" style={{ opacity: s.portal * 0.95 }} aria-hidden="true" />
      {s.hurt > 0 && <div key={s.hurt} className="ouch" />}
      {s.cam === 0 && !s.touch && <div className="cross" />}
      <div className="info">
        <strong>{s.night ? <Moon size={17} /> : <Sun size={17} />}{s.clock}</strong>
        <span className="dim-tag">{DIM_NAMES[s.dimension]}</span>
        <span>{s.biome}</span>
        <span>Din {s.day}</span>
      </div>
      {s.boss && (
        <div className="boss" role="meter" aria-label={s.boss.name} aria-valuenow={s.boss.hp} aria-valuemin={0} aria-valuemax={s.boss.max}>
          <strong>{s.boss.name}</strong>
          <div className="boss-track"><i style={{ transform: `scaleX(${Math.max(0, s.boss.hp / s.boss.max)})` }} /></div>
        </div>
      )}
      {s.travel && (
        <div className="travel" role="status" aria-live="polite">
          <p className="travel-kicker">Duniya badal rahi hai</p>
          <h2>{s.travel.name}</h2>
          <div className="load" role="progressbar" aria-label={`${s.travel.name} khul rahi hai`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(s.travel.progress * 100)}>
            <i style={{ transform: `scaleX(${0.05 + s.travel.progress * 0.95})` }} />
            <span>Rasta khul raha hai</span>
          </div>
        </div>
      )}
      <button className="round cam" aria-label="Camera badlo" onClick={() => engine.switchCam()}>
        <SwitchCamera />
      </button>

      <Joystick engine={engine} />
      <div className="acts">
        <button
          className="round jump" aria-label="Koodo"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            engine.setJump(true)
          }}
          onPointerUp={() => engine.setJump(false)} onPointerCancel={() => engine.setJump(false)} onLostPointerCapture={() => engine.setJump(false)}
        >
          <ChevronsUp />
        </button>
        <button className="round" aria-label="Jhuko" aria-pressed={s.crouch} onClick={() => engine.toggleCrouch()}>
          <ChevronsDown />
        </button>
      </div>

      <div className="foot">
        <div className="say" aria-live="polite">{s.toast && <span key={s.toast}>{s.toast}</span>}</div>
        <div className="bars">
          <Bar v={s.hp} max={20} kind="hp" label="Jaan" />
          {s.air < 10 && <Bar v={s.air} max={10} kind="air" label="Saans" />}
          <Bar v={s.food} max={20} kind="food" label="Bhook" />
        </div>
        <div className="belt">
          <div className="ten">
            {s.slots.slice(0, 10).map((slot, i) => (
              <button
                key={i} className={`slot ${i === s.sel ? 'on' : ''}`} aria-pressed={i === s.sel}
                aria-label={`Khana ${i + 1}: ${slot ? ITEMS.get(slot.id)!.name : 'khaali'}`} onPointerDown={() => engine.select(i)}
              >
                <ItemIcon engine={engine} slot={slot} />
              </button>
            ))}
          </div>
          <button className="slot dots" aria-label="Saamaan kholo" onClick={() => engine.open('hand')}>
            <Ellipsis />
          </button>
        </div>
      </div>
    </div>
  )
}
