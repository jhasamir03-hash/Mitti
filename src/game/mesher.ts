import { ATLAS_COLS, ATLAS_ROWS, BIOMES, BLOCKS, CS, WH } from './blocks'
import { hash2 } from './noise'
import type { GenChunk } from './worldgen'

export interface MeshData {
  pos: Float32Array
  nrm: Int8Array
  uv: Float32Array
  light: Uint8Array
  tint: Uint8Array
  index: Uint32Array
}
export interface ChunkMesh {
  main: MeshData | null
  /** unlit underground faces; only drawn near the player */
  deep: MeshData | null
  water: MeshData | null
}

class Buf {
  pos: number[] = []
  nrm: number[] = []
  uv: number[] = []
  light: number[] = []
  tint: number[] = []
  index: number[] = []
  n = 0
  done(): MeshData | null {
    if (!this.n) return null
    return {
      pos: new Float32Array(this.pos), nrm: new Int8Array(this.nrm), uv: new Float32Array(this.uv),
      light: new Uint8Array(this.light), tint: new Uint8Array(this.tint), index: new Uint32Array(this.index),
    }
  }
}

// normal, then 4 corners counter-clockwise from outside: bottom-left, bottom-right, top-right, top-left
const FACES: { n: number[]; c: number[][] }[] = [
  { n: [1, 0, 0], c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
  { n: [-1, 0, 0], c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { n: [0, 1, 0], c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
  { n: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { n: [0, 0, 1], c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { n: [0, 0, -1], c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
]
const CU = [0, 1, 1, 0]
const CV = [0, 0, 1, 1]

const R = CS * 3 // lighting region: the chunk and its eight neighbours
const R2 = R * R
const region = new Uint8Array(R2 * WH)
const sky = new Uint8Array(R2 * WH)
const blk = new Uint8Array(R2 * WH)
const QMASK = (1 << 20) - 1
const queue = new Int32Array(QMASK + 1)

const OPAQUE = Uint8Array.from(BLOCKS, (b) => (b.opaque ? 1 : 0))
const LIGHT = Uint8Array.from(BLOCKS, (b) => b.light)
const isLeaf = Uint8Array.from(BLOCKS, (b) => (b.name.endsWith('Patte') ? 1 : 0))
/** light lost entering a cell (16 = blocked) */
const COST = Uint8Array.from(BLOCKS, (b) => (b.opaque ? 16 : isLeaf[b.id] || b.shape === 'water' || b.shape === 'lava' ? 2 : 1))

const lin = (v: number) => Math.round(Math.pow(v / 255, 2.2) * 255)
const EPS = 0.5 / 64

function flood(arr: Uint8Array, head: number, tail: number, top: number) {
  while (head !== tail) {
    const i = queue[head]
    head = (head + 1) & QMASK
    const l = arr[i]
    if (l < 2) continue
    const x = i % R, z = ((i / R) | 0) % R, y = (i / R2) | 0
    const go = (j: number) => {
      const v = l - COST[region[j]]
      if (v > arr[j]) {
        arr[j] = v
        queue[tail] = j
        tail = (tail + 1) & QMASK
      }
    }
    if (x > 0) go(i - 1)
    if (x < R - 1) go(i + 1)
    if (z > 0) go(i - R)
    if (z < R - 1) go(i + R)
    if (y > 0) go(i - R2)
    if (y < top - 1) go(i + R2)
  }
}

/** `near` is the 3x3 block of chunks around (cx, cz), row by row in z. */
export function buildMesh(cx: number, cz: number, near: GenChunk[]): ChunkMesh {
  for (let n = 0; n < 9; n++) {
    const ox = (n % 3) * CS, oz = ((n / 3) | 0) * CS
    const src = near[n].blocks
    for (let y = 0; y < WH; y++)
      for (let z = 0; z < CS; z++) {
        const s = (y * CS + z) * CS
        region.set(src.subarray(s, s + CS), y * R2 + (z + oz) * R + ox)
      }
  }
  let top = WH
  scan: for (; top > 1; top--) {
    const s = (top - 1) * R2
    for (let i = s; i < s + R2; i++) if (region[i]) break scan
  }
  top = Math.min(WH, top + 1)

  // ---- light ----
  const cells = top * R2
  sky.fill(0, 0, cells)
  blk.fill(0, 0, cells)
  for (let c = 0; c < R2; c++) {
    let l = 15
    for (let i = (top - 1) * R2 + c; i >= 0 && l > 0; i -= R2) {
      const cost = COST[region[i]]
      if (cost > 1) l = Math.max(0, l - cost)
      sky[i] = l
    }
  }
  let tail = 0
  for (let y = 0; y < top; y++)
    for (let z = 0; z < R; z++)
      for (let x = 0; x < R; x++) {
        const i = y * R2 + z * R + x
        const l = sky[i]
        if (l < 2) continue
        if (
          (x > 0 && sky[i - 1] < l - 1) || (x < R - 1 && sky[i + 1] < l - 1) ||
          (z > 0 && sky[i - R] < l - 1) || (z < R - 1 && sky[i + R] < l - 1)
        ) {
          queue[tail] = i
          tail = (tail + 1) & QMASK
        }
      }
  flood(sky, 0, tail, top)
  tail = 0
  for (let i = 0; i < cells; i++) {
    const e = LIGHT[region[i]]
    if (e) {
      blk[i] = e
      queue[tail++] = i
    }
  }
  if (tail) flood(blk, 0, tail, top)

  // ---- biome tint, averaged so borders blend ----
  const biomeAt = (x: number, z: number) =>
    near[((z / CS) | 0) * 3 + ((x / CS) | 0)].biomes[(z % CS) * CS + (x % CS)]
  const tintGrid = new Uint8Array((CS + 1) * (CS + 1) * 3)
  for (let z = 0; z <= CS; z++)
    for (let x = 0; x <= CS; x++) {
      let r = 0, g = 0, b = 0, k = 0
      for (let dz = -3; dz <= 3; dz += 2)
        for (let dx = -3; dx <= 3; dx += 2) {
          const t = BIOMES[biomeAt(CS + x + dx, CS + z + dz)].grass
          r += t[0]
          g += t[1]
          b += t[2]
          k++
        }
      const o = (z * (CS + 1) + x) * 3
      tintGrid[o] = lin(r / k)
      tintGrid[o + 1] = lin(g / k)
      tintGrid[o + 2] = lin(b / k)
    }

  const main = new Buf(), deep = new Buf(), water = new Buf()
  const skyAt = (i: number) => (i < 0 ? 0 : i >= cells ? 15 : sky[i])
  const blkAt = (i: number) => (i < 0 || i >= cells ? 0 : blk[i])
  const opq = (i: number) => (i < 0 ? 1 : i >= cells ? 0 : OPAQUE[region[i]])
  const vs = [0, 0, 0, 0], vb = [0, 0, 0, 0], va = [0, 0, 0, 0]

  const pushVert = (
    b: Buf, x: number, y: number, z: number, n: number[], tile: number, u: number, v: number,
    s: number, l: number, ao: number, sway: number, wx: number, wz: number,
  ) => {
    b.pos.push(x, y, z)
    b.nrm.push(n[0] * 127, n[1] * 127, n[2] * 127, 0)
    const uu = EPS + u * (1 - 2 * EPS), vv = EPS + (1 - v) * (1 - 2 * EPS)
    b.uv.push(((tile % ATLAS_COLS) + uu) / ATLAS_COLS, (((tile / ATLAS_COLS) | 0) + vv) / ATLAS_ROWS)
    b.light.push(s, l, ao, sway)
    const o = (Math.min(CS, Math.max(0, Math.round(wz))) * (CS + 1) + Math.min(CS, Math.max(0, Math.round(wx)))) * 3
    b.tint.push(tintGrid[o], tintGrid[o + 1], tintGrid[o + 2], 255)
    b.n++
  }

  for (let y = 0; y < top; y++)
    for (let z = 0; z < CS; z++)
      for (let x = 0; x < CS; x++) {
        const i = y * R2 + (z + CS) * R + x + CS
        const id = region[i]
        if (!id) continue
        const bl = BLOCKS[id]

        if (bl.shape === 'cube' || bl.shape === 'water' || bl.shape === 'lava') {
          const isWater = bl.shape !== 'cube'
          const surf = isWater && (y + 1 >= top || region[i + R2] !== id)
          for (let f = 0; f < 6; f++) {
            const F = FACES[f], n = F.n
            const j = i + n[0] + n[2] * R + n[1] * R2
            if (j < 0) continue
            const nb = j >= cells ? 0 : region[j]
            if (OPAQUE[nb]) continue
            if (nb === id && !isLeaf[id]) continue
            // leaves: draw each shared inner face once
            if (nb === id && isLeaf[id] && (f & 1)) continue
            const ax = n[0] ? 1 : 0 // first tangent axis
            const az = n[2] ? 1 : 2
            let dark = true
            for (let c = 0; c < 4; c++) {
              const C = F.c[c]
              const o = [C[0] * 2 - 1, C[1] * 2 - 1, C[2] * 2 - 1]
              const st = [1, R2, R]
              const d1 = o[ax] * st[ax], d2 = o[az] * st[az]
              const o1 = opq(j + d1), o2 = opq(j + d2)
              const o3 = o1 && o2 ? 1 : opq(j + d1 + d2)
              let s = skyAt(j), l = blkAt(j), k = 1
              if (!o1) {
                s += skyAt(j + d1)
                l += blkAt(j + d1)
                k++
              }
              if (!o2) {
                s += skyAt(j + d2)
                l += blkAt(j + d2)
                k++
              }
              if (!o3) {
                s += skyAt(j + d1 + d2)
                l += blkAt(j + d1 + d2)
                k++
              }
              vs[c] = (s / k) * 17
              vb[c] = (Math.max(l / k, bl.light) / 15) * 255
              va[c] = isWater ? 255 : [120, 165, 210, 255][3 - (o1 + o2 + o3)]
              if (s > 0 || l > 0) dark = false
            }
            const buf = isWater ? water : dark ? deep : main
            const tile = f === 2 ? bl.tiles[0] : f === 3 ? bl.tiles[1] : bl.tiles[2]
            const b0 = buf.n
            for (let c = 0; c < 4; c++) {
              const C = F.c[c]
              const wy = surf && C[1] ? 0.86 : C[1]
              pushVert(buf, x + C[0], y + wy, z + C[2], n, tile, CU[c], CV[c], vs[c], vb[c], va[c],
                isLeaf[id] ? 90 : surf && C[1] ? 255 : 0, x + C[0], z + C[2])
            }
            if (va[0] + va[2] < va[1] + va[3]) buf.index.push(b0 + 1, b0 + 2, b0 + 3, b0 + 1, b0 + 3, b0)
            else buf.index.push(b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3)
          }
          continue
        }

        const s = sky[i] * 17, l = (Math.max(blk[i], bl.light) / 15) * 255
        const buf = s === 0 && l === 0 ? deep : main

        if (bl.shape === 'cross') {
          const wx = cx * CS + x, wz = cz * CS + z
          const jx = (hash2(wx, wz, 41) - 0.5) * 0.4, jz = (hash2(wx, wz, 42) - 0.5) * 0.4
          const hh = 0.75 + hash2(wx, wz, 43) * 0.3
          const up = [0, 1, 0]
          for (const [x0, z0, x1, z1] of [[0.12, 0.12, 0.88, 0.88], [0.88, 0.12, 0.12, 0.88]]) {
            const b0 = buf.n
            const P = [[x0, 0, z0], [x1, 0, z1], [x1, hh, z1], [x0, hh, z0]]
            for (let c = 0; c < 4; c++)
              pushVert(buf, x + P[c][0] + jx, y + P[c][1], z + P[c][2] + jz, up, bl.tiles[0], CU[c], CV[c], s, l,
                CV[c] ? 255 : 170, CV[c] ? 255 : 0, x, z)
            buf.index.push(b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3, b0 + 2, b0 + 1, b0, b0 + 3, b0 + 2, b0)
          }
          continue
        }

        // simple boxes: torch, cactus, bed
        const box =
          bl.shape === 'torch' ? [0.42, 0, 0.42, 0.58, 0.68, 0.58]
          : bl.shape === 'bed' ? [0, 0, 0, 1, 0.55, 1]
          : [0.07, 0, 0.07, 0.93, 1, 0.93]
        for (let f = 0; f < 6; f++) {
          const F = FACES[f], n = F.n
          if (n[1] && bl.shape === 'cactus') {
            const j = i + n[1] * R2
            if (j >= 0 && j < cells && (region[j] === id || (n[1] < 0 && OPAQUE[region[j]]))) continue
          }
          const tile = f === 2 ? bl.tiles[0] : f === 3 ? bl.tiles[1] : bl.tiles[2]
          const b0 = buf.n
          for (let c = 0; c < 4; c++) {
            const C = F.c[c]
            const px = C[0] ? box[3] : box[0], py = C[1] ? box[4] : box[1], pz = C[2] ? box[5] : box[2]
            const u = n[0] ? (n[0] > 0 ? 1 - pz : pz) : n[2] < 0 ? 1 - px : px
            const v = n[1] ? (n[1] > 0 ? 1 - pz : pz) : bl.shape === 'bed' ? CV[c] : py
            pushVert(buf, x + px, y + py, z + pz, n, tile, u, v, s, l, 255, 0, x, z)
          }
          buf.index.push(b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3)
        }
      }
  return { main: main.done(), deep: deep.done(), water: water.done() }
}
