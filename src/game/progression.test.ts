import { describe, expect, it } from 'vitest'
import { B, CS, I } from './blocks'
import { makeCrystal, makeDragon, makeRig } from './models'
import { SPECS } from './mobs'
import {
  activateEndPortal, buildPortal, editsToMap, endPortalCenter, frontOf, getEdit, mapToEdits, planNetherTravel, portalAt, tryIgnitePortal,
  type PortalAnchor, type WorldLike,
} from './portals'
import { RECIPES } from './recipes'
import { END_ARRIVAL, END_PLATFORM_Y, FRAME_OFFSETS, STRONGHOLD_Y, WorldGen, endPillars, idx } from './worldgen'

class FakeWorld implements WorldLike {
  private cells = new Map<string, number>()
  private key(x: number, y: number, z: number) {
    return `${x},${y},${z}`
  }
  get(x: number, y: number, z: number) {
    return this.cells.get(this.key(x, y, z)) ?? 0
  }
  set(x: number, y: number, z: number, id: number) {
    if (id === 0) this.cells.delete(this.key(x, y, z))
    else this.cells.set(this.key(x, y, z), id)
  }
}

/** A 4×5 obsidian frame in the plane z = 5 with a 2×3 opening starting at (x0, y0). */
function buildFrame(w: FakeWorld, x0: number, y0: number, z0: number, corners = true) {
  for (let dy = -1; dy <= 3; dy++)
    for (let dx = -1; dx <= 2; dx++) {
      const inner = dx >= 0 && dx <= 1 && dy >= 0 && dy <= 2
      if (inner) continue
      if (!corners && (dx === -1 || dx === 2) && (dy === -1 || dy === 3)) continue
      w.set(x0 + dx, y0 + dy, z0, B.obsidian)
    }
}

describe('Nether portals', () => {
  it('lights a 4×5 obsidian frame from a fire starter click', () => {
    const w = new FakeWorld()
    buildFrame(w, 11, 21, 5)
    expect(tryIgnitePortal(w, { x: 10, y: 21, z: 5 }, [0, 0, 1])).not.toBeNull()
    for (let dy = 0; dy <= 2; dy++)
      for (let dx = 0; dx <= 1; dx++) expect(w.get(11 + dx, 21 + dy, 5)).toBe(B.nether_portal)
    expect(portalAt(w, 11, 21, 5)).toEqual({ x: 11, y: 21, z: 5, axis: 'x' })
  })

  it('accepts a frame without corner blocks and rejects a broken frame', () => {
    const w = new FakeWorld()
    buildFrame(w, 11, 21, 5, false)
    expect(tryIgnitePortal(w, { x: 13, y: 22, z: 5 }, [-1, 0, 0])).not.toBeNull()

    const broken = new FakeWorld()
    buildFrame(broken, 11, 21, 5)
    broken.set(13, 23, 5, 0)
    expect(tryIgnitePortal(broken, { x: 10, y: 22, z: 5 }, [1, 0, 0])).toBeNull()
  })

  it('detects a portal built along the z axis', () => {
    const w = new FakeWorld()
    for (let dy = -1; dy <= 3; dy++)
      for (let dz = -1; dz <= 2; dz++) {
        const inner = dz >= 0 && dz <= 1 && dy >= 0 && dy <= 2
        if (!inner) w.set(4, 20 + dy, 10 + dz, B.obsidian)
      }
    expect(tryIgnitePortal(w, { x: 4, y: 21, z: 9 }, [0, 0, 1])).not.toBeNull()
    expect(portalAt(w, 4, 21, 11)).toEqual({ x: 4, y: 20, z: 10, axis: 'z' })
  })
})

describe('End portal', () => {
  const y = 12

  it('activates only once every frame holds an Eye of Ender', () => {
    const w = new FakeWorld()
    for (const [dx, dz] of FRAME_OFFSETS) w.set(dx, y, dz, B.end_frame_eye)
    const last = FRAME_OFFSETS[FRAME_OFFSETS.length - 1]
    w.set(last[0], y, last[1], B.end_frame)
    expect(activateEndPortal(w, last[0], y, last[1])).toBeNull()
    w.set(last[0], y, last[1], B.end_frame_eye)
    expect(activateEndPortal(w, last[0], y, last[1])).toEqual({ x: 0, y, z: 0 })
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) expect(w.get(dx, y, dz)).toBe(B.end_portal)
    expect(endPortalCenter(w, 1, y, -1)).toEqual({ x: 0, y, z: 0 })
  })
})

