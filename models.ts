// Clay-toy characters and hand-held items, built from rounded primitives with vertex colours.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { ATLAS_COLS, ATLAS_ROWS, B, BIOMES, BLOCKS, I, ITEMS } from './blocks'
import { rng } from './noise'

type V3 = [number, number, number]
interface Xf {
  p?: V3
  r?: V3
  s?: V3 | number
}

function part(g: THREE.BufferGeometry, color: string, { p = [0, 0, 0], r = [0, 0, 0], s = 1 }: Xf = {}) {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(...p),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)),
    typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s),
  )
  g.applyMatrix4(m)
  g.deleteAttribute('uv')
  const c = new THREE.Color(color), n = g.attributes.position.count
  const a = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3)
  g.setAttribute('color', new THREE.BufferAttribute(a, 3))
  return g
}
const ball = (c: string, r: number, x?: Xf) => part(new THREE.SphereGeometry(r, 14, 10), c, x)
const cap = (c: string, r: number, len: number, x?: Xf) => part(new THREE.CapsuleGeometry(r, len, 4, 10), c, x)
const cone = (c: string, r: number, h: number, x?: Xf) => part(new THREE.ConeGeometry(r, h, 10), c, x)
const cyl = (c: string, a: number, b: number, h: number, x?: Xf) => part(new THREE.CylinderGeometry(a, b, h, 12), c, x)
const box = (c: string, w: number, h: number, d: number, x?: Xf) => part(new THREE.BoxGeometry(w, h, d), c, x)
const ring = (c: string, r: number, t: number, x?: Xf, arc = Math.PI * 2) => part(new THREE.TorusGeometry(r, t, 7, 20, arc), c, x)
const merge = (l: THREE.BufferGeometry[]) => mergeGeometries(l)!

/** faces look towards -z */
const eyes = (x: number, y: number, z: number, r = 0.035, c = '#1d1412') => [
  ball(c, r, { p: [x, y, z] }), ball(c, r, { p: [-x, y, z] }),
  ball('#fff6e4', r * 0.36, { p: [x + r * 0.3, y + r * 0.4, z - r * 0.8] }),
  ball('#fff6e4', r * 0.36, { p: [-x + r * 0.3, y + r * 0.4, z - r * 0.8] }),
]

export interface Rig {
  root: THREE.Group
  mat: THREE.MeshLambertMaterial
  body: THREE.Object3D
  head: THREE.Object3D
  legs: THREE.Object3D[]
  arms: THREE.Object3D[]
  /** scaled away when a sheep is sheared */
  extra?: THREE.Object3D
}
interface Joint {
  g: THREE.BufferGeometry
  at: V3
}
interface Plan {
  body: Joint
  head: Joint
  legs?: Joint[]
  arms?: Joint[]
  extra?: Joint
}

const cache = new Map<string, Plan>()

function build(plan: Plan): Rig {
  const root = new THREE.Group()
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true })
  const add = (j: Joint) => {
    const m = new THREE.Mesh(j.g, mat)
    m.position.set(...j.at)
    m.castShadow = true
    root.add(m)
    return m
  }
  return {
    root, mat, body: add(plan.body), head: add(plan.head), legs: (plan.legs ?? []).map(add),
    arms: (plan.arms ?? []).map(add), extra: plan.extra && add(plan.extra),
  }
}

