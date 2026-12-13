# Map character rendering

Scope clarification, September 26, 2026: follow the [current 2D product direction](product-direction.md). The live skinned-model route below is an earlier proposal for map equipment, not the required next implementation or the studio's asset pipeline. Existing renderer facts and memory tradeoffs remain useful evidence; expanding maps requires a current task need.

For replacement NPC and animal artwork, follow the [asset production brief](npc-asset-production.md) and [per-character shot list](npc-asset-shot-list.csv). They specify distinct source designs, action frames, tool contacts and mobile packaging. They are production instructions, not completed assets or implemented loader features.

## What the current demo uses

The stock `play.html` expedition starts on horseback with live characters. Riders walk at 4.8 and run at 11.52 cells per second on dry land. Jumps, vaults and swimming keep the rider mounted. Timber ladders dismount the hero; use Mount after crossing. Sprite mode has no mount. The horse adds one draw call and 1,652 triangles when visible.

Dismount on clear ground to leave Sorrel roaming and grazing nearby. Mount calls Sorrel to the hero rather than teleporting the horse. If a cliff or water cuts off the route, return to reachable ground and call again.

The stock village runs a six-minute day, with sleep from 21:00 to 06:00. Tap a resident or open Day → Village ledger to inspect needs, wallet, relationships and the last ten activities. Say hello separately to approach. Four children chase passes, throw and catch, and play hide-and-seek. Shared games build friendships. Harvest and timber deliveries credit the expedition on arrival. Switching renderers carries over the economy, field stages, tree ages and freight. These demo systems are not Studio authoring controls or a persistent campaign save.

Tap supplies to gather them, or tap a roof badge or choose **Places** to travel. Recruit scouts and riders before challenging stronger guards. Challenges compare power directly, without a tactical battle. Claim sites to collect income when ending a day. Secure both bases and all three producers. Changing renderer preserves progress; an ordinary reload starts over.

`mountMap` accepts runtime `worldItems` with projected drawing bounds, depth, picking and interaction callbacks. The expedition and mount are demo integrations, not Studio-editable or exported map data. Draft and prototype previews do not start an expedition.

The three expedition WebP sheets total about 134 KiB encoded and 689 KiB decoded as RGBA. Map illustrations and guard portraits cache nine 144 × 150 canvases (759 KiB); six 72 × 72 icons add 122 KiB plus about 20 KiB per displayed HUD canvas. These are raw pixel estimates, excluding browser and GPU overhead and the two local Roboto weights.

The stock `play.html` starts with sprites and progressively enables live 3D for the village cast. The hero and nine adults share an adventurer rig with headwear, packs and palette changes. Pip, Wren, Kit and Lark, three sheep and three chickens use articulated, instanced shapes. Both cows share contoured body, neck, limb and tail geometry. The hoe and wheelbarrow use shared 3D geometry with hand grips in the existing atlas (one and two extra draw calls respectively per refreshed worker). Sprites retain drawn tools. The ball, ripples and ambient sky birds remain 2D. Use `?characters=sprites` for comparison. Terrain renderer selection is independent. Drafts opt in per actor; the prototype cast skips live 3D.

Use **Places → Families** to visit each cottage or greet members of the four households. Return to the flood stone to read the accounts collected so far. Household routines include washing and hanging cloth, brewing and visiting the inn. The watch patrols separately. The store yard shows up to three loads each of grain and timber. The brewery shows up to three barrels. At dawn the village uses one of each available stock and clears the line.

Rowan parks the wagon, loads five logs, hitches up for the mill and walks behind the plow in the fields. The parked wagon is a render-only actor, not an independent pathfinding obstacle. The articulated team requires live characters; sprite fallback uses the cow and wagon artwork. The seven district images and goods atlas add about 303 KiB encoded and 4.3 MiB of decoded RGBA before GPU overhead. The district brushes are reusable; household schedules, memories and freight are demo behavior, not exported Studio controls.

Use Say hello or press E nearby to greet residents. Available villagers turn and wave, animals look up, and farmers resume interrupted field work. Paired routines, escapes and deliveries take priority. The tools follow runtime presentation actions, not separately editable Studio meshes.

The source is a rigged Quaternius glTF with 24 animation clips. The map loads idle, walk, run, jump and roll WebP atlases, each with 16 directions. Walk and run each contain 12 frames per direction; idle contains one, jump eight and roll sixteen. The hop uses its own crouch, tuck and landing poses shared with live playback; the roll includes its recovery. World movement and jump height belong to the runtime, not the images.

The five WebP files total 1,499,388 bytes on disk. Their combined dimensions contain 70,647,808 bytes of RGBA pixels, about 67.4 MiB, before renderer-specific copies or mipmaps. Identical characters can share these images. Separate costume atlases add separate decoded images.

