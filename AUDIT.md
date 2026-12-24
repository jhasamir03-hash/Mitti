# Mitti project audit

## Scope

Reviewed the supplied source tree, including the React game shell, Three.js engine, world/chunk worker, procedural world generation, meshing, inventory, recipes, mobs, models, sound, HUD, and game styles.

No explicit `TODO`, `FIXME`, `HACK`, `coming soon`, or `not implemented` markers were found in the game source. The codebase already contains the core systems; this is not a blank or mostly unfinished game.

## Findings and changes made

| Area | Finding | Change |
|---|---|---|
| Save loading | Local storage data was trusted as a valid save. Malformed or old data could reach world/inventory initialization and cause a crash or invalid state. | Added shape and value validation for saved player state, inventory slots, and block edits. Invalid save data is ignored safely. |
| Save edits | The new validation must preserve the full chunk index range (16 × 16 × 112). | Validates edit index and block ID as pairs using the actual chunk capacity, rather than truncating valid high indices. |
| Settings | Invalid persisted values could override defaults, including setting a numeric option to `undefined` or outside the slider's range. | Added bounded validation for view distance/look speed and type checks for boolean options. |
| Desktop HUD | The mobile joystick, jump, and crouch buttons were visible on fine-pointer desktop layouts even though the desktop instructions use keyboard controls. | Hid touch-only movement controls when the primary pointer is fine. |
| Mob cleanup | Hostile projectiles could remain active after hostile mobs were cleared by sleep/respawn. | Clears active projectiles when hostiles are cleared. |
| Resource lifecycle | Audio context, mob projectile resources, and some game-owned render resources were not explicitly cleaned up when the game component unmounted. | Added audio and mob disposal, player/game-owned geometry/material cleanup, and worker event-handler teardown. |
| Worker errors | Worker message deserialization errors were not handled. | Added `messageerror` handling to route the game into its existing error state. |
| Regression coverage | The game had no tests for its inventory rules. | Added inventory tests for stacking, overflow, merging/swapping, counting, and ingredient consumption. |

## Existing systems found in the project

- Procedural terrain, biomes, caves, ores, trees, water, and chunk streaming.
- Block placement, mining, drops, loose-block settling, water flow, and leaf decay.
- Inventory, hotbar, crafting stations, tools, and durability.
- Day/night cycle, survival stats, food, breathing, sleeping, and respawning.
- Passive and hostile creatures, combat, drops, and projectiles.
- First-person/third-person camera modes, desktop keyboard/mouse, and mobile touch controls.
- Local world and settings persistence.
- Custom atlas textures, lighting, shadows, sound, particles, and adaptive performance settings.

## Features not found

These are not necessarily bugs or promised requirements, but they are not implemented in the supplied source:

- Multiplayer or shared worlds.
- Cloud save / cross-device save sync.
- A dedicated pause menu.
- User-configurable key bindings.
- A separate game settings screen outside the inventory panel.
- Automated end-to-end browser tests for the actual game loop and touch gameplay.

No evidence in the source establishes that these were planned pending tasks.

## Verification

- Parsed all 55 TypeScript/TSX files with the installed TypeScript transpiler: **0 syntax diagnostics**.
- Full typecheck, lint, test run, and production build could not be completed in this environment because project dependencies are not installed and the package registry was unreachable. The repository uses `pnpm-lock.yaml`; `npm ci` is not applicable because there is no `package-lock.json`.
- The new tests are included in `src/game/inventory.test.ts`, but they still need to be run in an environment with the project's dependencies installed.

## Recommended next verification

Install with the repository's package manager, then run:

```bash
pnpm install --frozen-lockfile
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

After those pass, verify in a real browser on desktop and Android: new world creation, continue saved world, chunk streaming while moving, mining/placing across chunk borders, inventory/crafting, sleep/respawn, reload persistence, and mobile touch gestures.