// ---------- Miro, the player ----------
const SKIN = '#b9784f', KURTA = '#e09a2b', TRIM = '#fbe6bd', PANT = '#2f3f78', SCARF = '#c23f2c'
function miroPlan(): Plan {
  const leg = () => merge([
    cap(PANT, 0.115, 0.42, { p: [0, -0.3, 0] }), ring(TRIM, 0.105, 0.02, { p: [0, -0.52, 0], r: [Math.PI / 2, 0, 0] }),
    ball('#6b3a22', 0.13, { p: [0, -0.66, -0.05], s: [0.95, 0.62, 1.5] }),
    cone('#6b3a22', 0.05, 0.13, { p: [0, -0.62, -0.27], r: [-0.9, 0, 0] }),
  ])
  const arm = () => merge([
    cap(KURTA, 0.09, 0.26, { p: [0, -0.17, 0] }), ring(TRIM, 0.085, 0.02, { p: [0, -0.34, 0], r: [Math.PI / 2, 0, 0] }),
    cap(SKIN, 0.07, 0.14, { p: [0, -0.44, 0] }), ball(SKIN, 0.085, { p: [0, -0.56, 0] }),
  ])
  return {
    body: { at: [0, 0.72, 0], g: merge([
      cap(KURTA, 0.22, 0.32, { p: [0, 0.3, 0], s: [1, 1, 0.78] }),
      cyl(KURTA, 0.2, 0.29, 0.3, { p: [0, 0.03, 0], s: [1, 1, 0.8] }),
      ring(TRIM, 0.275, 0.022, { p: [0, -0.11, 0], r: [Math.PI / 2, 0, 0], s: [1, 0.8, 1] }),
      ring('#8a3a22', 0.215, 0.032, { p: [0, 0.16, 0], r: [Math.PI / 2, 0, 0], s: [1, 0.8, 1] }),
      ...[0.24, 0.33, 0.42].map((y) => ball(TRIM, 0.022, { p: [0, y, -0.175] })),
      ring(SCARF, 0.135, 0.06, { p: [0, 0.6, 0], r: [Math.PI / 2, 0, 0] }),
      cap(SCARF, 0.055, 0.26, { p: [0.09, 0.44, 0.19], r: [0.12, 0, 0.2], s: [1, 1, 0.5] }),
    ]) },
    head: { at: [0, 1.38, 0], g: merge([
      ball(SKIN, 0.215, { p: [0, 0.16, 0], s: [1, 1.06, 0.98] }),
      ball(SKIN, 0.035, { p: [0, 0.13, -0.215] }),
      ball(SKIN, 0.045, { p: [0.21, 0.14, 0] }), ball(SKIN, 0.045, { p: [-0.21, 0.14, 0] }),
      ...eyes(0.08, 0.18, -0.19, 0.03),
      cap('#3a221a', 0.011, 0.05, { p: [0.08, 0.235, -0.19], r: [0, 0, Math.PI / 2 - 0.15] }),
      cap('#3a221a', 0.011, 0.05, { p: [-0.08, 0.235, -0.19], r: [0, 0, Math.PI / 2 + 0.15] }),
      ring('#7c3526', 0.05, 0.011, { p: [0, 0.075, -0.193], r: [0.2, 0, Math.PI] }, Math.PI),
      // wrapped turban with a feather
      ring(SCARF, 0.175, 0.07, { p: [0, 0.29, 0.01], r: [Math.PI / 2 + 0.12, 0, 0] }),
      ring('#d9583a', 0.13, 0.07, { p: [0, 0.36, 0.02], r: [Math.PI / 2 - 0.16, 0.12, 0] }),
      ball(SCARF, 0.13, { p: [0, 0.39, 0.02], s: [1, 0.72, 1] }),
      ball('#f4c542', 0.034, { p: [0, 0.33, -0.21] }),
      cap('#2d8a86', 0.026, 0.13, { p: [0, 0.45, -0.17], r: [0.2, 0, 0.14], s: [1, 1, 0.4] }),
    ]) },
    legs: [{ at: [-0.115, 0.72, 0], g: leg() }, { at: [0.115, 0.72, 0], g: leg() }],
    arms: [{ at: [0.29, 1.2, 0], g: arm() }, { at: [-0.29, 1.2, 0], g: arm() }],
  }
}

// ---------- animals ----------
interface Quad {
  col: string
  belly?: string
  len: number
  r: number
  legH: number
  legR: number
  hoof: string
  head: THREE.BufferGeometry[]
  headAt: V3
  more?: THREE.BufferGeometry[]
  extra?: THREE.BufferGeometry[]
}
function quad(q: Quad): Plan {
  const y = q.legH + q.r * 0.8
  const leg = () => merge([
    cap(q.col, q.legR, q.legH * 0.7, { p: [0, -q.legH * 0.42, 0] }),
    cyl(q.hoof, q.legR * 1.05, q.legR * 1.2, q.legH * 0.2, { p: [0, -q.legH * 0.9, 0] }),
  ])
  const lx = q.r * 0.58, lz = q.len * 0.5 + q.r * 0.1
  return {
    body: { at: [0, y, 0], g: merge([
      cap(q.col, q.r, q.len, { r: [Math.PI / 2, 0, 0] }),
      ball(q.belly ?? q.col, q.r * 0.86, { p: [0, -q.r * 0.24, 0], s: [0.96, 0.92, 1.35] }), ...(q.more ?? []),
    ]) },
    head: { at: [q.headAt[0], y + q.headAt[1], q.headAt[2]], g: merge(q.head) },
    legs: [[-lx, -lz], [lx, -lz], [-lx, lz], [lx, lz]].map(([x, z]) => ({ at: [x, q.legH, z] as V3, g: leg() })),
    extra: q.extra && { at: [0, y, 0], g: merge(q.extra) },
  }
}
const ears = (c: string, x: number, y: number, z: number, s: V3, tilt = 0.6) => [
  ball(c, 0.1, { p: [x, y, z], s, r: [0, 0, -tilt] }), ball(c, 0.1, { p: [-x, y, z], s, r: [0, 0, tilt] }),
]

