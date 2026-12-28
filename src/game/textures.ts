// All surface art is painted here at start-up: 64px tiles with baked relief, packed in one atlas.
import * as THREE from 'three'
import { ATLAS_COLS, ATLAS_ROWS, TILES, type Tile } from './blocks'
import { hash2, rng, smooth } from './noise'

const S = 64
/** alpha marker for "multiply this pixel with the biome colour" */
const TINTED = 200
type RGB = [number, number, number]
type Px = { c: RGB; h?: number; a?: number }

/** seamless value noise, x and y in 0..1 */
function vn(x: number, y: number, p: number, seed: number) {
  const X = x * p, Y = y * p
  const xi = Math.floor(X), yi = Math.floor(Y)
  const fx = smooth(0, 1, X - xi), fy = smooth(0, 1, Y - yi)
  const g = (a: number, b: number) => hash2(((a % p) + p) % p, ((b % p) + p) % p, seed)
  const t = g(xi, yi) + (g(xi + 1, yi) - g(xi, yi)) * fx
  const b = g(xi, yi + 1) + (g(xi + 1, yi + 1) - g(xi, yi + 1)) * fx
  return t + (b - t) * fy
}
const fb = (x: number, y: number, p: number, s: number) =>
  vn(x, y, p, s) * 0.5 + vn(x, y, p * 2, s + 1) * 0.3 + vn(x, y, p * 4, s + 2) * 0.2
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

/** seamless cells: distance to the nearest and second nearest point, and the cell's random value */
function cells(x: number, y: number, p: number, seed: number) {
  const X = x * p, Y = y * p, xi = Math.floor(X), yi = Math.floor(Y)
  let d1 = 9, d2 = 9, id = 0
  for (let j = -1; j <= 1; j++)
    for (let i = -1; i <= 1; i++) {
      const cx = xi + i, cy = yi + j
      const wx = ((cx % p) + p) % p, wy = ((cy % p) + p) % p
      const d = Math.hypot(cx + 0.15 + hash2(wx, wy, seed) * 0.7 - X, cy + 0.15 + hash2(wx, wy, seed + 1) * 0.7 - Y)
      if (d < d1) {
        d2 = d1
        d1 = d
        id = hash2(wx, wy, seed + 2)
      } else if (d < d2) d2 = d
    }
  return { d1, d2, id }
}

type Fn = (x: number, y: number) => Px

