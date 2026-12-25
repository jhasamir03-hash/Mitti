import { B, CS, SEA, WH } from './blocks'
import { hash2, lerp, Noise, rng, smooth } from './noise'

export const idx = (x: number, y: number, z: number) => (y * CS + z) * CS + x

export interface GenChunk {
  blocks: Uint8Array
  biomes: Uint8Array
}

/** Biome ids, in the order of BIOMES in blocks.ts */
export const Bi = {
  ocean: 0, frozen: 1, beach: 2, plains: 3, meadow: 4, forest: 5, birch: 6, dark: 7, jungle: 8, desert: 9,
  savanna: 10, badlands: 11, taiga: 12, snow: 13, snowtaiga: 14, spikes: 15, mountain: 16, peak: 17,
  swamp: 18, pink: 19, shroom: 20,
} as const

interface Col {
  h: number
  biome: number
}

const TREE_DENSITY: Partial<Record<number, number>> = {
  [Bi.plains]: 0.003, [Bi.meadow]: 0.002, [Bi.forest]: 0.035, [Bi.birch]: 0.035, [Bi.dark]: 0.07,
  [Bi.jungle]: 0.07, [Bi.desert]: 0.006, [Bi.savanna]: 0.007, [Bi.badlands]: 0.002, [Bi.taiga]: 0.04,
  [Bi.snow]: 0.002, [Bi.snowtaiga]: 0.03, [Bi.spikes]: 0.006, [Bi.mountain]: 0.006, [Bi.swamp]: 0.016,
  [Bi.pink]: 0.022, [Bi.shroom]: 0.01,
}

const MARGIN = 5

export class WorldGen {
  private n: Noise
  private c: Noise
  constructor(readonly seed: number, readonly dimension: 'overworld' | 'nether' | 'end' = 'overworld') {
    const offset = dimension === 'nether' ? 0x4f1bbcdc : dimension === 'end' ? 0x6d2b79f5 : 0
    this.n = new Noise(seed ^ offset)
    this.c = new Noise(seed ^ 0x5bd1e995 ^ offset)
  }

  column(x: number, z: number): Col {
    const n = this.n
    const cont = n.fbm(x / 520, z / 520, 3) + 0.14
    const m = n.fbm(x / 300 + 511.3, z / 300 - 87.1, 3)
    const temp = n.fbm(x / 420 - 903.7, z / 420 + 33.9, 2) * 1.5
    const hum = n.fbm(x / 340 + 211.1, z / 340 + 702.3, 2) * 1.5
    const w = n.fbm(x / 240 - 77.7, z / 240 - 404.4, 2) * 1.5

    const land = smooth(-0.12, 0.06, cont)
    let h = lerp(SEA - 16, SEA + 4, land) + land * smooth(0.06, 0.5, cont) * 8
    h += n.fbm(x / 70, z / 70, 3) * 7 * (0.3 + 0.7 * land)
    const mf = smooth(0.1, 0.38, m) * land
    if (mf > 0) {
      const r = 1 - Math.min(1, Math.abs(n.fbm(x / 95 + 9.3, z / 95 + 4.1, 3)) * 2.4)
      h += mf * (8 + 20 * r * r)
    }
    const sf = smooth(0.2, 0.3, hum) * smooth(-0.08, -0.04, temp) * (1 - smooth(0.08, 0.12, temp)) * (1 - mf) * land
    h = lerp(h, SEA + 0.7 + n.n2(x / 13, z / 13) * 1.8, sf * 0.92)
    const bf = smooth(0.2, 0.3, temp) * smooth(0.02, 0.14, w) * (1 - mf) * land
    if (bf > 0) {
      const p = n.fbm(x / 58 + 31, z / 58 - 71, 2)
      h += bf * (smooth(0, 0.05, p) * 12 + smooth(0.14, 0.19, p) * 9 + 3)
    }
    h = Math.max(4, Math.min(76, Math.min(WH - 18, Math.floor(h))))

    let b: number
    if (h < SEA - 1 && sf < 0.5) b = temp < -0.22 ? Bi.frozen : Bi.ocean
    else if (h <= SEA + 1 && land < 0.98 && sf < 0.5) b = temp < -0.22 ? Bi.snow : Bi.beach
    else if (mf > 0.5) b = temp < -0.06 || h > 80 ? Bi.peak : Bi.mountain
    else if (temp < -0.2) b = hum > 0.05 ? Bi.snowtaiga : w > 0.16 ? Bi.spikes : Bi.snow
    else if (temp < -0.07) b = Bi.taiga
    else if (temp > 0.18) b = bf > 0.5 ? Bi.badlands : hum < 0.02 ? Bi.desert : hum < 0.12 ? Bi.savanna : Bi.jungle
    else if (temp > 0.09 && hum > 0.1) b = Bi.jungle
    else if (temp > 0.09 && hum < -0.12) b = Bi.savanna
    else if (hum > 0.24) b = Bi.swamp
    else if (w > 0.26) b = Bi.pink
    else if (w < -0.3) b = Bi.shroom
    else if (hum > 0.1) b = Bi.dark
    else if (hum > -0.06) b = w > 0.06 ? Bi.birch : Bi.forest
    else b = w > 0.08 ? Bi.meadow : Bi.plains
    return { h, biome: b }
  }

