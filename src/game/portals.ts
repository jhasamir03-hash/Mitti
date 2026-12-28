// Portals: Nether frame detection and ignition, End portal frames, portal linking between dimensions,
// and the pure logic that plans a trip (including building the matching portal on the far side).
// Free of DOM and three.js so the worker, tests, and the engine can all rely on it.
import { B, BLOCKS, CS, SEA, WH } from './blocks'
import { END_ARRIVAL, FRAME_OFFSETS, STRONGHOLD_Y, WorldGen, idx, type GenChunk, type StrongholdSite } from './worldgen'

export type Dim = 'overworld' | 'nether' | 'end'
export type Axis = 'x' | 'z'
export type Edits = [string, number[]][]

export interface WorldLike {
  get(x: number, y: number, z: number): number
  set(x: number, y: number, z: number, id: number): void
}
export interface Cell {
  x: number
  y: number
  z: number
}
export interface PortalFrame {
  axis: Axis
  cells: Cell[]
  width: number
  height: number
  anchor: Cell
}
export interface PortalAnchor {
  x: number
  y: number
  z: number
  axis: Axis
}
export interface PortalLink {
  ow: PortalAnchor
  ne: PortalAnchor
}

const DIRS: [number, number, number][] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]

/** blocks you can stand in while a portal frame is checked */
export function openCell(id: number) {
  if (id === 0 || id === B.nether_portal || id === B.end_portal) return true
  const b = BLOCKS[id]
  return !b.solid && id !== B.water && id !== B.lava
}

function floodPlane(w: WorldLike, seed: Cell, axis: Axis): Cell[] | null {
  if (!openCell(w.get(seed.x, seed.y, seed.z))) return null
  const key = (c: Cell) => (axis === 'x' ? `${c.x},${c.y}` : `${c.z},${c.y}`)
  const seen = new Set<string>([key(seed)])
  const stack: Cell[] = [seed]
  const out: Cell[] = []
  while (stack.length) {
    const c = stack.pop()!
    out.push(c)
    if (out.length > 21 * 21) return null
    const side: Cell[] = axis === 'x'
      ? [{ x: c.x + 1, y: c.y, z: c.z }, { x: c.x - 1, y: c.y, z: c.z }, { x: c.x, y: c.y + 1, z: c.z }, { x: c.x, y: c.y - 1, z: c.z }]
      : [{ x: c.x, y: c.y, z: c.z + 1 }, { x: c.x, y: c.y, z: c.z - 1 }, { x: c.x, y: c.y + 1, z: c.z }, { x: c.x, y: c.y - 1, z: c.z }]
    for (const n of side) {
      if (n.y < 1 || n.y >= WH) continue
      const k = key(n)
      if (seen.has(k)) continue
      if (!openCell(w.get(n.x, n.y, n.z))) continue
      seen.add(k)
      stack.push(n)
    }
  }
  return out
}

function frameFromCells(cells: Cell[], axis: Axis): PortalFrame | null {
  if (!cells.length) return null
  const u = (c: Cell) => (axis === 'x' ? c.x : c.z)
  let umin = Infinity, umax = -Infinity, ymin = Infinity, ymax = -Infinity
  for (const c of cells) {
    umin = Math.min(umin, u(c))
    umax = Math.max(umax, u(c))
    ymin = Math.min(ymin, c.y)
    ymax = Math.max(ymax, c.y)
  }
  const width = umax - umin + 1, height = ymax - ymin + 1
  if (width < 2 || height < 3 || width > 21 || height > 21) return null
  if (cells.length !== width * height) return null
  const anchor: Cell = axis === 'x' ? { x: umin, y: ymin, z: cells[0].z } : { x: cells[0].x, y: ymin, z: umin }
  return { axis, cells, width, height, anchor }
}

