// Block + item registry. Shared by the main thread and the world worker, so keep it free of DOM / three.js.

export const CS = 16 // chunk size (x, z)
export const WH = 112 // world height
export const SEA = 40 // sea level

export const TILES = [
  'grass_top', 'grass_side', 'dirt', 'stone', 'cobble', 'sand', 'sandstone', 'gravel',
  'bedrock', 'snow', 'snow_side', 'ice', 'log_oak', 'log_end', 'leaf_broad', 'log_birch',
  'leaf_birch', 'log_pine', 'leaf_pine', 'log_jungle', 'leaf_jungle', 'log_acacia', 'leaf_acacia', 'log_dark',
  'log_pink', 'leaf_pink', 'planks', 'bench_top', 'bench_side', 'kiln_side', 'kiln_top', 'ore_coal',
  'ore_copper', 'ore_iron', 'ore_gem', 'red_sand', 'clay_red', 'clay_orange', 'clay_cream', 'podzol',
  'spore', 'stem', 'cap_red', 'cap_brown', 'cactus', 'cactus_top', 'torch', 'tallgrass',
  'flower_y', 'flower_r', 'flower_p', 'fern', 'deadbush', 'shroom_r', 'shroom_b', 'glass',
  'wool', 'brick', 'lamp', 'bed_top', 'bed_side', 'water', 'crack0', 'crack1',
  'crack2', 'crack3',
  'obsidian', 'netherrack', 'soul_sand', 'glowstone', 'nether_brick', 'nether_portal', 'end_stone',
  'end_frame', 'end_frame_eye', 'end_portal', 'lava', 'ore_gold', 'dragon_egg', 'stone_brick', 'mossy_brick',
  'ancient_debris',
] as const
export type Tile = (typeof TILES)[number]
export const ATLAS_COLS = 16
export const ATLAS_ROWS = 8
const T = (n: Tile) => TILES.indexOf(n)

export type Shape = 'cube' | 'cross' | 'water' | 'lava' | 'torch' | 'cactus' | 'bed'
export type ToolKind = 'pick' | 'axe' | 'shovel' | 'sword'
export type ArmorKind = 'helmet' | 'chest' | 'legs' | 'boots'

export interface Block {
  id: number
  name: string
  /** top, bottom, side */
  tiles: [number, number, number]
  shape: Shape
  /** blocks light and hides neighbour faces */
  opaque: boolean
  solid: boolean
  hard: number
  tool?: ToolKind
  /** minimum tool tier for a drop; undefined = hand is fine */
  tier?: number
  drop?: number
  light: number
  tint: 0 | 1 | 2
}

export const BLOCKS: Block[] = []
export const B: Record<string, number> = {}

type Opt = Partial<Omit<Block, 'id' | 'name' | 'tiles'>>
function def(key: string, name: string, tiles: Tile[], o: Opt = {}) {
  const id = BLOCKS.length
  B[key] = id
  const [a, b = a, c = b] = tiles.map(T)
  // one tile = all faces, two = top+bottom / side, three = top / bottom / side
  const t: [number, number, number] =
    tiles.length === 2 ? [a, a, b] : tiles.length === 3 ? [a, b, c] : [a, a, a]
  BLOCKS.push({ id, name, tiles: t, shape: 'cube', opaque: true, solid: true, hard: 1, light: 0, tint: 0, ...o })
}

const DIG: Opt = { hard: 0.6, tool: 'shovel' }
const LOG: Opt = { hard: 2, tool: 'axe' }
const LEAF: Opt = { hard: 0.25, opaque: false }
const PLANT: Opt = { hard: 0.05, opaque: false, solid: false, shape: 'cross' }
const ROCK: Opt = { hard: 2, tool: 'pick', tier: 0 }