const grain = (a: RGB, b: RGB, p: number, s: number, rough = 1): Fn => (x, y) => {
  const n = fb(x, y, p, s)
  return { c: mix(a, b, n), h: n * rough + hash2(x * 64, y * 64, s) * 0.12 * rough }
}
const stone: Fn = (x, y) => {
  const n = fb(x, y, 4, 20), k = cells(x, y, 3, 21)
  const crack = smooth(0.0, 0.07, k.d2 - k.d1)
  return { c: mix([92, 92, 98], [152, 148, 144], n * 0.8 + k.id * 0.2), h: n * 1.2 + crack * 0.35 }
}
const ore = (col: RGB, glow: RGB): Fn => (x, y) => {
  const b = stone(x, y), k = cells(x, y, 4, 60)
  const r = 0.17 + k.id * 0.17
  if (k.id < 0.35 || k.d1 > r) return b
  const t = 1 - k.d1 / r
  return { c: mix(col, glow, t * 0.7 + hash2(x * 64, y * 64, 4) * 0.25), h: 1 + t * 2.2 }
}
const bark = (a: RGB, b: RGB, s: number, p = 8): Fn => (x, y) => {
  const wob = (fb(x, y, 3, s) - 0.5) * 0.16
  const r = vn(x + wob, y * 0.25, p, s + 3)
  const f = vn(x, y, 16, s + 4)
  const v = r * 0.8 + f * 0.2
  return { c: mix(a, b, v), h: v * 2.4 }
}
const leaves = (a: RGB, b: RGB, s: number, o: { tint?: boolean; gap?: number; p?: number } = {}): Fn => (x, y) => {
  const p = o.p ?? 7
  const k = cells(x, y, p, s), k2 = cells(x + 0.37, y + 0.21, p, s + 9)
  const front = k.d1 < 0.5
  const q = front ? k : k2
  const v = q.id * 0.5 + (1 - q.d1) * 0.5
  const hole = k.d1 > (o.gap ?? 0.56) && k2.d1 > 0.46
  return { c: mix(a, b, v * (front ? 1 : 0.6)), h: (front ? 1.4 : 0.4) - q.d1 * 1.4, a: hole ? 0 : o.tint ? TINTED : 255 }
}
const strata = (a: RGB, b: RGB, s: number): Fn => (x, y) => {
  const n = fb(x, y, 4, s), l = vn(x * 0.25, y, 8, s + 5)
  return { c: mix(a, b, n * 0.5 + l * 0.5), h: l * 1.1 + n * 0.6 }
}
const planks: Fn = (x, y) => {
  const row = Math.floor(y * 4), fy = (y * 4) % 1
  const seam = (x + hash2(row, 0, 3)) % 1
  const edge = Math.min(fy, 1 - fy, Math.min(seam, 1 - seam) * 4)
  const g = vn(x * 0.5 + row * 0.13, y, 32, 14 + row) * 0.6 + fb(x, y, 4, 15) * 0.4
  const e = smooth(0, 0.09, edge)
  return { c: mix([96, 58, 30], mix([164, 108, 62], [204, 150, 94], g), e), h: e * 1.8 + g * 0.4 }
}
const bricks = (a: RGB, b: RGB, mortar: RGB, rows: number, s: number): Fn => (x, y) => {
  const row = Math.floor(y * rows), xx = (x + (row % 2) * 0.25) % 1
  const col = Math.floor(xx * 2), fx = (xx * 2) % 1, fy = (y * rows) % 1
  const e = smooth(0.02, 0.1, Math.min(fy, 1 - fy, Math.min(fx, 1 - fx) * (rows / 2)))
  const n = fb(x, y, 8, s)
  return { c: mix(mortar, mix(a, b, hash2(row, col, s) * 0.5 + n * 0.5), e), h: e * 2 + n * 0.6 }
}
const grass: Fn = (x, y) => {
  const n = fb(x, y, 5, 1), f = vn(x, y, 32, 2), t = vn(x + n * 0.05, y * 0.5, 32, 3)
  const v = 158 + n * 50 + f * 26 + t * 22
  return { c: [v, v, v * 0.94], h: n + f * 0.9 + t * 0.6, a: TINTED }
}
const dirt: Fn = (x, y) => {
  const n = fb(x, y, 5, 6), k = cells(x, y, 6, 8)
  const peb = k.id > 0.72 && k.d1 < 0.24
  const c = mix([98, 62, 40], [148, 100, 66], n)
  return { c: peb ? mix(c, [172, 140, 110], 0.55) : c, h: n * 1.5 + (peb ? 1.2 - k.d1 * 3 : 0) }
}
const snow: Fn = (x, y) => {
  const n = fb(x, y, 3, 30)
  return { c: mix([222, 232, 245], [252, 253, 255], n), h: n * 0.8 }
}
/** soft overhang of a top layer down the side of a dirt block */
const side = (over: Fn, s: number): Fn => (x, y) => {
  const edge = 0.2 + vn(x, 0, 8, s) * 0.13 + vn(x, 0, 16, s + 1) * 0.07
  if (y < edge) return over(x, y)
  const d = dirt(x, y), sh = smooth(edge, edge + 0.08, y)
  return { c: mix([d.c[0] * 0.55, d.c[1] * 0.55, d.c[2] * 0.55], d.c, sh), h: d.h }
}
const rings: Fn = (x, y) => {
  const dx = x - 0.5, dy = y - 0.5
  const m = Math.max(Math.abs(dx), Math.abs(dy))
  if (m > 0.44) return { c: [92, 64, 44], h: 1.4 }
  const r = Math.hypot(dx, dy) + (fb(x, y, 3, 17) - 0.5) * 0.07
  const v = 0.5 + 0.5 * Math.sin(r * 62)
  return { c: mix([168, 122, 78], [212, 168, 116], v), h: v * 0.5 }
}
/** painted folk motif: rows of dots and triangles, used on crafted blocks */
const motif = (x: number, y: number) => {
  const fx = (x * 6) % 1, tri = Math.abs(fx - 0.5) * 2
  if (y > 0.12 && y < 0.24) return tri < (y - 0.12) / 0.12
  if (y > 0.76 && y < 0.88) return tri < (0.88 - y) / 0.12
  return Math.hypot(fx - 0.5, (y - 0.32) * 6) < 0.2 || Math.hypot(fx - 0.5, (y - 0.68) * 6) < 0.2
}

