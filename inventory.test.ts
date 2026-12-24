import { describe, expect, it } from 'vitest'
import { B, I } from './blocks'
import { Inventory, SLOTS } from './inventory'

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
})
