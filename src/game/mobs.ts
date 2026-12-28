import * as THREE from 'three'
import { B, BIOMES, I, SEA } from './blocks'
import { makeRig, type Rig } from './models'
import type { World } from './world'

interface Spec {
  hp: number
  speed: number
  hw: number
  h: number
  hostile?: boolean
  /** neutral creatures fight back only when provoked (piglins) */
  neutral?: boolean
  /** hovers instead of walking (blazes) */
  flyer?: boolean
  damage?: number
  drops: [number, number, number][] // id, min, max
  voice: number
  count: number
}
export const SPECS: Record<string, Spec> = {
  sheep: { hp: 8, speed: 1.3, hw: 0.4, h: 1.1, drops: [[I.meat, 1, 2], [B.wool, 1, 2]], voice: 420, count: 4 },
  pig: { hp: 9, speed: 1.4, hw: 0.4, h: 0.9, drops: [[I.meat, 1, 3]], voice: 210, count: 3 },
  cow: { hp: 11, speed: 1.2, hw: 0.45, h: 1.4, drops: [[I.meat, 1, 3], [I.leather, 1, 2]], voice: 130, count: 3 },
  hen: { hp: 4, speed: 1.4, hw: 0.22, h: 0.7, drops: [[I.meat, 1, 1], [I.feather, 1, 3]], voice: 820, count: 4 },
  rabbit: { hp: 3, speed: 2.6, hw: 0.2, h: 0.5, drops: [[I.meat, 0, 1]], voice: 980, count: 3 },
  camel: { hp: 16, speed: 1.3, hw: 0.48, h: 2.1, drops: [[I.leather, 1, 3], [I.meat, 1, 2]], voice: 160, count: 2 },
  elephant: { hp: 40, speed: 1.0, hw: 0.8, h: 2.3, drops: [[I.leather, 2, 5]], voice: 95, count: 2 },
  bear: { hp: 24, speed: 1.3, hw: 0.55, h: 1.3, damage: 5, drops: [[I.leather, 1, 2], [I.meat, 1, 2]], voice: 110, count: 1 },
  rakh: { hp: 18, speed: 2.5, hw: 0.35, h: 1.9, hostile: true, damage: 3, drops: [[I.ash, 1, 3], [I.coal, 0, 1]], voice: 90, count: 2 },
  kantak: { hp: 12, speed: 3.7, hw: 0.4, h: 0.95, hostile: true, damage: 2, drops: [[I.thorn, 1, 2], [I.stick, 0, 2]], voice: 300, count: 2 },
  matka: { hp: 14, speed: 2.0, hw: 0.42, h: 1.25, hostile: true, damage: 3, drops: [[B.brick, 1, 3], [I.copper, 0, 1]], voice: 520, count: 1 },
  blaze: { hp: 20, speed: 3.2, hw: 0.42, h: 1.7, hostile: true, flyer: true, damage: 4, drops: [[I.blaze_rod, 1, 2]], voice: 240, count: 1 },
  piglin: { hp: 18, speed: 2.5, hw: 0.4, h: 1.85, neutral: true, damage: 4, drops: [[I.gold, 0, 1], [B.nether_brick, 0, 1]], voice: 175, count: 3 },
}

export interface Mob {
  kind: string
  s: Spec
  rig: Rig
  p: THREE.Vector3
  v: THREE.Vector3
  yaw: number
  goal: number
  hp: number
  walk: boolean
  timer: number
  anger: number
  flee: number
  hurt: number
  cool: number
  phase: number
  shorn: number
  dying: number
  ground: boolean
  roll: number
  /** time left before a piglin hands over its barter reward */
  barter: number
  /** orbit seed for flying creatures */
  orbit: number
}
interface Pellet {
  m: THREE.Mesh
  v: THREE.Vector3
  life: number
  dmg: number
}
export interface PlayerRef {
  p: THREE.Vector3
  crouch: boolean
  alive: boolean
}
interface Hooks {
  hitPlayer(dmg: number, from: THREE.Vector3): void
  drop(id: number, n: number, p: THREE.Vector3): void
  voice(pitch: number): void
  cast(): void
}

