import { ITEMS } from './blocks'
import type { Need, Recipe } from './recipes'

export interface Slot {
  id: number
  n: number
  /** uses left, tools only */
  dur?: number
}
export const HOTBAR = 10
export const SLOTS = 40

export class Inventory {
  slots: (Slot | null)[] = new Array(SLOTS).fill(null)

  /** returns how many did not fit */
  add(id: number, n: number, dur?: number) {
    const max = ITEMS.get(id)!.stack
    if (max > 1)
      for (const s of this.slots)
        if (s && s.id === id && s.n < max && n > 0) {
          const k = Math.min(n, max - s.n)
          s.n += k
          n -= k
        }
    for (let i = 0; i < SLOTS && n > 0; i++)
      if (!this.slots[i]) {
        const k = Math.min(n, max)
        this.slots[i] = { id, n: k, dur }
        n -= k
      }
    return n
  }
  count(q: Need) {
    let c = 0
    for (const s of this.slots) if (s && q.any.includes(s.id)) c += s.n
    return c
  }
  can(r: Recipe) {
    return r.need.every((q) => this.count(q) >= q.n)
  }
  take(q: Need) {
    let left = q.n
    for (let i = SLOTS - 1; i >= 0 && left > 0; i--) {
      const s = this.slots[i]
      if (!s || !q.any.includes(s.id)) continue
      const k = Math.min(left, s.n)
      s.n -= k
      left -= k
      if (!s.n) this.slots[i] = null
    }
  }
  use(i: number, n = 1) {
    const s = this.slots[i]
    if (s && (s.n -= n) <= 0) this.slots[i] = null
  }
  /** move / merge / swap */
  move(a: number, b: number) {
    const x = this.slots[a], y = this.slots[b]
    if (!x || a === b) return
    const max = ITEMS.get(x.id)!.stack
    if (y && y.id === x.id && max > 1) {
      const k = Math.min(x.n, max - y.n)
      y.n += k
      x.n -= k
      if (!x.n) this.slots[a] = null
    } else {
      this.slots[a] = y
      this.slots[b] = x
    }
  }
}
