// Seeded gradient noise + hashing.

export function hash2(x: number, z: number, seed: number) {
  let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ Math.imul(seed, 1274126177)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h = Math.imul(h ^ (h >>> 15), 2246822519)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

export function rng(seed: number) {
  let s = seed | 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)

export class Noise {
  private p = new Uint8Array(512)
  constructor(seed: number) {
    const r = rng(seed)
    const a = Array.from({ length: 256 }, (_, i) => i)
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(r() * (i + 1))
      ;[a[i], a[j]] = [a[j], a[i]]
    }
    for (let i = 0; i < 512; i++) this.p[i] = a[i & 255]
  }

  n2(x: number, y: number) {
    const X = Math.floor(x), Y = Math.floor(y)
    const fx = x - X, fy = y - Y
    const p = this.p, xi = X & 255, yi = Y & 255
    const u = fade(fx), v = fade(fy)
    const g = (h: number, dx: number, dy: number) => {
      switch (h & 7) {
        case 0: return dx + dy
        case 1: return dx - dy
        case 2: return -dx + dy
        case 3: return -dx - dy
        case 4: return dx * 1.414
        case 5: return -dx * 1.414
        case 6: return dy * 1.414
        default: return -dy * 1.414
      }
    }
    const a = p[xi] + yi, b = p[xi + 1] + yi
    return lerp(
      lerp(g(p[a], fx, fy), g(p[b], fx - 1, fy), u),
      lerp(g(p[a + 1], fx, fy - 1), g(p[b + 1], fx - 1, fy - 1), u),
      v,
    )
  }

  n3(x: number, y: number, z: number) {
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z)
    const fx = x - X, fy = y - Y, fz = z - Z
    const p = this.p, xi = X & 255, yi = Y & 255, zi = Z & 255
    const u = fade(fx), v = fade(fy), w = fade(fz)
    const g = (h: number, dx: number, dy: number, dz: number) => {
      const k = h & 15
      const a = k < 8 ? dx : dy
      const b = k < 4 ? dy : k === 12 || k === 14 ? dx : dz
      return (k & 1 ? -a : a) + (k & 2 ? -b : b)
    }
    const a = p[xi] + yi, aa = p[a] + zi, ab = p[a + 1] + zi
    const b = p[xi + 1] + yi, ba = p[b] + zi, bb = p[b + 1] + zi
    return lerp(
      lerp(
        lerp(g(p[aa], fx, fy, fz), g(p[ba], fx - 1, fy, fz), u),
        lerp(g(p[ab], fx, fy - 1, fz), g(p[bb], fx - 1, fy - 1, fz), u),
        v,
      ),
      lerp(
        lerp(g(p[aa + 1], fx, fy, fz - 1), g(p[ba + 1], fx - 1, fy, fz - 1), u),
        lerp(g(p[ab + 1], fx, fy - 1, fz - 1), g(p[bb + 1], fx - 1, fy - 1, fz - 1), u),
        v,
      ),
      w,
    )
  }

  fbm(x: number, y: number, oct: number) {
    let s = 0, a = 1, n = 0
    for (let i = 0; i < oct; i++) {
      s += this.n2(x, y) * a
      n += a
      a *= 0.5
      x = x * 2 + 17.3
      y = y * 2 - 9.1
    }
    return s / n
  }
}