def('air', 'Air', ['stone'], { opaque: false, solid: false, hard: 0 })
def('grass', 'Grass', ['grass_top', 'dirt', 'grass_side'], { ...DIG, tint: 1 })
def('dirt', 'Dirt', ['dirt'], DIG)
def('stone', 'Stone', ['stone'], ROCK)
def('cobble', 'Cobblestone', ['cobble'], ROCK)
def('sand', 'Sand', ['sand'], DIG)
def('sandstone', 'Sandstone', ['sandstone'], { ...ROCK, hard: 1.4 })
def('gravel', 'Gravel', ['gravel'], DIG)
def('water', 'Water', ['water'], { shape: 'water', opaque: false, solid: false, hard: 1e9 })
def('bedrock', 'Bedrock', ['bedrock'], { hard: 1e9 })
def('snowgrass', 'Snowy Grass', ['snow', 'dirt', 'snow_side'], DIG)
def('snow', 'Snow', ['snow'], { ...DIG, hard: 0.4 })
def('ice', 'Ice', ['ice'], { ...ROCK, hard: 0.8, tier: undefined })
def('log_oak', 'Oak Log', ['log_end', 'log_oak'], LOG)
def('leaf_oak', 'Oak Leaves', ['leaf_broad'], { ...LEAF, tint: 2 })
def('log_birch', 'Birch Log', ['log_end', 'log_birch'], LOG)
def('leaf_birch', 'Birch Leaves', ['leaf_birch'], LEAF)
def('log_pine', 'Pine Log', ['log_end', 'log_pine'], LOG)
def('leaf_pine', 'Pine Leaves', ['leaf_pine'], LEAF)
def('log_jungle', 'Jungle Log', ['log_end', 'log_jungle'], LOG)
def('leaf_jungle', 'Jungle Leaves', ['leaf_jungle'], { ...LEAF, tint: 2 })
def('log_acacia', 'Acacia Log', ['log_end', 'log_acacia'], LOG)
def('leaf_acacia', 'Acacia Leaves', ['leaf_acacia'], { ...LEAF, tint: 2 })
def('log_dark', 'Dark Oak Log', ['log_end', 'log_dark'], LOG)
def('log_pink', 'Blossom Log', ['log_end', 'log_pink'], LOG)
def('leaf_pink', 'Blossom Leaves', ['leaf_pink'], LEAF)
def('planks', 'Planks', ['planks'], { hard: 1.6, tool: 'axe' })
def('bench', 'Crafting Table', ['bench_top', 'planks', 'bench_side'], { hard: 1.6, tool: 'axe' })
def('kiln', 'Kiln', ['kiln_top', 'kiln_top', 'kiln_side'], { ...ROCK, light: 7 })
def('ore_coal', 'Coal Ore', ['ore_coal'], { ...ROCK, hard: 2.6 })
def('ore_copper', 'Copper Ore', ['ore_copper'], { ...ROCK, hard: 2.8, tier: 1 })
def('ore_iron', 'Iron Ore', ['ore_iron'], { ...ROCK, hard: 3, tier: 1 })
def('ore_gem', 'Diamond Ore', ['ore_gem'], { ...ROCK, hard: 3.4, tier: 2, light: 4 })
def('red_sand', 'Red Sand', ['red_sand'], DIG)
def('clay_red', 'Red Terracotta', ['clay_red'], { ...ROCK, hard: 1.4 })
def('clay_orange', 'Orange Terracotta', ['clay_orange'], { ...ROCK, hard: 1.4 })
def('clay_cream', 'Cream Terracotta', ['clay_cream'], { ...ROCK, hard: 1.4 })
def('podzol', 'Podzol', ['podzol', 'dirt', 'dirt'], DIG)
def('spore', 'Mushroom Soil', ['spore', 'dirt', 'dirt'], DIG)
def('stem', 'Mushroom Stem', ['stem'], { hard: 0.5, tool: 'axe' })
def('cap_red', 'Red Mushroom Cap', ['cap_red'], { hard: 0.4, tool: 'axe' })
def('cap_brown', 'Brown Mushroom Cap', ['cap_brown'], { hard: 0.4, tool: 'axe' })
def('cactus', 'Cactus', ['cactus_top', 'cactus'], { hard: 0.5, shape: 'cactus', opaque: false })
def('torch', 'Torch', ['torch'], { hard: 0.05, shape: 'torch', opaque: false, solid: false, light: 14 })
def('tallgrass', 'Tall Grass', ['tallgrass'], { ...PLANT, tint: 1, drop: 0 })
def('flower_y', 'Marigold', ['flower_y'], PLANT)
def('flower_r', 'Red Flower', ['flower_r'], PLANT)
def('flower_p', 'Blue Flower', ['flower_p'], PLANT)
def('fern', 'Fern', ['fern'], { ...PLANT, tint: 1, drop: 0 })
def('deadbush', 'Dead Bush', ['deadbush'], PLANT)
def('shroom_r', 'Red Mushroom', ['shroom_r'], PLANT)
def('shroom_b', 'Brown Mushroom', ['shroom_b'], { ...PLANT, light: 3 })
def('glass', 'Glass', ['glass'], { hard: 0.4, opaque: false })
def('wool', 'Wool', ['wool'], { hard: 0.8 })
def('brick', 'Brick', ['brick'], ROCK)
def('lamp', 'Lamp', ['lamp'], { hard: 0.5, light: 15 })
def('bed', 'Bed', ['bed_top', 'planks', 'bed_side'], { hard: 0.6, tool: 'axe', shape: 'bed', opaque: false })

