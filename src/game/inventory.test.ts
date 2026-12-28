import { describe, expect, it } from 'vitest'
import { ARMOR_KINDS, B, I, ITEMS, armorId } from './blocks'
import { ARMOR_SLOTS, Inventory, SLOTS } from './inventory'

describe('Inventory', () => {
  it('stacks items before using an empty slot', () => {
    const inventory = new Inventory()
    inventory.add(B.dirt, 60)
    inventory.add(B.dirt, 8)

    expect(inventory.slots[0]).toEqual({ id: B.dirt, n: 64 })
    expect(inventory.slots[1]).toEqual({ id: B.dirt, n: 4 })
  })

  it('reports overflow when every slot is full', () => {
    const inventory = new Inventory()
    for (let i = 0; i < SLOTS; i++) inventory.slots[i] = { id: I.apple, n: 64 }

    expect(inventory.add(B.dirt, 3)).toBe(3)
  })

  it('merges compatible stacks and swaps different items', () => {
    const inventory = new Inventory()
    inventory.slots[0] = { id: B.dirt, n: 10 }
    inventory.slots[1] = { id: B.dirt, n: 20 }
    inventory.move(0, 1)
    expect(inventory.slots[0]).toBeNull()
    expect(inventory.slots[1]).toEqual({ id: B.dirt, n: 30 })

    inventory.slots[0] = { id: B.stone, n: 5 }
    inventory.move(0, 1)
    expect(inventory.slots[0]).toEqual({ id: B.dirt, n: 30 })
    expect(inventory.slots[1]).toEqual({ id: B.stone, n: 5 })
  })

  it('counts and consumes recipe ingredients across slots', () => {
    const inventory = new Inventory()
    inventory.add(B.planks, 3)
    inventory.add(I.stick, 2)

    const recipe = {
      at: 'hand' as const,
      out: B.bench,
      n: 1,
      need: [{ any: [B.planks], n: 2 }, { any: [I.stick], n: 1 }],
    }
    expect(inventory.can(recipe)).toBe(true)
    for (const ingredient of recipe.need) inventory.take(ingredient)
    expect(inventory.count({ any: [B.planks], n: 1 })).toBe(1)
    expect(inventory.count({ any: [I.stick], n: 1 })).toBe(1)
  })

  it('starts with every backpack and armor slot empty', () => {
    const inventory = new Inventory()
    expect(inventory.slots).toHaveLength(SLOTS)
    expect(inventory.slots.every((slot) => slot === null)).toBe(true)
    expect(inventory.armor).toHaveLength(ARMOR_SLOTS)
    expect(inventory.armor.every((slot) => slot === null)).toBe(true)
    expect(inventory.defense()).toBe(0)
  })

  it('equips armor into the right slot and sums protection', () => {
    const inventory = new Inventory()
    const helmet = armorId(1, 0) // iron helmet
    const chest = armorId(2, 1) // diamond chestplate
    inventory.add(helmet, 1, ITEMS.get(helmet)!.uses)
    inventory.add(chest, 1, ITEMS.get(chest)!.uses)

    expect(inventory.equip(0)).toBe(true)
    expect(inventory.equip(1)).toBe(true)
    expect(inventory.slots[0]).toBeNull()
    expect(inventory.slots[1]).toBeNull()
    expect(inventory.armor[ARMOR_KINDS.indexOf('helmet')]).toMatchObject({ id: helmet })
    expect(inventory.armor[ARMOR_KINDS.indexOf('chest')]).toMatchObject({ id: chest })
    expect(inventory.defense()).toBe(ITEMS.get(helmet)!.defense! + ITEMS.get(chest)!.defense!)
  })

  it('swaps an equipped piece when another of the same kind is worn', () => {
    const inventory = new Inventory()
    const leather = armorId(0, 3)
    const diamond = armorId(2, 3)
    inventory.slots[0] = { id: leather, n: 1, dur: 40 }
    inventory.slots[1] = { id: diamond, n: 1, dur: 300 }
    expect(inventory.equip(0)).toBe(true)
    expect(inventory.armor[3]).toMatchObject({ id: leather, dur: 40 })
    expect(inventory.equip(1)).toBe(true)
    expect(inventory.armor[3]).toMatchObject({ id: diamond, dur: 300 })
    expect(inventory.slots[1]).toMatchObject({ id: leather, dur: 40 })
  })

  it('only equips armor and takes pieces off into a free bag slot', () => {
    const inventory = new Inventory()
    inventory.slots[0] = { id: B.dirt, n: 4 }
    expect(inventory.equip(0)).toBe(false)

    const boots = armorId(0, 3)
    inventory.slots[1] = { id: boots, n: 1, dur: 60 }
    expect(inventory.equip(1)).toBe(true)
    expect(inventory.unequip(3)).toBe(true)
    expect(inventory.armor[3]).toBeNull()
    expect(inventory.slots.some((s) => s?.id === boots && s.dur === 60)).toBe(true)

    for (let i = 0; i < SLOTS; i++) inventory.slots[i] = { id: I.apple, n: 64 }
    inventory.armor[0] = { id: armorId(1, 0), n: 1, dur: 100 }
    expect(inventory.unequip(0)).toBe(false)
  })
})