const PIXEL: Partial<Record<Tile, Fn>> = {
  grass_top: grass, grass_side: side(grass, 70), dirt, stone,
  cobble: (x, y) => {
    const k = cells(x, y, 4, 24), e = smooth(0, 0.2, k.d2 - k.d1), n = fb(x, y, 8, 25)
    return { c: mix([66, 64, 66], mix([116, 112, 110], [168, 162, 154], k.id * 0.7 + n * 0.3), e), h: e * 3 + n * 0.5 }
  },
  sand: (x, y) => {
    const n = fb(x, y, 3, 33), r = 0.5 + 0.5 * Math.sin((y * 5 + n * 1.2) * Math.PI * 2)
    return { c: mix([212, 184, 130], [240, 218, 168], n * 0.5 + r * 0.3 + hash2(x * 64, y * 64, 2) * 0.2), h: r * 0.8 + hash2(x * 64, y * 64, 3) * 0.2 }
  },
  red_sand: (x, y) => {
    const n = fb(x, y, 3, 36), r = 0.5 + 0.5 * Math.sin((y * 5 + n * 1.2) * Math.PI * 2)
    return { c: mix([172, 84, 42], [212, 122, 68], n * 0.5 + r * 0.3 + hash2(x * 64, y * 64, 2) * 0.2), h: r * 0.8 }
  },
  sandstone: strata([200, 168, 112], [236, 210, 158], 38),
  gravel: (x, y) => {
    const k = cells(x, y, 7, 27), e = smooth(0, 0.25, k.d2 - k.d1)
    return { c: mix([74, 68, 66], mix([120, 112, 108], [174, 160, 148], k.id), e), h: e * 2.4 }
  },
  bedrock: (x, y) => {
    const k = cells(x, y, 3, 28), n = fb(x, y, 6, 29)
    return { c: mix([30, 28, 36], [84, 80, 92], n * 0.6 + k.id * 0.4), h: n * 3 }
  },
  snow, snow_side: side(snow, 74),
  ice: (x, y) => {
    const k = cells(x, y, 3, 44), l = 1 - smooth(0, 0.05, k.d2 - k.d1)
    return { c: mix(mix([128, 178, 224], [178, 216, 244], fb(x, y, 3, 45)), [236, 248, 255], l * 0.7), h: l * 0.8 }
  },
  log_oak: bark([84, 56, 34], [146, 104, 68], 100), log_end: rings,
  log_birch: (x, y) => {
    const b = bark([206, 200, 186], [240, 236, 226], 104)(x, y)
    const m = vn(x * 0.5, y, 16, 106) > 0.8 && vn(x, y, 6, 107) > 0.4
    return m ? { c: [58, 52, 50], h: 0 } : b
  },
  log_pine: bark([64, 40, 28], [118, 78, 52], 108, 10), log_jungle: bark([92, 74, 40], [150, 122, 72], 112, 6),
  log_acacia: bark([104, 96, 86], [158, 146, 130], 116), log_dark: bark([44, 30, 22], [86, 62, 44], 120, 7),
  log_pink: bark([74, 40, 46], [126, 78, 80], 124),
  leaf_broad: leaves([104, 112, 88], [214, 222, 190], 130, { tint: true }),
  leaf_jungle: leaves([96, 108, 84], [220, 230, 190], 134, { tint: true, p: 5, gap: 0.6 }),
  leaf_acacia: leaves([110, 112, 84], [216, 214, 176], 138, { tint: true, p: 9 }),
  leaf_birch: leaves([88, 124, 48], [176, 206, 98], 142, { p: 8 }),
  leaf_pine: leaves([22, 54, 42], [70, 118, 84], 146, { p: 10, gap: 0.62 }),
  leaf_pink: leaves([206, 104, 146], [255, 202, 220], 150, { p: 8 }),
  planks,
  bench_top: (x, y) => {
    const e = Math.max(Math.abs(x - 0.5), Math.abs(y - 0.5))
    if (e > 0.42) return { c: [98, 48, 28], h: 2 }
    const p = planks(x, y), r = Math.hypot(x - 0.5, y - 0.5), a = Math.atan2(y - 0.5, x - 0.5)
    const petal = r < 0.12 + 0.17 * Math.abs(Math.cos(a * 4)) && r > 0.07
    return petal || (r > 0.33 && r < 0.36) ? { c: [250, 226, 182], h: p.h! + 0.6 } : { c: mix(p.c, [178, 74, 40], 0.35), h: p.h }
  },
  bench_side: (x, y) => {
    const p = planks(x, y)
    return motif(x, y) ? { c: [250, 226, 182], h: p.h } : { c: mix(p.c, [166, 62, 34], 0.55), h: p.h }
  },
  kiln_side: (x, y) => {
    const b = bricks([142, 66, 42], [186, 96, 62], [92, 60, 48], 6, 160)(x, y)
    const arch = Math.abs(x - 0.5) < 0.25 && y > 0.46 && y < 0.9 && Math.hypot((x - 0.5) / 0.25, Math.min(0, y - 0.66) / 0.2) < 1
    if (!arch) return b
    const f = fb(x, y, 5, 161) + (y - 0.6)
    return { c: mix([54, 14, 8], [255, 176, 52], smooth(0.35, 0.95, f)), h: 0 }
  },
  kiln_top: bricks([142, 66, 42], [186, 96, 62], [92, 60, 48], 6, 160),
  ore_coal: ore([22, 22, 26], [66, 66, 76]), ore_copper: ore([172, 82, 42], [250, 158, 96]),
  ore_iron: ore([164, 128, 108], [238, 210, 188]), ore_gem: ore([26, 62, 190], [132, 196, 255]),
  clay_red: strata([146, 66, 42], [180, 92, 62], 170), clay_orange: strata([184, 100, 48], [216, 136, 76], 174),
  clay_cream: strata([204, 172, 138], [232, 208, 178], 178),
  podzol: grain([74, 46, 26], [142, 96, 52], 8, 182, 1.6), spore: grain([112, 98, 112], [160, 144, 154], 7, 186, 1.4),
  stem: bark([198, 184, 158], [234, 224, 202], 190, 6),
  cap_red: (x, y) => {
    const k = cells(x, y, 3, 194)
    return k.d1 < 0.17 + k.id * 0.16 ? { c: [250, 236, 214], h: 2 } : { c: mix([168, 32, 30], [208, 58, 46], fb(x, y, 4, 195)), h: 0.6 }
  },
  cap_brown: grain([120, 80, 54], [172, 126, 90], 4, 198),
  cactus: (x, y) => {
    const r = Math.abs(Math.sin(x * Math.PI * 5)), sp = Math.hypot(((x * 5) % 1) - 0.5, ((y * 6) % 1) - 0.5) < 0.14
    return sp ? { c: [238, 230, 186], h: 2.4 } : { c: mix([38, 84, 44], [92, 152, 74], r), h: r * 2.6 }
  },
  cactus_top: (x, y) => {
    const r = Math.hypot(x - 0.5, y - 0.5), a = Math.abs(Math.cos(Math.atan2(y - 0.5, x - 0.5) * 5))
    return { c: mix([58, 108, 54], [122, 176, 92], a * (1 - r)), h: a * 1.6 }
  },
  torch: (x, y) => {
    if (y < 0.5) return { c: mix([255, 246, 190], [248, 132, 30], smooth(0.32, 0.5, y)), h: 0 }
    return y < 0.6 ? { c: [222, 90, 40], h: 1 } : bark([92, 58, 34], [148, 100, 60], 200)(x, y)
  },
  glass: (x, y) => {
    const e = Math.max(Math.abs(x - 0.5), Math.abs(y - 0.5))
    if (e > 0.455) return { c: [206, 232, 232], h: 1 }
    const d = x + y
    return (d > 0.62 && d < 0.68) || (d > 0.74 && d < 0.77) ? { c: [240, 252, 252], h: 0 } : { c: [220, 240, 240], a: 0 }
  },
  wool: (x, y) => {
    const k = cells(x, y, 8, 204)
    return { c: mix([208, 202, 188], [250, 246, 236], 1 - k.d1), h: (1 - k.d1) * 2.6 }
  },
  brick: bricks([158, 74, 48], [198, 108, 74], [206, 190, 168], 4, 208),
  lamp: (x, y) => {
    const r = Math.hypot(x - 0.5, y - 0.5), a = Math.atan2(y - 0.5, x - 0.5)
    if (Math.max(Math.abs(x - 0.5), Math.abs(y - 0.5)) > 0.42 || (r > 0.36 && r < 0.4)) return { c: [150, 82, 40], h: 2 }
    if (r < 0.36 && Math.abs(Math.sin(a * 6)) < 0.18 && r > 0.12) return { c: [170, 96, 46], h: 2 }
    return { c: mix([255, 250, 206], [255, 178, 66], smooth(0, 0.5, r)), h: 0 }
  },
  bed_top: (x, y) => {
    if (Math.max(Math.abs(x - 0.5), Math.abs(y - 0.5)) > 0.43) return { c: [112, 66, 36], h: 2 }
    const a = Math.floor(x * 8 + y * 8) % 2, b = Math.floor(x * 8 - y * 8 + 16) % 2
    return { c: a ? (b ? [40, 58, 118] : [240, 224, 190]) : b ? [212, 92, 48] : [240, 224, 190], h: (a + b) * 0.7 }
  },
  bed_side: (x, y) => (y < 0.42 ? planks(x, y) : x < 0.14 || x > 0.86 ? { c: [104, 60, 34], h: 1 } : { c: [40, 26, 20], a: 0 }),
  water: (x, y) => {
    const n = fb(x, y, 4, 212)
    return { c: mix([34, 104, 142], [70, 158, 186], n), h: n * 0.6 }
  },
  obsidian: (x, y) => {
    const k = cells(x, y, 3, 230), n = fb(x, y, 6, 231)
    const glass = smooth(0.0, 0.09, k.d2 - k.d1)
    return { c: mix([10, 8, 18], mix([34, 24, 58], [84, 66, 132], n * 0.65 + k.id * 0.35), glass * (0.5 + n * 0.5)), h: glass * 2.2 + n * 0.5 }
  },
  netherrack: (x, y) => {
    const k = cells(x, y, 5, 232), n = fb(x, y, 6, 233)
    const crack = smooth(0, 0.08, k.d2 - k.d1)
    return { c: mix([46, 12, 14], mix([118, 34, 34], [176, 70, 60], n), crack * 0.85 + n * 0.15), h: crack * 2.4 + n }
  },
  soul_sand: (x, y) => {
    const n = fb(x, y, 5, 234), k = cells(x, y, 4, 235)
    const hollow = k.id > 0.62 && k.d1 < 0.26 ? 0.35 : 1
    const c = mix([52, 36, 28], [104, 78, 58], n)
    return { c: [c[0] * hollow, c[1] * hollow, c[2] * hollow], h: n * 1.4 + (hollow < 1 ? -0.5 : 0) }
  },
  glowstone: (x, y) => {
    const k = cells(x, y, 4, 236), k2 = cells(x + 0.4, y + 0.2, 8, 237)
    const glow = mix([250, 190, 60], [255, 246, 196], smooth(0.0, 0.42, 0.45 - k.d1 + k.id * 0.2))
    const dark = smooth(0, 0.14, k2.d2 - k2.d1)
    return { c: mix([168, 92, 34], glow, 0.35 + 0.65 * dark), h: (1 - k.d1) * 2.2 }
  },
  nether_brick: bricks([44, 18, 24], [78, 34, 44], [22, 10, 16], 4, 238),
  nether_portal: (x, y) => {
    const n = fb(x, y, 4, 240), swirl = 0.5 + 0.5 * Math.sin((x * 3.1 + y * 2.3 + n * 2.4) * Math.PI * 2)
    const spark = cells(x, y, 6, 241), tw = spark.id > 0.78 && spark.d1 < 0.2
    const c = mix([86, 28, 192], [226, 150, 255], swirl * 0.85 + n * 0.15)
    return { c: tw ? mix(c, [255, 244, 255], 0.8) : c, h: swirl * 1.6 }
  },
  end_stone: (x, y) => {
    const k = cells(x, y, 5, 242), n = fb(x, y, 6, 243)
    const e = smooth(0, 0.16, k.d2 - k.d1)
    return { c: mix([150, 152, 106], mix([210, 212, 160], [242, 240, 196], k.id * 0.6 + n * 0.4), e), h: e * 2.2 + n * 0.6 }
  },
  end_frame: (x, y) => {
    const edge = Math.max(Math.abs(x - 0.5), Math.abs(y - 0.5)), n = fb(x, y, 6, 244)
    if (edge > 0.4) return { c: mix([120, 146, 112], [176, 198, 148], n), h: 1.8 }
    if (edge > 0.3) return { c: mix([64, 116, 100], [96, 156, 132], n), h: 2.4 }
    const rune = Math.abs(Math.sin((x * 4 + y * 4) * Math.PI)) < 0.22 || Math.hypot(x - 0.5, y - 0.5) < 0.09
    return rune ? { c: [140, 232, 190], h: 0.4 } : { c: mix([22, 38, 40], [44, 76, 72], n), h: 0 }
  },
  end_frame_eye: (x, y) => {
    const edge = Math.max(Math.abs(x - 0.5), Math.abs(y - 0.5)), n = fb(x, y, 6, 244)
    if (edge > 0.4) return { c: mix([120, 146, 112], [176, 198, 148], n), h: 1.8 }
    if (edge > 0.3) return { c: mix([64, 116, 100], [96, 156, 132], n), h: 2.4 }
    const dx = x - 0.5, dy = y - 0.5, r = Math.hypot(dx, dy)
    if (r > 0.2) return { c: mix([16, 50, 46], [34, 92, 82], n), h: 0.4 }
    const iris = 1 - smooth(0.08, 0.2, r)
    const slit = Math.abs(dx) < 0.045 && Math.abs(dy) < 0.15
    return slit ? { c: [8, 16, 14], h: 0 } : { c: mix([90, 232, 176], [214, 255, 220], iris), h: 1.4 }
  },
  end_portal: (x, y) => {
    const n = fb(x, y, 5, 246), k = cells(x, y, 8, 247)
    const star = k.id > 0.8 && k.d1 < 0.12
    return star ? { c: k.id > 0.93 ? [190, 255, 238] : [96, 148, 210], h: 0 } : { c: mix([4, 10, 14], [12, 34, 40], n), h: 0 }
  },
  lava: (x, y) => {
    const n = fb(x, y, 4, 248), k = cells(x, y, 4, 249)
    const hot = smooth(0.25, 0.8, n * 0.7 + k.id * 0.3)
    return { c: mix([150, 32, 8], mix([248, 128, 24], [255, 232, 120], hot), hot), h: hot * 1.6 }
  },
  ore_gold: ore([196, 138, 28], [255, 232, 128]),
  dragon_egg: (x, y) => {
    const k = cells(x, y, 4, 250), n = fb(x, y, 5, 251)
    const scale = smooth(0, 0.1, k.d2 - k.d1)
    const vein = Math.hypot(((x * 2) % 1) - 0.5, ((y * 2) % 1) - 0.5) > 0.44 ? 0.75 : 0
    return { c: mix([10, 10, 18], mix([30, 22, 50], [88, 40, 128], vein + n * 0.3), scale * 0.9 + 0.1), h: scale * 2.4 + n * 0.4 }
  },
  stone_brick: bricks([108, 108, 112], [150, 148, 146], [64, 62, 66], 4, 252),
  mossy_brick: (x, y) => {
    const b = bricks([108, 108, 112], [150, 148, 146], [64, 62, 66], 4, 252)(x, y)
    const m = fb(x, y, 5, 253), patch = vn(x, y, 8, 254)
    const moss = smooth(0.42, 0.62, m * 0.6 + patch * 0.5)
    return { c: mix(b.c, mix([58, 92, 44], [118, 152, 70], vn(x, y, 16, 255)), moss), h: b.h }
  },
  ancient_debris: (x, y) => {
    const k = cells(x, y, 4, 260), n = fb(x, y, 6, 261)
    const plate = smooth(0.02, 0.12, k.d2 - k.d1)
    const swirl = 0.5 + 0.5 * Math.sin((x + y) * 7 + n * 3)
    const base = mix([40, 32, 32], [92, 76, 70], n * 0.65 + k.id * 0.35)
    const hi = mix([124, 106, 96], [190, 164, 144], swirl)
    return { c: mix(base, hi, plate * (0.32 + n * 0.34)), h: plate * 2.4 + n * 0.6 }
  },
}
for (let i = 0; i < 4; i++)
  PIXEL[`crack${i}` as Tile] = (x, y) => {
    const k = cells(x, y, 4, 220)
    const reach = Math.hypot(x - 0.5, y - 0.5) < 0.2 + i * 0.18
    return { c: [18, 12, 10], a: reach && k.d2 - k.d1 < 0.035 + i * 0.018 ? 255 : 0 }
  }