// ---------- Nether and End ----------
def('obsidian', 'Obsidian', ['obsidian'], { hard: 12, tool: 'pick', tier: 3 })
def('netherrack', 'Netherrack', ['netherrack'], { ...ROCK, hard: 0.9 })
def('soul_sand', 'Soul Sand', ['soul_sand'], { ...DIG, hard: 0.6 })
def('glowstone', 'Glowstone', ['glowstone'], { hard: 0.5, light: 15 })
def('nether_brick', 'Nether Brick', ['nether_brick'], { ...ROCK, hard: 2.2 })
def('nether_portal', 'Nether Portal', ['nether_portal'], { hard: 1e9, opaque: false, solid: false, light: 12 })
def('end_stone', 'End Stone', ['end_stone'], { ...ROCK, hard: 2.4 })
def('end_frame', 'End Portal Frame', ['end_frame'], { hard: 1e9 })
def('end_frame_eye', 'End Portal Frame (Eye)', ['end_frame_eye', 'end_frame', 'end_frame'], { hard: 1e9, light: 5 })
def('end_portal', 'End Portal', ['end_portal'], { hard: 1e9, opaque: false, solid: false, light: 14 })
def('lava', 'Lava', ['lava'], { shape: 'lava', opaque: false, solid: false, hard: 1e9, light: 15 })
def('ore_gold', 'Gold Ore', ['ore_gold'], { ...ROCK, hard: 3, tier: 1 })
def('dragon_egg', 'Dragon Egg', ['dragon_egg'], { hard: 3, tool: 'pick', tier: 3, light: 4 })
def('stone_brick', 'Stone Bricks', ['stone_brick'], ROCK)
def('mossy_brick', 'Mossy Stone Bricks', ['mossy_brick'], ROCK)
def('ancient_debris', 'Ancient Debris', ['ancient_debris'], { hard: 6, tool: 'pick', tier: 3 })

/** blocks that are generated or made by the world, never carried in the bag */
export const UNOBTAINABLE = new Set<number>([B.water, B.lava, B.nether_portal, B.end_portal, B.end_frame, B.end_frame_eye])

// ---------- items ----------
export const I = {
  stick: 100, coal: 101, copper_raw: 102, iron_raw: 103, copper: 104, iron: 105, gem: 106,
  apple: 107, meat: 108, meat_cooked: 109, leather: 110, feather: 111, ash: 112, thorn: 113,
  blaze_rod: 114, blaze_powder: 115, ender_pearl: 116, eye_ender: 117, gold_raw: 118, gold: 119, firestarter: 120,
  netherite_scrap: 121, netherite: 122,
} as const