const PLANS: Record<string, () => Plan> = {
  miro: miroPlan,
  sheep: () => {
    const r = rng(4), curls: THREE.BufferGeometry[] = []
    for (let i = 0; i < 34; i++) {
      const a = r() * 6.28, z = (r() - 0.5) * 0.95, up = Math.sin(a) * 0.32
      curls.push(ball(i % 3 ? '#f6eedd' : '#e8dcc4', 0.13 + r() * 0.05, { p: [Math.cos(a) * 0.32, Math.max(-0.2, up) + 0.04, z] }))
    }
    curls.push(ball('#f1e8d5', 0.36, { s: [1, 0.95, 1.6] }))
    return quad({
      col: '#d9b79b', len: 0.5, r: 0.27, legH: 0.42, legR: 0.065, hoof: '#4a3428', headAt: [0, 0.22, -0.55],
      head: [
        ball('#6e4c3c', 0.17, { p: [0, 0.02, -0.08], s: [0.85, 0.95, 1.25] }), ball('#8a6350', 0.09, { p: [0, -0.05, -0.25] }),
        ...eyes(0.105, 0.07, -0.2, 0.027), ...ears('#6e4c3c', 0.19, 0.04, -0.02, [1.2, 0.45, 0.6], 0.5),
        ball('#f6eedd', 0.12, { p: [0, 0.17, 0] }), ball('#f6eedd', 0.09, { p: [0.08, 0.15, 0.04] }), ball('#f6eedd', 0.09, { p: [-0.08, 0.15, 0.04] }),
        ring('#d8a24a', 0.075, 0.028, { p: [0.16, 0.1, 0.05], r: [0, Math.PI / 2, 0] }, 4.6),
        ring('#d8a24a', 0.075, 0.028, { p: [-0.16, 0.1, 0.05], r: [0, Math.PI / 2, 0] }, 4.6),
      ],
      extra: curls,
    })
  },
  pig: () => quad({
    col: '#cf7f78', belly: '#e2a094', len: 0.45, r: 0.3, legH: 0.27, legR: 0.085, hoof: '#6e3b36', headAt: [0, 0.08, -0.52],
    head: [
      ball('#d58780', 0.23, { p: [0, 0, -0.04] }), cyl('#b8645f', 0.1, 0.115, 0.13, { p: [0, -0.04, -0.27], r: [Math.PI / 2, 0, 0] }),
      ball('#5e2a28', 0.021, { p: [0.04, -0.04, -0.335] }), ball('#5e2a28', 0.021, { p: [-0.04, -0.04, -0.335] }),
      ...eyes(0.115, 0.075, -0.215, 0.026), ...ears('#b8645f', 0.15, 0.19, -0.03, [0.85, 1.2, 0.4], 0.4),
    ],
    more: [
      ring('#cf7f78', 0.07, 0.02, { p: [0, 0.14, 0.55], r: [0, 0.9, 0] }, 5.2),
      ball('#8f4b45', 0.13, { p: [0.17, 0.16, 0.08], s: [0.9, 0.7, 1.2] }), ball('#8f4b45', 0.1, { p: [-0.18, 0.15, -0.15], s: [0.9, 0.7, 1.2] }),
    ],
  }),
  cow: () => quad({
    col: '#e9d9bf', belly: '#f4e8d2', len: 0.8, r: 0.36, legH: 0.6, legR: 0.09, hoof: '#3a2a22', headAt: [0, 0.34, -0.78],
    head: [
      ball('#e9d9bf', 0.19, { p: [0, 0, -0.05], s: [0.9, 1, 1.3] }), ball('#c79e84', 0.115, { p: [0, -0.08, -0.26] }),
      ...eyes(0.13, 0.06, -0.16, 0.031), ...ears('#d3bb9a', 0.24, 0.05, 0.02, [1.4, 0.5, 0.6], 0.45),
      ring('#5a4636', 0.17, 0.032, { p: [0, 0.29, 0.02], r: [-0.2, 0, Math.PI] }, Math.PI),
      ball('#c23f2c', 0.03, { p: [0, 0.11, -0.25] }),
    ],
    more: [
      ball('#dcc6a4', 0.21, { p: [0, 0.34, -0.3], s: [0.8, 0.9, 1] }), cap('#e9d9bf', 0.025, 0.5, { p: [0, 0, 0.77], r: [-0.15, 0, 0] }),
      ball('#5a4636', 0.06, { p: [0, -0.3, 0.8], s: [1, 1.5, 1] }), ring('#e09a2b', 0.27, 0.035, { p: [0, 0.14, -0.6], r: [0.5, 0, 0] }),
      ball('#f4c542', 0.06, { p: [0, -0.12, -0.72] }),
    ],
  }),
  hen: () => ({
    body: { at: [0, 0.32, 0], g: merge([
      ball('#c96a2e', 0.2, { s: [0.9, 0.95, 1.2] }), ball('#e2a052', 0.13, { p: [0, -0.02, -0.12] }),
      ...[-0.5, 0, 0.5].map((a) => cap(a ? '#1f5a56' : '#2d8a86', 0.045, 0.2, { p: [a * 0.14, 0.17, 0.25], r: [0.65, 0, -a * 0.6], s: [1, 1, 0.6] })),
    ]) },
    head: { at: [0, 0.5, -0.15], g: merge([
      cap('#d9853e', 0.07, 0.12, { p: [0, 0.02, 0] }), ball('#d9853e', 0.095, { p: [0, 0.13, -0.01] }),
      cone('#f0b53a', 0.035, 0.09, { p: [0, 0.12, -0.13], r: [-Math.PI / 2, 0, 0] }), ...eyes(0.06, 0.16, -0.07, 0.016),
      ball('#c5302a', 0.035, { p: [0, 0.24, -0.04] }), ball('#c5302a', 0.03, { p: [0, 0.23, 0.02] }), ball('#c5302a', 0.026, { p: [0, 0.05, -0.1], s: [1, 1.5, 1] }),
    ]) },
    legs: [-0.07, 0.07].map((x) => ({ at: [x, 0.2, 0] as V3, g: merge([
      cap('#e8a534', 0.016, 0.14, { p: [0, -0.1, 0] }), ball('#e8a534', 0.045, { p: [0, -0.185, -0.03], s: [1, 0.3, 1.4] }),
    ]) })),
    arms: [-1, 1].map((s) => ({ at: [s * 0.17, 0.4, 0] as V3, g: ball('#a34f22', 0.13, { p: [0, -0.09, 0.02], s: [0.3, 0.85, 1.2] }) })),
  }),
  rabbit: () => quad({
    col: '#b58d68', belly: '#e8d6ba', len: 0.12, r: 0.145, legH: 0.12, legR: 0.045, hoof: '#8f6b4c', headAt: [0, 0.13, -0.2],
    head: [
      ball('#b58d68', 0.115), ball('#e8d6ba', 0.05, { p: [0, -0.03, -0.09] }), ball('#c8686a', 0.018, { p: [0, 0, -0.135] }),
      ...eyes(0.07, 0.03, -0.075, 0.02),
      cap('#b58d68', 0.034, 0.17, { p: [0.05, 0.19, 0.02], r: [0.2, 0, -0.16] }), cap('#b58d68', 0.034, 0.17, { p: [-0.05, 0.19, 0.02], r: [0.2, 0, 0.16] }),
    ],
    more: [ball('#f6eedd', 0.065, { p: [0, 0.05, 0.22] })],
  }),
  camel: () => quad({
    col: '#cf9f5e', belly: '#deb87c', len: 0.8, r: 0.35, legH: 1.0, legR: 0.075, hoof: '#8a6238', headAt: [0, 0.75, -1.02],
    head: [
      ball('#cf9f5e', 0.15, { p: [0, 0.02, -0.05], s: [0.85, 0.9, 1.45] }), ball('#deb87c', 0.095, { p: [0, -0.04, -0.24] }),
      ...eyes(0.105, 0.07, -0.12, 0.028), ...ears('#b8863f', 0.11, 0.15, 0.05, [0.6, 0.9, 0.5], 0.4),
      ring('#c23f2c', 0.1, 0.018, { p: [0, -0.02, -0.18], r: [0.1, 0, 0] }),
    ],
    more: [
      ball('#b8863f', 0.27, { p: [0, 0.36, 0.05], s: [0.8, 1, 1.05] }),
      cap('#cf9f5e', 0.12, 0.5, { p: [0, 0.38, -0.85], r: [-0.5, 0, 0] }), cap('#cf9f5e', 0.022, 0.35, { p: [0, 0, 0.77], r: [-0.2, 0, 0] }),
      ring('#c23f2c', 0.36, 0.045, { p: [0, 0.02, 0.3], r: [0, 0, 0] }), ring('#2f3f78', 0.36, 0.045, { p: [0, 0.02, -0.22] }),
    ],
  }),
  elephant: () => quad({
    col: '#8d8a96', belly: '#9c98a2', len: 1.0, r: 0.72, legH: 0.85, legR: 0.21, hoof: '#6a6672', headAt: [0, 0.35, -1.18],
    head: [
      ball('#8d8a96', 0.47, { p: [0, 0.05, -0.05] }), ...eyes(0.31, 0.12, -0.37, 0.042),
      cap('#8d8a96', 0.15, 0.45, { p: [0, -0.36, -0.5], r: [-0.18, 0, 0] }), cap('#8d8a96', 0.11, 0.4, { p: [0, -0.85, -0.53], r: [0.22, 0, 0] }),
      ball('#7f7b88', 0.44, { p: [0.55, 0.08, 0.1], s: [0.85, 1.05, 0.16], r: [0, 0.5, 0] }), ball('#7f7b88', 0.44, { p: [-0.55, 0.08, 0.1], s: [0.85, 1.05, 0.16], r: [0, -0.5, 0] }),
      cone('#fbf0d8', 0.065, 0.55, { p: [0.24, -0.35, -0.58], r: [-2.1, 0, 0] }), cone('#fbf0d8', 0.065, 0.55, { p: [-0.24, -0.35, -0.58], r: [-2.1, 0, 0] }),
      ball('#e09a2b', 0.12, { p: [0, 0.34, -0.38], s: [1, 1, 0.4] }), ball('#c23f2c', 0.06, { p: [0, 0.34, -0.45], s: [1, 1, 0.4] }),
    ],
    more: [
      ball('#c23f2c', 0.6, { p: [0, 0.27, 0.05], s: [1.15, 0.86, 1.05] }), ring('#f4c542', 0.6, 0.045, { p: [0, 0.27, 0.05], r: [Math.PI / 2, 0, 0], s: [1.17, 1.07, 1] }),
      cap('#7f7b88', 0.035, 0.55, { p: [0, 0, 1.22], r: [-0.15, 0, 0] }),
    ],
  }),
  bear: () => quad({
    col: '#e8edf2', belly: '#f7fafc', len: 0.75, r: 0.43, legH: 0.45, legR: 0.15, hoof: '#cfd8e2', headAt: [0, 0.2, -0.9],
    head: [
      ball('#eef2f6', 0.27), ball('#dfe6ec', 0.13, { p: [0, -0.07, -0.25], s: [1, 0.85, 1.2] }), ball('#26262e', 0.045, { p: [0, -0.03, -0.4] }),
      ...eyes(0.12, 0.07, -0.225, 0.028), ball('#dfe6ec', 0.08, { p: [0.19, 0.21, 0.02] }), ball('#dfe6ec', 0.08, { p: [-0.19, 0.21, 0.02] }),
    ],
    more: [ball('#eef2f6', 0.1, { p: [0, 0.12, 0.8] })],
  }),
  // ---------- creatures of the night ----------
  // Rakh: a drifting ash-shade with an ember core
  rakh: () => ({
    body: { at: [0, 0.9, 0], g: merge([
      cone('#3b3740', 0.42, 1.3, { p: [0, -0.02, 0] }), ball('#ff7a2a', 0.13, { p: [0, 0.1, -0.23], s: [1, 1.3, 0.6] }),
      ...[0, 1, 2, 3, 4, 5].map((i) => cone('#2b2830', 0.12, 0.42, { p: [Math.cos(i * 1.05) * 0.32, -0.7, Math.sin(i * 1.05) * 0.32], r: [Math.PI, 0, 0] })),
    ]) },
    head: { at: [0, 1.52, 0], g: merge([
      ball('#45404a', 0.25, { p: [0, 0.1, 0], s: [1, 1.15, 0.95] }), cone('#2b2830', 0.2, 0.4, { p: [0, 0.42, 0.1], r: [0.5, 0, 0] }),
      ball('#ffb040', 0.055, { p: [0.1, 0.13, -0.21], s: [1.2, 0.7, 0.6] }), ball('#ffb040', 0.055, { p: [-0.1, 0.13, -0.21], s: [1.2, 0.7, 0.6] }),
    ]) },
    arms: [-1, 1].map((s) => ({ at: [s * 0.34, 1.25, 0] as V3, g: merge([
      cap('#3b3740', 0.075, 0.55, { p: [0, -0.32, 0] }),
      ...[-0.06, 0, 0.06].map((x) => cone('#ff7a2a', 0.022, 0.17, { p: [x, -0.74, 0], r: [Math.PI, 0, 0] })),
    ]) })),
  }),
  // Kantak: a rolling thorn-ball
  kantak: () => {
    const r = rng(9), g = [ball('#4e6b2c', 0.38)]
    for (let i = 0; i < 40; i++) {
      const y = 1 - ((i + 0.5) / 40) * 2, a = i * 2.4 + r() * 0.2, q = Math.sqrt(1 - y * y)
      const d = new THREE.Vector3(Math.cos(a) * q, y, Math.sin(a) * q)
      const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d))
      g.push(cone(i % 4 ? '#c9b06a' : '#c23f2c', 0.05, 0.26, { p: [d.x * 0.46, d.y * 0.46, d.z * 0.46], r: [e.x, e.y, e.z] }))
    }
    return {
      body: { at: [0, 0.48, 0], g: merge(g) },
      head: { at: [0, 0.55, -0.34], g: merge([
        ball('#fff0c2', 0.1, { p: [0.13, 0, 0] }), ball('#fff0c2', 0.1, { p: [-0.13, 0, 0] }),
        ball('#8a1616', 0.05, { p: [0.12, 0, -0.07] }), ball('#8a1616', 0.05, { p: [-0.12, 0, -0.07] }),
      ]) },
    }
  },
  // Matka: a cracked pot on spider legs that lobs clay pellets
  matka: () => ({
    body: { at: [0, 0.75, 0], g: merge([
      ball('#a5502e', 0.42, { s: [1, 0.88, 1] }), cyl('#8a3f22', 0.24, 0.2, 0.16, { p: [0, 0.4, 0] }), ring('#a5502e', 0.25, 0.05, { p: [0, 0.48, 0], r: [Math.PI / 2, 0, 0] }),
      ring('#fbe6bd', 0.415, 0.018, { p: [0, 0.08, 0], r: [Math.PI / 2, 0, 0] }), ring('#fbe6bd', 0.395, 0.018, { p: [0, -0.1, 0], r: [Math.PI / 2, 0, 0] }),
    ]) },
    head: { at: [0, 0.78, -0.3], g: merge([
      ball('#180b08', 0.13, { p: [0, 0, -0.03], s: [1.5, 1, 0.7] }), ball('#7dffb0', 0.045, { p: [0.08, 0.01, -0.12] }), ball('#7dffb0', 0.045, { p: [-0.08, 0.01, -0.12] }),
    ]) },
    legs: [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => ({ at: [x * 0.25, 0.6, z * 0.25] as V3, g: merge([
      cap('#6b3320', 0.045, 0.3, { p: [x * 0.13, 0.02, z * 0.13], r: [z * 0.9, 0, -x * 0.9] }), cap('#6b3320', 0.04, 0.5, { p: [x * 0.27, -0.28, z * 0.27] }),
    ]) })),
  }),
}

