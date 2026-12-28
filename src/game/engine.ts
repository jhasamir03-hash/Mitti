import * as THREE from 'three'
import { ATLAS_COLS, ATLAS_ROWS, B, BIOMES, BLOCKS, I, ITEMS, LEAVES, LOGS, SEA, TIER_SPEED, TIER_USES, TILES } from './blocks'
import { EndFight, type EndTarget } from './dragon'
import { ARMOR_SLOTS, HOTBAR, Inventory, type Slot } from './inventory'
import { makeMaterials, shared } from './materials'
import { Mobs, type Mob } from './mobs'
import { heldTilt, ItemModels, makeRig } from './models'
import {
  activateEndPortal, breakPortalNear, clearProgress, compassWord, endArrival, endPortalCenter, endReturnArrival, loadFlags, loadLinks,
  nearestStronghold, planNetherTravel, portalAt, saveFlags, saveLinks, tryIgnitePortal, type PortalLink, type ProgressFlags,
} from './portals'
import type { Recipe, Station } from './recipes'
import { DAY, Sky } from './sky'
import { Sound } from './sound'
import { makeAtlas } from './textures'
import { World, type Hit } from './world'

export type Phase = 'loading' | 'menu' | 'playing' | 'dead' | 'error'
export type CamMode = 0 | 1 | 2
export type Dimension = 'overworld' | 'nether' | 'end'
const DIMENSION_NAMES: Record<Dimension, string> = { overworld: 'Overworld', nether: 'The Nether', end: 'The End' }
const DIMENSION_ARRIVED: Record<Dimension, string> = { overworld: 'Back in the Overworld', nether: 'The Nether', end: 'The End' }
/** one-time guidance toasts when a key item is first picked up */
const PICKUP_HINTS: Record<number, string> = {
  [B.obsidian]: 'You found Obsidian! Build a 4×5 frame with a 2×3 opening in the middle.',
  [I.firestarter]: 'Fire Starter: right-click inside the obsidian frame to light a Nether portal.',
  [I.gold_raw]: 'Raw Gold: smelt it in a Kiln, then show a Piglin in the Nether.',
  [I.gold]: 'Gold Ingot: right-click a Piglin in the Nether to barter.',
  [I.blaze_rod]: 'Blaze Rod: craft Blaze Powder by hand.',
  [I.blaze_powder]: 'Blaze Powder: combine with an Ender Pearl at a Crafting Table to make an Eye of Ender.',
  [I.ender_pearl]: 'Ender Pearl: craft an Eye of Ender with Blaze Powder at a Crafting Table.',
  [I.eye_ender]: 'Eye of Ender: right-click to locate a Stronghold, or set it into an End Portal Frame.',
  [B.ancient_debris]: 'Ancient Debris: smelt it in a Kiln to make Netherite Scrap.',
}
export interface Settings {
  view: number
  shadows: boolean
  sound: boolean
  look: number
}
export interface Snapshot {
  phase: Phase
  progress: number
  hp: number
  food: number
  air: number
  slots: (Slot | null)[]
  armor: (Slot | null)[]
  defense: number
  sel: number
  cam: CamMode
  crouch: boolean
  clock: string
  night: boolean
  day: number
  biome: string
  dimension: Dimension
  /** 0..1 while standing in a nether portal */
  portal: number
  /** set while a new dimension is streaming in */
  travel: { name: string; progress: number } | null
  boss: { name: string; hp: number; max: number } | null
  panel: Station | null
  toast: string
  hurt: number
  touch: boolean
  locked: boolean
  saved: boolean
  settings: Settings
}
interface Save {
  v: 1
  dimension?: Dimension
  seed: number
  edits: [string, number[]][]
  p: [number, number, number]
  spawn: [number, number, number]
  yaw: number
  pitch: number
  hp: number
  food: number
  time: number
  slots: (Slot | null)[]
  armor?: (Slot | null)[]
}
interface Drop {
  m: THREE.Mesh
  id: number
  n: number
  v: THREE.Vector3
  age: number
}
const SAVE = 'mitti-world-v1', DIMENSION = 'mitti-dimension-v1', WORLD_SEED = 'mitti-world-seed-v1', PREFS = 'mitti-settings-v1'
const REPLACE = new Set([0, B.water, B.tallgrass, B.fern, B.deadbush])
const FRAGILE = new Set(BLOCKS.filter((b) => b.shape === 'cross' || b.shape === 'torch' || b.shape === 'cactus').map((b) => b.id))
const GRAVITY = 26
const HW = 0.3

const DIMENSIONS: Dimension[] = ['overworld', 'nether', 'end']

function read<T>(k: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(k) ?? 'null') as T | null
  } catch {
    return null
  }
}

function readDimension(): Dimension {
  const value = read<unknown>(DIMENSION)
  return DIMENSIONS.includes(value as Dimension) ? (value as Dimension) : 'overworld'
}

function readSettings(): Partial<Settings> {
  const value = read<unknown>(PREFS)
  if (!value || typeof value !== 'object') return {}
  const v = value as Record<string, unknown>
  return {
    ...(typeof v.view === 'number' && Number.isFinite(v.view) ? { view: Math.max(3, Math.min(12, Math.round(v.view))) } : {}),
    ...(typeof v.look === 'number' && Number.isFinite(v.look) ? { look: Math.max(0.4, Math.min(2.4, v.look)) } : {}),
    ...(typeof v.shadows === 'boolean' ? { shadows: v.shadows } : {}),
    ...(typeof v.sound === 'boolean' ? { sound: v.sound } : {}),
  }
}

function readSave(dimension: Dimension): Save | null {
  const value = read<unknown>(`${SAVE}-${dimension}`) ?? (dimension === 'overworld' ? read<unknown>(SAVE) : null)
  if (!value || typeof value !== 'object') return null
  const v = value as Record<string, unknown>
  const vector = (x: unknown): x is [number, number, number] =>
    Array.isArray(x) && x.length === 3 && x.every((n) => typeof n === 'number' && Number.isFinite(n))
  if (
    v.v !== 1 || typeof v.seed !== 'number' || !Number.isFinite(v.seed) ||
    !vector(v.p) || !vector(v.spawn) ||
    ![v.yaw, v.pitch, v.hp, v.food, v.time].every((n) => typeof n === 'number' && Number.isFinite(n)) ||
    !Array.isArray(v.slots) || !Array.isArray(v.edits)
  ) return null

  const parseSlot = (slot: unknown, armorOnly = false): Slot | null => {
    if (!slot || typeof slot !== 'object') return null
    const q = slot as Record<string, unknown>
    if (!Number.isInteger(q.id) || !ITEMS.has(q.id as number) || !Number.isInteger(q.n) || (q.n as number) < 1 || (q.n as number) > ITEMS.get(q.id as number)!.stack) return null
    if (armorOnly && !ITEMS.get(q.id as number)!.armor) return null
    return { id: q.id as number, n: q.n as number, ...(typeof q.dur === 'number' && Number.isFinite(q.dur) ? { dur: Math.max(0, q.dur) } : {}) }
  }
  const slots = v.slots.slice(0, 40).map((slot) => parseSlot(slot))
  while (slots.length < 40) slots.push(null)
  // Saves from before armor existed simply have no armor field; they load with empty armor slots.
  const armor = (Array.isArray(v.armor) ? v.armor.slice(0, ARMOR_SLOTS) : []).map((slot) => parseSlot(slot, true))
  while (armor.length < ARMOR_SLOTS) armor.push(null)

  const edits: [string, number[]][] = []
  for (const entry of v.edits) {
    if (!Array.isArray(entry) || typeof entry[0] !== 'string' || !Array.isArray(entry[1])) continue
    const data: number[] = []
    for (let i = 0; i + 1 < entry[1].length; i += 2) {
      const index = entry[1][i], id = entry[1][i + 1]
      if (Number.isInteger(index) && index >= 0 && index < 16 * 16 * 112 && Number.isInteger(id) && id >= 0 && id < BLOCKS.length)
        data.push(index, id)
    }
    if (data.length) edits.push([entry[0], data])
  }
  return {
    v: 1, dimension, seed: v.seed, p: v.p as [number, number, number], spawn: v.spawn as [number, number, number],
    yaw: v.yaw as number, pitch: v.pitch as number, hp: v.hp as number, food: v.food as number,
    time: Math.max(0, v.time as number), slots, armor, edits,
  }
}

export class Engine {
  icons: Record<number, string> = {}
  inv = new Inventory()
  state: Snapshot
  private subs = new Set<() => void>()

  private gl: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private cam = new THREE.PerspectiveCamera(72, 1, 0.05, 1200)
  private fog = new THREE.Fog('#b9d9ea', 40, 90)
  private sky: Sky
  private mats: ReturnType<typeof makeMaterials>
  private world: World
  private mobs: Mobs
  private dimension: Dimension
  private endFight: EndFight
  private links: PortalLink[] = []
  private flags: ProgressFlags = {}
  private portalCharge = 0
  private portalShown = -1
  private portalCool = 0
  private portalHum = false
  private traveling = false
  private lavaT = 0
  private bossKey = ''
  private eyeFx: { m: THREE.Mesh; v: THREE.Vector3; life: number }[] = []
  private items: ItemModels
  private sound = new Sound()
  private atlasData: Uint8Array
  private abort = new AbortController()
  private raf = 0
  private last = 0
  private frame = 0