/** every edge cell of the extended rectangle must be obsidian; corners are optional */
function hasObsidianFrame(w: WorldLike, f: PortalFrame) {
  const u = (c: Cell) => (f.axis === 'x' ? c.x : c.z)
  const umin = u(f.anchor), umax = umin + f.width - 1, ymin = f.anchor.y, ymax = ymin + f.height - 1
  const at = (uu: number, yy: number) => (f.axis === 'x' ? w.get(uu, yy, f.anchor.z) : w.get(f.anchor.x, yy, uu))
  for (let yy = ymin - 1; yy <= ymax + 1; yy++)
    for (let uu = umin - 1; uu <= umax + 1; uu++) {
      const edgeU = uu === umin - 1 || uu === umax + 1
      const edgeY = yy === ymin - 1 || yy === ymax + 1
      if (!edgeU && !edgeY) continue
      if (edgeU && edgeY) continue
      if (at(uu, yy) !== B.obsidian) return false
    }
  return true
}

/** Look for a nether portal opening whose interior includes the given air cell. */
export function detectPortalFrame(w: WorldLike, x: number, y: number, z: number): PortalFrame | null {
  for (const axis of ['x', 'z'] as const) {
    const cells = floodPlane(w, { x, y, z }, axis)
    if (!cells) continue
    const f = frameFromCells(cells, axis)
    if (f && hasObsidianFrame(w, f)) return f
  }
  return null
}

/** Try to light a portal using a fire starter on the face that was clicked. */
export function tryIgnitePortal(w: WorldLike, hit: Cell, n: [number, number, number]): PortalFrame | null {
  const candidates: Cell[] = [
    { x: hit.x + n[0], y: hit.y + n[1], z: hit.z + n[2] },
    hit,
    ...DIRS.map(([dx, dy, dz]) => ({ x: hit.x + dx, y: hit.y + dy, z: hit.z + dz })),
  ]
  for (const c of candidates) {
    const f = detectPortalFrame(w, c.x, c.y, c.z)
    if (!f) continue
    for (const cell of f.cells) w.set(cell.x, cell.y, cell.z, B.nether_portal)
    return f
  }
  return null
}

function floodConnected(w: { get(x: number, y: number, z: number): number }, seed: Cell, id: number, limit = 300): Cell[] {
  if (w.get(seed.x, seed.y, seed.z) !== id) return []
  const seen = new Set<string>([`${seed.x},${seed.y},${seed.z}`])
  const stack: Cell[] = [seed]
  const out: Cell[] = []
  while (stack.length && out.length < limit) {
    const c = stack.pop()!
    out.push(c)
    for (const [dx, dy, dz] of DIRS) {
      const n = { x: c.x + dx, y: c.y + dy, z: c.z + dz }
      const k = `${n.x},${n.y},${n.z}`
      if (seen.has(k)) continue
      if (w.get(n.x, n.y, n.z) !== id) continue
      seen.add(k)
      stack.push(n)
    }
  }
  return out
}

function anchorFromCells(cells: Cell[]): PortalAnchor | null {
  if (!cells.length) return null
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, z0 = Infinity, z1 = -Infinity
  for (const c of cells) {
    x0 = Math.min(x0, c.x)
    x1 = Math.max(x1, c.x)
    y0 = Math.min(y0, c.y)
    z0 = Math.min(z0, c.z)
    z1 = Math.max(z1, c.z)
  }
  const axis: Axis = x1 - x0 >= z1 - z0 ? 'x' : 'z'
  return { x: x0, y: y0, z: z0, axis }
}

/** Anchor of the nether portal the player is standing in. */
export function portalAt(w: WorldLike, x: number, y: number, z: number): PortalAnchor | null {
  return anchorFromCells(floodConnected(w, { x, y, z }, B.nether_portal))
}

/** Center cell of the End portal the player stepped into. */
export function endPortalCenter(w: WorldLike, x: number, y: number, z: number): Cell | null {
  const cells = floodConnected(w, { x, y, z }, B.end_portal)
  if (!cells.length) return null
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, z0 = Infinity, z1 = -Infinity
  for (const c of cells) {
    x0 = Math.min(x0, c.x)
    x1 = Math.max(x1, c.x)
    y0 = Math.min(y0, c.y)
    z0 = Math.min(z0, c.z)
    z1 = Math.max(z1, c.z)
  }
  return { x: Math.floor((x0 + x1) / 2), y: y0, z: Math.floor((z0 + z1) / 2) }
}