export function makeRig(kind: string) {
  let p = cache.get(kind)
  if (!p) cache.set(kind, (p = PLANS[kind]()))
  return build(p)
}

// ---------- items ----------
const HEAD_COL = ['#b98552', '#9a9690', '#d5773f', '#d9dde2', '#4b8ff0']
const EDGE_COL = ['#d9aa74', '#c2beb6', '#f6a672', '#ffffff', '#b4dcff']

/** Tools stand upright: grip near the origin, head at the top. */
function toolGeo(kind: string, tier: number) {
  const a = HEAD_COL[tier], b = EDGE_COL[tier]
  const wood = '#7a4b2a'
  const handle = [cyl(wood, 0.032, 0.04, 0.86, { p: [0, 0.3, 0] }), ring('#c23f2c', 0.042, 0.014, { p: [0, 0.04, 0], r: [Math.PI / 2, 0, 0] }), ring('#f4c542', 0.041, 0.012, { p: [0, 0.09, 0], r: [Math.PI / 2, 0, 0] })]
  switch (kind) {
    case 'pick':
      return merge([
        ...handle, ring(a, 0.42, 0.048, { p: [0, 0.3, 0], r: [0, 0, 0.7] }, 1.75),
        cone(b, 0.05, 0.16, { p: [0.36, 0.52, 0], r: [0, 0, -2.45] }), cone(b, 0.05, 0.16, { p: [-0.36, 0.52, 0], r: [0, 0, 2.45] }), box(a, 0.13, 0.12, 0.11, { p: [0, 0.71, 0] }),
      ])
    case 'axe':
      return merge([
        ...handle, box(a, 0.2, 0.17, 0.08, { p: [0.08, 0.6, 0] }), cyl(a, 0.17, 0.17, 0.06, { p: [0.2, 0.6, 0], r: [Math.PI / 2, 0, 0], s: [0.75, 1, 1.15] }),
        ring(b, 0.17, 0.02, { p: [0.2, 0.6, 0], r: [0, 0, -1.2], s: [0.8, 1.15, 0.8] }, 2.4),
      ])
    case 'shovel':
      return merge([...handle, ball(a, 0.17, { p: [0, 0.83, 0], s: [0.85, 1.25, 0.25] }), ring(b, 0.15, 0.016, { p: [0, 0.86, 0], s: [0.93, 1.3, 1] }, Math.PI)])
    default:
      return merge([
        cyl(wood, 0.036, 0.04, 0.22, { p: [0, 0, 0] }), ball('#f4c542', 0.055, { p: [0, -0.13, 0] }), ring('#f4c542', 0.11, 0.028, { p: [0, 0.24, 0], r: [0, 0, Math.PI] }, Math.PI),
        box(a, 0.11, 0.66, 0.03, { p: [0, 0.46, 0] }), box(b, 0.026, 0.62, 0.042, { p: [0.045, 0.46, 0] }), cone(b, 0.075, 0.18, { p: [0, 0.87, 0], s: [1, 1, 0.3] }),
      ])
  }
}
const lump = (c: string, c2: string, seed: number) => {
  const r = rng(seed), g: THREE.BufferGeometry[] = []
  for (let i = 0; i < 6; i++) g.push(ball(i % 2 ? c : c2, 0.13 + r() * 0.09, { p: [(r() - 0.5) * 0.34, 0.25 + (r() - 0.5) * 0.26, (r() - 0.5) * 0.3], s: [1, 0.8, 1] }))
  return merge(g)
}
const ingot = (a: string, b: string) => merge([box(a, 0.62, 0.14, 0.3, { p: [0, 0.2, 0] }), box(b, 0.52, 0.09, 0.21, { p: [0, 0.31, 0] })])
const LOOSE: Record<number, () => THREE.BufferGeometry> = {
  [I.stick]: () => merge([cap('#8a5a34', 0.045, 0.75, { p: [0, 0.3, 0], r: [0, 0, -0.5] }), ball('#6b4224', 0.055, { p: [0.09, 0.46, 0] })]),
  [I.coal]: () => lump('#26252b', '#3c3a44', 1),
  [I.copper_raw]: () => lump('#b8623a', '#6f8f7c', 2),
  [I.iron_raw]: () => lump('#c4a08a', '#8b8078', 3),
  [I.copper]: () => ingot('#c26a38', '#ee9a62'),
  [I.iron]: () => ingot('#a9afb8', '#e2e6ea'),
  [I.gem]: () => merge([part(new THREE.OctahedronGeometry(0.27), '#3b7ff0', { p: [0, 0.32, 0], s: [1, 1.25, 0.8] }), part(new THREE.OctahedronGeometry(0.14), '#a9d6ff', { p: [0.04, 0.4, -0.12], s: [1, 1.2, 0.8] })]),
  [I.apple]: () => merge([ball('#cf352b', 0.23, { p: [-0.05, 0.28, 0], s: [0.9, 1, 1] }), ball('#cf352b', 0.23, { p: [0.05, 0.28, 0], s: [0.9, 1, 1] }), cap('#6b4224', 0.016, 0.12, { p: [0, 0.55, 0] }), ball('#5c9c46', 0.08, { p: [0.09, 0.55, 0], s: [1.2, 0.35, 0.7] })]),
  [I.meat]: () => merge([ball('#d5605c', 0.24, { p: [0.04, 0.34, 0], s: [1.1, 0.9, 0.7] }), cap('#f4e8d2', 0.04, 0.25, { p: [-0.24, 0.12, 0], r: [0, 0, -0.9] }), ball('#f0b0a4', 0.12, { p: [0.12, 0.38, -0.12] })]),
  [I.meat_cooked]: () => merge([ball('#8a4a26', 0.24, { p: [0.04, 0.34, 0], s: [1.1, 0.9, 0.7] }), cap('#f4e8d2', 0.04, 0.25, { p: [-0.24, 0.12, 0], r: [0, 0, -0.9] }), ball('#c07a3e', 0.12, { p: [0.12, 0.38, -0.12] })]),
  [I.leather]: () => merge([ball('#a5673a', 0.3, { p: [0, 0.3, 0], s: [1, 1.05, 0.14] }), ...[[-0.24, 0.52], [0.24, 0.52], [-0.24, 0.1], [0.24, 0.1]].map(([x, y]) => ball('#8f5530', 0.09, { p: [x, y, 0], s: [1, 1, 0.4] }))]),
  [I.feather]: () => merge([cap('#f4e8d2', 0.012, 0.7, { p: [0, 0.3, 0], r: [0, 0, -0.5] }), ball('#2d8a86', 0.24, { p: [0.06, 0.4, 0], s: [0.42, 1.15, 0.12], r: [0, 0, -0.5] })]),
  [I.ash]: () => merge([cone('#6b6670', 0.33, 0.3, { p: [0, 0.2, 0] }), ball('#ff8a3a', 0.04, { p: [0.06, 0.24, -0.16] }), ball('#ff8a3a', 0.03, { p: [-0.08, 0.17, -0.2] })]),
  [I.thorn]: () => merge([cone('#c9b06a', 0.09, 0.68, { p: [0, 0.32, 0], r: [0, 0, -0.6] }), ball('#4e6b2c', 0.12, { p: [-0.17, 0.08, 0] })]),
}