This is a rendering choice for this demo, not the source animation format. The glTF skeleton and authored clips remain available in `public/assets/map/characters/adventurer.gltf`.

## Equipment and new actions

With the current complete-body sprite sheets, a new animation needs another baked clip and equipment that changes the silhouette needs new imagery. Baking complete outfits multiplies the storage required by the outfit count, directions and animation frames. The current map schema selects idle, walk and run, plus optional jump and roll clips; it does not yet expose arbitrary actions, equipment or a live glTF character.

Sprite layers can avoid baking every outfit combination: separately authored helmets, armor and weapons can follow the same direction and frame indices. Those layers still need matching animation, alignment and front/back ordering. They do not automatically follow a 3D skeleton. Palette changes are simpler but cannot change geometry.

For an equippable player character, the intended implementation is a live skinned model:

- Clothing and armor use the compatible character skeleton and weights. Hide covered body geometry to prevent clipping.
- Weapons and rigid accessories attach to named skeleton sockets.
- Walking, casting and dancing use animation clips and blending. A new motion requires an authored or retargeted clip, not new rendered frames for every costume.
- Spell particles, projectiles and ground effects are separate scene objects. They can themselves use sprite sheets or GPU particles.
- Use bounded mesh complexity, shared materials and textures, and distance-based animation updates. Live skinning has a cost and must be benchmarked with the intended character count.

Static scenery and fixed-background NPCs may remain sprites. Both character representations must use the same world coordinates, action state, movement, contacts and scene occlusion. A separate 3D overlay with independent depth would repeat the clipping problems that motivated the spatial engine work.

## Implementation boundary

Below 1× zoom, background walk and run poses sample at 30 Hz. The player, active blends, world positions and camera still update at display cadence. Use view.frameTiming() to inspect paint and pose work without recounting tiles.

The optional `mountMap` loader supplies a shared WebGL2 pose sheet to the normal actor compositor, preserving scenery masks and actor ordering. The 1296 × 352 stock sheet costs 1.74 MiB per RGBA8 surface, excluding depth, multisampling, model data and copies. The stock loader assumes the adventurer skeleton, materials and bind transforms. It samples locomotion, roll, gestures and work clips, and solves jumps, vaults, steps, ledge moves and swimming from controller progress. Children kick and wave; livestock graze, peck, drink and react. Missing WebGL2, load failures and character context loss leave sprites available.

Map Editor → Character motion opts adults and cows into their 3D rigs. Human blend duration (0–250 ms) controls locomotion changes and recovery; stride is tiles per walk cycle. Takeoff blending is capped at 55 ms, and contact poses bypass blending. Disabling the rig removes its profile; Undo restores it.

Open **Sculpt & pose keys**. In **Sculpt**, change six symmetric mesh regions by up to ±25% across all clips. Humans have jaw, brow, shoulders, waist, belly and hips; cows have rump, rib cage, underbelly, brisket, forehead and muzzle. Reset sculpt returns to the current design's original vertices. Rotate the preview and play a stride to check contacts. Town adults can switch between Field, Courier, Mantle, Shepherd, Garden and Mill cuts while retaining their palette and offsets. Children, sheep and chickens use separate fixed rigs.

In **Pose**, adjust head size and chest/body width (85–115%). Scrub Walk, Run or human Jump to 1–99% and move a pose slider to insert or edit a key. Head nod, head turn and arm swing (tail sway for cows) use additive degrees within ±30°. Each clip supports 24 ordered keys with smooth interpolation back to the original at both ends. Preview is a stationary one-second cycle, not world travel. Vault and ledge contacts stay procedural. Apply commits one undoable edit; Cancel discards the preview.

Save JSON retains `actor.appearance.design`, `actor.motion` (including `head`, `width`, `sculpt` and `poses`) and `actor.stride`. Play draft loads only opted-in actors (maximum 36); custom hosts must pass `characterLoader(map)` as `loadCharacters` and serve the adventurer asset for humans. The stock play page additionally enables the experimental village cast. The loader generates each adult cut as one skinned mesh and applies regional vertex displacements once before animation. No extra model downloads. This is not a freehand brush, skeleton import or self-contained model export. Sprite fallback uses the original artwork.

Run `node test/map-live-motion-browser.mjs` against the same server for a pasture vault contact sheet, fractional zoom seam checks, cast coverage, reduced motion and pose recovery.

Set `POSECRAFT_URL` to the local server origin and run `node test/map-live-characters-browser.mjs`. Repeat with `MAP_PERF_PHONE=1` for a 390×844 DPR 2 viewport and 4× CPU throttling, not a physical device. Compare frame intervals and paint time at the same zoom. The target is 60 FPS (16.7 ms/frame), p95 paint under 8 ms and incremental character work under 2 ms. JS timing does not measure GPU completion. Check the visible FPS counter on the actual phone and laptop too.
