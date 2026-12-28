// The End fight: the Ender Dragon circles its island, swoops at the player and perches over the fountain.
// Six end crystals on obsidian pillars heal it until they are destroyed.
import * as THREE from 'three'
import { makeCrystal, makeDragon, type CrystalRig, type DragonRig } from './models'
import { endPillars } from './worldgen'
import type { World } from './world'

export interface EndFightHooks {
  hitPlayer(dmg: number, from: THREE.Vector3): void
  explode(p: THREE.Vector3, power: number): void
  voice(kind: 'roar' | 'hurt' | 'crystal' | 'death' | 'fire'): void
  drop(id: number, n: number, x: number, y: number, z: number): void
  onDefeated(): void
}

export interface EndCrystal {
  rig: CrystalRig
  p: THREE.Vector3
  alive: boolean
  beam: THREE.Line
}

export type EndTarget =
  | { kind: 'crystal'; crystal: EndCrystal; dist: number; point: THREE.Vector3 }
  | { kind: 'dragon'; dist: number; point: THREE.Vector3 }

type FightState = 'orbit' | 'swoop' | 'perch' | 'dying' | 'dead'

function raySphere(o: THREE.Vector3, d: THREE.Vector3, c: THREE.Vector3, r: number): number | null {
  const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z
  const b = ox * d.x + oy * d.y + oz * d.z
  const cc = ox * ox + oy * oy + oz * oz - r * r
  const disc = b * b - cc
  if (disc < 0) return null
  const s = Math.sqrt(disc)
  const t = -b - s
  if (t >= 0) return t
  return -b + s >= 0 ? 0 : null
}

function disposeCrystal(c: EndCrystal, group: THREE.Group) {
  c.alive = false
  group.remove(c.rig.root, c.beam)
  c.rig.dispose()
  c.beam.geometry.dispose()
  ;(c.beam.material as THREE.Material).dispose()
}

function disposeRig(rig: DragonRig) {
  rig.root.traverse((o) => {
    const m = o as THREE.Mesh
    if (m.isMesh) m.geometry.dispose()
  })
  rig.mat.dispose()
}

export class EndFight {
  readonly group = new THREE.Group()
  private dragon: DragonRig | null = null
  private dragonPos = new THREE.Vector3()
  private dragonVel = new THREE.Vector3()
  private dragonYaw = 0
  private crystals: EndCrystal[] = []
  private spheres: { p: THREE.Vector3; r: number }[] = []
  private state: FightState = 'dead'
  private hp = 0
  private maxHp = 200
  private stateT = 0
  private dur = 10
  private orbitA = 0
  private orbitDir = 1
  private attackT = 0
  private hitCool = 0
  private hurtT = 0
  private t = 0
  private center = new THREE.Vector3(0.5, 45, 0.5)

  constructor(private seed: number, private hooks: EndFightHooks) {
    this.group.visible = false
  }