describe('Dimension travel planning', () => {
  const seed = 20261225

  it('creates a lit matching portal in the Nether and links both sides', () => {
    const ow = editsToMap([])
    const anchor: PortalAnchor = { x: 40, y: 70, z: -24, axis: 'x' }
    buildPortal(ow, anchor)
    const owEdits = mapToEdits(ow)
    const plan = planNetherTravel({ seed, from: 'overworld', portal: anchor, destEdits: [], links: [] })
    expect(plan.to).toBe('nether')
    expect(plan.created).toBe(true)
    expect(plan.links).toHaveLength(1)

    const dest = editsToMap(plan.edits)
    const ne = plan.links[0].ne
    for (let dy = 0; dy <= 2; dy++)
      for (let dx = 0; dx <= 1; dx++) expect(getEdit(dest, ne.x + dx, ne.y + dy, ne.z)).toBe(B.nether_portal)
    // arrival cell is cleared air standing on solid ground
    const [ax, ay, az] = plan.arrival
    expect(getEdit(dest, Math.floor(ax), Math.floor(ay), Math.floor(az))).toBe(0)
    expect(getEdit(dest, Math.floor(ax), Math.floor(ay) - 1, Math.floor(az))).toBe(B.netherrack)

    // walking back through the new portal returns to the original overworld portal
    const back = planNetherTravel({ seed, from: 'nether', portal: ne, destEdits: owEdits, links: plan.links })
    expect(back.to).toBe('overworld')
    expect(back.created).toBe(false)
    expect(back.arrival).toEqual(frontOf(anchor))
  })

  it('builds an overworld portal when a nether portal has no overworld twin', () => {
    const ne: PortalAnchor = { x: 6, y: 48, z: 6, axis: 'x' }
    const plan = planNetherTravel({ seed, from: 'nether', portal: ne, destEdits: [], links: [] })
    expect(plan.to).toBe('overworld')
    expect(plan.created).toBe(true)
    const ow = plan.links[0].ow
    const dest = editsToMap(plan.edits)
    expect(getEdit(dest, ow.x, ow.y, ow.z)).toBe(B.nether_portal)
    expect(getEdit(dest, ow.x, ow.y, ow.z + 1)).toBe(0)
  })
})