  // player
  private p = new THREE.Vector3(0, 60, 0)
  private v = new THREE.Vector3()
  private yaw = 0
  private pitch = 0
  private eye = 1.56
  private ground = false
  private peak = 0
  private placed = false
  private spawn: [number, number, number] = [0, 60, 0]
  private time = 0.045 * DAY
  private days = 1
  private seed: number
  private hungerT = 0
  private healT = 0
  private airT = 0
  private pokeT = 0
  private stepT = 0
  private jumpHeld = false
  private wasWet = false

  // input
  private keys = new Set<string>()
  private stick = { x: 0, y: 0 }
  private fingers = new Map<number, { x: number; y: number; sx: number; sy: number; t: number; moved: boolean; dig: boolean }>()
  private mouseDown = false

  // digging
  private dig: { hit: Hit; t: number; need: number } | null = null
  private digSound = 0
  private swing = 1
  private outline: THREE.LineSegments
  private crack: THREE.Mesh
  private crackGeo: THREE.BufferGeometry[] = []

  // visuals
  private rig = makeRig('miro')
  private vm = new THREE.Group()
  private vmArm: THREE.Mesh
  private vmItem: THREE.Mesh | null = null
  private handItem: THREE.Mesh | null = null
  private heldId = -1
  private bob = 0
  private drops: Drop[] = []
  private bits: THREE.InstancedMesh
  private bitData: { p: THREE.Vector3; v: THREE.Vector3; life: number }[] = []
  private bitNext = 0
  private tick = 0
  private saveT = 0
  /** set once the world is being thrown away, so nothing writes it back */
  private wiped = false
  private toastT = 0
  private slow = 0
  private fps = 60
  private decay: { x: number; y: number; z: number; at: number }[] = []
  private ray = new THREE.Raycaster()