export class Mobs {
  readonly group = new THREE.Group()
  list: Mob[] = []
  private pellets: Pellet[] = []
  private pelletGeo = new THREE.SphereGeometry(0.13, 10, 8)
  private pelletMat = new THREE.MeshLambertMaterial({ color: '#b4532a' })
  private fireGeo = new THREE.SphereGeometry(0.24, 10, 8)
  private fireMat = new THREE.MeshBasicMaterial({ color: '#ffb347' })
  private timer = 0
  constructor(private world: World, private hooks: Hooks, private dimension: 'overworld' | 'nether' | 'end' = 'overworld') {}

  spawn(kind: string, x: number, y: number, z: number) {
    const s = SPECS[kind], rig = makeRig(kind)
    if (this.world.overlaps(x, y, z, s.hw, s.h)) return
    if (this.list.some((o) => !o.dying && Math.abs(o.p.x - x) < o.s.hw + s.hw && Math.abs(o.p.z - z) < o.s.hw + s.hw && o.p.y < y + s.h && o.p.y + o.s.h > y)) return
    const yaw = Math.random() * 6.28
    this.list.push({
      kind, s, rig, p: new THREE.Vector3(x, y, z), v: new THREE.Vector3(), yaw, goal: yaw, hp: s.hp, walk: false,
      timer: Math.random() * 3, anger: 0, flee: 0, hurt: 0, cool: 1 + Math.random(), phase: Math.random() * 6, shorn: 0, dying: 0, ground: false, roll: 0,
      barter: 0, orbit: Math.random() * 6.28,
    })
    this.group.add(rig.root)
  }
  /** Keep the player from walking through living creatures. */
  resolvePlayerCollision(player: THREE.Vector3, playerRadius = 0.34, playerHeight = 1.75) {
    for (const mob of this.list) {
      if (mob.dying > 0) continue
      const vertical = player.y < mob.p.y + mob.s.h && player.y + playerHeight > mob.p.y
      if (!vertical) continue
      let dx = player.x - mob.p.x
      let dz = player.z - mob.p.z
      const min = playerRadius + mob.s.hw
      const d2 = dx * dx + dz * dz
      if (d2 >= min * min) continue
      const d = Math.sqrt(d2)
      if (d < 0.0001) {
        dx = 1
        dz = 0
      } else {
        dx /= d
        dz /= d
      }
      const push = min - d + 0.015
      const nx = player.x + dx * push
      const nz = player.z + dz * push
      if (!this.world.overlaps(nx, player.y, player.z, playerRadius, playerHeight)) player.x = nx
      if (!this.world.overlaps(player.x, player.y, nz, playerRadius, playerHeight)) player.z = nz
    }
  }

  /** Push a walking creature out of other creatures and out of the player. */
  private pushApart(m: Mob, player?: THREE.Vector3) {
    const w = this.world
    const blocked = (x: number, z: number) => w.overlaps(x, m.p.y, z, m.s.hw, m.s.h)
    for (const o of this.list) {
      if (o === m || o.dying) continue
      if (o.p.y > m.p.y + m.s.h || o.p.y + o.s.h < m.p.y) continue
      let dx = m.p.x - o.p.x, dz = m.p.z - o.p.z
      const min = m.s.hw + o.s.hw
      const d2 = dx * dx + dz * dz
      if (d2 >= min * min) continue
      let d = Math.sqrt(d2)
      if (d < 1e-4) {
        dx = Math.random() - 0.5
        dz = Math.random() - 0.5
        d = Math.hypot(dx, dz) || 1
      }
      const push = (min - d) * 0.5 + 0.002
      const nx = m.p.x + (dx / d) * push, nz = m.p.z + (dz / d) * push
      if (!blocked(nx, m.p.z)) m.p.x = nx
      if (!blocked(m.p.x, nz)) m.p.z = nz
    }
    if (!player || m.p.y > player.y + 1.75 || m.p.y + m.s.h < player.y) return
    let dx = m.p.x - player.x, dz = m.p.z - player.z
    const min = m.s.hw + 0.34
    const d2 = dx * dx + dz * dz
    if (d2 >= min * min) return
    let d = Math.sqrt(d2)
    if (d < 1e-4) {
      dx = Math.random() - 0.5
      dz = Math.random() - 0.5
      d = Math.hypot(dx, dz) || 1
    }
    const push = min - d + 0.01
    const nx = m.p.x + (dx / d) * push, nz = m.p.z + (dz / d) * push
    if (!blocked(nx, m.p.z)) m.p.x = nx
    if (!blocked(m.p.x, nz)) m.p.z = nz
  }