type Paint = (g: CanvasRenderingContext2D, r: () => number) => void
const blade = (g: CanvasRenderingContext2D, x: number, h: number, lean: number, w: number, c: string) => {
  g.fillStyle = c
  g.beginPath()
  g.moveTo(x - w, S)
  g.quadraticCurveTo(x - w * 0.5 + lean * 0.3, S - h * 0.6, x + lean, S - h)
  g.quadraticCurveTo(x + w * 0.9 + lean * 0.3, S - h * 0.5, x + w, S)
  g.fill()
}
const dot = (g: CanvasRenderingContext2D, x: number, y: number, r: number, c: string, sy = 1) => {
  g.fillStyle = c
  g.beginPath()
  g.ellipse(x, y, r, r * sy, 0, 0, 7)
  g.fill()
}
const flower = (petal: string, core: string, n: number, size: number): Paint => (g, r) => {
  for (const [x, h] of [[24, 40], [41, 30]]) {
    blade(g, x, h, 0, 1.6, '#4c8a3c')
    blade(g, x, h * 0.5, 9, 2.6, '#5c9c46')
    blade(g, x, h * 0.4, -9, 2.6, '#437a35')
    const y = S - h
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + r()
      dot(g, x + Math.cos(a) * size * 0.75, y + Math.sin(a) * size * 0.75, size * 0.62, petal)
    }
    dot(g, x, y, size * 0.5, core)
  }
}
const shroom = (cap: string, spot: string): Paint => (g) => {
  for (const [x, h, s] of [[27, 26, 13], [45, 16, 8]]) {
    blade(g, x, h, 0, 4, '#e8dcc2')
    g.fillStyle = cap
    g.beginPath()
    g.ellipse(x, S - h + 2, s, s * 0.85, 0, Math.PI, 0)
    g.fill()
    for (const q of [-0.5, 0, 0.5]) dot(g, x + q * s, S - h - s * (0.5 - Math.abs(q) * 0.4), s * 0.13, spot)
  }
}
const PLANTS: Partial<Record<Tile, [Paint, boolean]>> = {
  tallgrass: [(g, r) => {
    for (let i = 0; i < 26; i++) {
      const v = 120 + r() * 120
      blade(g, 5 + r() * 54, 22 + r() * 38, (r() - 0.5) * 24, 1.6 + r() * 1.4, `rgb(${v},${v},${v * 0.9})`)
    }
  }, true],
  fern: [(g, r) => {
    for (let i = -3; i <= 3; i++) {
      const lean = i * 9
      for (let t = 0.12; t < 1; t += 0.07) {
        const v = 130 + r() * 100
        const x = 32 + lean * t * t * 1.1, y = S - t * (56 - Math.abs(i) * 7)
        dot(g, x - 4 * (1 - t), y, 4.4 * (1 - t) + 1, `rgb(${v},${v},${v * 0.9})`, 0.42)
        dot(g, x + 4 * (1 - t), y, 4.4 * (1 - t) + 1, `rgb(${v * 0.9},${v * 0.9},${v * 0.8})`, 0.42)
      }
    }
  }, true],
  flower_y: [flower('#f6a81c', '#d9741a', 9, 8), false],
  flower_r: [flower('#d8372f', '#3a1a1a', 5, 7), false],
  flower_p: [flower('#5b6be0', '#f7e08a', 6, 6.5), false],
  deadbush: [(g, r) => {
    g.strokeStyle = '#8a6238'
    g.lineCap = 'round'
    const br = (x: number, y: number, a: number, l: number, w: number) => {
      const X = x + Math.cos(a) * l, Y = y + Math.sin(a) * l
      g.lineWidth = w
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(X, Y)
      g.stroke()
      if (w > 1.4) for (const d of [-0.55, 0.5]) br(X, Y, a + d + (r() - 0.5) * 0.4, l * 0.72, w * 0.7)
    }
    br(32, S, -Math.PI / 2, 17, 4)
  }, false],
  shroom_r: [shroom('#c5352c', '#fbeed6'), false],
  shroom_b: [shroom('#9a6b48', '#e4c39c'), false],
}