BLOCKS[B.stone].drop = B.cobble
BLOCKS[B.grass].drop = B.dirt
BLOCKS[B.snowgrass].drop = B.dirt
BLOCKS[B.podzol].drop = B.dirt
BLOCKS[B.spore].drop = B.dirt
BLOCKS[B.ore_coal].drop = I.coal
BLOCKS[B.ore_copper].drop = I.copper_raw
BLOCKS[B.ore_iron].drop = I.iron_raw
BLOCKS[B.ore_gem].drop = I.gem
BLOCKS[B.ore_gold].drop = I.gold_raw
BLOCKS[B.ancient_debris].drop = I.netherite_scrap
BLOCKS[B.deadbush].drop = I.stick
for (const b of BLOCKS) if (b.name.endsWith('Leaves')) b.drop = 0

export const LOGS = [B.log_oak, B.log_birch, B.log_pine, B.log_jungle, B.log_acacia, B.log_dark, B.log_pink]
export const LEAVES = [B.leaf_oak, B.leaf_birch, B.leaf_pine, B.leaf_jungle, B.leaf_acacia, B.leaf_pink]

export const TIERS = ['Wood', 'Stone', 'Iron', 'Diamond', 'Netherite']
export const TIER_USES = [60, 130, 220, 380, 1200]
export const TIER_SPEED = [2.2, 3.6, 4.8, 6.2, 9]
export const KINDS: ToolKind[] = ['pick', 'axe', 'shovel', 'sword']
const KIND_NAMES = ['Pickaxe', 'Axe', 'Shovel', 'Sword']

export const ARMOR_KINDS: ArmorKind[] = ['helmet', 'chest', 'legs', 'boots']
export const ARMOR_NAMES: Record<ArmorKind, string> = {
  helmet: 'Helmet',
  chest: 'Chestplate',
  legs: 'Leggings',
  boots: 'Boots',
}
/** Armor rows: protection per piece (helmet, chest, legs, boots) and durability. */
export const ARMOR_TIERS = [
  { name: 'Leather', defense: [1, 3, 2, 1], uses: 80 },
  { name: 'Iron', defense: [2, 6, 5, 2], uses: 165 },
  { name: 'Diamond', defense: [3, 8, 6, 3], uses: 363 },
  { name: 'Netherite', defense: [4, 9, 7, 4], uses: 600 },
] as const

export interface Item {
  id: number
  name: string
  stack: number
  block?: number
  food?: number
  tool?: ToolKind
  tier?: number
  /** armor slot this piece occupies */
  armor?: ArmorKind
  /** row in ARMOR_TIERS this piece is made from */
  armorTier?: number
  /** protection points while worn */
  defense?: number
  /** durability for gear that wears out */
  uses?: number
  damage: number
}
export const ITEMS = new Map<number, Item>()
for (const b of BLOCKS) if (b.id && !UNOBTAINABLE.has(b.id)) ITEMS.set(b.id, { id: b.id, name: b.name, stack: 64, block: b.id, damage: 1 })
const it = (id: number, name: string, food?: number) => ITEMS.set(id, { id, name, stack: 64, food, damage: 1 })
it(I.stick, 'Stick')
it(I.coal, 'Coal')
it(I.copper_raw, 'Raw Copper')
it(I.iron_raw, 'Raw Iron')
it(I.copper, 'Copper Ingot')
it(I.iron, 'Iron Ingot')
it(I.gem, 'Diamond')
it(I.apple, 'Apple', 4)
it(I.meat, 'Raw Meat', 2)
it(I.meat_cooked, 'Cooked Meat', 8)
it(I.leather, 'Leather')
it(I.feather, 'Feather')
it(I.ash, 'Ash')
it(I.thorn, 'Thorn')
it(I.blaze_rod, 'Blaze Rod')
it(I.blaze_powder, 'Blaze Powder')
it(I.ender_pearl, 'Ender Pearl')
it(I.eye_ender, 'Eye of Ender')
it(I.gold_raw, 'Raw Gold')
it(I.gold, 'Gold Ingot')
it(I.firestarter, 'Fire Starter')
it(I.netherite_scrap, 'Netherite Scrap')
it(I.netherite, 'Netherite Ingot')
export const toolId = (tier: number, kind: number) => 200 + tier * 10 + kind
for (let t = 0; t < 5; t++)
  for (let k = 0; k < 4; k++)
    ITEMS.set(toolId(t, k), {
      id: toolId(t, k), name: `${TIERS[t]} ${KIND_NAMES[k]}`, stack: 1, tool: KINDS[k], tier: t, uses: TIER_USES[t],
      damage: k === 3 ? 5 + t * 1.5 : k === 1 ? 4 + t : 3 + t * 0.5,
    })