/** a small textured version of a block, using the terrain material's vertex layout */
function blockGeo(id: number) {
  const b = BLOCKS[id]
  const flat = b.shape === 'cross' || b.shape === 'torch'
  const g = flat ? new THREE.PlaneGeometry(0.72, 0.72) : new THREE.BoxGeometry(0.6, b.shape === 'bed' ? 0.33 : 0.6, 0.6)
  g.translate(0, 0.3, 0)
  const uv = g.attributes.uv as THREE.BufferAttribute, n = uv.count
  for (let i = 0; i < n; i++) {
    const face = flat ? 4 : Math.floor(i / 4)
    const t = face === 2 ? b.tiles[0] : face === 3 ? b.tiles[1] : b.tiles[2]
    const e = 0.5 / 64
    const u = e + uv.getX(i) * (1 - 2 * e), v = e + (1 - uv.getY(i)) * (1 - 2 * e)
    uv.setXY(i, ((t % ATLAS_COLS) + u) / ATLAS_COLS, (Math.floor(t / ATLAS_COLS) + v) / ATLAS_ROWS)
  }
  const light = new Uint8Array(n * 4), tint = new Uint8Array(n * 4)
  const c = new THREE.Color().setRGB(...(BIOMES[3].grass.map((q) => q / 255) as V3), THREE.SRGBColorSpace)
  for (let i = 0; i < n; i++) {
    light.set([255, b.light ? 150 : 0, 255, 0], i * 4)
    tint.set([c.r * 255, c.g * 255, c.b * 255, 255], i * 4)
  }
  g.setAttribute('aLight', new THREE.BufferAttribute(light, 4, true))
  g.setAttribute('aTint', new THREE.BufferAttribute(tint, 4, true))
  if (flat) {
    // both sides, crossed, so it reads from any angle
    const list = [0, 1, 2, 3].map((k) => g.clone().rotateY((k * Math.PI) / 2))
    return merge(list)
  }
  return g
}