function paintTile(name: Tile, out: Uint8Array, W: number, ox: number, oy: number) {
  const plant = PLANTS[name]
  if (plant) {
    const cv = document.createElement('canvas')
    cv.width = cv.height = S
    const g = cv.getContext('2d', { willReadFrequently: true })!
    plant[0](g, rng(TILES.indexOf(name) * 97 + 5))
    const d = g.getImageData(0, 0, S, S).data
    const avg = [0, 0, 0, 0]
    for (let i = 0; i < d.length; i += 4)
      if (d[i + 3] > 100) for (let k = 0; k < 4; k++) avg[k] += k < 3 ? d[i + k] : 1
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const s = (y * S + x) * 4, o = ((oy + y) * W + ox + x) * 4
        const on = d[s + 3] > 100
        for (let k = 0; k < 3; k++) out[o + k] = on ? d[s + k] : avg[k] / Math.max(1, avg[3])
        out[o + 3] = on ? (plant[1] ? TINTED : 255) : 0
      }
    return
  }
  const fn = PIXEL[name]!
  const px: Px[] = new Array(S * S)
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) px[y * S + x] = fn(x / S, y / S)
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const p = px[y * S + x]
      const h = p.h ?? 0
      // relief: light falls from the upper left
      const hx = px[y * S + ((x + S - 1) % S)].h ?? 0, hy = px[((y + S - 1) % S) * S + x].h ?? 0
      const relief = Math.max(0.72, Math.min(1.22, 1 + (h - hx) * 0.16 + (h - hy) * 0.2))
      const o = ((oy + y) * W + ox + x) * 4
      for (let k = 0; k < 3; k++) out[o + k] = Math.max(0, Math.min(255, p.c[k] * relief))
      out[o + 3] = p.a ?? 255
    }
}