  constructor(private canvas: HTMLCanvasElement) {
    const touch = matchMedia('(pointer: coarse)').matches
    const dimension = readDimension()
    const save = readSave(dimension)
    this.dimension = dimension
    this.flags = loadFlags()
    this.links = loadLinks()
    const settings: Settings = { view: touch ? 5 : 8, shadows: true, sound: true, look: 1, ...readSettings() }
    this.state = {
      phase: 'loading', progress: 0, hp: 20, food: 20, air: 10, slots: this.inv.slots, armor: this.inv.armor, defense: 0, sel: 0, cam: 0, crouch: false,
      clock: '07:00', night: false, day: 1, biome: '', dimension, portal: 0, travel: null, boss: null,
      panel: null, toast: '', hurt: 0, touch, locked: false, saved: !!save, settings,
    }
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: !touch, powerPreference: 'high-performance' })
    this.gl.shadowMap.enabled = true
    this.gl.shadowMap.type = touch ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap
    this.gl.shadowMap.autoUpdate = false
    this.gl.setPixelRatio(Math.min(devicePixelRatio, touch ? 1.5 : 2))

    const atlas = makeAtlas()
    this.atlasData = atlas.image.data as Uint8Array
    const mats = makeMaterials(atlas)
    this.mats = mats
    this.items = new ItemModels(mats.terrain)
    this.icons = this.items.icons()

    this.scene.fog = this.fog
    this.sky = new Sky(this.fog)
    this.sky.attach(this.scene)
    if (!touch) this.sky.setShadow(2048, 52)
    this.sky.light.castShadow = settings.shadows
    this.sound.enabled = settings.sound

    const storedSeed = read<unknown>(WORLD_SEED)
    this.seed = save?.seed ?? (typeof storedSeed === 'number' && Number.isFinite(storedSeed) ? storedSeed : Math.floor(Math.random() * 2 ** 30))
    try { localStorage.setItem(WORLD_SEED, JSON.stringify(this.seed)) } catch { /* world seed remains in memory */ }
    this.world = new World(mats, this.seed, save?.edits ?? [], dimension)
    this.world.radius = settings.view
    this.world.onError = () => this.set({ phase: 'error' })
    this.world.onReady = (s) => {
      this.spawn = save?.spawn ?? s
      if (!save) this.p.set(s[0] + 0.5, s[1], s[2] + 0.5)
    }
    this.scene.add(this.world.group)
    this.mobs = new Mobs(this.world, {
      hitPlayer: (d, from) => this.damage(d, from),
      drop: (id, n, p) => this.drop(id, n, p.x, p.y + 0.5, p.z),
      voice: (f) => this.sound.creature(f),
      cast: () => this.sound.fireball(),
    }, dimension)
    this.scene.add(this.mobs.group)
    this.endFight = new EndFight(this.seed, {
      hitPlayer: (d, from) => this.damage(d, from),
      explode: (p) => {
        this.spark(p, 26)
        this.sound.explode()
      },
      voice: (kind) => {
        if (kind === 'roar' || kind === 'death') this.sound.roar()
        else if (kind === 'fire') this.sound.fireball()
        else if (kind === 'crystal') this.sound.crystal()
        else this.sound.dragonHurt()
      },
      drop: (id, n, x, y, z) => this.drop(id, n, x, y, z),
      onDefeated: () => this.dragonDefeated(),
    })
    this.scene.add(this.endFight.group)
    if (dimension === 'end') this.endFight.reset(this.world, !!this.flags.dragonDead)

    if (save) {
      this.p.set(...save.p)
      this.yaw = save.yaw
      this.pitch = save.pitch
      this.time = save.time
      this.days = Math.floor(save.time / DAY) + 1
      this.placed = true
      for (let i = 0; i < this.inv.slots.length; i++) {
        const s = save.slots[i]
        this.inv.slots[i] = s && ITEMS.has(s.id) ? s : null
      }
      for (let k = 0; k < this.inv.armor.length; k++) this.inv.armor[k] = save.armor?.[k] ?? null
      Object.assign(this.state, { hp: Math.max(1, save.hp), food: save.food, defense: this.inv.defense() })
    }
    // New worlds start with nothing: gather wood, craft tools, and work up from there.

    // player body, first-person arm
    this.rig.root.visible = false
    this.scene.add(this.rig.root)
    this.vmArm = makeRig('miro').arms[0] as THREE.Mesh
    this.vmArm.castShadow = false
    this.vmArm.position.set(0.56, -0.78, -0.2)
    this.vmArm.rotation.set(1.95, 0.12, 0.2)
    this.vm.add(this.vmArm)
    this.vm.scale.setScalar(0.15)
    this.cam.add(this.vm)
    this.cam.rotation.order = 'YXZ'
    this.scene.add(this.cam)

    this.outline = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1.006, 1.006, 1.006)),
      new THREE.LineBasicMaterial({ color: '#1d0f08', transparent: true, opacity: 0.6 }),
    )
    this.outline.visible = false
    for (let i = 0; i < 4; i++) {
      const g = new THREE.BoxGeometry(1.004, 1.004, 1.004), uv = g.attributes.uv as THREE.BufferAttribute
      const t = TILES.indexOf(`crack${i}` as (typeof TILES)[number])
      for (let k = 0; k < uv.count; k++)
        uv.setXY(k, ((t % ATLAS_COLS) + 0.01 + uv.getX(k) * 0.98) / ATLAS_COLS, (Math.floor(t / ATLAS_COLS) + 0.01 + uv.getY(k) * 0.98) / ATLAS_ROWS)
      this.crackGeo.push(g)
    }
    this.crack = new THREE.Mesh(this.crackGeo[0], new THREE.MeshBasicMaterial({ map: atlas, transparent: true, opacity: 0.75, alphaTest: 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }))
    this.crack.visible = false
    this.bits = new THREE.InstancedMesh(new THREE.BoxGeometry(0.11, 0.11, 0.11), new THREE.MeshLambertMaterial(), 72)
    this.bits.frustumCulled = false
    for (let i = 0; i < 72; i++) {
      this.bitData.push({ p: new THREE.Vector3(0, -99, 0), v: new THREE.Vector3(), life: 0 })
      this.bits.setMatrixAt(i, new THREE.Matrix4().makeTranslation(0, -99, 0))
      this.bits.setColorAt(i, new THREE.Color('#fff'))
    }
    this.scene.add(this.outline, this.crack, this.bits)

    this.bind()
    this.resize()
    this.raf = requestAnimationFrame(this.loop)
    if (import.meta.env.DEV) (window as unknown as { __mitti?: Engine }).__mitti = this
  }

  // ---------- store ----------
  subscribe = (f: () => void) => {
    this.subs.add(f)
    return () => void this.subs.delete(f)
  }
  snapshot = () => this.state
  private set(s: Partial<Snapshot>) {
    this.state = { ...this.state, ...s }
    for (const f of this.subs) f()
  }
  private syncInv() {
    this.set({ slots: [...this.inv.slots], armor: [...this.inv.armor], defense: this.inv.defense() })
  }
  toast(t: string) {
    this.toastT = 2.6
    this.set({ toast: t })
  }

  // ---------- public controls ----------
  play() {
    if (this.state.phase !== 'menu') return
    this.sound.unlock()
    this.set({ phase: 'playing' })
    if (this.state.touch) {
      const el = document.documentElement
      void el.requestFullscreen?.()
        .then(() => (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape'))
        .catch(() => {})
    } else this.lock()
  }
  // ---------- dimension travel ----------
  private mountWorld(dim: Dimension, rec: Save | null, arrival: [number, number, number], editsOverride?: [string, number[]][]) {
    this.scene.remove(this.world.group)
    this.world.dispose()
    this.scene.remove(this.mobs.group)
    this.mobs.dispose()
    for (const d of this.drops) this.scene.remove(d.m)
    this.drops = []
    this.decay = []
    this.dig = null
    for (const e of this.eyeFx) this.scene.remove(e.m)
    this.eyeFx = []
    this.endFight.unload()
    this.portalCharge = 0
    this.portalShown = 0
    this.portalHum = false
    this.portalCool = 2.4
    this.lavaT = 0
    this.bossKey = ''

    this.dimension = dim
    try { localStorage.setItem(DIMENSION, JSON.stringify(dim)) } catch { /* the next reload falls back to the previous dimension */ }
    const world = new World(this.mats, this.seed, editsOverride ?? rec?.edits ?? [], dim)
    world.radius = this.state.settings.view
    world.onError = () => this.set({ phase: 'error' })
    world.onReady = () => { this.spawn = rec?.spawn ?? arrival }
    this.world = world
    this.scene.add(world.group)
    this.mobs = new Mobs(world, {
      hitPlayer: (d, from) => this.damage(d, from),
      drop: (id, n, p) => this.drop(id, n, p.x, p.y + 0.5, p.z),
      voice: (f) => this.sound.creature(f),
      cast: () => this.sound.fireball(),
    }, dim)
    this.scene.add(this.mobs.group)
    this.spawn = rec?.spawn ?? arrival
    this.p.set(arrival[0], arrival[1], arrival[2])
    this.v.set(0, 0, 0)
    this.placed = false
    this.peak = arrival[1]
    this.traveling = true
    this.set({ dimension: dim, travel: { name: DIMENSION_NAMES[dim], progress: 0 }, portal: 0, boss: null })
    if (dim === 'end') this.endFight.reset(world, !!this.flags.dragonDead)
    this.save()
  }
  /** Leave the current dimension through a portal; the destination streams in behind a loading veil. */
  private travelTo(dim: Dimension, arrival: [number, number, number], opts: { edits?: [string, number[]][] } = {}) {
    if (this.traveling || dim === this.dimension) return
    this.save()
    const rec = readSave(dim)
    this.mountWorld(dim, rec, arrival, opts.edits)
  }
  private useNetherPortal() {
    const fx = Math.floor(this.p.x), fz = Math.floor(this.p.z)
    const fy1 = Math.floor(this.p.y + 0.1), fy2 = Math.floor(this.p.y + 1.2)
    const cell = this.world.get(fx, fy1, fz) === B.nether_portal ? { x: fx, y: fy1, z: fz } : { x: fx, y: fy2, z: fz }
    const anchor = portalAt(this.world, cell.x, cell.y, cell.z)
    if (!anchor) return
    const from = this.dimension === 'nether' ? 'nether' : 'overworld'
    const destDim: Dimension = from === 'overworld' ? 'nether' : 'overworld'
    const rec = readSave(destDim)
    const plan = planNetherTravel({ seed: this.seed, from, portal: anchor, destEdits: rec?.edits ?? [], links: this.links })
    this.links = plan.links
    saveLinks(plan.links)
    this.sound.portal()
    this.travelTo(plan.to, plan.arrival, { edits: plan.edits })
  }
  private enterEnd(cellY: number) {
    const c = endPortalCenter(this.world, Math.floor(this.p.x), cellY, Math.floor(this.p.z))
    if (!c) return
    this.flags.endLink = { x: c.x, y: c.y, z: c.z }
    saveFlags(this.flags)
    this.sound.endPortal()
    this.travelTo('end', endArrival())
  }
  private exitEnd() {
    this.sound.portal()
    const link = this.flags.endLink
    if (link) return this.travelTo('overworld', endReturnArrival(link))
    // A save that reached the End without a recorded link still gets home at the overworld spawn.
    const rec = readSave('overworld')
    const s = rec?.spawn ?? this.spawn
    this.travelTo('overworld', [s[0] + 0.5, s[1], s[2] + 0.5])
  }
  private portalTick(dt: number) {
    this.portalCool = Math.max(0, this.portalCool - dt)
    if (this.portalCool > 0) {
      this.setPortal(0)
      return
    }
    const fx = Math.floor(this.p.x), fz = Math.floor(this.p.z)
    const fy1 = Math.floor(this.p.y + 0.1), fy2 = Math.floor(this.p.y + 1.2)
    const feet = this.world.get(fx, fy1, fz), head = this.world.get(fx, fy2, fz)
    if (feet === B.end_portal || head === B.end_portal) {
      if (this.dimension === 'overworld') return this.enterEnd(feet === B.end_portal ? fy1 : fy2)
      if (this.dimension === 'end') return this.exitEnd()
    }
    const inPortal = this.dimension !== 'end' && (feet === B.nether_portal || head === B.nether_portal)
    if (inPortal) {
      if (!this.portalHum) {
        this.portalHum = true
        this.sound.portal()
      }
      this.portalCharge = Math.min(1, this.portalCharge + dt / 1.15)
      this.setPortal(this.portalCharge)
      if (this.portalCharge >= 1) this.useNetherPortal()
    } else {
      this.portalHum = false
      if (this.portalCharge > 0) this.portalCharge = Math.max(0, this.portalCharge - dt * 2.5)
      this.setPortal(this.portalCharge)
    }
  }
  private setPortal(v: number) {
    const q = Math.round(v * 20) / 20
    if (q === this.portalShown) return
    this.portalShown = q
    this.set({ portal: q })
  }
  /** Build the return portal over the fountain at the centre of the End island. */
  private openExitPortal(announce: boolean) {
    const w = this.world
    if (!w.has(0, 0)) return
    const top = w.top(0, 0)
    if (w.get(0, top, 0) === B.end_portal) return
    for (let dz = -2; dz <= 2; dz++)
      for (let dx = -2; dx <= 2; dx++) {
        if (Math.abs(dx) === 2 && Math.abs(dz) === 2) continue
        const edge = Math.abs(dx) === 2 || Math.abs(dz) === 2
        w.set(dx, top, dz, edge ? B.bedrock : B.end_portal)
        for (let dy = 1; dy <= 3; dy++) {
          const id = w.get(dx, top + dy, dz)
          if (id !== 0 && BLOCKS[id].shape !== 'cross') w.set(dx, top + dy, dz, 0)
        }
      }
    w.set(2, top - 1, 2, B.bedrock)
    w.set(2, top, 2, B.dragon_egg)
    this.portalCool = Math.max(this.portalCool, 5)
    this.spark(new THREE.Vector3(0.5, top + 1, 0.5), 60)
    if (announce) this.toast('The Ender Dragon is defeated! The End Portal is open — head home.')
  }
  private dragonDefeated() {
    this.flags.dragonDead = true
    saveFlags(this.flags)
    this.openExitPortal(true)
  }
  private locateStronghold() {
    const found = nearestStronghold(this.seed, Math.floor(this.p.x), Math.floor(this.p.z))
    this.sound.eyeThrow()
    this.swing = 0
    if (!found) {
      this.toast('The Eye of Ender found nothing')
      return
    }
    const dx = found.site.x - this.p.x, dz = found.site.z - this.p.z
    const len = Math.hypot(dx, dz) || 1
    const m = this.items.mesh(I.eye_ender)
    m.scale.setScalar(0.55)
    m.position.copy(this.eyePos())
    this.scene.add(m)
    this.eyeFx.push({ m, v: new THREE.Vector3((dx / len) * 8.5, 6.4, (dz / len) * 8.5), life: 2.6 })
    this.toast(`The Eye of Ender points ${compassWord(dx, dz)} — the stronghold is about ${Math.round(found.dist)} blocks away, underground`)
  }
  private eyeStep(dt: number) {
    for (let i = this.eyeFx.length - 1; i >= 0; i--) {
      const e = this.eyeFx[i]
      e.life -= dt
      e.v.y -= 5 * dt
      e.m.position.addScaledVector(e.v, dt)
      e.m.rotation.y += dt * 9
      if (e.life <= 0) {
        this.scene.remove(e.m)
        this.eyeFx.splice(i, 1)
      }
    }
  }
  private hintFor(id: number) {
    const text = PICKUP_HINTS[id]
    if (!text) return
    const hints = this.flags.hints ?? (this.flags.hints = {})
    if (hints[String(id)]) return
    hints[String(id)] = true
    saveFlags(this.flags)
    this.toast(text)
  }
  private spark(p: THREE.Vector3, n: number) {
    const c = new THREE.Color()
    for (let i = 0; i < n; i++) {
      const k = this.bitNext++ % this.bitData.length, q = this.bitData[k]
      q.p.copy(p)
      q.v.set((Math.random() - 0.5) * 7, Math.random() * 6, (Math.random() - 0.5) * 7)
      q.life = 0.5 + Math.random() * 0.6
      c.setHSL(0.08 + Math.random() * 0.06, 1, 0.6 + Math.random() * 0.25)
      this.bits.setColorAt(k, c)
    }
    if (this.bits.instanceColor) this.bits.instanceColor.needsUpdate = true
  }
  newWorld() {
    this.wiped = true
    try {
      localStorage.removeItem(SAVE)
      for (const d of DIMENSIONS) localStorage.removeItem(`${SAVE}-${d}`)
      localStorage.removeItem(DIMENSION)
      localStorage.removeItem(WORLD_SEED)
    } catch { /* storage blocked: nothing to clear */ }
    clearProgress()
    location.reload()
  }
  setStick(x: number, y: number) {
    this.stick.x = x
    this.stick.y = y
  }
  setJump(on: boolean) {
    this.jumpHeld = on
  }
  toggleCrouch(on = !this.state.crouch) {
    if (!on && this.world.overlaps(this.p.x, this.p.y, this.p.z, HW, 1.75)) return
    this.set({ crouch: on })
  }
  switchCam() {
    const cam = ((this.state.cam + 1) % 3) as CamMode
    this.set({ cam })
    this.toast(['First-person view', 'Third-person view', 'Front view'][cam])
  }
  select(i: number) {
    if (i === this.state.sel) return
    this.dig = null
    this.set({ sel: i })
    const s = this.inv.slots[i]
    if (s) this.toast(ITEMS.get(s.id)!.name)
  }
  open(panel: Station) {
    if (this.state.phase !== 'playing') return
    this.release()
    this.set({ panel })
    if (document.pointerLockElement) document.exitPointerLock()
  }
  close() {
    this.set({ panel: null })
    if (!this.state.touch) this.lock()
  }
  move(a: number, b: number) {
    this.inv.move(a, b)
    this.syncInv()
  }
  equipArmor(i: number) {
    if (!this.inv.equip(i)) return
    this.sound.equip()
    this.syncInv()
  }
  unequipArmor(k: number) {
    if (!this.inv.unequip(k)) {
      if (this.inv.armor[k]) this.toast('No room in your inventory')
      return
    }
    this.sound.equip()
    this.syncInv()
  }
  craft(r: Recipe) {
    if (!this.inv.can(r)) return
    for (const q of r.need) this.inv.take(q)
    const tool = ITEMS.get(r.out)!
    const left = this.inv.add(r.out, r.n, tool.uses ?? (tool.tool ? TIER_USES[tool.tier!] : undefined))
    if (left) this.drop(r.out, left, this.p.x, this.p.y + 1, this.p.z)
    this.sound.craft()
    this.syncInv()
  }
  setSettings(s: Partial<Settings>) {
    const settings = { ...this.state.settings, ...s }
    this.world.radius = settings.view
    this.sound.enabled = settings.sound
    if (settings.shadows !== this.sky.light.castShadow) this.sky.light.castShadow = settings.shadows
    this.set({ settings })
    try {
      localStorage.setItem(PREFS, JSON.stringify(settings))
    } catch { /* preferences are optional */ }
  }
  get score() {
    // Survival score: 100 points for each full day completed.
    return Math.max(0, (this.days - 1) * 100)
  }
  returnToTitle() {
    if (this.state.hp <= 0) {
      // deaths outside the overworld wake up at the overworld spawn, so switch there before showing the menu
      this.mobs.clearHostile()
      this.set({ hp: 20, food: 20, air: 10 })
      if (this.dimension !== 'overworld') {
        const rec = readSave('overworld')
        const s = rec?.spawn ?? this.spawn
        this.travelTo('overworld', [s[0] + 0.5, s[1], s[2] + 0.5])
      } else {
        this.p.set(this.spawn[0] + 0.5, this.spawn[1], this.spawn[2] + 0.5)
        this.v.set(0, 0, 0)
        this.placed = false
      }
    }
    this.save()
    this.release()
    if (document.pointerLockElement) document.exitPointerLock()
    this.set({ phase: 'menu', panel: null })
  }
  respawn() {
    this.mobs.clearHostile()
    if (this.dimension !== 'overworld') {
      const rec = readSave('overworld')
      const s = rec?.spawn ?? this.spawn
      this.travelTo('overworld', [s[0] + 0.5, s[1], s[2] + 0.5])
    } else {
      this.p.set(this.spawn[0] + 0.5, this.spawn[1], this.spawn[2] + 0.5)
      this.v.set(0, 0, 0)
      this.placed = false
    }
    this.set({ phase: 'playing', hp: 20, food: 20, air: 10, portal: 0 })
    if (!this.state.touch) this.lock()
  }

  // ---------- input ----------
  private lock() {
    try {
      const r = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined
      r?.catch?.(() => {})
    } catch { /* dragging still looks around */ }
  }
  private release() {
    this.keys.clear()
    this.fingers.clear()
    this.mouseDown = false
    this.jumpHeld = false
    this.dig = null
    this.setStick(0, 0)
  }
  private bind() {
    const o = { signal: this.abort.signal }
    const c = this.canvas
    addEventListener('resize', () => this.resize(), o)
    const hide = () => this.save()
    addEventListener('pagehide', hide, o)
    document.addEventListener('visibilitychange', () => document.hidden && (this.release(), hide()), o)
    addEventListener('blur', () => this.release(), o)
    document.addEventListener('pointerlockchange', () => this.set({ locked: document.pointerLockElement === c }), o)
    c.addEventListener('contextmenu', (e) => e.preventDefault(), o)

    addEventListener('keydown', (e) => {
      if (this.state.phase !== 'playing') return
      if (this.state.panel) {
        if (e.code === 'KeyE' || e.code === 'Escape') this.close()
        return
      }
      if (e.code === 'Space' || e.code === 'Tab') e.preventDefault()
      if (e.repeat) return
      this.keys.add(e.code)
      if (e.code === 'KeyE') this.open('hand')
      else if (e.code === 'KeyV') this.switchCam()
      else if (e.code === 'KeyC') this.toggleCrouch()
      else if (e.code === 'ShiftLeft') this.toggleCrouch(true)
      else if (/^Digit\d$/.test(e.code)) this.select((+e.code[5] + 9) % 10)
    }, o)
    addEventListener('keyup', (e) => {
      this.keys.delete(e.code)
      if (e.code === 'ShiftLeft' && this.state.phase === 'playing') this.toggleCrouch(false)
    }, o)
    c.addEventListener('wheel', (e) => {
      if (this.state.phase !== 'playing') return
      e.preventDefault()
      this.select((this.state.sel + (e.deltaY > 0 ? 1 : HOTBAR - 1)) % HOTBAR)
    }, { ...o, passive: false })

    c.addEventListener('pointerdown', (e) => {
      if (this.state.phase !== 'playing' || this.state.panel) return
      this.sound.unlock()
      if (e.pointerType === 'mouse') {
        if (!this.state.locked) this.lock()
        if (e.button === 2) this.use(this.aim())
        else if (e.button === 0) {
          this.mouseDown = true
          this.hitMob(this.aim())
        }
        return
      }
      e.preventDefault()
      c.setPointerCapture(e.pointerId)
      this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: false, dig: false })
    }, o)
    addEventListener('pointermove', (e) => {
      if (this.state.phase !== 'playing' || this.state.panel) return
      const k = 0.0024 * this.state.settings.look
      if (e.pointerType === 'mouse') {
        if (this.state.locked || e.buttons & 1) this.look(e.movementX * k, e.movementY * k)
        return
      }
      const f = this.fingers.get(e.pointerId)
      if (!f) return
      this.look((e.clientX - f.x) * k * 2.3, (e.clientY - f.y) * k * 2.3)
      f.x = e.clientX
      f.y = e.clientY
      if (Math.hypot(f.x - f.sx, f.y - f.sy) > 12) f.moved = true
    }, o)
    const up = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') {
        if (e.button === 0) this.mouseDown = false
        return
      }
      const f = this.fingers.get(e.pointerId)
      if (!f) return
      this.fingers.delete(e.pointerId)
      if (e.type === 'pointerup' && !f.moved && !f.dig && this.state.phase === 'playing') {
        const a = this.aim(f.x, f.y)
        if (!this.hitMob(a, this.state.crouch)) this.use(a)
      }
    }
    addEventListener('pointerup', up, o)
    addEventListener('pointercancel', up, o)
  }
  private look(dx: number, dy: number) {
    this.yaw -= dx
    this.pitch = Math.max(-1.55, Math.min(1.55, this.pitch - dy))
  }

  // ---------- aiming and actions ----------
  private aim(x?: number, y?: number) {
    const r = this.canvas.getBoundingClientRect()
    const ndc = new THREE.Vector2(x === undefined ? 0 : ((x - r.left) / r.width) * 2 - 1, y === undefined ? 0 : 1 - ((y - r.top) / r.height) * 2)
    this.cam.updateMatrixWorld()
    this.ray.setFromCamera(ndc, this.cam)
    const { origin, direction } = this.ray.ray
    const reach = (this.state.touch ? 6 : 5.2) + origin.distanceTo(this.eyePos())
    const hit = this.world.raycast(origin, direction, reach)
    const max = Math.min(reach - 1, hit?.dist ?? 99)
    const mob = this.mobs.pick(origin, direction, max)
    let end = this.dimension === 'end' ? this.endFight.pick(origin, direction, max) : null
    if (mob && end && mob.dist <= end.dist) end = null
    return { hit, mob: end ? null : mob?.mob ?? null, end }
  }
  private eyePos() {
    return new THREE.Vector3(this.p.x, this.p.y + this.eye, this.p.z)
  }
  private held() {
    return this.inv.slots[this.state.sel]
  }
  private wear(n = 1) {
    const s = this.held()
    if (!s || !ITEMS.get(s.id)!.tool) return
    s.dur = (s.dur ?? TIER_USES[ITEMS.get(s.id)!.tier!]) - n
    if (s.dur <= 0) {
      this.toast(`${ITEMS.get(s.id)!.name} broke`)
      this.inv.slots[this.state.sel] = null
      this.sound.broke(true)
    }
    this.syncInv()
  }
  private hitMob(a: { mob: Mob | null; end?: EndTarget | null }, gentle = false) {
    if (a.end) {
      this.swing = 0
      const it = this.held() ? ITEMS.get(this.held()!.id)! : null
      this.endFight.strike(a.end, it?.tool ? it.damage : 2, this.p)
      this.sound.hit()
      if (it?.tool) this.wear(it.tool === 'sword' ? 1 : 2)
      return true
    }
    if (!a.mob) return false
    this.swing = 0
    if (gentle && this.mobs.shear(a.mob)) return true
    const it = this.held() ? ITEMS.get(this.held()!.id)! : null
    this.mobs.strike(a.mob, it?.tool ? it.damage : 2, this.p)
    this.sound.hit()
    if (it?.tool) this.wear(it.tool === 'sword' ? 1 : 2)
    return true
  }

  private use(a: { hit: Hit | null; mob: Mob | null }) {
    if (a.mob && this.mobs.shear(a.mob)) {
      this.swing = 0
      return
    }
    const h = a.hit, s = this.held(), it = s ? ITEMS.get(s.id)! : null
    // barter: show a piglin a gold ingot
    if (a.mob && a.mob.kind === 'piglin' && s?.id === I.gold) {
      if (this.mobs.barter(a.mob)) {
        this.inv.use(this.state.sel)
        this.syncInv()
        this.sound.barter()
        this.swing = 0
      }
      return
    }
    // lighting a nether portal with the fire starter
    if (s?.id === I.firestarter) {
      this.swing = 0
      if (!h) return
      if (this.dimension === 'end') return this.toast('Portals cannot be lit here')
      const frame = tryIgnitePortal(this.world, { x: h.x, y: h.y, z: h.z }, h.n)
      if (frame) {
        this.sound.ignite()
        this.spark(new THREE.Vector3(frame.anchor.x + 0.5, frame.anchor.y + 1, frame.anchor.z + 0.5), 30)
        this.toast('The Nether portal is lit! Step inside.')
      } else {
        this.toast('Build a 4×5 obsidian frame with a 2×3 opening in the middle')
      }
      return
    }
    // Eye of Ender: fit it into a frame, or throw it to find the stronghold
    if (s?.id === I.eye_ender) {
      if (h && h.id === B.end_frame && this.dimension === 'overworld') {
        this.world.set(h.x, h.y, h.z, B.end_frame_eye)
        this.inv.use(this.state.sel)
        this.sound.eyePlace()
        this.swing = 0
        this.syncInv()
        const center = activateEndPortal(this.world, h.x, h.y, h.z)
        if (center) {
          this.sound.endPortal()
          this.spark(new THREE.Vector3(center.x + 1, center.y + 0.6, center.z + 1), 44)
          this.toast('The End Portal is open! Step inside.')
        }
        return
      }
      this.locateStronghold()
      if (Math.random() < 0.2) {
        this.inv.use(this.state.sel)
        this.syncInv()
      }
      return
    }
    if (h && !this.state.crouch) {
      if (h.id === B.bench) return this.open('bench')
      if (h.id === B.kiln) return this.open('kiln')
      if (h.id === B.bed) {
        if (this.dimension !== 'overworld') return this.toast('You can only sleep in the Overworld')
        return this.sleep(h)
      }
      if (h.id === B.end_frame) return this.toast('End Portal Frame: fill the ring with Eyes of Ender')
    }
    if (it?.food) {
      if (this.state.food >= 20) return this.toast('You are full')
      this.set({ food: Math.min(20, this.state.food + it.food) })
      this.inv.use(this.state.sel)
      this.sound.eat()
      this.swing = 0
      this.syncInv()
      return
    }
    if (!h || it?.block === undefined) return
    const over = REPLACE.has(h.id)
    const x = over ? h.x : h.x + h.n[0], y = over ? h.y : h.y + h.n[1], z = over ? h.z : h.z + h.n[2]
    if (!REPLACE.has(this.world.get(x, y, z)) || !this.world.has(x, z)) return
    const b = BLOCKS[it.block]
    if (b.solid) {
      const e = 0.01
      const inMe = x + 1 > this.p.x - HW + e && x < this.p.x + HW - e && z + 1 > this.p.z - HW + e && z < this.p.z + HW - e && y + 1 > this.p.y + e && y < this.p.y + (this.state.crouch ? 1.4 : 1.75)
      if (inMe || this.mobs.list.some((m) => Math.abs(m.p.x - x - 0.5) < m.s.hw + 0.5 && Math.abs(m.p.z - z - 0.5) < m.s.hw + 0.5 && m.p.y < y + 1 && m.p.y + m.s.h > y)) return
    }
    if (FRAGILE.has(b.id) && !this.world.solid(x, y - 1, z)) return this.toast('It needs ground underneath')
    this.world.set(x, y, z, b.id)
    this.inv.use(this.state.sel)
    this.sound.place()
    this.swing = 0
    this.settle(x, y, z)
    this.syncInv()
  }
  private sleep(h: Hit) {
    if (this.sky.day > 0.5) return this.toast('This is home. You can sleep at night.')
    if (this.mobs.list.some((m) => m.s.hostile && m.p.distanceTo(this.p) < 9)) return this.toast('Something hostile is nearby!')
    // Only register the bed as the respawn point after sleeping is actually allowed.
    this.spawn = [h.x, h.y + 1, h.z]
    this.time = (Math.floor(this.time / DAY) + (this.time % DAY > DAY * 0.4 ? 1 : 0)) * DAY + 0.03 * DAY
    this.mobs.clearHostile()
    this.toast('Good morning')
  }

  private breakTime(id: number) {
    const b = BLOCKS[id], s = this.held(), it = s ? ITEMS.get(s.id)! : null
    const match = !!it?.tool && it.tool === b.tool
    const can = b.tier === undefined || (match && it!.tier! >= b.tier)
    return { need: (b.hard * 1.15 * (can ? 1 : 2.4)) / (match ? TIER_SPEED[it!.tier!] : 1), can }
  }
  private digStep(dt: number, hit: Hit | null) {
    if (!hit || BLOCKS[hit.id].hard > 1e6) {
      this.dig = null
      return
    }
    const d = this.dig
    if (!d || d.hit.x !== hit.x || d.hit.y !== hit.y || d.hit.z !== hit.z || d.hit.id !== hit.id)
      this.dig = { hit, t: 0, need: this.breakTime(hit.id).need }
    const q = this.dig!
    q.t += dt
    this.digSound -= dt
    if (this.swing >= 1) this.swing = 0
    if (this.digSound <= 0) {
      this.digSound = 0.24
      this.sound.dig(BLOCKS[hit.id].tool === 'pick')
      this.burst(hit.x, hit.y, hit.z, hit.id, 2)
    }
    if (q.t >= q.need) {
      const { can } = this.breakTime(hit.id)
      this.breakBlock(hit.x, hit.y, hit.z, can)
      if (BLOCKS[hit.id].hard > 0.1) this.wear()
      this.dig = null
    }
  }
  private breakBlock(x: number, y: number, z: number, drops = true) {
    const id = this.world.get(x, y, z)
    if (!id || id === B.water) return
    const b = BLOCKS[id]
    this.world.set(x, y, z, 0)
    if (id === B.obsidian && breakPortalNear(this.world, x, y, z)) {
      this.sound.endPortal()
      this.toast('The Nether portal closed')
    }
    this.burst(x, y, z, id, 12)
    this.sound.broke(b.tool === 'pick')
    if (drops) {
      const out = b.drop ?? id
      if (out) this.drop(out, 1, x + 0.5, y + 0.4, z + 0.5)
      if (LEAVES.includes(id)) {
        if (Math.random() < 0.08) this.drop(I.apple, 1, x + 0.5, y + 0.4, z + 0.5)
        if (Math.random() < 0.08) this.drop(I.stick, 1, x + 0.5, y + 0.4, z + 0.5)
      }
    }
    if (LOGS.includes(id)) {
      for (let j = -4; j <= 4; j++) for (let k = -4; k <= 4; k++) for (let i = -4; i <= 4; i++)
        if (LEAVES.includes(this.world.get(x + i, y + j, z + k)) && this.decay.length < 900)
          this.decay.push({ x: x + i, y: y + j, z: z + k, at: this.time + 1.5 + Math.random() * 9 })
    }
    if (FRAGILE.has(this.world.get(x, y + 1, z))) this.breakBlock(x, y + 1, z)
    this.settle(x, y + 1, z)
    this.flow(x, y, z)
  }
  /** loose sand and gravel drop straight down */
  private settle(x: number, y: number, z: number) {
    const w = this.world
    for (let yy = y; ; yy++) {
      const id = w.get(x, yy, z)
      if (id !== B.sand && id !== B.red_sand && id !== B.gravel) return
      let to = yy
      while (to > 1 && REPLACE.has(w.get(x, to - 1, z))) to--
      if (to === yy) return
      w.set(x, yy, z, 0)
      w.set(x, to, z, id)
      if (FRAGILE.has(w.get(x, yy + 1, z))) this.breakBlock(x, yy + 1, z)
    }
  }
  /** water runs into freshly dug space at or below sea level */
  private flow(x: number, y: number, z: number) {
    const w = this.world, q: number[][] = [[x, y, z]]
    for (let n = 0; q.length && n < 160; n++) {
      const [a, b, c] = q.shift()!
      if (b > SEA || w.get(a, b, c) !== 0) continue
      const wet = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0]].some(([i, j, k]) => w.get(a + i, b + j, c + k) === B.water)
      if (!wet) continue
      w.set(a, b, c, B.water)
      q.push([a, b - 1, c], [a + 1, b, c], [a - 1, b, c], [a, b, c + 1], [a, b, c - 1])
    }
  }
  private decayStep() {
    let n = 0
    for (let i = this.decay.length - 1; i >= 0 && n < 5; i--) {
      const d = this.decay[i]
      if (d.at > this.time) continue
      this.decay.splice(i, 1)
      n++
      const id = this.world.get(d.x, d.y, d.z)
      if (!LEAVES.includes(id)) continue
      let held = false
      for (let j = -3; j <= 3 && !held; j++) for (let k = -3; k <= 3 && !held; k++) for (let q = -3; q <= 3; q++)
        if (LOGS.includes(this.world.get(d.x + q, d.y + j, d.z + k))) {
          held = true
          break
        }
      if (held) continue
      this.world.set(d.x, d.y, d.z, 0)
      if (Math.random() < 0.05) this.drop(I.apple, 1, d.x + 0.5, d.y, d.z + 0.5)
      if (Math.random() < 0.05) this.drop(I.stick, 1, d.x + 0.5, d.y, d.z + 0.5)
    }
  }

  // ---------- drops and particles ----------
  private drop(id: number, n: number, x: number, y: number, z: number) {
    const m = this.items.mesh(id)
    m.scale.setScalar(BLOCKS[id] ? 0.42 : 0.5)
    m.position.set(x, y, z)
    this.scene.add(m)
    this.drops.push({ m, id, n, v: new THREE.Vector3((Math.random() - 0.5) * 2, 2.6, (Math.random() - 0.5) * 2), age: 0 })
    if (this.drops.length > 70) this.scene.remove(this.drops.shift()!.m)
  }
  private dropStep(dt: number) {
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i], p = d.m.position
      d.age += dt
      d.m.rotation.y += dt * 1.8
      const near = Math.hypot(p.x - this.p.x, p.y - this.p.y - 0.6, p.z - this.p.z)
      if (this.state.phase === 'playing' && d.age > 0.5 && near < 1.9) {
        if (near < 0.8) {
          const left = this.inv.add(d.id, d.n)
          if (left < d.n) {
            this.sound.pickup()
            this.syncInv()
            this.hintFor(d.id)
          }
          d.n = left
          if (!left) {
            this.scene.remove(d.m)
            this.drops.splice(i, 1)
            continue
          }
        } else p.lerp(new THREE.Vector3(this.p.x, this.p.y + 0.6, this.p.z), Math.min(1, dt * 9))
      }
      d.v.y -= 16 * dt
      this.world.move(p, d.v, 0.12, 0.25, dt)
      d.v.x *= 1 - Math.min(1, dt * 3)
      d.v.z *= 1 - Math.min(1, dt * 3)
      if (d.age > 240) {
        this.scene.remove(d.m)
        this.drops.splice(i, 1)
      }
    }
  }
  private burst(x: number, y: number, z: number, id: number, n: number) {
    const b = BLOCKS[id], t = b.tiles[2], W = ATLAS_COLS * 64
    const g = BIOMES[this.world.biome(x, z)].grass
    const c = new THREE.Color()
    for (let i = 0; i < n; i++) {
      const k = this.bitNext++ % this.bitData.length, q = this.bitData[k]
      q.p.set(x + Math.random(), y + Math.random(), z + Math.random())
      q.v.set((Math.random() - 0.5) * 3, Math.random() * 3.4, (Math.random() - 0.5) * 3)
      q.life = 0.5 + Math.random() * 0.5
      const o = ((Math.floor(t / ATLAS_COLS) * 64 + 10 + Math.floor(Math.random() * 50)) * W + (t % ATLAS_COLS) * 64 + Math.floor(Math.random() * 64)) * 4
      const d = this.atlasData, tint = b.tint && d[o + 3] < 250
      c.setRGB((d[o] / 255) * (tint ? g[0] / 255 : 1), (d[o + 1] / 255) * (tint ? g[1] / 255 : 1), (d[o + 2] / 255) * (tint ? g[2] / 255 : 1), THREE.SRGBColorSpace)
      this.bits.setColorAt(k, c)
    }
    if (this.bits.instanceColor) this.bits.instanceColor.needsUpdate = true
  }
  private bitStep(dt: number) {
    const m = new THREE.Matrix4()
    this.bitData.forEach((q, i) => {
      if (q.life <= 0) return
      q.life -= dt
      q.v.y -= 13 * dt
      q.p.addScaledVector(q.v, dt)
      if (this.world.solid(Math.floor(q.p.x), Math.floor(q.p.y), Math.floor(q.p.z))) {
        q.p.addScaledVector(q.v, -dt)
        q.v.set(0, 0, 0)
      }
      const s = q.life > 0 ? Math.min(1, q.life * 3) : 0
      m.makeScale(s, s, s).setPosition(q.p)
      this.bits.setMatrixAt(i, m)
    })
    this.bits.instanceMatrix.needsUpdate = true
  }

  // ---------- survival ----------
  private wearArmor() {
    let changed = false
    for (let k = 0; k < this.inv.armor.length; k++) {
      const s = this.inv.armor[k]
      if (!s) continue
      const item = ITEMS.get(s.id)!
      s.dur = (s.dur ?? item.uses ?? 1) - 1
      if (s.dur <= 0) {
        this.inv.armor[k] = null
        this.toast(`${item.name} broke`)
        this.sound.broke(false)
      }
      changed = true
    }
    if (changed) this.syncInv()
  }
  private damage(n: number, from?: THREE.Vector3) {
    if (this.state.phase !== 'playing' || n <= 0) return
    const defense = this.inv.defense()
    // Worn armor softens blows from creatures and crystals; falls, lava and cacti still hurt fully.
    if (from && defense > 0) {
      n *= 1 - Math.min(0.8, defense * 0.035)
      this.wearArmor()
    }
    const hp = this.state.hp - n
    this.sound.hurt()
    if (from) {
      const k = new THREE.Vector3().subVectors(this.p, from).setY(0).normalize()
      this.v.addScaledVector(k, 6)
      this.v.y = Math.max(this.v.y, 3.6)
    }
    this.set({ hp: Math.max(0, hp), hurt: this.state.hurt + 1 })
    if (hp <= 0) {
      this.release()
      this.set({ phase: 'dead', panel: null })
      if (document.pointerLockElement) document.exitPointerLock()
    }
  }
  private survive(dt: number, sprint: boolean, headWet: boolean) {
    this.hungerT += dt * (sprint ? 2.4 : 1)
    if (this.hungerT > 38) {
      this.hungerT = 0
      this.set({ food: Math.max(0, this.state.food - 1) })
    }
    this.healT += dt
    if (this.healT > 4) {
      this.healT = 0
      if (this.state.food >= 14 && this.state.hp < 20) this.set({ hp: Math.min(20, this.state.hp + 1) })
      else if (this.state.food === 0 && this.state.hp > 4) this.damage(1)
    }
    this.airT += dt
    if (this.airT > 1) {
      this.airT = 0
      if (headWet) {
        if (this.state.air > 0) this.set({ air: this.state.air - 1 })
        else this.damage(2)
      } else if (this.state.air < 10) this.set({ air: Math.min(10, this.state.air + 3) })
    }
    this.lavaT += dt
    if (this.lavaT > 0.5) {
      this.lavaT = 0
      const fx = Math.floor(this.p.x), fz = Math.floor(this.p.z)
      if (this.world.get(fx, Math.floor(this.p.y + 0.35), fz) === B.lava || this.world.get(fx, Math.floor(this.p.y + this.eye), fz) === B.lava) this.damage(4)
    }
    this.pokeT -= dt
    if (this.pokeT <= 0) {
      const { x, y, z } = this.p
      for (const [a, b, c] of [[HW + 0.12, 0.5, 0], [-HW - 0.12, 0.5, 0], [0, 0.5, HW + 0.12], [0, 0.5, -HW - 0.12], [0, -0.1, 0]])
        if (this.world.get(Math.floor(x + a), Math.floor(y + b), Math.floor(z + c)) === B.cactus) {
          this.pokeT = 0.7
          this.damage(1)
          break
        }
    }
  }

  private physics(dt: number) {
    const w = this.world, st = this.state
    const K = (a: string, b: string) => (this.keys.has(a) || this.keys.has(b) ? 1 : 0)
    let mx = this.stick.x + K('KeyD', 'ArrowRight') - K('KeyA', 'ArrowLeft')
    let my = this.stick.y + K('KeyW', 'ArrowUp') - K('KeyS', 'ArrowDown')
    const len = Math.hypot(mx, my)
    if (len > 1) {
      mx /= len
      my /= len
    }
    const h = st.crouch ? 1.4 : 1.75
    const at = (y: number) => w.get(Math.floor(this.p.x), Math.floor(this.p.y + y), Math.floor(this.p.z))
    const wet = at(0.35) === B.water, headWet = at(this.eye) === B.water
    const hot = at(0.35) === B.lava || at(this.eye) === B.lava
    const fluid = wet || hot
    const sprint = !st.crouch && my > 0.9 && st.food > 5 && (this.keys.has('ControlLeft') || this.stick.y > 0.94)
    const speed = (st.crouch ? 1.7 : sprint ? 6.4 : 4.4) * (hot ? 0.5 : wet ? 0.62 : 1)
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw)
    const tx = (mx * c - my * s) * speed, tz = (-mx * s - my * c) * speed
    const k = Math.min(1, dt * (this.ground ? 13 : wet ? 5 : 3.2))
    this.v.x += (tx - this.v.x) * k
    this.v.z += (tz - this.v.z) * k
    const jump = this.jumpHeld || this.keys.has('Space')
    if (fluid) {
      const goal = jump ? (hot ? 2.2 : 3.4) : st.crouch ? -3.2 : hot ? -1.6 : -1
      this.v.y += (goal - this.v.y) * Math.min(1, dt * 4)
      this.peak = this.p.y
      if (!this.wasWet && this.v.y < -2 && wet) this.sound.splash()
    } else {
      if (jump && this.ground) this.v.y = 8.5
      this.v.y = Math.max(-50, this.v.y - GRAVITY * dt)
    }
    this.wasWet = fluid
    // crouching never walks off an edge
    if (st.crouch && this.ground && this.v.y <= 0) {
      if (!w.overlaps(this.p.x + this.v.x * dt, this.p.y - 0.6, this.p.z, HW, 0.5)) this.v.x = 0
      if (!w.overlaps(this.p.x, this.p.y - 0.6, this.p.z + this.v.z * dt, HW, 0.5)) this.v.z = 0
    }
    const was = this.ground
    const r = w.move(this.p, this.v, HW, h, dt)
    const beforeMobPush = this.p.clone()
    this.mobs.resolvePlayerCollision(this.p, HW, h)
    // Remove velocity into a creature so the player does not jitter against it.
    if (this.p.x !== beforeMobPush.x && Math.sign(this.v.x) === Math.sign(this.p.x - beforeMobPush.x)) this.v.x = 0
    if (this.p.z !== beforeMobPush.z && Math.sign(this.v.z) === Math.sign(this.p.z - beforeMobPush.z)) this.v.z = 0
    this.ground = r.ground
    // step up single blocks when walking with the joystick, and climb out of water
    if (r.wall && len > 0.3) {
      const n = Math.hypot(tx, tz) || 1
      const free = !w.overlaps(this.p.x + (tx / n) * 0.4, this.p.y + 1.05, this.p.z + (tz / n) * 0.4, HW, h)
      if (free && wet && jump) this.v.y = 7
      else if (free && this.ground && !st.crouch && st.touch) this.v.y = 8.5
    }
    if (this.ground) {
      if (!was) {
        const fall = this.peak - this.p.y
        if (fall > 3.6) this.damage(Math.floor(fall - 3))
        else if (fall > 0.5) this.sound.stepOn()
      }
      this.peak = this.p.y
    } else this.peak = Math.max(this.peak, this.p.y)
    const v = Math.hypot(this.v.x, this.v.z)
    if (this.ground && v > 0.8) {
      this.bob += dt * v * 1.75
      this.stepT += dt * v
      if (this.stepT > 2.4) {
        this.stepT = 0
        this.sound.stepOn()
      }
    }
    if (this.p.y < -8) this.damage(99)
    this.survive(dt, sprint && len > 0.5, headWet)
    return headWet
  }

  // ---------- visuals ----------
  private refreshHeld() {
    const id = this.held()?.id ?? 0
    if (id === this.heldId) return
    this.heldId = id
    if (this.vmItem) this.vm.remove(this.vmItem)
    if (this.handItem) this.rig.arms[0].remove(this.handItem)
    this.vmItem = this.handItem = null
    shared.uHeld.value = id === B.torch ? 0.95 : id === B.lamp ? 1 : 0
    if (!id) return
    const kind = heldTilt(id)
    const a = this.items.mesh(id)
    if (kind === 'tool') {
      a.position.set(0.5, -0.5, -0.86)
      a.rotation.set(-0.5, 0.25, 0.12)
      a.scale.setScalar(0.72)
    } else if (kind === 'block') {
      a.position.set(0.5, -0.52, -0.95)
      a.rotation.set(0.1, 0.65, 0)
      a.scale.setScalar(0.62)
    } else {
      a.position.set(0.46, -0.48, -0.9)
      a.rotation.set(-0.1, 0.35, 0)
      a.scale.setScalar(0.7)
    }
    this.vm.add(a)
    this.vmItem = a
    const b = this.items.mesh(id)
    b.position.set(0, -0.58, -0.04)
    b.rotation.x = kind === 'tool' ? -1.35 : -0.4
    b.scale.setScalar(kind === 'tool' ? 0.8 : 0.45)
    b.castShadow = true
    this.rig.arms[0].add(b)
    this.handItem = b
  }
  private visuals(dt: number) {
    this.refreshHeld()
    const st = this.state
    this.swing = Math.min(1, this.swing + dt * 3.6)
    const sw = this.swing < 1 ? Math.sin(this.swing * Math.PI) : 0
    const v = Math.hypot(this.v.x, this.v.z)
    const target = st.crouch ? 1.22 : 1.56
    this.eye += (target - this.eye) * Math.min(1, dt * 12)

    const covered = this.dimension === 'overworld' && this.p.y < this.world.top(Math.floor(this.p.x), Math.floor(this.p.z)) - 5
    const lum = covered ? 0.45 : 1
    ;(this.vmArm.material as THREE.MeshLambertMaterial).color.setScalar(lum)
    this.rig.mat.color.setScalar(lum)

    const amp = this.ground ? Math.min(1, v / 5) : 0
    this.vm.position.set(Math.cos(this.bob) * 0.0035 * amp - sw * 0.035, -Math.abs(Math.sin(this.bob)) * 0.005 * amp + sw * 0.012, -sw * 0.025)
    this.vm.rotation.set(-sw * 0.55, sw * 0.3, sw * 0.12)

    const R = this.rig, first = st.cam === 0
    this.vm.visible = first && st.phase === 'playing'
    R.root.visible = !first && st.phase !== 'menu' && st.phase !== 'loading'
    R.root.position.copy(this.p)
    R.root.rotation.y = this.yaw
    if (st.phase === 'dead') {
      R.root.visible = true
      R.root.rotation.z = Math.min(1.5, R.root.rotation.z + dt * 4)
    } else R.root.rotation.z = 0
    const walk = Math.sin(this.bob) * Math.min(0.95, v * 0.19)
    const c = st.crouch ? 1 : 0
    R.legs[0].rotation.x = walk - c * 0.25
    R.legs[1].rotation.x = -walk - c * 0.25
    R.arms[1].rotation.x = walk * 0.9 + 0.05
    R.arms[0].rotation.x = -walk * 0.9 + (this.heldId ? 0.35 : 0.05) + sw * 1.5
    R.arms[0].rotation.z = 0.08
    R.arms[1].rotation.z = -0.08
    R.body.rotation.x = -c * 0.42
    R.body.position.set(0, 0.72, c * 0.03)
    R.head.rotation.x = this.pitch * 0.8
    R.head.position.set(0, 1.38 - c * 0.14, -c * 0.26)
    for (const a of R.arms) a.position.set(a.position.x, 1.2 - c * 0.1, -c * 0.2)

    // camera
    const e = this.eyePos()
    if (st.phase === 'menu' || st.phase === 'loading') {
      const t = shared.uTime.value * 0.045
      const g = Math.max(this.p.y, SEA + 1)
      this.cam.position.set(this.p.x + Math.cos(t) * 24, g + 15, this.p.z + Math.sin(t) * 24)
      this.cam.lookAt(this.p.x, g + 5, this.p.z)
    } else if (first) {
      this.cam.position.copy(e)
      this.cam.position.y += Math.abs(Math.sin(this.bob)) * 0.045 * amp
      this.cam.rotation.set(this.pitch, this.yaw, 0)
    } else {
      const front = st.cam === 2
      const yaw = this.yaw + (front ? Math.PI : 0), pitch = front ? -this.pitch : this.pitch
      this.cam.rotation.set(pitch, yaw, 0)
      const back = new THREE.Vector3(0, 0, 1).applyEuler(this.cam.rotation)
      const hit = this.world.raycast(e, back, 4.4)
      this.cam.position.copy(e).addScaledVector(back, hit ? Math.max(0.4, hit.dist - 0.3) : 4.2)
    }
    const fov = 72 + (v > 5.4 && first ? 6 : 0)
    if (Math.abs(this.cam.fov - fov) > 0.1) {
      this.cam.fov += (fov - this.cam.fov) * Math.min(1, dt * 7)
      this.cam.updateProjectionMatrix()
    }
  }

  private daylight() {
    return this.dimension === 'overworld' ? this.sky.day : 0
  }
  private loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop)
    const raw = (now - (this.last || now)) / 1000
    this.last = now
    const dt = Math.min(0.05, raw)
    this.frame++
    shared.uTime.value += dt
    const st = this.state
    this.world.update(this.p.x, this.p.z)

    // streaming in a dimension reached through a portal
    if (this.traveling && this.world.ready) {
      const got = this.world.loadedAround(this.p.x, this.p.z, 1)
      const cur = st.travel
      if (cur && Math.abs(cur.progress - got) > 0.02) this.set({ travel: { ...cur, progress: got } })
      if (got === 1) {
        this.traveling = false
        this.land()
        this.set({ travel: null })
        if (this.dimension === 'end' && this.flags.dragonDead) this.openExitPortal(false)
        if (st.phase === 'playing') this.toast(DIMENSION_ARRIVED[this.dimension])
      }
    }

    if (st.phase === 'loading' && this.world.ready) {
      const got = this.world.loadedAround(this.p.x, this.p.z, 2)
      if (got !== st.progress) this.set({ progress: got })
      if (got === 1) {
        this.land()
        this.set({ phase: 'menu' })
      }
    }
    let under = false
    if (st.phase === 'playing' || st.phase === 'dead') {
      const here = this.world.has(this.p.x, this.p.z)
      if (here && !this.placed && !this.traveling) this.land()
      if (st.phase === 'playing' && here && this.placed && !this.traveling) {
        under = this.physics(dt)
        this.time += dt
        this.act(dt)
        this.portalTick(dt)
      }
      this.mobs.update(dt, { p: this.p, crouch: st.crouch, alive: this.state.phase === 'playing' && !this.traveling }, this.daylight())
      if (this.dimension === 'end' && !this.traveling) this.endFight.update(dt, { p: this.p, alive: st.phase === 'playing' }, this.world)
      this.dropStep(dt)
      this.decayStep()
    }
    this.eyeStep(dt)
    this.bitStep(dt)
    this.visuals(dt)
    const camBlock = this.world.get(Math.floor(this.cam.position.x), Math.floor(this.cam.position.y), Math.floor(this.cam.position.z))
    under ||= camBlock === B.water || camBlock === B.lava
    this.sky.update((this.time % DAY) / DAY, this.cam.position, this.p, this.world.radius * 16 - 4, under, this.dimension)
    this.sound.tick()

    this.tick += dt
    if (this.tick > 0.3) {
      this.tick = 0
      const f = (this.time % DAY) / DAY, mins = Math.floor(((6 + f * 24) % 24) * 60)
      const clock = `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(Math.floor((mins % 60) / 10) * 10).padStart(2, '0')}`
      const biome = BIOMES[this.world.biome(this.p.x, this.p.z)].name, night = this.dimension === 'overworld' && this.sky.day < 0.4
      const day = Math.floor(this.time / DAY) + 1
      if (day > this.days) {
        this.days = day
        if (this.dimension === 'overworld') this.toast(`Day ${day}`)
      }
      const boss = this.dimension === 'end' ? this.endFight.boss() : null
      const bossKey = boss ? `${boss.hp}/${boss.max}` : ''
      const patch: Partial<Snapshot> = {}
      if (clock !== st.clock) patch.clock = clock
      if (biome !== st.biome) patch.biome = biome
      if (night !== st.night) patch.night = night
      if (day !== st.day) patch.day = day
      if (bossKey !== this.bossKey) {
        this.bossKey = bossKey
        patch.boss = boss
      }
      if (Object.keys(patch).length) this.set(patch)
    }
    if (this.toastT > 0 && (this.toastT -= dt) <= 0) this.set({ toast: '' })
    this.saveT += dt
    if (this.saveT > 12) this.save()
    this.adapt(raw)

    if (this.sky.light.castShadow && (!st.touch || this.frame % 2 === 0)) this.gl.shadowMap.needsUpdate = true
    this.gl.render(this.scene, this.cam)
  }
  /** put the player on solid ground once the terrain around them exists */
  private land() {
    if (!this.placed || this.world.overlaps(this.p.x, this.p.y, this.p.z, HW, 1.75)) {
      let y = Math.floor(this.p.y)
      while (y < 110 && this.world.overlaps(this.p.x, y, this.p.z, HW, 1.75)) y++
      while (y > 1 && !this.world.overlaps(this.p.x, y - 1, this.p.z, HW, 1.75)) y--
      this.p.y = y
    }
    this.peak = this.p.y
    this.placed = true
  }
  private act(dt: number) {
    let a: ReturnType<Engine['aim']> | null = null
    let digging = false
    if (!this.state.panel) {
      if (this.state.touch) {
        const now = performance.now()
        for (const f of this.fingers.values()) {
          if (!f.dig && !f.moved && now - f.t > 240) f.dig = true
          if (f.dig && !digging) {
            digging = true
            a = this.aim(f.x, f.y)
          }
        }
      }
      if (this.mouseDown) digging = true
      a ??= this.aim()
      if (digging) {
        if (a.mob || a.end) {
          this.dig = null
          if (this.swing >= 1) this.hitMob(a)
        } else this.digStep(dt, a.hit)
      }
    }
    if (!digging) this.dig = null
    const h = this.dig?.hit ?? (this.state.touch ? null : a?.hit)
    this.outline.visible = !!h
    if (h) this.outline.position.set(h.x + 0.5, h.y + 0.5, h.z + 0.5)
    this.crack.visible = !!this.dig
    if (this.dig) {
      this.crack.position.set(this.dig.hit.x + 0.5, this.dig.hit.y + 0.5, this.dig.hit.z + 0.5)
      this.crack.geometry = this.crackGeo[Math.min(3, Math.floor((this.dig.t / this.dig.need) * 4))]
    }
  }

  /** quietly lower the load when a device cannot keep up */
  private adapt(raw: number) {
    if (document.hidden || raw > 0.5 || this.state.phase !== 'playing') return
    this.fps += (1 / Math.max(0.001, raw) - this.fps) * 0.03
    this.slow = this.fps < 27 ? this.slow + raw : 0
    if (this.slow < 5) return
    this.slow = 0
    this.fps = 45
    const pr = this.gl.getPixelRatio()
    if (pr > 1) {
      this.gl.setPixelRatio(Math.max(1, pr - 0.5))
      this.resize()
    } else if (this.world.radius > 4) this.world.radius--
    else if (this.sky.light.castShadow) this.sky.light.castShadow = false
    else if (pr > 0.7) {
      this.gl.setPixelRatio(0.7)
      this.resize()
    }
  }
  private resize() {
    const w = innerWidth, h = innerHeight
    this.gl.setSize(w, h, false)
    this.cam.aspect = w / h
    this.cam.updateProjectionMatrix()
  }

  save() {
    this.saveT = 0
    if (this.wiped) return
    if (this.state.phase !== 'playing' && this.state.phase !== 'dead') return
    const dead = this.state.phase === 'dead'
    const s: Save = {
      v: 1, dimension: this.dimension, seed: this.seed, edits: this.world.serialize(), p: dead ? [this.spawn[0] + 0.5, this.spawn[1], this.spawn[2] + 0.5] : [this.p.x, this.p.y, this.p.z],
      spawn: this.spawn, yaw: this.yaw, pitch: this.pitch, hp: dead ? 20 : this.state.hp, food: dead ? 20 : this.state.food, time: this.time, slots: this.inv.slots,
      armor: this.inv.armor,
    }
    try {
      localStorage.setItem(`${SAVE}-${s.dimension ?? 'overworld'}`, JSON.stringify(s))
    } catch {
      this.toast('Could not save the world on this device')
    }
  }
  dispose() {
    this.save()
    this.abort.abort()
    cancelAnimationFrame(this.raf)
    this.release()
    this.endFight.dispose()
    for (const d of this.drops) this.scene.remove(d.m)
    this.drops = []
    for (const e of this.eyeFx) this.scene.remove(e.m)
    this.eyeFx = []
    this.mobs.dispose()
    this.sound.dispose()
    this.world.dispose()
    for (const g of this.crackGeo) g.dispose()
    this.outline.geometry.dispose()
    ;(this.outline.material as THREE.Material).dispose()
    ;(this.crack.material as THREE.Material).dispose()
    this.bits.geometry.dispose()
    ;(this.bits.material as THREE.Material).dispose()
    this.rig.mat.dispose()
    ;(this.vmArm.material as THREE.Material).dispose()
    this.gl.dispose()
  }
}