  private cave(x: number, y: number, z: number, h: number) {
    if (y < 2) return false
    // keep sea and lake floors sealed so water never hangs over a hole
    if (h <= SEA + 1 && y > h - 5) return false
    const a = this.c.n3(x / 30, y / 20, z / 30)
    if (Math.abs(a) < 0.075) {
      const b = this.c.n3(x / 30 + 91.5, y / 20 - 40.2, z / 30 + 13.7)
      if (Math.abs(b) < 0.085) return true
    }
    return y < h - 12 && y < 30 && this.c.n3(x / 44 - 300, y / 22, z / 44 + 77) > 0.42
  }

  generate(cx: number, cz: number): GenChunk {
    if (this.dimension !== 'overworld') return this.generateDimension(cx, cz)
    const blocks = new Uint8Array(CS * CS * WH)
    const biomes = new Uint8Array(CS * CS)
    const X0 = cx * CS, Z0 = cz * CS
    const W = CS + MARGIN * 2
    const cols: Col[] = new Array(W * W)
    for (let z = 0; z < W; z++)
      for (let x = 0; x < W; x++) cols[z * W + x] = this.column(X0 + x - MARGIN, Z0 + z - MARGIN)

    for (let z = 0; z < CS; z++)
      for (let x = 0; x < CS; x++) {
        const { h, biome } = cols[(z + MARGIN) * W + x + MARGIN]
        biomes[z * CS + x] = biome
        const wx = X0 + x, wz = Z0 + z
        const depth = 3 + Math.floor(hash2(wx, wz, 5) * 2)
        for (let y = 0; y <= h; y++) {
          let id = B.stone
          if (y === 0 || (y === 1 && hash2(wx, wz, 11) < 0.5)) id = B.bedrock
          else if (y > h - depth) id = this.surface(biome, y, h, wx, wz)
          else if (biome === Bi.badlands && y > SEA - 4) id = this.strata(y)
          else if ((biome === Bi.desert || biome === Bi.beach) && y > h - depth - 4) id = B.sandstone
          if (id !== B.bedrock && this.cave(wx, y, wz, h)) id = B.air
          blocks[idx(x, y, z)] = id
        }
        for (let y = h + 1; y <= SEA; y++) blocks[idx(x, y, z)] = B.water
        if (h < SEA && (biome === Bi.frozen || biome === Bi.snow)) blocks[idx(x, SEA, z)] = B.ice
        this.plant(blocks, x, h, z, biome, wx, wz)
      }

    this.ores(blocks, cx, cz)

    // Trees: every chunk replays the trees of its margin so canopies cross chunk borders seamlessly.
    for (let z = 0; z < W; z++)
      for (let x = 0; x < W; x++) {
        const c = cols[z * W + x]
        const d = TREE_DENSITY[c.biome]
        if (!d || c.h <= SEA) continue
        const wx = X0 + x - MARGIN, wz = Z0 + z - MARGIN
        const r = hash2(wx, wz, 77)
        if (r >= d || !this.isTreeMin(wx, wz, r)) continue
        if (this.cave(wx, c.h, wz, c.h)) continue
        this.tree(blocks, x - MARGIN, c.h + 1, z - MARGIN, c.biome, hash2(wx, wz, 78), wx, wz)
      }
    return { blocks, biomes }
  }

  private isTreeMin(x: number, z: number, r: number) {
    for (let dz = -2; dz <= 2; dz++)
      for (let dx = -2; dx <= 2; dx++) if ((dx || dz) && hash2(x + dx, z + dz, 77) < r) return false
    return true
  }

  private strata(y: number) {
    const k = hash2(y, 0, this.seed ^ 3)
    return k < 0.4 ? B.clay_red : k < 0.75 ? B.clay_orange : B.clay_cream
  }