export function makeAtlas() {
  const W = ATLAS_COLS * S, H = ATLAS_ROWS * S
  const base = new Uint8Array(W * H * 4)
  TILES.forEach((t, i) => paintTile(t, base, W, (i % ATLAS_COLS) * S, Math.floor(i / ATLAS_COLS) * S))

  // Hand-made mip chain that stops at one pixel per tile, so distant tiles never bleed into each other.
  const mips = [{ data: base, width: W, height: H }]
  for (let l = 1; l <= 6; l++) {
    const p = mips[l - 1], w = p.width / 2, h = p.height / 2
    const d = new Uint8Array(w * h * 4)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const c = [0, 0, 0]
        let on = 0, tinted = 0
        const all = [0, 0, 0]
        for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          const s = ((y * 2 + j) * p.width + x * 2 + i) * 4
          const a = p.data[s + 3]
          for (let k = 0; k < 3; k++) {
            all[k] += p.data[s + k]
            if (a) c[k] += p.data[s + k]
          }
          if (a) on++
          if (a && a < 250) tinted++
        }
        const o = (y * w + x) * 4
        for (let k = 0; k < 3; k++) d[o + k] = on ? c[k] / on : all[k] / 4
        d[o + 3] = on >= 2 ? (tinted * 2 >= on ? TINTED : 255) : 0
      }
    mips.push({ data: d, width: w, height: h })
  }
  const tex = new THREE.DataTexture(base, W, H, THREE.RGBAFormat)
  tex.mipmaps = mips as unknown as typeof tex.mipmaps
  tex.colorSpace = THREE.SRGBColorSpace
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.NearestMipmapLinearFilter
  tex.generateMipmaps = false
  tex.needsUpdate = true
  return tex
}
