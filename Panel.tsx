import { X } from 'lucide-react'
import { useState } from 'react'
import { ITEMS } from '@/game/blocks'
import type { Engine, Snapshot } from '@/game/engine'
import { recipesAt } from '@/game/recipes'
import { ItemIcon } from './Hud'

const NAMES = { hand: 'Saamaan', bench: 'Karigar Mez', kiln: 'Bhatti' }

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
      if (s.slots[i]) setFrom(i)
    } else {
      engine.move(from, i)
      setFrom(null)
    }
  }
  const slot = (i: number) => (
    <button key={i} className={`slot ${from === i ? 'on' : ''}`} aria-label={s.slots[i] ? ITEMS.get(s.slots[i]!.id)!.name : 'Khaali'} aria-pressed={from === i} onClick={() => tap(i)}>
      <ItemIcon engine={engine} slot={s.slots[i]} />
    </button>
  )

  return (
    <div className="veil" onPointerDown={(e) => e.target === e.currentTarget && engine.close()}>
      <section className="panel" role="dialog" aria-modal="true" aria-label={NAMES[at]}>
        <header>
          <h2>{NAMES[at]}</h2>
          <nav>
            <button aria-pressed={tab === 'make'} onClick={() => setTab('make')}>{at === 'kiln' ? 'Pakao' : 'Banao'}</button>
            <button aria-pressed={tab === 'set'} onClick={() => setTab('set')}>Settings</button>
          </nav>
          <button className="close" aria-label="Band karo" onClick={() => engine.close()}><X /></button>
        </header>
        <div className="cols">
          <div className="bag">
            <p className="hint">{picked ? `${ITEMS.get(picked.id)!.name}: ab jagah chuno` : 'Cheez par tap karo, phir nayi jagah par.'}</p>
            <div className="grid">{Array.from({ length: 30 }, (_, i) => slot(i + 10))}</div>
            <div className="grid mine">{Array.from({ length: 10 }, (_, i) => slot(i))}</div>
          </div>
          {tab === 'make' ? (
            <div className="make">
              {at === 'hand' && <p className="hint">Auzaar banane ke liye Karigar Mez banao, zameen par rakho aur us par tap karo.</p>}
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
                <span>Kitni door tak dikhe <output>{s.settings.view * 16} block</output></span>
                <input type="range" min={3} max={12} value={s.settings.view} onChange={(e) => engine.setSettings({ view: +e.target.value })} />
              </label>
              <label>
                <span>Dekhne ki raftaar <output>{s.settings.look.toFixed(1)}</output></span>
                <input type="range" min={0.4} max={2.4} step={0.1} value={s.settings.look} onChange={(e) => engine.setSettings({ look: +e.target.value })} />
              </label>
              <label className="tick">
                <input type="checkbox" checked={s.settings.shadows} onChange={(e) => engine.setSettings({ shadows: e.target.checked })} />Parchhaiyan
              </label>
              <label className="tick">
                <input type="checkbox" checked={s.settings.sound} onChange={(e) => engine.setSettings({ sound: e.target.checked })} />Awaaz aur sangeet
              </label>
              <p className="hint">Phone garam ho ya khel atke to doori kam karein aur parchhaiyan band karein. Duniya isi device par apne aap save hoti hai.</p>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
