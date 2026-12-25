import { buildMesh, type ChunkMesh, type MeshData } from './mesher'
import { WorldGen, type GenChunk } from './worldgen'

export type ToWorker =
  | { t: 'init'; seed: number; dimension: 'overworld' | 'nether' | 'end'; edits: [string, number[]][] }
  | { t: 'load'; cx: number; cz: number }
  | { t: 'mesh'; cx: number; cz: number }
  | { t: 'set'; cx: number; cz: number; i: number; id: number }
  | { t: 'trim'; cx: number; cz: number; r: number }
export type FromWorker =
  | { t: 'ready'; spawn: [number, number, number] }
  | { t: 'chunk'; cx: number; cz: number; blocks: Uint8Array; biomes: Uint8Array; mesh: ChunkMesh }
  | { t: 'mesh'; cx: number; cz: number; mesh: ChunkMesh }

const ctx = self as unknown as {
  postMessage(m: FromWorker, tr?: Transferable[]): void
  onmessage: ((e: MessageEvent<ToWorker>) => void) | null
}

let gen: WorldGen
const chunks = new Map<string, GenChunk>()
const edits = new Map<string, Map<number, number>>()

function get(cx: number, cz: number) {
  const k = `${cx},${cz}`
  let c = chunks.get(k)
  if (!c) {
    c = gen.generate(cx, cz)
    const e = edits.get(k)
    if (e) for (const [i, id] of e) c.blocks[i] = id
    chunks.set(k, c)
  }
  return c
}

function mesh(cx: number, cz: number) {
  const near: GenChunk[] = []
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) near.push(get(cx + dx, cz + dz))
  return buildMesh(cx, cz, near)
}

function buffers(m: ChunkMesh): Transferable[] {
  const out: Transferable[] = []
  for (const d of [m.main, m.deep, m.water] as (MeshData | null)[])
    if (d) for (const a of Object.values(d) as { buffer: ArrayBuffer }[]) out.push(a.buffer)
  return out
}

ctx.onmessage = ({ data: m }) => {
  switch (m.t) {
    case 'init':
      gen = new WorldGen(m.seed, m.dimension)
      for (const [k, list] of m.edits) {
        const e = new Map<number, number>()
        for (let i = 0; i < list.length; i += 2) e.set(list[i], list[i + 1])
        edits.set(k, e)
      }
      ctx.postMessage({ t: 'ready', spawn: gen.findSpawn() })
      break
    case 'load': {
      const c = get(m.cx, m.cz)
      const ms = mesh(m.cx, m.cz)
      const blocks = c.blocks.slice(), biomes = c.biomes.slice()
      ctx.postMessage({ t: 'chunk', cx: m.cx, cz: m.cz, blocks, biomes, mesh: ms }, [blocks.buffer, biomes.buffer, ...buffers(ms)])
      break
    }
    case 'mesh': {
      const ms = mesh(m.cx, m.cz)
      ctx.postMessage({ t: 'mesh', cx: m.cx, cz: m.cz, mesh: ms }, buffers(ms))
      break
    }
    case 'set': {
      const k = `${m.cx},${m.cz}`
      let e = edits.get(k)
      if (!e) edits.set(k, (e = new Map()))
      e.set(m.i, m.id)
      const c = chunks.get(k)
      if (c) c.blocks[m.i] = m.id
      break
    }
    case 'trim':
      for (const k of chunks.keys()) {
        const [x, z] = k.split(',').map(Number)
        if (Math.max(Math.abs(x - m.cx), Math.abs(z - m.cz)) > m.r) chunks.delete(k)
      }
      break
  }
}