  private surface(biome: number, y: number, h: number, x: number, z: number) {
    const top = y === h
    switch (biome) {
      case Bi.ocean:
      case Bi.frozen:
        return this.n.n2(x / 24, z / 24) > 0.15 ? B.gravel : B.sand
      case Bi.beach:
        return B.sand
      case Bi.desert:
        return B.sand
      case Bi.badlands:
        return h > SEA + 14 ? this.strata(y) : B.red_sand
      case Bi.mountain:
        if (h > 66 || this.n.n2(x / 18, z / 18) > 0.25) return h > 74 && top ? B.snow : B.stone
        return top ? B.grass : B.dirt
      case Bi.peak:
        return y > h - 2 ? B.snow : B.stone
      case Bi.snow:
      case Bi.snowtaiga:
        return top ? (h < SEA ? B.dirt : B.snowgrass) : B.dirt
      case Bi.spikes:
        return top ? B.snow : B.dirt
      case Bi.taiga:
        return top ? (this.n.n2(x / 11, z / 11) > 0.2 ? B.podzol : B.grass) : B.dirt
      case Bi.shroom:
        return top ? B.spore : B.dirt
      default:
        return top && h >= SEA ? B.grass : B.dirt
    }
  }

  private plant(d: Uint8Array, x: number, h: number, z: number, biome: number, wx: number, wz: number) {
    if (h < SEA || h + 1 >= WH) return
    const g = d[idx(x, h, z)]
    const at = idx(x, h + 1, z)
    if (g === B.air || d[at] !== B.air) return
    const r = hash2(wx, wz, 31), k = hash2(wx, wz, 32)
    if (g === B.sand || g === B.red_sand) {
      if (biome !== Bi.beach && r < 0.012) d[at] = B.deadbush
      return
    }
    if (g === B.spore) {
      if (r < 0.05) d[at] = k < 0.5 ? B.shroom_r : B.shroom_b
      return
    }
    if (g !== B.grass && g !== B.podzol) return
    const patch = this.n.n2(wx / 12 + 40, wz / 12)
    const dens = biome === Bi.jungle ? 0.3 : biome === Bi.savanna ? 0.24 : biome === Bi.plains || biome === Bi.meadow ? 0.2 : 0.1
    if (r < dens * (0.7 + patch)) d[at] = (biome === Bi.jungle || biome === Bi.taiga) && k < 0.5 ? B.fern : B.tallgrass
    else if (r > 1 - (biome === Bi.meadow ? 0.12 : 0.012)) d[at] = k < 0.36 ? B.flower_y : k < 0.7 ? B.flower_r : B.flower_p
    else if ((biome === Bi.dark || biome === Bi.swamp) && r > 0.985) d[at] = k < 0.5 ? B.shroom_r : B.shroom_b
  }

  private ores(d: Uint8Array, cx: number, cz: number) {
    const r = rng(Math.floor(hash2(cx, cz, this.seed ^ 91) * 2 ** 31))
    const vein = (id: number, count: number, size: number, maxY: number) => {
      for (let i = 0; i < count; i++) {
        let x = Math.floor(r() * CS), y = 2 + Math.floor(r() * (maxY - 2)), z = Math.floor(r() * CS)
        for (let s = 0; s < size; s++) {
          if (x >= 0 && z >= 0 && x < CS && z < CS && y > 1 && y < WH && d[idx(x, y, z)] === B.stone) d[idx(x, y, z)] = id
          const k = Math.floor(r() * 6)
          if (k === 0) x++
          else if (k === 1) x--
          else if (k === 2) y++
          else if (k === 3) y--
          else if (k === 4) z++
          else z--
        }
      }
    }
    vein(B.ore_coal, 14, 12, 92)
    vein(B.ore_copper, 11, 9, 64)
    vein(B.ore_iron, 10, 7, 48)
    vein(B.ore_gem, 3, 5, 17)
    vein(B.gravel, 3, 18, 50)
  }