  private remove(i: number) {
    const m = this.list[i]
    this.group.remove(m.rig.root)
    m.rig.mat.dispose()
    this.list.splice(i, 1)
  }

  private trySpawnNether(pl: THREE.Vector3) {
    const w = this.world
    let piglins = 0, blazes = 0
    for (const m of this.list) {
      if (m.kind === 'piglin') piglins++
      else if (m.kind === 'blaze') blazes++
    }
    const place = (min: number, max: number) => {
      const a = Math.random() * 6.28, r = min + Math.random() * (max - min)
      return [Math.floor(pl.x + Math.cos(a) * r), Math.floor(pl.z + Math.sin(a) * r)]
    }
    const floorAt = (x: number, z: number): number | null => {
      if (!w.has(x, z)) return null
      let y = 68
      while (y > 32 && w.get(x, y, z) === B.air) y--
      const id = w.get(x, y, z)
      if (id === B.lava || !w.solid(x, y, z) || y > 64) return null
      if (w.get(x, y + 1, z) !== B.air || w.get(x, y + 2, z) !== B.air) return null
      return y + 1
    }
    if (piglins < 8 && Math.random() < 0.55) {
      const [x, z] = place(14, 38)
      const y = floorAt(x, z)
      if (y !== null) {
        const n = 1 + Math.floor(Math.random() * 3)
        for (let i = 0; i < n; i++) {
          const xx = x + Math.floor(Math.random() * 3) - 1, zz = z + Math.floor(Math.random() * 3) - 1
          const yy = floorAt(xx, zz)
          if (yy !== null) this.spawn('piglin', xx + 0.5, yy, zz + 0.5)
        }
      }
    }
    if (blazes < 4 && Math.random() < 0.3) {
      const [x, z] = place(18, 42)
      const y = floorAt(x, z)
      if (y !== null && y + 5 < 70) {
        let clear = true
        for (let dy = 2; dy <= 5 && clear; dy++) if (w.solid(x, y + dy, z)) clear = false
        if (clear) this.spawn('blaze', x + 0.5, y + 2.2 + Math.random() * 1.6, z + 0.5)
      }
    }
  }

