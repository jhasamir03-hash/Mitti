import { X } from 'lucide-react'
import { useState } from 'react'
import { ARMOR_KINDS, ARMOR_NAMES, ITEMS } from '@/game/blocks'
import type { Engine, Snapshot } from '@/game/engine'
import { recipesAt } from '@/game/recipes'
import { ItemIcon } from './Hud'

const NAMES = { hand: 'Inventory', bench: 'Crafting Table', kiln: 'Kiln' }

export function Panel({ engine, s }: { engine: Engine; s: Snapshot }) {
  const at = s.panel!
  const [tab, setTab] = useState<'make' | 'set'>('make')
  const [from, setFrom] = useState<number | null>(null)
  const list = recipesAt(at)
  // what you can make right now comes first
  const ready = list.filter((r) => engine.inv.can(r))
  const rows = [...ready, ...list.filter((r) => !ready.includes(r))]
  const picked = from !== null ? s.slots[from] : null

  const tap = (i: number) => {
    if (from === null) {
      const slot = s.slots[i]
      if (!slot) return
      if (ITEMS.get(slot.id)!.armor) {
        engine.equipArmor(i)
        return
      }
      setFrom(i)
    } else {
      if (from !== i) engine.move(from, i)
      setFrom(null)
    }
  }
  const slot = (i: number) => (
    <button key={i} className={`slot ${from === i ? 'on' : ''}`} aria-label={s.slots[i] ? ITEMS.get(s.slots[i]!.id)!.name : 'Empty'} aria-pressed={from === i} onClick={() => tap(i)}>
      <ItemIcon engine={engine} slot={s.slots[i]} />
    </button>
  )
  const gear = (k: number) => {
    const kind = ARMOR_KINDS[k]
    const worn = s.armor[k]
    return (
      <div className="gear-piece" key={kind}>
        <button
          className={`slot gear-slot ${worn ? 'on' : ''}`}
          aria-label={worn ? `${ARMOR_NAMES[kind]}: ${ITEMS.get(worn.id)!.name}. Take off` : `${ARMOR_NAMES[kind]}: empty`}
          onClick={() => engine.unequipArmor(k)}
        >
          <ItemIcon engine={engine} slot={worn} />
        </button>
        <span className="gear-label">{ARMOR_NAMES[kind]}</span>
      </div>
    )
  }

  return (
    <div className="veil" onPointerDown={(e) => e.target === e.currentTarget && engine.close()}>
      <section className="panel" role="dialog" aria-modal="true" aria-label={NAMES[at]}>
        <header>
          <h2>{NAMES[at]}</h2>
          <nav>
            <button aria-pressed={tab === 'make'} onClick={() => setTab('make')}>{at === 'kiln' ? 'Cook' : 'Craft'}</button>
            <button aria-pressed={tab === 'set'} onClick={() => setTab('set')}>Settings</button>
          </nav>
          <button className="close" aria-label="Close" onClick={() => engine.close()}><X /></button>
        </header>
        <div className="cols">
          <div className="bag">
            <div className="kit">
              <div className="kit-head">
                <h3>Armor</h3>
                <span className="guard">Protection <b>{s.defense}</b></span>
              </div>
              <div className="gear-row">{ARMOR_KINDS.map((_, k) => gear(k))}</div>
            </div>
            <p className="hint">
              {picked ? `${ITEMS.get(picked.id)!.name}: now tap where to put it.` : 'Tap an item to move it. Tap a piece of armor to wear it.'}
            </p>
            <h3 className="bag-title">Backpack</h3>
            <div className="grid">{Array.from({ length: 30 }, (_, i) => slot(i + 10))}</div>
            <h3 className="bag-title hot">Hotbar</h3>
            <div className="grid mine">{Array.from({ length: 10 }, (_, i) => slot(i))}</div>
          </div>
          {tab === 'make' ? (
            <div className="make">
              {at === 'hand' && <p className="hint">To craft tools and armor, make a Crafting Table, place it on the ground and tap it.</p>}
              <ul>
                {rows.map((r) => {
                  const ok = ready.includes(r)
                  return (
                    <li key={`${r.at}${r.out}-${r.need.length}-${r.n}`}>
                      <button className="recipe" disabled={!ok} onClick={() => engine.craft(r)}>
                        <span className="art"><img src={engine.icons[r.out]} alt="" draggable={false} />{r.n > 1 && <b>{r.n}</b>}</span>
                        <span className="what">
                          <strong>{ITEMS.get(r.out)!.name}</strong>
                          <small>
                            {r.need.map((q) => {
                              const have = engine.inv.count(q)
                              return (
                                <span key={q.any[0]} className={have >= q.n ? 'have' : 'miss'}>
                                  <img src={engine.icons[q.any[0]]} alt="" draggable={false} />
                                  {q.label ?? ITEMS.get(q.any[0])!.name} {Math.min(have, q.n)}/{q.n}
                                </span>
                              )
                            })}
                          </small>
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
          ) : (
            <div className="make opts">
              <label>
                <span>View distance <output>{s.settings.view * 16} blocks</output></span>
                <input type="range" min={3} max={12} value={s.settings.view} onChange={(e) => engine.setSettings({ view: +e.target.value })} />
              </label>
              <label>
                <span>Look sensitivity <output>{s.settings.look.toFixed(1)}</output></span>
                <input type="range" min={0.4} max={2.4} step={0.1} value={s.settings.look} onChange={(e) => engine.setSettings({ look: +e.target.value })} />
              </label>
              <label className="tick">
                <input type="checkbox" checked={s.settings.shadows} onChange={(e) => engine.setSettings({ shadows: e.target.checked })} />Shadows
              </label>
              <label className="tick">
                <input type="checkbox" checked={s.settings.sound} onChange={(e) => engine.setSettings({ sound: e.target.checked })} />Sound and music
              </label>
              <p className="hint">If your phone gets warm or the game stutters, lower the view distance and turn off shadows. Your world saves on this device automatically.</p>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