  private tree(d: Uint8Array, x: number, y: number, z: number, biome: number, r: number, wx: number, wz: number) {
    const put = (px: number, py: number, pz: number, id: number, force = false) => {
      if (px < 0 || pz < 0 || px >= CS || pz >= CS || py < 0 || py >= WH) return
      const i = idx(px, py, pz)
      const o = d[i]
      if (force || o === B.air || (o >= B.torch && o <= B.shroom_b)) d[i] = id
    }
    const trunk = (h: number, id: number, fat = false) => {
      for (let i = 0; i < h; i++) {
        put(x, y + i, z, id, true)
        if (fat) {
          put(x + 1, y + i, z, id, true)
          put(x, y + i, z + 1, id, true)
          put(x + 1, y + i, z + 1, id, true)
        }
      }
      // roots, so fat trunks never float on a slope
      if (fat) for (const [a, b] of [[1, 0], [0, 1], [1, 1]]) for (let i = 1; i < 4; i++) put(x + a, y - i, z + b, id)
    }
    // rounded canopy with ragged edges
    const blob = (bx: number, by: number, bz: number, rx: number, ry: number, id: number) => {
      const R = Math.ceil(rx), Y = Math.ceil(ry)
      for (let j = -Y; j <= Y; j++)
        for (let k = -R; k <= R; k++)
          for (let i = -R; i <= R; i++) {
            const q = (i * i + k * k) / (rx * rx) + (j * j) / (ry * ry)
            if (q <= 0.72 || (q <= 1.08 && hash2(wx + bx - x + i + j * 31, wz + bz - z + k, 9) < 0.62))
              put(bx + i, by + j, bz + k, id)
          }
    }
    const v = Math.floor(r * 4)
    switch (biome) {
      case Bi.desert:
      case Bi.badlands: {
        for (let i = 0; i < 2 + (v % 3); i++) put(x, y + i, z, B.cactus)
        return
      }
      case Bi.birch: {
        const h = 6 + v
        trunk(h, B.log_birch)
        blob(x, y + h - 1, z, 2.3, 2.8, B.leaf_birch)
        return
      }
      case Bi.dark: {
        const h = 6 + (v % 3)
        trunk(h, B.log_dark, true)
        blob(x, y + h, z, 3.9, 2.3, B.leaf_oak)
        return
      }
      case Bi.jungle: {
        if (r > 0.62) {
          const h = 13 + v * 2
          trunk(h, B.log_jungle, true)
          blob(x, y + h, z, 4.4, 2.6, B.leaf_jungle)
          blob(x + 2, y + h - 5, z - 1, 2.4, 1.6, B.leaf_jungle)
          blob(x - 1, y + h - 8, z + 2, 2.2, 1.4, B.leaf_jungle)
        } else if (r > 0.3) {
          const h = 7 + v
          trunk(h, B.log_jungle)
          blob(x, y + h - 1, z, 2.8, 2.2, B.leaf_jungle)
        } else blob(x, y, z, 1.8, 1.4, B.leaf_jungle)
        return
      }
      case Bi.savanna: {
        const dx = v & 1 ? 1 : -1, dz = v & 2 ? 1 : -1
        trunk(4, B.log_acacia)
        for (let i = 0; i < 3; i++) put(x + dx * (i + 1), y + 3 + i, z, B.log_acacia, true)
        blob(x + dx * 2, y + 6, z, 3, 1.2, B.leaf_acacia)
        for (let i = 0; i < 2; i++) put(x, y + 4 + i, z + dz * (i + 1), B.log_acacia, true)
        blob(x, y + 6, z + dz * 2, 2.6, 1.1, B.leaf_acacia)
        return
      }
      case Bi.taiga:
      case Bi.snow:
      case Bi.snowtaiga:
      case Bi.mountain: {
        const h = 8 + v * 2
        trunk(h, B.log_pine)
        for (let j = 2; j <= h + 1; j++) {
          const f = 1 - (j - 2) / h
          const rad = j > h ? 0.6 : Math.max(1, f * 3.4 * (j % 2 ? 0.62 : 1))
          for (let k = -4; k <= 4; k++)
            for (let i = -4; i <= 4; i++) if (i * i + k * k <= rad * rad + 0.3) put(x + i, y + j, z + k, B.leaf_pine)
        }
        return
      }
      case Bi.spikes: {
        const h = 6 + v * 5
        for (let j = -2; j < h; j++) {
          const rad = 2.1 * (1 - j / h)
          for (let k = -2; k <= 2; k++) for (let i = -2; i <= 2; i++) if (i * i + k * k <= rad * rad) put(x + i, y + j, z + k, B.ice)
        }
        return
      }
      case Bi.pink: {
        const h = 5 + (v % 3)
        trunk(h, B.log_pink)
        put(x + 1, y + h - 2, z, B.log_pink, true)
        put(x - 1, y + h - 1, z, B.log_pink, true)
        blob(x, y + h, z, 3.9, 2.1, B.leaf_pink)
        return
      }
      case Bi.shroom: {
        const h = 5 + v
        trunk(h, B.stem)
        const red = r * 8 - v * 2 > 1
        for (let k = -3; k <= 3; k++)
          for (let i = -3; i <= 3; i++) {
            const q = i * i + k * k
            if (q <= 10) put(x + i, y + h - (q > 5 && red ? 1 : 0), z + k, red ? B.cap_red : B.cap_brown)
          }
        return
      }
      default: {
        const h = 5 + (v % 3)
        trunk(h, B.log_oak)
        blob(x, y + h - 0, z, 2.7, 2.2, B.leaf_oak)
        if (r > 0.5) blob(x + (v & 1 ? 1 : -1), y + h - 1, z + 1, 2, 1.5, B.leaf_oak)
      }
    }
  }


