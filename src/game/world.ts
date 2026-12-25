import * as THREE from 'three'
import { B, BLOCKS, CS, SEA, WH } from './blocks'
import type { MeshData, ChunkMesh } from './mesher'
import type { FromWorker, ToWorker } from './world.worker'
import type { makeMaterials } from './materials'

interface Chunk {
  cx: number
  cz: number
  blocks: Uint8Array
  biomes: Uint8Array
  group: THREE.Group
  main?: THREE.Mesh
  deep?: THREE.Mesh
  water?: THREE.Mesh
}
const key = (cx: number, cz: number) => (cx + 32768) * 65536 + cz + 32768
const SOLID = Uint8Array.from(BLOCKS, (b) => (b.solid ? 1 : 0))

export interface Hit {
  x: number
  y: number
  z: number
  id: number
  n: [number, number, number]
  dist: number
}

export class World {
  readonly group = new THREE.Group()
  private worker: Worker
  private chunks = new Map<number, Chunk>()
  private wanted = new Set<number>()
  private inflight = 0
  private remesh = new Map<number, [number, number]>()
  private meshing = new Set<number>()
  readonly edits = new Map<string, Map<number, number>>()
  dirty = false
  radius = 6
  ready = false
  onReady: (spawn: [number, number, number]) => void = () => {}
  onError: () => void = () => {}

  constructor(private mats: ReturnType<typeof makeMaterials>, seed: number, edits: [string, number[]][], dimension: 'overworld' | 'nether' | 'end' = 'overworld') {
    this.worker = new Worker(new URL('./world.worker.ts', import.meta.url), { type: 'module' })
    this.worker.onmessage = (e: MessageEvent<FromWorker>) => this.receive(e.data)
    this.worker.onerror = () => this.onError()
    this.worker.onmessageerror = () => this.onError()
    for (const [k, l] of edits) {
      const m = new Map<number, number>()
      for (let i = 0; i < l.length; i += 2) m.set(l[i], l[i + 1])
      this.edits.set(k, m)
    }
    this.send({ t: 'init', seed, dimension, edits })
  }
  private send(m: ToWorker) {
    this.worker.postMessage(m)
  }

  private receive(m: FromWorker) {
    if (m.t === 'ready') {
      this.ready = true
      this.onReady(m.spawn)
      return
    }
    const k = key(m.cx, m.cz)
    if (m.t === 'chunk') {
      this.inflight--
      this.wanted.delete(k)
      if (this.chunks.has(k)) return
      const c: Chunk = { cx: m.cx, cz: m.cz, blocks: m.blocks, biomes: m.biomes, group: new THREE.Group() }
      // edits made while this chunk was in flight
      const e = this.edits.get(`${m.cx},${m.cz}`)
      if (e) for (const [i, id] of e) c.blocks[i] = id
      c.group.position.set(m.cx * CS, 0, m.cz * CS)
      this.chunks.set(k, c)
      this.group.add(c.group)
      this.apply(c, m.mesh)
    } else {
      this.meshing.delete(k)
      const c = this.chunks.get(k)
      if (c) this.apply(c, m.mesh)
    }
  }