  private trySpawn(pl: THREE.Vector3, day: number) {
    if (this.dimension === 'end') return
    if (this.dimension === 'nether') return this.trySpawnNether(pl)
    const w = this.world
    let calm = 0, wild = 0
    for (const m of this.list) {
      if (m.s.hostile) wild++
      else calm++
    }
    const place = (min: number, max: number) => {
      const a = Math.random() * 6.28, r = min + Math.random() * (max - min)
      return [Math.floor(pl.x + Math.cos(a) * r), Math.floor(pl.z + Math.sin(a) * r)]
    }
    if (calm < 20) {
      const [x, z] = place(14, 46)
      if (w.has(x, z)) {
        const y = w.top(x, z), g = w.get(x, y - 1, z)
        const kinds = BIOMES[w.biome(x, z)].animals
        const fine = g === B.grass || g === B.sand || g === B.snow || g === B.snowgrass || g === B.podzol || g === B.spore || g === B.ice || g === B.red_sand || g === B.clay_red || g === B.clay_orange || g === B.clay_cream
        if (kinds.length && fine && w.get(x, y, z) !== B.water && y > SEA) {
          const kind = kinds[Math.floor(Math.random() * kinds.length)]
          const n = 1 + Math.floor(Math.random() * SPECS[kind].count)
          for (let i = 0; i < n; i++) {
            const xx = x + Math.floor(Math.random() * 5) - 2, zz = z + Math.floor(Math.random() * 5) - 2
            const yy = w.top(xx, zz)
            if (Math.abs(yy - y) < 3 && w.get(xx, yy, zz) !== B.water) this.spawn(kind, xx + 0.5, yy, zz + 0.5)
          }
        }
      }
    }
    const surface = w.top(Math.floor(pl.x), Math.floor(pl.z))
    const below = pl.y < surface - 8
    if (wild < 8 && (below || day < 0.25)) {
      const [x, z] = below ? place(9, 20) : place(16, 34)
      if (!w.has(x, z)) return
      let y = w.top(x, z)
      if (below) {
        y = 0
        for (let d = 0; d < 7 && !y; d++)
          for (const yy of [Math.floor(pl.y) - d, Math.floor(pl.y) + d])
            if (yy > 1 && w.solid(x, yy - 1, z) && !w.get(x, yy, z) && !w.get(x, yy + 1, z)) y = yy
        if (!y) return
      }
      // light keeps them away
      for (let j = -3; j <= 3; j++) for (let k = -6; k <= 6; k++) for (let i = -6; i <= 6; i++) {
        const b = w.get(x + i, y + j, z + k)
        if (b === B.torch || b === B.lamp) return
      }
      if (w.get(x, y, z) === B.water) return
      const kinds = ['rakh', 'kantak', 'matka']
      const kind = kinds[Math.floor(Math.random() * 3)]
      for (let i = 0; i < SPECS[kind].count; i++) this.spawn(kind, x + 0.5 + i * 0.3, y, z + 0.5)
    }
  }

  /** nearest creature hit by a ray */
  pick(o: THREE.Vector3, d: THREE.Vector3, max: number) {
    let best: Mob | null = null, bd = max
    for (const m of this.list) {
      if (m.dying) continue
      const w = m.s.hw + 0.15
      const lo = [m.p.x - w, m.p.y, m.p.z - w], hi = [m.p.x + w, m.p.y + m.s.h, m.p.z + w]
      const O = [o.x, o.y, o.z], D = [d.x, d.y, d.z]
      let a = 0, b = bd
      for (let k = 0; k < 3; k++) {
        const inv = 1 / (D[k] || 1e-9)
        let t0 = (lo[k] - O[k]) * inv, t1 = (hi[k] - O[k]) * inv
        if (t0 > t1) [t0, t1] = [t1, t0]
        a = Math.max(a, t0)
        b = Math.min(b, t1)
      }
      if (a <= b && a < bd) {
        bd = a
        best = m
      }
    }
    return best && { mob: best, dist: bd }
  }

  strike(m: Mob, dmg: number, from: THREE.Vector3) {
    if (m.hurt > 0.15 || m.dying) return
    m.hp -= dmg
    m.hurt = 0.35
    const k = new THREE.Vector3().subVectors(m.p, from).setY(0).normalize()
    m.v.x += k.x * 6
    m.v.z += k.z * 6
    m.v.y = 4.5
    this.hooks.voice(m.s.voice)
    if (m.s.damage) m.anger = 14
    else m.flee = 5
    if (m.kind === 'piglin') {
      m.barter = 0
      for (const o of this.list) if (o !== m && o.kind === 'piglin' && o.p.distanceTo(m.p) < 12) o.anger = 16
    }
    if (m.hp <= 0) {
      m.dying = 0.01
      for (const [id, a, b] of m.s.drops) {
        if (id === B.wool && m.shorn > 0) continue
        const n = a + Math.floor(Math.random() * (b - a + 1))
        if (n) this.hooks.drop(id, n, m.p)
      }
    }
  }
  /** offer a gold ingot to a piglin; it admires the gold, then tosses something back */
  barter(m: Mob) {
    if (m.kind !== 'piglin' || m.barter > 0 || m.dying) return false
    m.barter = 1.5
    m.anger = 0
    this.hooks.voice(185)
    return true
  }
  private toss(m: Mob) {
    const r = Math.random()
    let id: number
    let n: number
    if (r < 0.35) {
      id = I.ender_pearl
      n = 1
    } else if (r < 0.5) {
      id = I.blaze_powder
      n = 1 + Math.floor(Math.random() * 2)
    } else if (r < 0.65) {
      id = B.obsidian
      n = 2 + Math.floor(Math.random() * 2)
    } else if (r < 0.77) {
      id = B.glowstone
      n = 2 + Math.floor(Math.random() * 3)
    } else if (r < 0.86) {
      id = B.nether_brick
      n = 3 + Math.floor(Math.random() * 4)
    } else {
      id = I.netherite_scrap
      n = 1 + Math.floor(Math.random() * 2)
    }
    this.hooks.drop(id, n, m.p.clone().add(new THREE.Vector3(0, 1.3, 0)))
    this.hooks.voice(215)
  }
  /** tap a sheep with an empty hand for wool; it grows back */
  shear(m: Mob) {
    if (m.kind !== 'sheep' || m.shorn > 0) return false
    m.shorn = 180
    this.hooks.drop(B.wool, 1 + Math.floor(Math.random() * 2), m.p)
    this.hooks.voice(m.s.voice)
    return true
  }