export class ItemModels {
  private geos = new Map<number, THREE.BufferGeometry>()
  private loose = new THREE.MeshLambertMaterial({ vertexColors: true })
  constructor(private terrain: THREE.Material) {}

  mesh(id: number) {
    const it = ITEMS.get(id)!
    let g = this.geos.get(id)
    if (!g) {
      g = it.block !== undefined ? blockGeo(id) : it.tool ? toolGeo(it.tool, it.tier!) : LOOSE[id]()
      this.geos.set(id, g)
    }
    return new THREE.Mesh(g, it.block !== undefined ? this.terrain : this.loose)
  }

  /** Render every item once and return data URLs for the inventory. */
  icons() {
    const out: Record<number, string> = {}
    const r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true })
    r.setSize(96, 96, false)
    const s = new THREE.Scene(), cam = new THREE.OrthographicCamera(-0.52, 0.52, 0.52, -0.52, 0.1, 10)
    cam.position.set(2, 1.7, -2.4)
    cam.lookAt(0, 0, 0)
    s.add(new THREE.HemisphereLight('#fff6e6', '#8d7a6e', 1.9))
    const d = new THREE.DirectionalLight('#fff2dc', 2.2)
    d.position.set(-1, 3, -2)
    s.add(d)
    const pivot = new THREE.Group()
    s.add(pivot)
    for (const it of ITEMS.values()) {
      const m = this.mesh(it.id)
      m.position.y = -0.3
      pivot.rotation.set(0, 0, 0)
      pivot.scale.setScalar(1)
      const b = it.block !== undefined ? BLOCKS[it.id] : null
      // flat things face the camera
      const facing = Math.atan2(2, -2.4)
      if (b?.shape === 'cross' || b?.shape === 'torch') pivot.rotation.y = facing
      else if (!b) {
        pivot.rotation.y = facing + (it.tool ? 0.25 : 0)
        if (it.tool) {
          m.position.y = it.tool === 'sword' ? -0.42 : -0.38
          pivot.rotation.order = 'YXZ'
          pivot.rotation.z = -0.7
          pivot.scale.setScalar(0.92)
        } else pivot.scale.setScalar(1.25)
      }
      pivot.add(m)
      r.render(s, cam)
      out[it.id] = r.domElement.toDataURL()
      pivot.remove(m)
    }
    r.dispose()
    r.forceContextLoss()
    return out
  }
}
export const heldTilt = (id: number) => (ITEMS.get(id)?.tool ? 'tool' : id < 100 && id !== B.torch && BLOCKS[id].shape !== 'cross' ? 'block' : 'flat')