describe('World generation', () => {
  const seed = 1337

  it('hides three strongholds with filled frames and a staircase to the surface', () => {
    const gen = new WorldGen(seed, 'overworld')
    const sites = gen.strongholdSites()
    expect(sites.length).toBeGreaterThanOrEqual(1)
    for (const s of sites) {
      expect(s.steps).toBeGreaterThanOrEqual(12)
      expect(12 - s.filled.length).toBeGreaterThanOrEqual(4)
    }
    const s = sites[0]
    const blocks = new Map<string, number>()
    const c0x = Math.floor((s.x - 8) / CS), c1x = Math.floor((s.x + 8) / CS)
    const c0z = Math.floor((s.z - 8) / CS), c1z = Math.floor(((s.z + 6 + s.steps + 4) / CS))
    for (let cz = c0z; cz <= c1z; cz++)
      for (let cx = c0x; cx <= c1x; cx++) {
        const g = gen.generate(cx, cz)
        for (let y = 0; y < 112; y++)
          for (let z = 0; z < CS; z++)
            for (let x = 0; x < CS; x++) {
              const wx = cx * CS + x, wz = cz * CS + z
              if (Math.abs(wx - s.x) > 5 || wz < s.z - 5 || wz > s.z + 6 + s.steps + 3) continue
              blocks.set(`${wx},${y},${wz}`, g.blocks[idx(x, y, z)])
            }
      }
    expect(blocks.size).toBeGreaterThan(100)
    let frames = 0, eyes = 0
    for (const [dx, dz] of FRAME_OFFSETS) {
      const id = blocks.get(`${s.x + dx},${STRONGHOLD_Y},${s.z + dz}`)
      if (id === B.end_frame) frames++
      if (id === B.end_frame_eye) eyes++
    }
    expect(frames + eyes).toBe(12)
    expect(eyes).toBe(s.filled.length)
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) expect(blocks.get(`${s.x + dx},${STRONGHOLD_Y},${s.z + dz}`)).toBe(B.air)
    // the porch at the top of the stairs is open to the sky
    const exitZ = s.z + 6 + s.steps
    const topY = STRONGHOLD_Y + s.steps
    expect(blocks.get(`${s.x},${topY + 1},${exitZ}`)).toBe(B.air)
    expect(blocks.get(`${s.x},${topY},${exitZ}`)).toBeDefined()
    expect([B.stone_brick, B.mossy_brick]).toContain(blocks.get(`${s.x},${topY},${exitZ}`))
  })

  it('generates a netherrack Nether with a lava sea, ceiling glowstone and a fortress', () => {
    const gen = new WorldGen(seed, 'nether')
    const counts: Record<number, number> = {}
    for (let cz = -1; cz <= 1; cz++)
      for (let cx = -1; cx <= 1; cx++) {
        const g = gen.generate(cx, cz)
        for (const id of g.blocks) counts[id] = (counts[id] ?? 0) + 1
      }
    expect(counts[B.netherrack]).toBeGreaterThan(1000)
    expect(counts[B.lava]).toBeGreaterThan(20)
    expect(counts[B.glowstone]).toBeGreaterThan(0)
    expect(counts[B.air]).toBeGreaterThan(1000)

    let fort: { x: number; z: number; y: number } | null = null
    for (let rz = -4; rz <= 4 && !fort; rz++) for (let rx = -4; rx <= 4 && !fort; rx++) fort = gen.fortressAt(rx, rz)
    expect(fort).not.toBeNull()
    const f = fort!
    const cx = Math.floor(f.x / CS), cz = Math.floor(f.z / CS)
    const chunks = new Map<string, Uint8Array>()
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) chunks.set(`${cx + dx},${cz + dz}`, gen.generate(cx + dx, cz + dz).blocks)
    const at = (x: number, y: number, z: number) => {
      const qx = Math.floor(x / CS), qz = Math.floor(z / CS)
      return chunks.get(`${qx},${qz}`)![idx(x - qx * CS, y, z - qz * CS)]
    }
    expect(at(f.x, f.y, f.z)).toBe(B.nether_brick)
    expect(at(f.x, f.y + 11, f.z)).toBe(B.glowstone)
    expect(at(f.x - 8, f.y + 1, f.z - 6)).toBe(B.nether_brick)
    expect(at(f.x - 8, f.y + 5, f.z - 6)).toBe(B.air)
    expect(at(f.x - 6, f.y + 3, f.z - 6)).toBe(B.air)
    expect(at(f.x - 7, f.y + 1, f.z - 7)).toBe(B.nether_brick)
  })

  it('builds the End island with obsidian pillars and the arrival platform', () => {
    const gen = new WorldGen(seed, 'end')
    const g = gen.generate(0, 0)
    const at = (x: number, y: number, z: number) => g.blocks[idx(x, y, z)]
    expect(at(END_ARRIVAL[0] - 0.5, END_PLATFORM_Y, 0)).toBe(B.obsidian)
    expect(at(12, END_ARRIVAL[1], 0)).toBe(B.air)
    let endStone = 0
    for (const id of g.blocks) if (id === B.end_stone) endStone++
    expect(endStone).toBeGreaterThan(100)

    const pillars = endPillars(seed)
    expect(pillars).toHaveLength(6)
    const p = pillars.find((q) => Math.floor(q.x / CS) === 0 && Math.floor(q.z / CS) === 0) ?? pillars[0]
    const pcx = Math.floor(p.x / CS), pcz = Math.floor(p.z / CS)
    const pg = gen.generate(pcx, pcz)
    expect(pg.blocks[idx(p.x - pcx * CS, p.top, p.z - pcz * CS)]).toBe(B.obsidian)
    // far outside the island is empty void
    const far = gen.generate(9, 9)
    expect(far.blocks.every((id) => id === 0)).toBe(true)
  })

  it('buries Ancient Debris in the Nether for the Netherite chain', () => {
    let found = 0
    for (let s = 1; s < 25 && !found; s++) {
      const gen = new WorldGen(s, 'nether')
      for (let cz = -1; cz <= 1 && !found; cz++)
        for (let cx = -1; cx <= 1 && !found; cx++) {
          const g = gen.generate(cx, cz)
          for (const id of g.blocks)
            if (id === B.ancient_debris) {
              found++
              break
            }
        }
    }
    expect(found).toBeGreaterThan(0)
  })
})

describe('Progression content', () => {
  it('offers the crafting chain for fire starters, blaze powder, Eyes of Ender and gold', () => {
    const has = (out: number) => RECIPES.find((r) => r.out === out)
    const starter = has(I.firestarter)
    expect(starter?.need.map((q) => q.any[0])).toEqual(expect.arrayContaining([I.iron, I.coal]))
    expect(has(I.blaze_powder)?.need[0].any).toContain(I.blaze_rod)
    const eye = has(I.eye_ender)
    expect(eye?.need.map((q) => q.any[0])).toEqual(expect.arrayContaining([I.ender_pearl, I.blaze_powder]))
    expect(has(I.gold)?.at).toBe('kiln')
    expect(has(B.glowstone)).toBeDefined()
  })

  it('has mob rigs, drops and models for blazes, piglins, the dragon and end crystals', () => {
    expect(SPECS.blaze.drops[0][0]).toBe(I.blaze_rod)
    expect(SPECS.blaze.flyer).toBe(true)
    expect(SPECS.piglin.neutral).toBe(true)
    expect(makeRig('blaze').arms).toHaveLength(2)
    expect(makeRig('piglin').extra).toBeDefined()
    const dragon = makeDragon()
    expect(dragon.neck).toHaveLength(3)
    expect(dragon.tail).toHaveLength(6)
    const crystal = makeCrystal()
    expect(crystal.core).toBeDefined()
    crystal.dispose()
  })
})
