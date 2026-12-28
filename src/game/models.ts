// Clay-toy characters and hand-held items, built from rounded primitives with vertex colours.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { ATLAS_COLS, ATLAS_ROWS, B, BIOMES, BLOCKS, I, ITEMS, type ArmorKind } from './blocks'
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
  // Rakh: an ash-wraith with a layered cloak, ember heart and long clawed arms.
  rakh: () => ({
    body: { at: [0, 0.92, 0], g: merge([
      // Torn, layered lower cloak
      cone('#292631', 0.48, 1.22, { p: [0, -0.08, 0], s: [1, 1, 0.9] }),
      cone('#45404d', 0.37, 0.92, { p: [0, -0.05, -0.015], s: [1, 1, 0.92] }),
      ...[0,1,2,3,4,5,6].map(i => cone('#171923', 0.105, 0.48, {
        p: [Math.cos(i * 0.9) * 0.31, -0.57 + (i % 2) * 0.08, Math.sin(i * 0.9) * 0.29],
        r: [Math.PI + 0.18, 0, i % 2 ? 0.18 : -0.18],
      })),
      // Chest armour and glowing furnace
      ball('#554653', 0.26, { p: [0, 0.28, -0.12], s: [1.1, 1.25, 0.72] }),
      ring('#c15a35', 0.19, 0.035, { p: [0, 0.27, -0.22], r: [0, 0, 0] }),
      ball('#ff6a24', 0.115, { p: [0, 0.27, -0.235], s: [0.85, 1.2, 0.55] }),
      ball('#ffd27a', 0.045, { p: [0, 0.3, -0.27] }),
      ...[-1, 1].map(side => cone('#6a5362', 0.12, 0.38, { p: [side * 0.28, 0.35, -0.03], r: [0, 0, side * -0.7] })),
      // Belt sigils
      ...[-0.18, 0, 0.18].map(x => ball('#e8a34b', 0.025, { p: [x, -0.12, -0.36] })),
    ]) },
    head: { at: [0, 1.55, 0], g: merge([
      ball('#393542', 0.245, { p: [0, 0.06, 0], s: [0.95, 1.15, 0.9] }),
      // Crown horns
      cone('#171923', 0.095, 0.43, { p: [-0.16, 0.34, 0.02], r: [0, 0, -0.42] }),
      cone('#171923', 0.095, 0.43, { p: [0.16, 0.34, 0.02], r: [0, 0, 0.42] }),
      cone('#5a4a55', 0.07, 0.22, { p: [0, 0.31, -0.04] }),
      // Deep eye sockets and hot eyes
      ball('#130f19', 0.09, { p: [-0.095, 0.08, -0.205] }),
      ball('#130f19', 0.09, { p: [0.095, 0.08, -0.205] }),
      ball('#ff9b36', 0.052, { p: [-0.095, 0.08, -0.27] }),
      ball('#ff9b36', 0.052, { p: [0.095, 0.08, -0.27] }),
      ball('#fff0b0', 0.018, { p: [-0.095, 0.08, -0.31] }),
      ball('#fff0b0', 0.018, { p: [0.095, 0.08, -0.31] }),
      // Mask and jagged mouth
      box('#211923', 0.2, 0.055, 0.035, { p: [0, -0.065, -0.225] }),
      ...[-0.07, -0.02, 0.03, 0.08].map(x => cone('#d5a27c', 0.018, 0.075, { p: [x, -0.11, -0.25], r: [Math.PI, 0, 0] })),
    ]) },
    arms: [-1, 1].map((side) => ({ at: [side * 0.34, 1.24, 0] as V3, g: merge([
      cap('#393542', 0.105, 0.42, { p: [0, -0.18, 0], r: [0, 0, side * -0.12] }),
      ball('#554653', 0.12, { p: [0, -0.39, -0.015] }),
      cap('#282631', 0.07, 0.25, { p: [0, -0.52, -0.02] }),
      ...[-0.07, -0.02, 0.03, 0.08].map(x => cone('#d8c3a7', 0.022, 0.18, { p: [x, -0.68, -0.05], r: [Math.PI, 0, x * 2] })),
      ring('#b64d2d', 0.105, 0.018, { p: [0, -0.37, 0], r: [Math.PI / 2, 0, 0] }),
    ]) })),
  }),
  // Kantak: a low, four-legged thorn hound. It is a beast, not a rolling ball.
  kantak: () => ({
    body: { at: [0, 0.58, 0], g: merge([
      cap('#526d32', 0.31, 0.55, { r: [Math.PI / 2, 0, 0], s: [1.05, 1, 1.15] }),
      ball('#718d3b', 0.29, { p: [0, -0.03, 0.08], s: [1, 0.88, 1.25] }),
      ball('#354b28', 0.2, { p: [0, -0.13, 0.25], s: [1, 0.72, 1] }),
      // Ridge of layered back plates
      ...[-0.3, -0.08, 0.15, 0.36].map((z, i) => cone(i % 2 ? '#c6a85d' : '#9b8748', 0.12, 0.36, { p: [0, 0.27, z], r: [0, 0, 0] })),
      // Side thorns
      ...[-1, 1].flatMap(side => [-0.2, 0.05, 0.28].map((z, i) => cone(i % 2 ? '#d1b66d' : '#8f9c50', 0.075, 0.28, { p: [side * 0.28, 0.02, z], r: [0, 0, side * -1.1] }))),
      // Shoulder and flank markings
      ...[-1, 1].flatMap(side => [0, 1, 2].map(i => ball('#d7bd78', 0.026, { p: [side * 0.27, 0.11 - i * 0.08, -0.12 + i * 0.18] }))),
    ]) },
    head: { at: [0, 0.7, -0.42], g: merge([
      ball('#657f38', 0.22, { p: [0, 0.02, -0.03], s: [1, 0.9, 1.2] }),
      ball('#9a9a58', 0.13, { p: [0, -0.08, -0.22], s: [1.15, 0.72, 0.85] }),
      // Heavy brow, glowing eyes
      cap('#354522', 0.055, 0.26, { p: [0, 0.12, -0.18], r: [Math.PI / 2, 0, 0] }),
      ball('#180f13', 0.075, { p: [-0.105, 0.055, -0.19] }),
      ball('#180f13', 0.075, { p: [0.105, 0.055, -0.19] }),
      ball('#ff573d', 0.043, { p: [-0.105, 0.055, -0.245] }),
      ball('#ff573d', 0.043, { p: [0.105, 0.055, -0.245] }),
      ball('#fff0c2', 0.014, { p: [-0.105, 0.055, -0.28] }),
      ball('#fff0c2', 0.014, { p: [0.105, 0.055, -0.28] }),
      // Jaw, teeth and swept horns
      ball('#293b25', 0.105, { p: [0, -0.15, -0.19], s: [1.1, 0.55, 1.2] }),
      ...[-0.07, 0, 0.07].map(x => cone('#ead9ae', 0.018, 0.09, { p: [x, -0.13, -0.29], r: [Math.PI, 0, 0] })),
      cone('#354522', 0.08, 0.28, { p: [-0.16, 0.2, 0.02], r: [0, 0, -0.65] }),
      cone('#354522', 0.08, 0.28, { p: [0.16, 0.2, 0.02], r: [0, 0, 0.65] }),
    ]) },
    legs: [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => ({ at: [x * 0.22, 0.34, z * 0.28] as V3, g: merge([
      cap('#526d32', 0.075, 0.28, { p: [0, -0.12, 0], r: [z * 0.18, 0, x * -0.12] }),
      ball('#3c512a', 0.085, { p: [0, -0.26, -0.015] }),
      ...[-0.04, 0, 0.04].map(dx => cone('#d8c58c', 0.018, 0.1, { p: [dx, -0.3, -0.08] })),
    ]) })),
  }),
  // Matka: an animated clay sentinel with two arms and two feet (no spider-like limbs).
  matka: () => ({
    body: { at: [0, 0.76, 0], g: merge([
      ball('#a95732', 0.42, { s: [1, 0.95, 0.92] }),
      ball('#c27648', 0.34, { p: [0, 0.02, -0.07], s: [1, 1, 0.9] }),
      cyl('#71351f', 0.24, 0.2, 0.16, { p: [0, 0.38, 0] }),
      ring('#e1a06b', 0.255, 0.045, { p: [0, 0.44, 0], r: [Math.PI / 2, 0, 0] }),
      ring('#fbe6bd', 0.405, 0.022, { p: [0, 0.08, 0], r: [Math.PI / 2, 0, 0] }),
      ring('#71351f', 0.39, 0.025, { p: [0, -0.12, 0], r: [Math.PI / 2, 0, 0] }),
      // Painted clay bands and crack scars
      ...[-0.2, 0.02, 0.22].map((y, i) => ring(i === 1 ? '#f0c18d' : '#8b4028', 0.39 - Math.abs(y) * 0.12, 0.018, { p: [0, y, 0], r: [Math.PI / 2, 0, 0] })),
      ...[-1, 1].map(side => cone('#71351f', 0.035, 0.22, { p: [side * 0.23, 0.12, -0.31], r: [0.2, 0, side * 0.8] })),
      ball('#ff9b43', 0.07, { p: [0, -0.01, -0.385] }),
    ]) },
    head: { at: [0, 0.88, -0.31], g: merge([
      // Pot rim / open mouth
      cyl('#71351f', 0.2, 0.24, 0.12, { p: [0, 0.22, 0], r: [0, 0, 0] }),
      ring('#e1a06b', 0.22, 0.035, { p: [0, 0.29, 0], r: [Math.PI / 2, 0, 0] }),
      ball('#1a0e0b', 0.13, { p: [0, 0.03, -0.035], s: [1.25, 0.9, 0.6] }),
      ball('#8cffb0', 0.052, { p: [-0.085, 0.04, -0.12] }),
      ball('#8cffb0', 0.052, { p: [0.085, 0.04, -0.12] }),
      ball('#eaffc9', 0.016, { p: [-0.085, 0.04, -0.16] }),
      ball('#eaffc9', 0.016, { p: [0.085, 0.04, -0.16] }),
      // Brow, nose and crooked grin
      cap('#71351f', 0.045, 0.31, { p: [0, 0.12, -0.12], r: [Math.PI / 2, 0, 0] }),
      box('#32180f', 0.18, 0.045, 0.025, { p: [0, -0.08, -0.13] }),
      ...[-0.06, 0, 0.06].map(x => cone('#fbe6bd', 0.014, 0.055, { p: [x, -0.09, -0.15], r: [Math.PI, 0, 0] })),
      // A little crooked handle on top
      cap('#8b4028', 0.035, 0.18, { p: [0.12, 0.34, 0.02], r: [0, 0, -0.7] }),
    ]) },
    arms: [-1, 1].map(side => ({ at: [side * 0.43, 0.92, 0] as V3, g: merge([
      ball('#a95732', 0.16, { p: [side * 0.06, -0.1, 0] }),
      cap('#a95732', 0.12, 0.34, { p: [side * 0.13, -0.29, 0], r: [0, 0, side * -0.45] }),
      ball('#71351f', 0.13, { p: [side * 0.2, -0.49, -0.02] }),
      ...[-0.07, 0, 0.07].map(x => cone('#e5c39a', 0.025, 0.13, { p: [side * 0.2 + x, -0.58, -0.08], r: [Math.PI, 0, x * 2] })),
      ring('#f0c18d', 0.13, 0.022, { p: [side * 0.12, -0.27, 0], r: [0, 0, side * -0.45] }),
    ]) })),
    legs: [-1, 1].map(side => ({ at: [side * 0.2, 0.25, 0.02] as V3, g: merge([
      cap('#71351f', 0.095, 0.22, { p: [0, -0.08, 0] }),
      ball('#54291e', 0.12, { p: [0, -0.2, -0.06], s: [1.25, 0.7, 1.4] }),
    ]) })),
  }),
  // Blaze: a floating ember spirit wreathed in a spinning ring of golden rods.
  blaze: () => ({
    body: { at: [0, 1.25, 0], g: merge([
      ball('#f2a11e', 0.26), ball('#ffd257', 0.17, { p: [0, 0.04, -0.04] }),
      ...Array.from({ length: 8 }, (_, i) => {
        const a = (i / 8) * Math.PI * 2, r = i % 2 ? 0.56 : 0.48
        return cap(i % 2 ? '#e08a1c' : '#ffb238', 0.042, 0.36, {
          p: [Math.cos(a) * r, i % 2 ? 0.1 : -0.07, Math.sin(a) * r], r: [0, -a, -Math.PI / 2],
        })
      }),
      ...Array.from({ length: 4 }, (_, i) => {
        const a = (i / 4) * Math.PI * 2 + 0.4
        return cap('#d97a16', 0.035, 0.26, { p: [Math.cos(a) * 0.3, 0.3, Math.sin(a) * 0.3], r: [Math.sin(a) * 0.4, 0, Math.cos(a) * 0.4] })
      }),
    ]) },
    head: { at: [0, 1.86, 0], g: merge([
      ball('#f7c53a', 0.24, { p: [0, 0, 0], s: [1, 0.94, 0.95] }),
      ball('#ffe08a', 0.15, { p: [0, 0.08, -0.08] }),
      // angry brow and glowing eyes
      box('#7a3a0e', 0.3, 0.05, 0.06, { p: [0, 0.12, -0.19] }),
      ball('#2f1205', 0.068, { p: [-0.095, 0.03, -0.2] }), ball('#2f1205', 0.068, { p: [0.095, 0.03, -0.2] }),
      ball('#fff6d2', 0.036, { p: [-0.095, 0.03, -0.245] }), ball('#fff6d2', 0.036, { p: [0.095, 0.03, -0.245] }),
      cone('#d97a16', 0.06, 0.2, { p: [-0.12, 0.22, -0.02], r: [0.1, 0, -0.4] }), cone('#d97a16', 0.06, 0.2, { p: [0.12, 0.22, -0.02], r: [0.1, 0, 0.4] }),
      ball('#ff9b36', 0.05, { p: [0, 0.25, 0.02] }),
    ]) },
    arms: [-1, 1].map((side) => ({ at: [side * 0.48, 1.42, 0] as V3, g: merge([
      cap('#ffb238', 0.045, 0.3, { p: [side * 0.1, 0.06, -0.04], r: [0.2, 0, side * -0.9] }),
      cap('#e08a1c', 0.038, 0.28, { p: [side * 0.18, -0.06, -0.08], r: [0.5, 0, side * -1.1] }),
      ball('#ffe08a', 0.075, { p: [side * 0.2, 0.14, -0.14] }),
    ]) })),
  }),
  // Piglin: a gold-loving nether brute with a snout, tusks and a golden blade.
  piglin: () => ({
    body: { at: [0, 0.92, 0], g: merge([
      cap('#b97a62', 0.25, 0.32, { p: [0, 0.22, 0], s: [1.06, 1, 0.82] }),
      cyl('#5b3a2a', 0.27, 0.33, 0.34, { p: [0, -0.04, 0], s: [1, 1, 0.8] }),
      ring('#f2c23c', 0.305, 0.042, { p: [0, 0.02, 0], r: [Math.PI / 2, 0, 0], s: [1, 0.8, 1] }),
      ball('#f2c23c', 0.06, { p: [0, 0.02, -0.25] }),
      ring('#8a5a34', 0.23, 0.035, { p: [0, 0.34, 0], r: [Math.PI / 2 + 0.2, 0, 0], s: [1, 0.82, 1] }),
      ball('#6d4a36', 0.16, { p: [0.29, 0.4, 0], s: [1, 0.8, 1.1] }),
      ball('#6d4a36', 0.16, { p: [-0.29, 0.4, 0], s: [1, 0.8, 1.1] }),
      ...[0, 1, 2].map((i) => ball('#f2c23c', 0.028, { p: [-0.12 + i * 0.12, -0.13, -0.2] })),
    ]) },
    head: { at: [0, 1.48, 0], g: merge([
      ball('#dba084', 0.24, { p: [0, 0.02, 0], s: [1.04, 1, 0.95] }),
      cyl('#c98a72', 0.09, 0.105, 0.15, { p: [0, -0.02, -0.25], r: [Math.PI / 2, 0, 0] }),
      ball('#6d4034', 0.024, { p: [-0.04, -0.02, -0.325] }), ball('#6d4034', 0.024, { p: [0.04, -0.02, -0.325] }),
      // heavy brow, small bright eyes
      box('#8a5a48', 0.3, 0.055, 0.06, { p: [0, 0.11, -0.19] }),
      ball('#1d1412', 0.045, { p: [-0.1, 0.05, -0.19] }), ball('#1d1412', 0.045, { p: [0.1, 0.05, -0.19] }),
      ball('#ffe9c8', 0.022, { p: [-0.1, 0.055, -0.225] }), ball('#ffe9c8', 0.022, { p: [0.1, 0.055, -0.225] }),
      // broad ears and tusks
      ball('#dba084', 0.14, { p: [-0.29, 0.1, 0.02], s: [0.35, 1.15, 0.8], r: [0, 0, 0.4] }),
      ball('#dba084', 0.14, { p: [0.29, 0.1, 0.02], s: [0.35, 1.15, 0.8], r: [0, 0, -0.4] }),
      cone('#f4e8cc', 0.045, 0.19, { p: [-0.1, -0.1, -0.22], r: [0.2, 0, -0.25] }),
      cone('#f4e8cc', 0.045, 0.19, { p: [0.1, -0.1, -0.22], r: [0.2, 0, 0.25] }),
      ring('#f2c23c', 0.055, 0.016, { p: [0.3, -0.02, 0.04], r: [0, Math.PI / 2, 0] }),
    ]) },
    arms: [-1, 1].map((side) => ({ at: [side * 0.33, 1.2, 0] as V3, g: merge([
      cap('#b97a62', 0.095, 0.34, { p: [0, -0.16, 0], r: [0, 0, side * -0.1] }),
      ring('#f2c23c', 0.098, 0.032, { p: [0, -0.24, 0], r: [Math.PI / 2, 0, side * -0.1] }),
      ball('#dba084', 0.105, { p: [0, -0.4, -0.01] }),
      ...(side > 0 ? [
        // golden short sword
        cap('#8a5a34', 0.03, 0.16, { p: [0.02, -0.5, -0.14], r: [1.3, 0, 0] }),
        box('#f2c23c', 0.06, 0.06, 0.18, { p: [0.02, -0.52, -0.26] }),
        box('#ffd257', 0.075, 0.05, 0.62, { p: [0.02, -0.52, -0.64] }),
        cone('#ffe38a', 0.07, 0.16, { p: [0.02, -0.52, -1.0], r: [-Math.PI / 2, 0, 0], s: [1, 1, 0.45] }),
      ] : []),
    ]) })),
    legs: [-1, 1].map(side => ({ at: [side * 0.14, 0.68, 0] as V3, g: merge([
      cap('#5b3a2a', 0.115, 0.36, { p: [0, -0.3, 0] }),
      cyl('#7b4a2c', 0.12, 0.13, 0.1, { p: [0, -0.5, 0] }),
      ball('#3a2418', 0.135, { p: [0, -0.61, -0.06], s: [1, 0.68, 1.5] }),
    ]) })),
    extra: { at: [0.38, 1.02, -0.2], g: merge([
      box('#f2c23c', 0.22, 0.1, 0.13, { p: [0, 0, 0] }),
      box('#ffe38a', 0.18, 0.06, 0.1, { p: [0, 0.07, 0] }),
    ]) },
  }),
}