/** Remove every portal block connected to the given cell; used when frame obsidian is broken. */
export function removePortalAt(w: WorldLike, seed: Cell): number {
  const cells = floodConnected(w, seed, B.nether_portal)
  for (const c of cells) w.set(c.x, c.y, c.z, B.air)
  return cells.length
}

export function breakPortalNear(w: WorldLike, x: number, y: number, z: number): number {
  let n = removePortalAt(w, { x, y, z })
  for (const [dx, dy, dz] of DIRS) n += removePortalAt(w, { x: x + dx, y: y + dy, z: z + dz })
  return n
}

/**
 * After an Eye of Ender is placed in one frame, see whether the ring around a 3×3 opening is complete
 * and every frame is filled. If so, open the portal and return its center.
 */
export function activateEndPortal(w: WorldLike, x: number, y: number, z: number): Cell | null {
  for (let oz = -2; oz <= 2; oz++)
    for (let ox = -2; ox <= 2; ox++) {
      if (Math.abs(ox) === 2 && Math.abs(oz) === 2) continue
      const cx = x + ox, cz = z + oz
      let ok = true
      for (const [dx, dz] of FRAME_OFFSETS) {
        const id = w.get(cx + dx, y, cz + dz)
        if (id === B.end_frame) {
          ok = false
          break
        }
        if (id !== B.end_frame_eye) {
          ok = false
          break
        }
      }
      if (!ok) continue
      for (let dz = -1; dz <= 1 && ok; dz++)
        for (let dx = -1; dx <= 1; dx++) {
          const id = w.get(cx + dx, y, cz + dz)
          if (!openCell(id)) {
            ok = false
            break
          }
        }
      if (!ok) continue
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) w.set(cx + dx, y, cz + dz, B.end_portal)
      return { x: cx, y, z: cz }
    }
  return null
}

// ---------- geometry of a standard 2×3 portal ----------
export function portalInterior(a: PortalAnchor): Cell[] {
  const out: Cell[] = []
  for (let dy = 0; dy <= 2; dy++)
    for (let du = 0; du <= 1; du++) out.push(a.axis === 'x' ? { x: a.x + du, y: a.y + dy, z: a.z } : { x: a.x, y: a.y + dy, z: a.z + du })
  return out
}

export function portalFrameCells(a: PortalAnchor): Cell[] {
  const out: Cell[] = []
  for (let dy = -1; dy <= 3; dy++)
    for (let du = -1; du <= 2; du++) {
      const inner = dy >= 0 && dy <= 2 && du >= 0 && du <= 1
      if (inner) continue
      out.push(a.axis === 'x' ? { x: a.x + du, y: a.y + dy, z: a.z } : { x: a.x, y: a.y + dy, z: a.z + du })
    }
  return out
}

/** Center of the opening, in world coordinates. */
export function anchorCenter(a: PortalAnchor): [number, number] {
  return a.axis === 'x' ? [a.x + 1, a.z + 0.5] : [a.x + 0.5, a.z + 1]
}

/** Feet position in front of the portal where a traveller arrives. */
export function frontOf(a: PortalAnchor): [number, number, number] {
  return a.axis === 'x' ? [a.x + 0.5, a.y, a.z + 1.5] : [a.x + 1.5, a.y, a.z + 0.5]
}

/** Pick the first open, standing-height cell around a portal so arrivals never land inside walls. */
function safeArrival(s: TerrainSampler, a: PortalAnchor): [number, number, number] {
  const cands: [number, number, number][] = a.axis === 'x'
    ? [[a.x + 0.5, a.y, a.z + 1.5], [a.x + 0.5, a.y, a.z - 0.5], [a.x + 1.5, a.y, a.z + 1.5], [a.x - 0.5, a.y, a.z + 1.5], [a.x + 0.5, a.y + 1, a.z + 1.5]]
    : [[a.x + 1.5, a.y, a.z + 0.5], [a.x - 0.5, a.y, a.z + 0.5], [a.x + 1.5, a.y, a.z + 1.5], [a.x + 1.5, a.y, a.z - 0.5], [a.x + 0.5, a.y + 1, a.z + 0.5]]
  for (const c of cands) {
    const x = Math.floor(c[0]), y = Math.floor(c[1]), z = Math.floor(c[2])
    if (openCell(s.get(x, y, z)) && openCell(s.get(x, y + 1, z)) && s.solid(x, y - 1, z)) return c
  }
  return frontOf(a)
}