export const armorId = (tier: number, kind: number) => 300 + tier * 10 + kind
for (let t = 0; t < ARMOR_TIERS.length; t++) {
  const row = ARMOR_TIERS[t]
  for (let k = 0; k < ARMOR_KINDS.length; k++)
    ITEMS.set(armorId(t, k), {
      id: armorId(t, k), name: `${row.name} ${ARMOR_NAMES[ARMOR_KINDS[k]]}`, stack: 1, damage: 1,
      armor: ARMOR_KINDS[k], armorTier: t, defense: row.defense[k], uses: row.uses,
    })
}

// ---------- biomes ----------
export interface Biome {
  name: string
  grass: [number, number, number]
  cold?: boolean
  animals: string[]
}
export const BIOMES: Biome[] = [
  { name: 'Ocean', grass: [120, 180, 90], animals: [] },
  { name: 'Frozen Ocean', grass: [150, 180, 150], cold: true, animals: ['bear'] },
  { name: 'Shore', grass: [150, 185, 90], animals: ['hen'] },
  { name: 'Green Meadow', grass: [138, 190, 78], animals: ['sheep', 'pig', 'cow', 'hen', 'rabbit'] },
  { name: 'Flower Meadow', grass: [150, 200, 84], animals: ['sheep', 'rabbit', 'cow', 'hen'] },
  { name: 'Oak Forest', grass: [110, 172, 70], animals: ['pig', 'sheep', 'cow', 'rabbit'] },
  { name: 'Birch Forest', grass: [130, 180, 92], animals: ['sheep', 'hen', 'rabbit'] },
  { name: 'Dark Forest', grass: [84, 138, 58], animals: ['pig', 'cow'] },
  { name: 'Jungle', grass: [88, 190, 52], animals: ['elephant', 'pig', 'hen'] },
  { name: 'Desert', grass: [190, 180, 95], animals: ['camel'] },
  { name: 'Savanna', grass: [188, 178, 80], animals: ['elephant', 'camel', 'cow'] },
  { name: 'Red Badlands', grass: [170, 150, 80], animals: ['camel'] },
  { name: 'Pine Forest', grass: [112, 160, 104], animals: ['sheep', 'rabbit', 'pig'] },
  { name: 'Snowy Plains', grass: [150, 185, 150], cold: true, animals: ['bear', 'rabbit', 'sheep'] },
  { name: 'Snowy Pine Forest', grass: [130, 170, 140], cold: true, animals: ['bear', 'rabbit'] },
  { name: 'Ice Spikes', grass: [150, 185, 160], cold: true, animals: ['bear'] },
  { name: 'Mountains', grass: [124, 168, 100], animals: ['sheep'] },
  { name: 'Snowy Peaks', grass: [150, 185, 160], cold: true, animals: ['bear'] },
  { name: 'Swamp', grass: [104, 126, 62], animals: ['pig', 'cow'] },
  { name: 'Blossom Grove', grass: [160, 200, 104], animals: ['sheep', 'rabbit', 'hen'] },
  { name: 'Mushroom Isle', grass: [130, 150, 110], animals: ['cow', 'pig'] },
  { name: 'Nether Wastes', grass: [112, 52, 38], animals: [] },
  { name: 'The End', grass: [126, 112, 176], animals: [] },
]
