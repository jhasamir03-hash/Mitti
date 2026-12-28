import { describe, expect, it } from 'vitest'
import { ARMOR_KINDS, ARMOR_TIERS, B, BLOCKS, I, ITEMS, TIERS, armorId, toolId } from './blocks'
import { compassWord } from './portals'
import { RECIPES } from './recipes'

describe('Item and block registry', () => {
  it('keeps block ids, item ids, tool ids and armor ids from colliding', () => {
    const blockIds = BLOCKS.map((b) => b.id)
    expect(Math.max(...blockIds)).toBeLessThan(100)
    const toolIds = Array.from({ length: 5 }, (_, t) => Array.from({ length: 4 }, (_, k) => toolId(t, k))).flat()
    const armorIds = ARMOR_TIERS.flatMap((_, t) => ARMOR_KINDS.map((_, k) => armorId(t, k)))
    const all = [...ITEMS.keys()]
    expect(new Set(all).size).toBe(all.length)
    for (const id of [...toolIds, ...armorIds]) expect(ITEMS.has(id)).toBe(true)
    expect(new Set([...toolIds, ...armorIds, ...blockIds, I.stick]).size).toBe(toolIds.length + armorIds.length + blockIds.length + 1)
  })

  it('names every item and block in plain English text', () => {
    for (const item of ITEMS.values()) expect(item.name).toMatch(/^[\x20-\x7E]+$/)
    for (const block of BLOCKS) expect(block.name).toMatch(/^[\x20-\x7E]+$/)
    expect(TIERS).toEqual(['Wood', 'Stone', 'Iron', 'Diamond', 'Netherite'])
    expect(ARMOR_TIERS.map((row) => row.name)).toEqual(['Leather', 'Iron', 'Diamond', 'Netherite'])
  })
})

describe('Crafting progression', () => {
  const recipeFor = (out: number) => RECIPES.find((r) => r.out === out)

  it('offers all five tool tiers for every tool kind', () => {
    for (let t = 0; t < 5; t++)
      for (let k = 0; k < 4; k++) {
        const recipe = recipeFor(toolId(t, k))
        expect(recipe, `${TIERS[t]} tool ${k}`).toBeDefined()
        expect(recipe!.at).toBe('bench')
      }
  })

  it('gates each tool tier behind its own material', () => {
    const head = [B.planks, B.cobble, I.iron, I.gem, I.netherite]
    for (let t = 0; t < 5; t++) {
      const recipe = recipeFor(toolId(t, 0))!
      expect(recipe.need.map((q) => q.any[0])).toEqual(expect.arrayContaining([head[t], I.stick]))
    }
  })

  it('offers leather, iron, diamond and netherite armor sets', () => {
    for (let t = 0; t < ARMOR_TIERS.length; t++)
      for (let k = 0; k < ARMOR_KINDS.length; k++) expect(recipeFor(armorId(t, k))).toBeDefined()
  })

  it('forges Netherite from Ancient Debris through scrap and gold', () => {
    const scrap = recipeFor(I.netherite_scrap)!
    expect(scrap.at).toBe('kiln')
    expect(scrap.need.map((q) => q.any[0])).toContain(B.ancient_debris)
    const ingot = recipeFor(I.netherite)!
    expect(ingot.need.map((q) => q.any[0])).toEqual(expect.arrayContaining([I.netherite_scrap, I.gold]))
    expect(BLOCKS[B.ancient_debris].drop).toBe(I.netherite_scrap)
    expect(BLOCKS[B.ancient_debris].tier).toBe(3)
  })

  it('keeps every recipe ingredient and output valid', () => {
    for (const recipe of RECIPES) {
      expect(ITEMS.has(recipe.out), `output ${recipe.out}`).toBe(true)
      expect(recipe.n).toBeGreaterThan(0)
      for (const need of recipe.need) {
        expect(need.n).toBeGreaterThan(0)
        for (const id of need.any) expect(ITEMS.has(id), `ingredient ${id}`).toBe(true)
      }
    }
  })
})

describe('English hints', () => {
  it('points the Eye of Ender in English compass directions', () => {
    expect(compassWord(0, -100)).toBe('north')
    expect(compassWord(0, 100)).toBe('south')
    expect(compassWord(100, 0)).toBe('east')
    expect(compassWord(-100, 0)).toBe('west')
    expect(compassWord(100, -100)).toBe('north-east')
    expect(compassWord(0, 0)).toBe('almost straight down')
  })
})