export function makeRig(kind: string) {
  let p = cache.get(kind)
  if (!p) cache.set(kind, (p = PLANS[kind]()))
  return build(p)
}

// ---------- items ----------
// Wood, Stone, Iron, Diamond and Netherite tool heads
const HEAD_COL = ['#b98552', '#9a9690', '#d9dde2', '#5bd6c8', '#6c5a55']
const EDGE_COL = ['#d9aa74', '#c2beb6', '#ffffff', '#b8fff4', '#a8958c']
// Leather, Iron, Diamond and Netherite armor
const ARMOR_COL: [string, string][] = [
  ['#a5673a', '#7c4a26'],
  ['#b9bec7', '#eef1f5'],
  ['#3fb8b0', '#9ff1e6'],
  ['#4a3d3b', '#7a6862'],
]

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
/** Armor pieces stand upright like tools, built from the clay-toy palette. */
function armorGeo(kind: ArmorKind, tier: number) {
  const [a, b] = ARMOR_COL[tier] ?? ARMOR_COL[0]
  switch (kind) {
    case 'helmet':
      return merge([
        ball(a, 0.25, { p: [0, 0.36, 0], s: [1, 0.9, 1.05] }),
        ring(b, 0.25, 0.035, { p: [0, 0.31, 0], r: [Math.PI / 2, 0, 0] }),
        box(a, 0.07, 0.13, 0.34, { p: [0, 0.5, -0.03] }),
        ball(b, 0.035, { p: [0, 0.455, -0.26] }),
      ])
    case 'chest':
      return merge([
        cap(a, 0.2, 0.32, { p: [0, 0.3, 0], s: [1.08, 1, 0.8] }),
        ball(a, 0.17, { p: [0.24, 0.44, 0], s: [0.95, 0.72, 0.95] }),
        ball(a, 0.17, { p: [-0.24, 0.44, 0], s: [0.95, 0.72, 0.95] }),
        box(b, 0.34, 0.06, 0.05, { p: [0, 0.3, -0.2] }),
        ring(b, 0.18, 0.025, { p: [0, 0.56, 0], r: [Math.PI / 2, 0, 0], s: [1.1, 0.8, 1] }),
      ])
    case 'legs':
      return merge([
        cap(a, 0.115, 0.3, { p: [0.115, 0.34, 0], s: [1, 1, 0.95] }),
        cap(a, 0.115, 0.3, { p: [-0.115, 0.34, 0], s: [1, 1, 0.95] }),
        box(b, 0.38, 0.06, 0.24, { p: [0, 0.57, 0] }),
        ring(b, 0.12, 0.02, { p: [0.115, 0.16, 0], r: [Math.PI / 2, 0, 0] }),
        ring(b, 0.12, 0.02, { p: [-0.115, 0.16, 0], r: [Math.PI / 2, 0, 0] }),
      ])
    default:
      return merge([
        cap(a, 0.11, 0.15, { p: [0.115, 0.26, 0] }),
        cap(a, 0.11, 0.15, { p: [-0.115, 0.26, 0] }),
        ball(b, 0.105, { p: [0.115, 0.13, -0.07], s: [1, 0.55, 1.55] }),
        ball(b, 0.105, { p: [-0.115, 0.13, -0.07], s: [1, 0.55, 1.55] }),
        ring(b, 0.11, 0.022, { p: [0.115, 0.32, 0], r: [Math.PI / 2, 0, 0] }),
        ring(b, 0.11, 0.022, { p: [-0.115, 0.32, 0], r: [Math.PI / 2, 0, 0] }),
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
  [I.blaze_rod]: () => merge([
    cap('#d98a1c', 0.055, 0.62, { p: [0, 0.3, 0], r: [0, 0, -0.42] }),
    ball('#ffd257', 0.105, { p: [0.17, 0.56, 0] }), ball('#ffe9a8', 0.06, { p: [0.14, 0.63, -0.03] }),
    ring('#ffb238', 0.06, 0.02, { p: [-0.04, 0.2, 0], r: [0, 0, -1.0] }),
  ]),
  [I.blaze_powder]: () => merge([
    cone('#e9921c', 0.3, 0.26, { p: [0, 0.2, 0] }), ball('#ffd257', 0.2, { p: [0, 0.3, 0], s: [1, 0.55, 1] }),
    ball('#fff0b8', 0.07, { p: [0.1, 0.38, -0.08] }), ball('#ffb238', 0.05, { p: [-0.14, 0.33, -0.05] }), ball('#ffb238', 0.045, { p: [0.03, 0.36, 0.13] }),
  ]),
  [I.ender_pearl]: () => merge([
    ball('#0d5e56', 0.27, { p: [0, 0.32, 0] }), ball('#1f9d88', 0.2, { p: [-0.05, 0.4, -0.07] }), ball('#8ff0d9', 0.06, { p: [-0.14, 0.5, -0.14] }),
    ring('#0a3f3d', 0.27, 0.025, { p: [0, 0.32, 0], r: [Math.PI / 2, 0, 0] }),
  ]),
  [I.eye_ender]: () => merge([
    ball('#17695c', 0.27, { p: [0, 0.32, 0] }), ball('#2bb498', 0.21, { p: [-0.02, 0.37, -0.08] }),
    ring('#d7e8a8', 0.16, 0.035, { p: [0, 0.36, -0.18], r: [0.2, 0, 0] }), ball('#9fe6b0', 0.13, { p: [0, 0.36, -0.18], s: [1, 1, 0.5] }),
    box('#0b1a16', 0.05, 0.2, 0.05, { p: [0, 0.36, -0.24] }), ball('#d9ffe6', 0.035, { p: [-0.07, 0.42, -0.24] }),
  ]),
  [I.gold_raw]: () => lump('#d6a12e', '#8f6c2c', 7),
  [I.gold]: () => ingot('#d9a520', '#f8d96c'),
  [I.firestarter]: () => merge([
    cap('#8a4a26', 0.05, 0.34, { p: [-0.14, 0.2, 0], r: [0, 0, -0.7] }),
    ring('#9ba3ad', 0.2, 0.055, { p: [0.08, 0.42, 0], r: [Math.PI / 2, 0, 0.3] }, 4.2),
    lump('#3b3b44', '#6d6d78', 9), ball('#ff9b36', 0.07, { p: [0.26, 0.2, -0.08] }),
  ]),
  [I.netherite_scrap]: () => lump('#4a3d3b', '#7a6862', 11),
  [I.netherite]: () => merge([ingot('#4a3d3b', '#8a766c'), box('#a8958c', 0.3, 0.03, 0.14, { p: [0, 0.36, 0] })]),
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
      g = it.block !== undefined ? blockGeo(id) : it.tool ? toolGeo(it.tool, it.tier!) : it.armor ? armorGeo(it.armor, it.armorTier!) : LOOSE[id]()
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

// ---------- Ender Dragon and end crystals ----------
function membrane(color: string, tris: [V3, V3, V3][]): THREE.BufferGeometry {
  const pos: number[] = []
  for (const t of tris) for (const p of t) pos.push(...p)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3))
  g.computeVertexNormals()
  const c = new THREE.Color(color), a = new Float32Array(pos.length)
  for (let i = 0; i < pos.length / 3; i++) a.set([c.r, c.g, c.b], i * 3)
  g.setAttribute('color', new THREE.BufferAttribute(a, 3))
  return g
}

export interface DragonRig {
  root: THREE.Group
  mat: THREE.MeshLambertMaterial
  body: THREE.Mesh
  neck: THREE.Group[]
  head: THREE.Group
  jaw: THREE.Mesh
  wingL: THREE.Group
  wingR: THREE.Group
  wingTipL: THREE.Group
  wingTipR: THREE.Group
  tail: THREE.Group[]
  legs: THREE.Group[]
}

/** Built facing -z, body at the origin, about 18 units from wingtip to wingtip. */
export function makeDragon(): DragonRig {
  const root = new THREE.Group()
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: new THREE.Color('#1b0f2c') })
  const mesh = (g: THREE.BufferGeometry, cast = true) => {
    const m = new THREE.Mesh(g, mat)
    m.castShadow = cast
    return m
  }
  const SCALE = '#40305c', BELLY = '#5c4680', SPIKE = '#1d1530', MEMB = '#7444a0', MEMB2 = '#57327c', BONE = '#2f2444', EYE = '#ff6be8'
  const body = mesh(merge([
    cap(SCALE, 0.95, 3.3, { r: [Math.PI / 2, 0, 0] }),
    ball(BELLY, 0.8, { p: [0, -0.28, 0.1], s: [0.95, 0.7, 2.1] }),
    ...[-1.35, -0.65, 0.05, 0.75, 1.35].map((z, i) => cone(SPIKE, 0.24, i === 2 ? 0.85 : 0.62, { p: [0, 0.95, z] })),
    ball(SCALE, 0.78, { p: [0, 0.12, -1.25], s: [1.15, 0.95, 1] }),
    ball(SCALE, 0.72, { p: [0, 0.05, 1.35], s: [1.05, 0.9, 1] }),
    ...[-1, 1].map((s) => ball('#2c2038', 0.42, { p: [s * 0.78, 0.32, -0.8], s: [1, 0.9, 1.1] })),
  ]))
  root.add(body)

  const neck: THREE.Group[] = []
  let parent: THREE.Object3D = root
  const neckAt: V3[] = [[0, 0.6, -1.9], [0, 0.08, -1.25], [0, -0.05, -1.2]]
  neckAt.forEach((at, i) => {
    const g = new THREE.Group()
    g.position.set(...at)
    g.add(mesh(merge([
      cap(SCALE, 0.55 - i * 0.06, 0.9, { r: [Math.PI / 2, 0, 0] }),
      ball(SCALE, 0.56 - i * 0.06, { s: [1, 1, 0.9] }),
      cone(SPIKE, 0.15, 0.42, { p: [0, 0.56 - i * 0.05, 0.05], r: [-0.2, 0, 0] }),
    ])))
    parent.add(g)
    neck.push(g)
    parent = g
  })

  const head = new THREE.Group()
  head.position.set(0, 0.02, -1.25)
  head.add(mesh(merge([
    ball(SCALE, 0.6, { p: [0, 0.05, -0.1], s: [1, 0.9, 1.35] }),
    ball('#2c2038', 0.44, { p: [0, 0.0, -0.72], s: [0.95, 0.75, 1.2] }),
    cap(SCALE, 0.24, 0.7, { p: [0, 0.12, -0.72], r: [Math.PI / 2, 0, 0], s: [1, 1, 0.85] }),
    box(SPIKE, 0.8, 0.16, 0.34, { p: [0, 0.36, -0.55] }),
    cone(BONE, 0.2, 0.95, { p: [-0.4, 0.52, 0.25], r: [-1.1, 0, -0.55] }),
    cone(BONE, 0.2, 0.95, { p: [0.4, 0.52, 0.25], r: [-1.1, 0, 0.55] }),
    cone(BONE, 0.12, 0.5, { p: [-0.3, 0.34, 0.55], r: [-1.3, 0, -0.3] }),
    cone(BONE, 0.12, 0.5, { p: [0.3, 0.34, 0.55], r: [-1.3, 0, 0.3] }),
    ...[-1, 1].flatMap((s) => [
      ball('#0d0812', 0.14, { p: [s * 0.34, 0.2, -0.62] }),
      ball(EYE, 0.085, { p: [s * 0.34, 0.2, -0.72] }),
      cone('#e8e0c8', 0.055, 0.24, { p: [s * 0.24, -0.16, -0.98], r: [Math.PI, 0, 0] }),
      cone('#e8e0c8', 0.04, 0.16, { p: [s * 0.36, -0.12, -0.86], r: [Math.PI, 0, 0] }),
    ]),
    ball('#120c18', 0.06, { p: [-0.14, 0.02, -1.08] }),
    ball('#120c18', 0.06, { p: [0.14, 0.02, -1.08] }),
  ])))
  const jaw = mesh(merge([
    cap('#1d1528', 0.26, 0.86, { p: [0, -0.18, -0.55], r: [Math.PI / 2, 0, 0], s: [1.15, 1, 0.7] }),
    ...[-0.2, -0.06, 0.08, 0.2].map((x) => cone('#e8e0c8', 0.045, 0.18, { p: [x, -0.04, -1.0], r: [0.3, 0, 0] })),
  ]))
  jaw.position.set(0, -0.24, 0)
  head.add(jaw)
  parent.add(head)

  const wing = (side: 1 | -1) => {
    const g = new THREE.Group()
    g.position.set(side * 0.95, 0.45, -0.35)
    const boneIn = cap(BONE, 0.17, 3.3, { p: [side * 1.75, 0.12, 0], r: [0, 0, Math.PI / 2] })
    const claw = cone('#d9c9ff', 0.12, 0.55, { p: [side * 3.55, 0.34, -0.1], r: [0, 0, side * -1.1] })
    const inner = membrane(MEMB, side === 1
      ? [[[0, 0, -0.2], [0, 0, 1.7], [3.6, 0.22, 1.95]], [[0, 0, -0.2], [3.6, 0.22, 1.95], [3.6, 0.22, -0.35]]]
      : [[[0, 0, -0.2], [-3.6, 0.22, 1.95], [0, 0, 1.7]], [[0, 0, -0.2], [-3.6, 0.22, -0.35], [-3.6, 0.22, 1.95]]])
    g.add(mesh(merge([boneIn, claw])), mesh(inner, false))
    const tip = new THREE.Group()
    tip.position.set(side * 3.6, 0.22, 0)
    const boneOut = cap(BONE, 0.12, 3.6, { p: [side * 1.9, 0.04, 0.1], r: [0, 0, Math.PI / 2] })
    const tipClaw = cone('#d9c9ff', 0.1, 0.6, { p: [side * 4.1, 0.1, 0.45], r: [0, 0, side * -1.35] })
    const outer = membrane(MEMB2, side === 1
      ? [[[0, 0, -0.35], [0, 0, 1.95], [4.2, 0.05, 2.25]], [[0, 0, -0.35], [4.2, 0.05, 2.25], [4.1, 0.1, 0.3]]]
      : [[[0, 0, -0.35], [-4.2, 0.05, 2.25], [0, 0, 1.95]], [[0, 0, -0.35], [-4.1, 0.1, 0.3], [-4.2, 0.05, 2.25]]])
    tip.add(mesh(merge([boneOut, tipClaw])), mesh(outer, false))
    g.add(tip)
    return { g, tip }
  }
  const wl = wing(1), wr = wing(-1)
  root.add(wl.g, wr.g)

  const tail: THREE.Group[] = []
  parent = root
  for (let i = 0; i < 6; i++) {
    const g = new THREE.Group()
    g.position.set(0, i === 0 ? 0.1 : -0.02, i === 0 ? 2.0 : 1.1)
    const r = 0.54 - i * 0.07
    const parts: THREE.BufferGeometry[] = [
      cap(SCALE, r, 0.72, { r: [Math.PI / 2, 0, 0] }),
      cone(SPIKE, 0.14 - i * 0.015, 0.38 - i * 0.03, { p: [0, r + 0.08, 0.05] }),
    ]
    if (i === 5) parts.push(cone(MEMB, 0.5, 1.2, { p: [0, 0.05, 0.9], r: [Math.PI / 2, 0, 0], s: [1.4, 1, 0.28] }))
    g.add(mesh(merge(parts)))
    parent.add(g)
    tail.push(g)
    parent = g
  }

  const legs: THREE.Group[] = []
  for (const [x, z] of [[-0.78, -0.95], [0.78, -0.95], [-0.82, 1.05], [0.82, 1.05]] as const) {
    const g = new THREE.Group()
    g.position.set(x, -0.62, z)
    g.add(mesh(merge([
      cap(SCALE, 0.32, 0.7, { p: [0, -0.36, 0.05], r: [0.45, 0, 0] }),
      ball('#2c2038', 0.3, { p: [0, -0.8, -0.18], s: [1.15, 0.7, 1.4] }),
      ...[-0.22, 0, 0.22].map((dx) => cone('#e8e0c8', 0.07, 0.3, { p: [dx, -0.86, -0.5], r: [Math.PI / 2, 0, 0] })),
    ])))
    root.add(g)
    legs.push(g)
  }
  return { root, mat, body, neck, head, jaw, wingL: wl.g, wingR: wr.g, wingTipL: wl.tip, wingTipR: wr.tip, tail, legs }
}