  /** Set up (or clear) the fight for the End world that was just mounted. */
  reset(world: World, defeated: boolean) {
    this.unload()
    this.group.visible = true
    this.t = 0
    this.hurtT = 0
    const ground = world.top(0, 0)
    this.center.set(0.5, Number.isFinite(ground) ? ground : 45, 0.5)
    if (defeated) {
      this.state = 'dead'
      return
    }
    this.hp = this.maxHp
    this.state = 'orbit'
    this.stateT = 0
    this.dur = 8
    this.orbitA = 0.7
    this.orbitDir = Math.random() < 0.5 ? 1 : -1
    this.attackT = 0
    this.hitCool = 0
    const rig = makeDragon()
    rig.root.scale.setScalar(1.25)
    this.dragon = rig
    this.dragonPos.set(this.center.x + Math.cos(this.orbitA) * 25, this.center.y + 18, this.center.z + Math.sin(this.orbitA) * 25)
    this.dragonVel.set(0, 0, 0)
    rig.root.position.copy(this.dragonPos)
    this.group.add(rig.root)
    for (const p of endPillars(this.seed)) {
      const rigC = makeCrystal()
      const pos = new THREE.Vector3(p.x + 0.5, p.top + 1.8, p.z + 0.5)
      rigC.root.position.copy(pos)
      const beam = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([pos.clone(), pos.clone()]),
        new THREE.LineBasicMaterial({ color: '#ff7bf0', transparent: true, opacity: 0.55, depthWrite: false, fog: false }),
      )
      this.group.add(rigC.root, beam)
      this.crystals.push({ rig: rigC, p: pos, alive: true, beam })
    }
  }

  /** Remove every dragon/crystal mesh; used when leaving the End or disposing the engine. */
  unload() {
    if (this.dragon) {
      this.group.remove(this.dragon.root)
      disposeRig(this.dragon)
      this.dragon = null
    }
    for (const c of this.crystals) disposeCrystal(c, this.group)
    this.crystals = []
    this.spheres = []
    this.state = 'dead'
    this.hp = 0
    this.group.visible = false
  }

  boss(): { name: string; hp: number; max: number } | null {
    if (!this.dragon || this.state === 'dead') return null
    return { name: 'Ender Dragon', hp: Math.max(0, Math.ceil(this.hp)), max: this.maxHp }
  }

  pick(o: THREE.Vector3, d: THREE.Vector3, max: number): EndTarget | null {
    let best: EndTarget | null = null
    for (const c of this.crystals) {
      if (!c.alive) continue
      const t = raySphere(o, d, c.p, 1.25)
      if (t !== null && t < max && (!best || t < best.dist)) best = { kind: 'crystal', crystal: c, dist: t, point: o.clone().addScaledVector(d, t) }
    }
    if (this.dragon && this.state !== 'dying' && this.state !== 'dead') {
      for (const s of this.spheres) {
        const t = raySphere(o, d, s.p, s.r)
        if (t !== null && t < max && (!best || t < best.dist)) best = { kind: 'dragon', dist: t, point: o.clone().addScaledVector(d, t) }
      }
    }
    return best
  }

  strike(target: EndTarget, dmg: number, from: THREE.Vector3) {
    if (target.kind === 'crystal') {
      const c = target.crystal
      if (!c.alive) return
      disposeCrystal(c, this.group)
      this.hooks.explode(c.p.clone(), 2.4)
      this.hooks.voice('crystal')
      if (c.p.distanceTo(from) < 7 && c.p.y < from.y + 8) this.hooks.hitPlayer(4, c.p)
      // shattering a crystal also wounds the dragon
      if (this.dragon && this.state !== 'dying' && this.state !== 'dead') {
        this.hp -= 6
        this.hurtT = 0.25
        if (this.hp <= 0) this.beginDeath()
      }
      return
    }
    this.strikeDragon(dmg)
  }

  strikeDragon(dmg: number) {
    if (!this.dragon || this.state === 'dead' || this.state === 'dying') return
    this.hp -= dmg
    this.hurtT = 0.3
    this.hooks.voice('hurt')
    if (this.hp <= 0) this.beginDeath()
  }

  private beginDeath() {
    this.hp = 0
    this.state = 'dying'
    this.stateT = 0
    this.dur = 3.6
    this.hooks.voice('death')
  }

  update(dt: number, player: { p: THREE.Vector3; alive: boolean }, world: World) {
    if (!this.group.visible) return
    this.t += dt
    this.hurtT = Math.max(0, this.hurtT - dt)
    this.hitCool = Math.max(0, this.hitCool - dt)

    // crystals: spin, bob, and send healing beams to the dragon
    const healing = !!this.dragon && this.state !== 'dying' && this.state !== 'dead'
    for (const c of this.crystals) {
      if (!c.alive) continue
      const bob = Math.sin(this.t * 1.7 + c.p.x) * 0.18
      c.rig.root.position.set(c.p.x, c.p.y + bob, c.p.z)
      c.rig.spin.rotation.y += dt * 1.2
      c.rig.spin.rotation.x += dt * 0.7
      const pulse = 1 + Math.sin(this.t * 4 + c.p.z) * 0.08
      c.rig.core.scale.set(pulse, pulse * 1.35, pulse)
      c.beam.visible = healing
      if (healing) {
        const pos = c.beam.geometry.attributes.position as THREE.BufferAttribute
        pos.setXYZ(0, c.p.x, c.p.y + bob, c.p.z)
        pos.setXYZ(1, this.dragonPos.x, this.dragonPos.y + 1.4, this.dragonPos.z)
        pos.needsUpdate = true
        this.hp = Math.min(this.maxHp, this.hp + 0.9 * dt)
      }
    }

    const rig = this.dragon
    if (!rig) return
    if (world.has(0, 0)) {
      const g = world.top(0, 0)
      if (Number.isFinite(g) && Math.abs(g - this.center.y) > 0.5) this.center.y = g
    }
    const c = this.center
    this.stateT += dt
    const target = new THREE.Vector3()
    let speed = 10

    if (this.state === 'orbit') {
      this.orbitA += (dt * 0.48) * this.orbitDir
      const R = 25
      target.set(c.x + Math.cos(this.orbitA) * R, c.y + 17 + Math.sin(this.orbitA * 2) * 2.5, c.z + Math.sin(this.orbitA) * R)
      if (this.stateT >= this.dur) {
        this.state = player.alive ? 'swoop' : 'perch'
        this.stateT = 0
        this.dur = this.state === 'swoop' ? 6.5 : 7
        this.hooks.voice('roar')
      }
    } else if (this.state === 'swoop') {
      if (player.alive) {
        target.copy(player.p).add(new THREE.Vector3(0, 1.2, 0))
        speed = 17
        if (this.hitCool <= 0 && this.dragonPos.distanceTo(player.p) < 3.8) {
          this.hitCool = 1.2
          this.hooks.hitPlayer(6, this.dragonPos)
        }
      } else {
        target.set(c.x, c.y + 22, c.z)
      }
      if (this.stateT >= this.dur) {
        this.state = 'perch'
        this.stateT = 0
        this.dur = 7.5
        this.attackT = 0
      }
    } else if (this.state === 'perch') {
      target.set(c.x, c.y + 7.4, c.z)
      speed = 12
      if (player.alive && this.stateT > 1.2 && this.attackT <= 0) {
        this.attackT = 1.3
        if (player.p.distanceTo(this.dragonPos) < 11) this.hooks.hitPlayer(3, this.dragonPos)
        this.hooks.voice('fire')
      }
      this.attackT -= dt
      if (this.stateT >= this.dur) {
        this.state = 'orbit'
        this.stateT = 0
        this.dur = 9 + Math.random() * 5
        this.orbitA = Math.atan2(this.dragonPos.z - c.z, this.dragonPos.x - c.x)
        if (Math.random() < 0.5) this.orbitDir *= -1
      }
    } else if (this.state === 'dying') {
      target.set(c.x, c.y + 27, c.z)
      speed = 4.5
      if (Math.random() < dt * 7) {
        const p = this.dragonPos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 5, (Math.random() - 0.5) * 8))
        this.hooks.explode(p, 1.2)
      }
      if (this.stateT >= this.dur) {
        const pos = this.dragonPos.clone()
        this.group.remove(rig.root)
        disposeRig(rig)
        this.dragon = null
        for (const q of this.crystals) if (q.alive) disposeCrystal(q, this.group)
        this.crystals = []
        this.spheres = []
        this.state = 'dead'
        this.hooks.explode(pos, 3)
        this.hooks.onDefeated()
        return
      }
    }

    // steer toward the current waypoint
    const dx = target.x - this.dragonPos.x, dy = target.y - this.dragonPos.y, dz = target.z - this.dragonPos.z
    const dist = Math.hypot(dx, dy, dz) || 1
    const sp = Math.min(speed, dist * 1.9)
    const k = Math.min(1, dt * (this.state === 'swoop' ? 2.6 : 1.5))
    this.dragonVel.x += ((dx / dist) * sp - this.dragonVel.x) * k
    this.dragonVel.y += ((dy / dist) * sp - this.dragonVel.y) * k
    this.dragonVel.z += ((dz / dist) * sp - this.dragonVel.z) * k
    this.dragonPos.addScaledVector(this.dragonVel, dt)
    const floorY = world.top(Math.floor(this.dragonPos.x), Math.floor(this.dragonPos.z))
    const minY = this.state === 'swoop' || this.state === 'dying' ? floorY + 1.5 : floorY + 2.4
    if (this.dragonPos.y < minY) this.dragonPos.y = minY

    const flatSpeed = Math.hypot(this.dragonVel.x, this.dragonVel.z)
    if (flatSpeed > 0.8) {
      const want = Math.atan2(-this.dragonVel.x, -this.dragonVel.z)
      const diff = ((want - this.dragonYaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI
      this.dragonYaw += Math.max(-dt * 2.6, Math.min(dt * 2.6, diff))
    }
    rig.root.position.copy(this.dragonPos)
    rig.root.rotation.set(0, this.dragonYaw, 0)

    // animate
    const dying = this.state === 'dying'
    const flap = dying ? 0.25 + Math.sin(this.t * 12) * 0.25 : Math.sin(this.t * (this.state === 'swoop' ? 5.4 : 3.7)) * 0.5
    rig.wingL.rotation.z = -0.12 - flap * 0.62
    rig.wingR.rotation.z = 0.12 + flap * 0.62
    rig.wingTipL.rotation.z = -0.1 - flap * 0.42
    rig.wingTipR.rotation.z = 0.1 + flap * 0.42
    rig.neck.forEach((g, i) => {
      g.rotation.y = Math.sin(this.t * 1.4 + i * 0.9) * 0.2
      g.rotation.x = (i === 0 ? 0.08 : 0.04) + Math.sin(this.t * 1.1 + i) * 0.06 + (this.state === 'swoop' ? 0.14 : 0)
    })
    rig.tail.forEach((g, i) => {
      g.rotation.y = Math.sin(this.t * 1.8 - i * 0.7) * 0.2
      g.rotation.x = 0.05 + Math.max(0, Math.sin(this.t * 1.2 - i * 0.5)) * 0.08
    })
    rig.jaw.rotation.x = this.state === 'perch' ? 0.42 + Math.sin(this.t * 3) * 0.12 : this.state === 'swoop' ? 0.34 : 0.08 + Math.sin(this.t * 0.9) * 0.05
    rig.legs.forEach((g) => (g.rotation.x = 0.2 + Math.sin(this.t * 2) * 0.1))
    rig.body.position.y = Math.sin(this.t * 2.2) * 0.1
    if (dying) {
      rig.root.rotation.z = Math.min(0.9, this.stateT * 0.3)
      rig.mat.color.setRGB(1.4 + Math.sin(this.t * 20) * 0.4, 0.6, 0.8)
    } else if (this.hurtT > 0) {
      rig.mat.color.setRGB(1.9, 0.72, 0.9)
    } else rig.mat.color.setScalar(1)

    // world-space hit spheres for melee picks
    rig.root.updateMatrixWorld(true)
    this.spheres.length = 0
    const body = rig.body.getWorldPosition(new THREE.Vector3())
    this.spheres.push({ p: body, r: 2.5 })
    const neck = rig.neck[1].getWorldPosition(new THREE.Vector3())
    this.spheres.push({ p: neck, r: 2.1 })
    const head = rig.head.getWorldPosition(new THREE.Vector3())
    this.spheres.push({ p: head, r: 2.2 })
    const tail = rig.tail[2].getWorldPosition(new THREE.Vector3())
    this.spheres.push({ p: tail, r: 2.2 })
    const wl = rig.wingTipL.localToWorld(new THREE.Vector3(-3.8, 0.1, 1))
    const wr = rig.wingTipR.localToWorld(new THREE.Vector3(-3.8, 0.1, 1))
    this.spheres.push({ p: wl, r: 3.1 }, { p: wr, r: 3.1 })
  }

  dispose() {
    this.unload()
  }
}