// ---------- edit store helpers (same format as the world save) ----------
type EditMap = Map<string, Map<number, number>>

export function editsToMap(edits: Edits): EditMap {
  const m: EditMap = new Map()
  for (const [k, list] of edits) {
    const e = new Map<number, number>()
    for (let i = 0; i + 1 < list.length; i += 2) e.set(list[i], list[i + 1])
    if (e.size) m.set(k, e)
  }
  return m
}
export function mapToEdits(m: EditMap): Edits {
  return [...m].map(([k, e]) => [k, [...e].flat()])
}
export function setEdit(m: EditMap, x: number, y: number, z: number, id: number) {
  if (y < 0 || y >= WH) return
  const cx = Math.floor(x / CS), cz = Math.floor(z / CS)
  const k = `${cx},${cz}`
  let e = m.get(k)
  if (!e) m.set(k, (e = new Map()))
  e.set((y * CS + (z - cz * CS)) * CS + (x - cx * CS), id)
}
export function getEdit(m: EditMap, x: number, y: number, z: number): number | undefined {
  if (y < 0) return B.bedrock
  if (y >= WH) return 0
  const cx = Math.floor(x / CS), cz = Math.floor(z / CS)
  return m.get(`${cx},${cz}`)?.get((y * CS + (z - cz * CS)) * CS + (x - cx * CS))
}

/** Generated terrain with saved edits applied, without spinning up a full world. */
export class TerrainSampler {
  private chunks = new Map<string, GenChunk>()
  constructor(private gen: WorldGen, private edits: EditMap) {}
  get(x: number, y: number, z: number): number {
    if (y < 0) return B.bedrock
    if (y >= WH) return 0
    const e = getEdit(this.edits, x, y, z)
    if (e !== undefined) return e
    const cx = Math.floor(x / CS), cz = Math.floor(z / CS), k = `${cx},${cz}`
    let c = this.chunks.get(k)
    if (!c) this.chunks.set(k, (c = this.gen.generate(cx, cz)))
    return c.blocks[idx(x - cx * CS, y, z - cz * CS)]
  }
  solid(x: number, y: number, z: number) {
    return BLOCKS[this.get(x, y, z)].solid
  }
}

function portalIntact(edits: EditMap, a: PortalAnchor) {
  return portalInterior(a).every((c) => getEdit(edits, c.x, c.y, c.z) === B.nether_portal)
}

function carvePocket(edits: EditMap, a: PortalAnchor, floor: number) {
  const x0 = a.x - 2, x1 = a.axis === 'x' ? a.x + 3 : a.x + 2
  const z0 = a.z - 2, z1 = a.axis === 'x' ? a.z + 2 : a.z + 3
  for (let x = x0; x <= x1; x++)
    for (let z = z0; z <= z1; z++) {
      for (let y = a.y; y <= a.y + 3; y++) setEdit(edits, x, y, z, B.air)
      setEdit(edits, x, a.y - 1, z, floor)
    }
}

/** Write a complete 4×5 obsidian frame with its opening already lit. */
export function buildPortal(edits: EditMap, a: PortalAnchor) {
  for (const c of portalFrameCells(a)) setEdit(edits, c.x, c.y, c.z, B.obsidian)
  for (const c of portalInterior(a)) setEdit(edits, c.x, c.y, c.z, B.nether_portal)
  const y = a.y - 1
  if (a.axis === 'x') {
    setEdit(edits, a.x - 1, y, a.z, B.glowstone)
    setEdit(edits, a.x + 2, y, a.z, B.glowstone)
  } else {
    setEdit(edits, a.x, y, a.z - 1, B.glowstone)
    setEdit(edits, a.x, y, a.z + 2, B.glowstone)
  }
}