  /** Distinct, deterministic terrain for the two alternate dimensions. */
  private generateDimension(cx: number, cz: number): GenChunk {
    const blocks = new Uint8Array(CS * CS * WH)
    const biomes = new Uint8Array(CS * CS)
    const nether = this.dimension === 'nether'
    const top = nether ? B.clay_red : B.sandstone
    const accent = nether ? B.brick : B.ore_gem
    for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
      const wx = cx * CS + x, wz = cz * CS + z
      const n = this.n.fbm(wx / (nether ? 34 : 52), wz / (nether ? 34 : 52), 3)
      const ridge = this.n.fbm(wx / 15, wz / 15, 2)
      const h = nether ? 34 + Math.floor(n * 12 + ridge * 5) : 42 + Math.floor(n * 8 + ridge * 4)
      biomes[z * CS + x] = nether ? 21 : 22
      for (let y = 0; y <= h; y++) {
        let id = nether ? B.clay_orange : B.stone
        if (y === 0 || y === 1) id = B.bedrock
        else if (y >= h - 3) id = top
        else if (nether && y < 25 && this.c.n3(wx / 19, y / 13, wz / 19) > 0.2) id = B.air
        else if (!nether && y < 30 && this.c.n3(wx / 24, y / 18, wz / 24) > 0.38) id = B.air
        if (id !== B.air && y > 4 && hash2(wx, y * 7 + wz, this.seed ^ (nether ? 411 : 977)) > (nether ? 0.997 : 0.994)) id = accent
        blocks[idx(x, y, z)] = id
      }
      // Nether has a dim ember ceiling; the End is a broad, isolated island.
      if (nether) for (let y = 76; y < WH; y++) blocks[idx(x, y, z)] = y > 108 ? B.bedrock : (y > 103 ? B.stone : B.air)
      else if (Math.hypot(wx, wz) > 52 + this.n.n2(wx / 24, wz / 24) * 12) {
        for (let y = 0; y < WH; y++) blocks[idx(x, y, z)] = B.air
      }
    }
    // Ground height at a column, scanning down from the open air below the nether ceiling.
    const surfaceAt = (x: number, z: number) => {
      let y = 75
      while (y > 2 && blocks[idx(x, y, z)] === B.air) y--
      return y
    }
    // Small glowing landmarks: lamp cairns on the nether floor, a gem vein on the End island.
    if (nether) {
      for (let i = 0; i < 3; i++) {
        const x = 1 + Math.floor(hash2(cx, cz, this.seed + i * 19) * (CS - 3))
        const z = 1 + Math.floor(hash2(cz, cx, this.seed + i * 31) * (CS - 3))
        const y = surfaceAt(x, z) + 1
        if (y >= 76) continue
        for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          const nx = x + dx, nz = z + dz
          const ny = surfaceAt(nx, nz) + 1
          if (Math.abs(ny - y) <= 1 && blocks[idx(nx, ny, nz)] === B.air) blocks[idx(nx, ny, nz)] = B.lamp
        }
      }
    } else if (cx === 0 && cz === 0) {
      const x = 8, z = 8, surface = surfaceAt(x, z)
      for (let y = Math.max(6, surface - 4); y <= surface; y++) blocks[idx(x, y, z)] = B.ore_gem
    }
    return { blocks, biomes }
  }

  /** nearest friendly, dry land to the origin */
  findSpawn() {
    if (this.dimension !== 'overworld') {
      const nether = this.dimension === 'nether'
      const h = (nether ? 34 : 42) + Math.floor(this.n.fbm(0, 0, 3) * (nether ? 12 : 8))
      return [0, h + 2, 0] as [number, number, number]
    }
    const ok = new Set<number>([Bi.plains, Bi.meadow, Bi.forest, Bi.birch, Bi.pink])
    let any: [number, number, number] | null = null
    for (let r = 0; r < 120; r++) {
      const n = Math.max(1, r * 4)
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2
        const x = Math.round(Math.cos(a) * r * 14), z = Math.round(Math.sin(a) * r * 14)
        const c = this.column(x, z)
        if (c.h <= SEA + 1) continue
        any ??= [x, c.h + 1, z]
        if (ok.has(c.biome) && c.h < 62) return [x, c.h + 1, z] as [number, number, number]
      }
    }
    return any ?? ([0, SEA + 2, 0] as [number, number, number])
  }
}