export interface CrystalRig {
  root: THREE.Group
  spin: THREE.Group
  core: THREE.Mesh
  dispose(): void
}

export function makeCrystal(): CrystalRig {
  const root = new THREE.Group()
  const spin = new THREE.Group()
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
  const frameMat = new THREE.MeshBasicMaterial({ color: '#fff0ff' })
  const ring = new THREE.Mesh(merge([
    part(new THREE.TorusGeometry(0.8, 0.08, 8, 22), '#e9d8ff'),
    part(new THREE.TorusGeometry(0.8, 0.08, 8, 22), '#ff7bf0', { r: [Math.PI / 2, 0, 0] }),
    part(new THREE.TorusGeometry(0.62, 0.055, 6, 18), '#b98cff', { r: [0, 0, Math.PI / 2] }),
    ...Array.from({ length: 4 }, (_, i) => {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4
      return box('#d9c9ff', 0.16, 0.16, 0.16, { p: [Math.cos(a) * 0.66, 0, Math.sin(a) * 0.66], r: [0.6, a, 0.6] })
    }),
  ]), mat)
  spin.add(ring)
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.48), frameMat)
  core.scale.set(1, 1.35, 1)
  root.add(spin, core)
  return {
    root, spin, core,
    dispose: () => {
      mat.dispose()
      frameMat.dispose()
      core.geometry.dispose()
      ring.geometry.dispose()
    },
  }
}