function findNetherSpot(s: TerrainSampler, tx: number, tz: number): PortalAnchor | null {
  for (let r = 0; r <= 16; r++) {
    const count = r === 0 ? 1 : r * 8
    for (let k = 0; k < count; k++) {
      const ang = (k / count) * Math.PI * 2
      const x = Math.round(tx + Math.cos(ang) * r), z = Math.round(tz + Math.sin(ang) * r)
      let fy = -1
      let bad = false
      for (let y = 68; y > 31; y--) {
        const id = s.get(x, y, z)
        if (id === B.air) continue
        if (id === B.lava) {
          bad = true
          break
        }
        if (BLOCKS[id].solid) {
          fy = y
          break
        }
      }
      if (bad || fy < 32) continue
      // the nearest open air below the ceiling gives room for the pocket
      let room = 0
      for (let y = fy + 1; y < 74; y++) {
        const id = s.get(x, y, z)
        if (id === B.air) room++
        else break
      }
      if (room < 5) continue
      // keep away from lava below the build site
      if (s.get(x, fy - 1, z) === B.lava) continue
      return { x, y: fy + 1, z, axis: 'x' }
    }
  }
  return null
}

function findOverworldSpot(gen: WorldGen, tx: number, tz: number): PortalAnchor | null {
  for (let r = 0; r <= 24; r++) {
    const count = r === 0 ? 1 : r * 8
    for (let k = 0; k < count; k++) {
      const ang = (k / count) * Math.PI * 2
      const x = Math.round(tx + Math.cos(ang) * r), z = Math.round(tz + Math.sin(ang) * r)
      const col = gen.column(x, z)
      if (col.h <= SEA + 1 || col.h > 70) continue
      const a = gen.column(x + 3, z).h, b = gen.column(x - 3, z).h, c = gen.column(x, z + 4).h
      if (Math.max(a, b, c) - col.h > 3) continue
      return { x, y: col.h + 1, z, axis: 'x' }
    }
  }
  return null
}

function nearPortal(a: PortalAnchor, b: PortalAnchor) {
  return Math.abs(a.x - b.x) <= 10 && Math.abs(a.z - b.z) <= 10 && Math.abs(a.y - b.y) <= 12
}

export interface TravelPlan {
  to: 'nether' | 'overworld'
  arrival: [number, number, number]
  edits: Edits
  links: PortalLink[]
  /** true when a brand new portal had to be built on the far side */
  created: boolean
}

/** Work out where a nether portal trip lands and make sure a matching portal exists there. */
export function planNetherTravel(opts: { seed: number; from: 'overworld' | 'nether'; portal: PortalAnchor; destEdits: Edits; links: PortalLink[] }): TravelPlan {
  const links = opts.links.map((l) => ({ ow: { ...l.ow }, ne: { ...l.ne } }))
  const map = editsToMap(opts.destEdits)
  const to = opts.from === 'overworld' ? 'nether' : 'overworld'
  const gen = new WorldGen(opts.seed, to)
  const sampler = new TerrainSampler(gen, map)
  const [cx, cz] = anchorCenter(opts.portal)
  let dst: PortalAnchor
  let created = false

  if (opts.from === 'overworld') {
    const link = links.find((l) => nearPortal(l.ow, opts.portal))
    if (link && portalIntact(map, link.ne)) dst = { ...link.ne }
    else {
      const spot = findNetherSpot(sampler, Math.round(cx / 8), Math.round(cz / 8)) ?? { x: Math.round(cx / 8), y: 52, z: Math.round(cz / 8), axis: 'x' as Axis }
      dst = spot
      carvePocket(map, dst, B.netherrack)
      buildPortal(map, dst)
      created = true
      if (link) link.ne = { ...dst }
      else links.push({ ow: { ...opts.portal }, ne: { ...dst } })
    }
  } else {
    const link = links.find((l) => nearPortal(l.ne, opts.portal))
    if (link && portalIntact(map, link.ow)) dst = { ...link.ow }
    else {
      const spot = findOverworldSpot(gen, Math.round(cx * 8), Math.round(cz * 8)) ?? { x: Math.round(cx * 8), y: 64, z: Math.round(cz * 8), axis: 'x' as Axis }
      dst = spot
      carvePocket(map, dst, B.grass)
      buildPortal(map, dst)
      created = true
      if (link) link.ow = { ...dst }
      else links.push({ ow: { ...dst }, ne: { ...opts.portal } })
    }
  }
  return { to, arrival: safeArrival(sampler, dst), edits: mapToEdits(map), links, created }
}