  update(dt: number, pl: PlayerRef, day: number) {
    this.timer -= dt
    if (this.timer <= 0) {
      this.timer = 0.7
      this.trySpawn(pl.p, day)
    }
    const w = this.world
    for (let i = this.list.length - 1; i >= 0; i--) {
      const m = this.list[i]
      const dx = pl.p.x - m.p.x, dz = pl.p.z - m.p.z, dist = Math.hypot(dx, dz)
      if (dist > 74 || m.p.y < -5) {
        this.remove(i)
        continue
      }
      if (m.dying) {
        m.dying += dt
        m.rig.root.rotation.z = Math.min(1, m.dying * 3.2) * 1.5
        m.rig.root.scale.setScalar(Math.max(0.01, 1 - Math.max(0, m.dying - 0.4) * 2.4))
        if (m.dying > 0.8) this.remove(i)
        continue
      }
      // creatures of the night crumble in open sunlight (overworld only)
      if (this.dimension === 'overworld' && m.s.hostile && day > 0.7 && m.p.y >= w.top(Math.floor(m.p.x), Math.floor(m.p.z)) - 0.5) {
        m.hp -= dt * 3
        m.hurt = Math.max(m.hurt, 0.1)
        if (m.hp <= 0) m.dying = 0.01
      }
      m.timer -= dt
      m.cool -= dt
      m.hurt = Math.max(0, m.hurt - dt)
      m.anger = Math.max(0, m.anger - dt)
      m.flee = Math.max(0, m.flee - dt)
      if (m.shorn > 0) m.shorn -= dt
      if (m.rig.extra) m.rig.extra.visible = m.kind === 'piglin' ? m.barter > 0 : m.shorn <= 0
      if (m.barter > 0) {
        m.barter -= dt
        m.walk = false
        m.goal = Math.atan2(-dx, -dz)
        if (m.barter <= 0) this.toss(m)
      }

      const dy = pl.p.y - m.p.y
      const chase = !!(pl.alive && m.barter <= 0 && (m.anger > 0 || (m.s.hostile && dist < (pl.crouch ? 9 : 18) && Math.abs(dy) < (m.kind === 'blaze' ? 16 : 9))))
      let speed = m.s.speed
      if (chase) {
        m.goal = Math.atan2(-dx, -dz)
        const ranged = m.kind === 'matka' || m.kind === 'blaze'
        m.walk = dist > (ranged ? 7 : m.s.hw + 0.75)
        if (ranged && dist < (m.kind === 'blaze' ? 20 : 14) && m.cool <= 0) {
          m.cool = m.kind === 'blaze' ? 2.2 : 2.3
          if (m.kind === 'blaze') this.shoot(m, pl.p)
          else this.lob(m, pl.p)
        } else if (!ranged && dist < m.s.hw + 1.05 && Math.abs(dy) < 1.6 && m.cool <= 0) {
          m.cool = 1.1
          this.hooks.hitPlayer(m.s.damage ?? 2, m.p)
        }
        if (m.kind === 'bear') speed = 3.4
      } else if (m.flee > 0) {
        m.goal = Math.atan2(dx, dz) + Math.sin(m.phase * 0.4) * 0.5
        m.walk = true
        speed *= 2.3
      } else if (m.barter <= 0 && m.timer <= 0) {
        m.timer = 2 + Math.random() * 5
        m.walk = Math.random() < 0.55
        m.goal = Math.random() * 6.28
        if (dist < 16 && Math.random() < 0.08) this.hooks.voice(m.s.voice * (0.9 + Math.random() * 0.2))
      }
      let turn = ((m.goal - m.yaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI
      turn = Math.max(-dt * 5, Math.min(dt * 5, turn))
      m.yaw += turn
      if (m.s.flyer) {
        this.flyerStep(m, dt, pl.p, chase && m.barter <= 0)
        this.animate(m, dt, chase, pl.p, day)
        continue
      }
      const fx = -Math.sin(m.yaw), fz = -Math.cos(m.yaw)
      const wet = w.get(Math.floor(m.p.x), Math.floor(m.p.y + 0.3), Math.floor(m.p.z)) === B.water
      // calm animals stop at cliffs and water
      if (m.walk && !chase && m.flee <= 0 && m.ground && !wet) {
        const ax = Math.floor(m.p.x + fx * (m.s.hw + 0.7)), az = Math.floor(m.p.z + fz * (m.s.hw + 0.7)), ay = Math.floor(m.p.y)
        const deep = !w.solid(ax, ay - 1, az) && !w.solid(ax, ay - 2, az)
        if (deep || w.get(ax, ay - 1, az) === B.water) {
          m.walk = false
          m.goal = m.yaw + Math.PI
          m.timer = 0.6
        }
      }
      const sp = m.walk ? speed : 0, k = Math.min(1, dt * (m.ground ? 8 : 2))
      m.v.x += (fx * sp - m.v.x) * k
      m.v.z += (fz * sp - m.v.z) * k
      if (wet) m.v.y += (1.6 - m.v.y) * Math.min(1, dt * 4)
      else m.v.y = Math.max(-40, m.v.y - 24 * dt)
      const r = w.move(m.p, m.v, m.s.hw, m.s.h, dt)
      m.ground = r.ground
      this.pushApart(m, pl.alive ? pl.p : undefined)
      if (r.wall && m.walk && (m.ground || wet)) m.v.y = 7.6
      if (m.kind === 'rabbit' && m.walk && m.ground) m.v.y = 4.4

      this.animate(m, dt, chase, pl.p, day)
    }
    this.fly(dt, pl)
  }

  private animate(m: Mob, dt: number, chase: boolean, pl: THREE.Vector3, day: number) {
    const v = Math.hypot(m.v.x, m.v.z)
    m.phase += dt * (2 + v * 4.6)
    const R = m.rig, sw = Math.sin(m.phase) * Math.min(0.75, v * 0.34)
    R.root.position.copy(m.p)
    R.root.rotation.y = m.yaw
    R.legs.forEach((l, i) => (l.rotation.x = R.legs.length === 4 ? (i === 0 || i === 3 ? sw : -sw) : i ? sw : -sw))
    if (m.kind === 'kantak') {
      m.roll -= (v * dt) / 0.45
      R.body.rotation.x = m.roll * 0.18
      R.body.position.y = 0.58 + Math.abs(Math.sin(m.phase * 0.6)) * 0.035
      R.head.rotation.x = Math.sin(m.phase * 1.1) * 0.08 + (chase ? -0.16 : 0)
    } else if (m.kind === 'rakh') {
      const f = Math.sin(m.phase * 0.7) * 0.09
      R.body.position.y = 0.92 + f
      R.head.position.y = 1.55 + f * 1.3
      R.arms.forEach((a, i) => {
        a.rotation.x = chase ? 1.1 + Math.sin(m.phase * 1.4 + i * 2) * 0.28 : 0.12 + f * 2
        a.rotation.z = (i ? 1 : -1) * (0.12 + Math.sin(m.phase * 0.8 + i) * 0.12)
      })
    } else if (m.kind === 'matka') {
      R.head.rotation.x = Math.sin(m.phase * 0.8) * 0.08 + (chase ? -0.12 : 0)
      R.arms.forEach((a, i) => {
        const side = i ? 1 : -1
        a.rotation.z = side * (chase ? 0.72 + Math.sin(m.phase * 2 + i) * 0.16 : 0.08 + Math.sin(m.phase * 0.8 + i) * 0.08)
        a.rotation.x = chase ? -0.18 : Math.sin(m.phase + i * Math.PI) * 0.06
      })
    } else if (m.kind === 'hen') R.arms.forEach((a, i) => (a.rotation.z = (i ? 1 : -1) * (m.ground ? 0.05 : Math.abs(Math.sin(m.phase * 3)))))
    else if (m.kind === 'blaze') {
      // the ring of rods spins around the ember core
      R.body.rotation.y += dt * 2.4
      R.body.position.y = 1.25 + Math.sin(m.phase * 0.55) * 0.09
      R.arms.forEach((a, i) => {
        a.rotation.z = (i ? 1 : -1) * (0.22 + Math.sin(m.phase * 1.5 + i) * 0.3)
        a.rotation.x = Math.sin(m.phase * 1.2 + i * 2) * 0.2
      })
      R.head.rotation.x = chase ? -0.16 : Math.sin(m.phase * 0.7) * 0.08
      R.head.position.y = 1.86 + Math.sin(m.phase * 0.55) * 0.05
    } else if (m.kind === 'piglin') {
      const admiring = m.barter > 0
      R.arms.forEach((a, i) => {
        const side = i ? -1 : 1
        if (admiring) {
          a.rotation.x = -1.25 + Math.sin(m.phase * 3 + i) * 0.12
          a.rotation.z = side * 0.32
        } else {
          a.rotation.x = chase ? -0.9 + Math.sin(m.phase * 2 + i) * 0.32 : Math.sin(m.phase * 0.8 + i * Math.PI) * 0.18
          a.rotation.z = side * 0.08
        }
      })
      if (R.extra && admiring) {
        R.extra.position.y = 1.14 + Math.sin(m.phase * 3) * 0.05
        R.extra.rotation.y = m.phase * 1.4
      }
    }
    if (m.kind !== 'kantak' && m.kind !== 'blaze') {
      const grazing = !m.walk && !chase && !m.s.hostile && Math.sin(m.phase * 0.12 + m.hp) > 0.55
      const tilt = grazing ? -0.55 : chase ? Math.max(-0.5, Math.min(0.5, (pl.y - m.p.y) * 0.1)) : Math.sin(m.phase * 0.3) * 0.06
      R.head.rotation.x += (tilt - R.head.rotation.x) * Math.min(1, dt * 4)
    }
    const covered = this.dimension === 'overworld' && m.p.y < this.world.top(Math.floor(m.p.x), Math.floor(m.p.z)) - 5
    const lum = covered ? 0.4 : 1
    if (m.hurt > 0) R.mat.color.setRGB(1.5, lum * 0.42, lum * 0.36)
    else R.mat.color.setScalar(lum)
    // ember eyes stay readable in the dark
    R.mat.emissive.setScalar(m.s.hostile ? 0.035 * (1 - day) + 0.01 : 0)
  }

  /** a blaze keeps its distance and hovers around the player */
  private flyerStep(m: Mob, dt: number, pl: THREE.Vector3, chase: boolean) {
    const w = this.world
    const spin = m.orbit > Math.PI ? -1 : 1
    const ang = m.orbit + m.phase * 0.28 * spin
    const tx = chase ? pl.x + Math.cos(ang) * 6.6 : m.p.x + Math.cos(m.orbit) * 2
    const tz = chase ? pl.z + Math.sin(ang) * 6.6 : m.p.z + Math.sin(m.orbit) * 2
    const ty = Math.max(33, (chase ? pl.y + 3.4 : m.p.y + 0.4) + Math.sin(m.phase * 0.7) * 0.6)
    const dx = tx - m.p.x, dy = ty - m.p.y, dz = tz - m.p.z
    const d = Math.hypot(dx, dy, dz) || 1
    const sp = chase ? Math.min(m.s.speed, d * 1.4) : 0.65
    const k = Math.min(1, dt * 2.4)
    m.v.x += ((dx / d) * sp - m.v.x) * k
    m.v.y += ((dy / d) * sp - m.v.y) * k
    m.v.z += ((dz / d) * sp - m.v.z) * k
    const nx = m.p.x + m.v.x * dt, ny = m.p.y + m.v.y * dt, nz = m.p.z + m.v.z * dt
    const blocked = w.solid(Math.floor(nx), Math.floor(ny), Math.floor(nz)) || w.solid(Math.floor(nx), Math.floor(ny + 0.9), Math.floor(nz))
    if (!blocked && ny < 71) m.p.set(nx, ny, nz)
    else {
      m.p.y = Math.min(69, m.p.y + dt * 2.4)
      m.v.set(0, 0, 0)
    }
    m.ground = false
  }
  private shoot(m: Mob, to: THREE.Vector3) {
    const mesh = new THREE.Mesh(this.fireGeo, this.fireMat)
    mesh.position.copy(m.p).y += 1.3
    const d = new THREE.Vector3().subVectors(to, mesh.position)
    d.y += 0.9
    const flat = Math.hypot(d.x, d.z) || 1, t = Math.max(0.25, flat / 13)
    this.pellets.push({ m: mesh, v: new THREE.Vector3(d.x / t, d.y / t + 1.6 * t, d.z / t), life: 5, dmg: m.s.damage ?? 4 })
    this.group.add(mesh)
    this.hooks.cast()
  }
  private lob(m: Mob, to: THREE.Vector3) {
    const mesh = new THREE.Mesh(this.pelletGeo, this.pelletMat)
    mesh.position.copy(m.p).y += 1.2
    const d = new THREE.Vector3().subVectors(to, mesh.position)
    const flat = Math.hypot(d.x, d.z), t = Math.max(0.35, flat / 11)
    this.pellets.push({ m: mesh, v: new THREE.Vector3(d.x / t, (d.y + 1.1) / t + 7 * t, d.z / t), life: 4, dmg: m.s.damage ?? 3 })
    this.group.add(mesh)
  }
  private fly(dt: number, pl: PlayerRef) {
    for (let i = this.pellets.length - 1; i >= 0; i--) {
      const q = this.pellets[i], p = q.m.position
      q.v.y -= (q.m.material === this.fireMat ? 2 : 14) * dt
      p.addScaledVector(q.v, dt)
      q.life -= dt
      const hit = pl.alive && Math.hypot(p.x - pl.p.x, p.z - pl.p.z) < (q.m.material === this.fireMat ? 0.65 : 0.5) && p.y > pl.p.y && p.y < pl.p.y + 1.8
      if (hit) this.hooks.hitPlayer(q.dmg, p)
      if (hit || q.life <= 0 || this.world.solid(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z))) {
        this.group.remove(q.m)
        this.pellets.splice(i, 1)
      }
    }
  }
  clearHostile() {
    for (let i = this.list.length - 1; i >= 0; i--) if (this.list[i].s.hostile) this.remove(i)
    // Projectiles belong to hostile mobs too; don't leave invisible attackers behind
    // after sleeping or respawning.
    for (const q of this.pellets) this.group.remove(q.m)
    this.pellets.length = 0
  }

  dispose() {
    for (let i = this.list.length - 1; i >= 0; i--) this.remove(i)
    for (const q of this.pellets) this.group.remove(q.m)
    this.pellets.length = 0
    this.pelletGeo.dispose()
    this.pelletMat.dispose()
    this.fireGeo.dispose()
    this.fireMat.dispose()
  }
}
