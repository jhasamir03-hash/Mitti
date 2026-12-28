import { ARMOR_KINDS, ARMOR_TIERS, armorId, B, I, LOGS, toolId } from './blocks'

export type Station = 'hand' | 'bench' | 'kiln'
export interface Need {
  /** any one of these satisfies the requirement */
  any: number[]
  n: number
  label?: string
}
export interface Recipe {
  out: number
  n: number
  need: Need[]
  at: Station
}
const need = (id: number, n: number): Need => ({ any: [id], n })
const r = (at: Station, out: number, n: number, ...list: Need[]): Recipe => ({ at, out, n, need: list })
/** Wooden, Stone, Iron, Diamond, Netherite heads in tier order. */
const HEADS: Need[] = [need(B.planks, 1), need(B.cobble, 1), need(I.iron, 1), need(I.gem, 1), need(I.netherite, 1)]
const HEAD_COUNT = [3, 3, 2, 3] // pick, axe, shovel, sword
/** How many units of the tier material each armor piece takes (helmet, chest, legs, boots). */
const ARMOR_COST = [
  [5, 8, 7, 4], // leather
  [5, 8, 7, 4], // iron
  [5, 8, 7, 4], // diamond
  [2, 4, 3, 2], // netherite
]
const ARMOR_MATS = [I.leather, I.iron, I.gem, I.netherite]

export const RECIPES: Recipe[] = [
  r('hand', B.planks, 4, { any: LOGS, n: 1, label: 'Any log' }),
  r('hand', I.stick, 4, need(B.planks, 2)),
  r('hand', B.bench, 1, need(B.planks, 6)),
  r('hand', B.torch, 4, need(I.stick, 1), need(I.coal, 1)),
  ...HEADS.flatMap((h, t) => HEAD_COUNT.map((c, k) => r('bench', toolId(t, k), 1, { ...h, n: c }, need(I.stick, k === 3 ? 1 : 2)))),
  ...ARMOR_TIERS.flatMap((_, t) => ARMOR_KINDS.map((_, k) => r('bench', armorId(t, k), 1, need(ARMOR_MATS[t], ARMOR_COST[t][k])))),
  r('bench', B.kiln, 1, need(B.cobble, 9)),
  r('bench', B.bed, 1, need(B.wool, 2), need(B.planks, 3)),
  r('bench', B.lamp, 1, need(I.copper, 1), need(B.glass, 1), need(B.torch, 1)),
  r('bench', B.sandstone, 4, need(B.sand, 4)),
  r('bench', B.wool, 1, need(I.feather, 3)),
  r('bench', B.torch, 6, need(I.stick, 2), need(I.ash, 1)),
  r('kiln', I.copper, 2, need(I.copper_raw, 2), need(I.coal, 1)),
  r('kiln', I.iron, 2, need(I.iron_raw, 2), need(I.coal, 1)),
  r('kiln', I.meat_cooked, 2, need(I.meat, 2), need(I.coal, 1)),
  r('kiln', B.glass, 4, need(B.sand, 4), need(I.coal, 1)),
  r('kiln', B.brick, 4, need(B.dirt, 4), need(I.coal, 1)),
  r('kiln', B.stone, 4, need(B.cobble, 4), need(I.coal, 1)),
  // Nether and End progression
  r('bench', I.firestarter, 1, need(I.iron, 1), need(I.coal, 2)),
  r('hand', I.blaze_powder, 2, need(I.blaze_rod, 1)),
  r('bench', I.eye_ender, 1, need(I.ender_pearl, 1), need(I.blaze_powder, 1)),
  r('kiln', I.gold, 2, need(I.gold_raw, 2), need(I.coal, 1)),
  r('bench', B.glowstone, 1, need(I.blaze_powder, 2), need(B.glass, 1), need(B.torch, 1)),
  r('bench', B.stone_brick, 4, need(B.stone, 4)),
  // Netherite: smelt Ancient Debris into scrap, forge scrap and gold into an ingot
  r('kiln', I.netherite_scrap, 1, need(B.ancient_debris, 1), need(I.coal, 1)),
  r('bench', I.netherite, 1, need(I.netherite_scrap, 4), need(I.gold, 4)),
]
/** what each station can make: the bench also covers everything your hands can do */
export const recipesAt = (s: Station) => RECIPES.filter((q) => q.at === s || (s === 'bench' && q.at === 'hand'))