// ---------- persisted links and progress flags ----------
const LINKS_KEY = 'mitti-portals-v1'
const FLAGS_KEY = 'mitti-progress-v1'

export interface ProgressFlags {
  dragonDead?: boolean
  /** the End portal in the overworld that last sent the player to the End */
  endLink?: { x: number; y: number; z: number } | null
  hints?: Record<string, boolean>
}

function readJson<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null
  } catch {
    return null
  }
}

export function loadLinks(): PortalLink[] {
  if (typeof localStorage === 'undefined') return []
  const raw = readJson<unknown>(LINKS_KEY)
  if (!Array.isArray(raw)) return []
  const out: PortalLink[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const l = item as Record<string, unknown>
    const a = validAnchor(l.ow), b = validAnchor(l.ne)
    if (a && b) out.push({ ow: a, ne: b })
  }
  return out
}
function validAnchor(v: unknown): PortalAnchor | null {
  if (!v || typeof v !== 'object') return null
  const a = v as Record<string, unknown>
  if (![a.x, a.y, a.z].every((n) => typeof n === 'number' && Number.isFinite(n))) return null
  if (a.axis !== 'x' && a.axis !== 'z') return null
  return { x: a.x as number, y: a.y as number, z: a.z as number, axis: a.axis }
}
export function saveLinks(links: PortalLink[]) {
  try {
    localStorage.setItem(LINKS_KEY, JSON.stringify(links))
  } catch {
    /* links stay in memory for this session */
  }
}

export function loadFlags(): ProgressFlags {
  if (typeof localStorage === 'undefined') return {}
  const raw = readJson<ProgressFlags>(FLAGS_KEY)
  return raw && typeof raw === 'object' ? raw : {}
}
export function saveFlags(flags: ProgressFlags) {
  try {
    localStorage.setItem(FLAGS_KEY, JSON.stringify(flags))
  } catch {
    /* progress stays in memory for this session */
  }
}
export function clearProgress() {
  try {
    localStorage.removeItem(LINKS_KEY)
    localStorage.removeItem(FLAGS_KEY)
  } catch {
    /* nothing to clear */
  }
}

// ---------- End travel helpers ----------
export function endArrival(): [number, number, number] {
  return [...END_ARRIVAL]
}
/** Where the player returns in the overworld after leaving the End. */
export function endReturnArrival(link: { x: number; y: number; z: number }): [number, number, number] {
  return [link.x + 3.5, link.y, link.z + 0.5]
}

export function nearestStronghold(seed: number, x: number, z: number): { site: StrongholdSite; dist: number } | null {
  const sites = new WorldGen(seed, 'overworld').strongholdSites()
  let best: { site: StrongholdSite; dist: number } | null = null
  for (const site of sites) {
    const dist = Math.hypot(site.x - x, site.z - z)
    if (!best || dist < best.dist) best = { site, dist }
  }
  return best
}

/** Text description of the direction to a point, for the Eye of Ender hint. */
export function compassWord(dx: number, dz: number) {
  const ns = dz < -Math.abs(dx) * 0.4 ? 'north' : dz > Math.abs(dx) * 0.4 ? 'south' : ''
  const ew = dx > Math.abs(dz) * 0.4 ? 'east' : dx < -Math.abs(dz) * 0.4 ? 'west' : ''
  return (ns && ew ? `${ns}-${ew}` : ns || ew) || 'almost straight down'
}

export { STRONGHOLD_Y }