  private geo(d: MeshData) {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(d.pos, 3))
    g.setAttribute('normal', new THREE.BufferAttribute(d.nrm, 4, true))
    g.setAttribute('uv', new THREE.BufferAttribute(d.uv, 2))
    g.setAttribute('aLight', new THREE.BufferAttribute(d.light, 4, true))
    g.setAttribute('aTint', new THREE.BufferAttribute(d.tint, 4, true))
    g.setIndex(new THREE.BufferAttribute(d.index, 1))
    g.computeBoundingSphere()
    return g
  }
  private apply(c: Chunk, m: ChunkMesh) {
    for (const part of ['main', 'deep', 'water'] as const) {
      const old = c[part]
      if (old) {
        c.group.remove(old)
        old.geometry.dispose()
        c[part] = undefined
      }
      const d = m[part]
      if (!d) continue
      const mesh = new THREE.Mesh(this.geo(d), part === 'water' ? this.mats.water : this.mats.terrain)
      mesh.castShadow = part === 'main'
      mesh.receiveShadow = part !== 'deep'
      if (part === 'water') mesh.renderOrder = 2
      mesh.matrixAutoUpdate = false
      c[part] = mesh
      c.group.add(mesh)
    }
  }

  /** stream chunks around the player, nearest first */
  update(px: number, pz: number) {
    if (!this.ready) return
    const cx = Math.floor(px / CS), cz = Math.floor(pz / CS), R = this.radius
    for (const [k, [x, z]] of this.remesh) {
      if (this.meshing.size >= 3) break
      if (this.meshing.has(k)) continue
      this.remesh.delete(k)
      if (!this.chunks.has(k)) continue
      this.meshing.add(k)
      this.send({ t: 'mesh', cx: x, cz: z })
    }
    while (this.inflight < 2) {
      let best: [number, number] | null = null, bd = 1e9
      for (let z = -R; z <= R; z++)
        for (let x = -R; x <= R; x++) {
          const d = x * x + z * z
          if (d >= bd || d > (R + 0.5) ** 2) continue
          const k = key(cx + x, cz + z)
          if (this.chunks.has(k) || this.wanted.has(k)) continue
          bd = d
          best = [cx + x, cz + z]
        }
      if (!best) break
      this.wanted.add(key(best[0], best[1]))
      this.inflight++
      this.send({ t: 'load', cx: best[0], cz: best[1] })
    }
    let dropped = false
    for (const [k, c] of this.chunks) {
      const d = Math.max(Math.abs(c.cx - cx), Math.abs(c.cz - cz))
      if (d > R + 2) {
        this.group.remove(c.group)
        for (const m of [c.main, c.deep, c.water]) m?.geometry.dispose()
        this.chunks.delete(k)
        dropped = true
      } else if (c.deep) c.deep.visible = d <= 3
    }
    if (dropped) this.send({ t: 'trim', cx, cz, r: R + 4 })
  }

  loadedAround(px: number, pz: number, r: number) {
    const cx = Math.floor(px / CS), cz = Math.floor(pz / CS)
    let n = 0
    for (let z = -r; z <= r; z++) for (let x = -r; x <= r; x++) if (this.chunks.has(key(cx + x, cz + z))) n++
    return n / (2 * r + 1) ** 2
  }
  has(x: number, z: number) {
    return this.chunks.has(key(Math.floor(x / CS), Math.floor(z / CS)))
  }
  get(x: number, y: number, z: number) {
    if (y < 0) return B.bedrock
    if (y >= WH) return 0
    const cx = Math.floor(x / CS), cz = Math.floor(z / CS)
    const c = this.chunks.get(key(cx, cz))
    // unloaded ground is treated as solid so nothing falls through the world
    if (!c) return y < SEA ? B.stone : 0
    return c.blocks[(y * CS + (z - cz * CS)) * CS + (x - cx * CS)]
  }
  solid(x: number, y: number, z: number) {
    return SOLID[this.get(x, y, z)] === 1
  }
  biome(x: number, z: number) {
    const cx = Math.floor(x / CS), cz = Math.floor(z / CS)
    const c = this.chunks.get(key(cx, cz))
    return c ? c.biomes[(Math.floor(z) - cz * CS) * CS + Math.floor(x) - cx * CS] : 3
  }
  /** y of the first free cell above the highest solid block */
  top(x: number, z: number) {
    for (let y = WH - 1; y > 0; y--) if (this.solid(x, y, z)) return y + 1
    return 1
  }

  set(x: number, y: number, z: number, id: number) {
    if (y < 0 || y >= WH) return
    const cx = Math.floor(x / CS), cz = Math.floor(z / CS)
    const c = this.chunks.get(key(cx, cz))
    if (!c) return
    const lx = x - cx * CS, lz = z - cz * CS
    const i = (y * CS + lz) * CS + lx
    c.blocks[i] = id
    const k = `${cx},${cz}`
    let e = this.edits.get(k)
    if (!e) this.edits.set(k, (e = new Map()))
    e.set(i, id)
    this.dirty = true
    this.send({ t: 'set', cx, cz, i, id })
    this.queue(cx, cz)
    // light travels: refresh neighbours close to the edit
    const r = 9
    const xs = lx < r ? [-1] : lx >= CS - r ? [1] : [], zs = lz < r ? [-1] : lz >= CS - r ? [1] : []
    for (const dx of xs) this.queue(cx + dx, cz)
    for (const dz of zs) this.queue(cx, cz + dz)
    for (const dx of xs) for (const dz of zs) this.queue(cx + dx, cz + dz)
  }
  private queue(cx: number, cz: number) {
    this.remesh.set(key(cx, cz), [cx, cz])
  }

  raycast(o: THREE.Vector3, d: THREE.Vector3, max: number): Hit | null {
    let x = Math.floor(o.x), y = Math.floor(o.y), z = Math.floor(o.z)
    const sx = Math.sign(d.x), sy = Math.sign(d.y), sz = Math.sign(d.z)
    const inv = (v: number) => (v ? Math.abs(1 / v) : Infinity)
    const ix = inv(d.x), iy = inv(d.y), iz = inv(d.z)
    let tx = sx ? (sx > 0 ? x + 1 - o.x : o.x - x) * ix : Infinity
    let ty = sy ? (sy > 0 ? y + 1 - o.y : o.y - y) * iy : Infinity
    let tz = sz ? (sz > 0 ? z + 1 - o.z : o.z - z) * iz : Infinity
    let t = 0
    let n: [number, number, number] = [0, 1, 0]
    while (t <= max) {
      const id = this.get(x, y, z)
      if (id && id !== B.water) return { x, y, z, id, n, dist: t }
      if (tx <= ty && tx <= tz) {
        x += sx; t = tx; tx += ix; n = [-sx, 0, 0]
      } else if (ty <= tz) {
        y += sy; t = ty; ty += iy; n = [0, -sy, 0]
      } else {
        z += sz; t = tz; tz += iz; n = [0, 0, -sz]
      }
    }
    return null
  }

  overlaps(x: number, y: number, z: number, hw: number, h: number) {
    const e = 1e-4
    for (let by = Math.floor(y + e); by <= Math.floor(y + h - e); by++)
      for (let bz = Math.floor(z - hw + e); bz <= Math.floor(z + hw - e); bz++)
        for (let bx = Math.floor(x - hw + e); bx <= Math.floor(x + hw - e); bx++) if (this.solid(bx, by, bz)) return true
    return false
  }
  /** swept axis by axis; mutates p and v */
  move(p: THREE.Vector3, v: THREE.Vector3, hw: number, h: number, dt: number) {
    const res = { ground: false, wall: false }
    const steps = Math.max(1, Math.ceil((Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)) * dt) / 0.4))
    const s = dt / steps
    for (let i = 0; i < steps; i++) {
      const x = p.x + v.x * s
      if (!this.overlaps(x, p.y, p.z, hw, h)) p.x = x
      else {
        res.wall = true
        v.x = 0
      }
      const z = p.z + v.z * s
      if (!this.overlaps(p.x, p.y, z, hw, h)) p.z = z
      else {
        res.wall = true
        v.z = 0
      }
      const y = p.y + v.y * s
      if (!this.overlaps(p.x, y, p.z, hw, h)) p.y = y
      else {
        if (v.y < 0) {
          res.ground = true
          p.y = Math.min(p.y, Math.floor(y + 1e-4) + 1)
        }
        v.y = 0
      }
    }
    return res
  }

  serialize(): [string, number[]][] {
    return [...this.edits].map(([k, m]) => [k, [...m].flat()])
  }
  dispose() {
    this.worker.onmessage = null
    this.worker.onerror = null
    this.worker.onmessageerror = null
    this.worker.terminate()
    for (const c of this.chunks.values()) for (const m of [c.main, c.deep, c.water]) m?.geometry.dispose()
    this.chunks.clear()
    this.wanted.clear()
    this.remesh.clear()
    this.meshing.clear()
  }
}
