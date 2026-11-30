# Demo refresh execution plan (2026-11-30)

Synthesized from independent plans by Astra (gpt-6.2-astra) and Neon (gemini-4-neon) and the orchestrator's audit. Branch: `refresh/demo-pages`. Read `AGENTS.md` first; its values override anything here.

## Scope (all user-approved)

- **A. Wwwzard recast (A + B split).** New Wwwzard in `expression-ensemble` and the episodes `www-after-hours` and `neon-rehearsal`; old Wwwzard removed from `shake-and-settle` and `zero-gravity` (cast Ona/Dummy/Rusty). Old `wwwzard` pack stays only for `wwwzard-legacy.html` and old-document compatibility (`examples/library.js` upgrades).
- **B. Campfire and corner-shop choreography in authored behavior graphs**, built on shared primitives (below) that both controllers implement.
- **C. Opt-in runtime package entries** so sites pay only for what a scene uses.

## Waves and ownership

Each worker gets its own worktree, runs `npm ci` in it (never link another checkout's `node_modules`), uses only its assigned dev-server port, commits on its own branch, and does not push. The orchestrator merges, runs gates, and commissions an independent reviewer (different model from the implementer) before each merge. **Only the orchestrator edits `studio/demos.js` after wave 1**; workers describe needed gallery changes in their report unless their task grants it.

| Wave | Stream | Owner files | Port |
|---|---|---|---|
| 1 | **A Recast** | `examples/showcase.js` (cast/episodes), new `examples/wwzard-cast.js`, `examples/library.js`, Wwwzard emotion/clip modules, `pack.expressions` spatial-channel support in `src/schema.js` (that block only), the lineup action map in `studio/demos.js` | 5401 |
| 1 | **P0 Behavioral baseline** | `test/ensemble*.test.js`, `test/campfire*-browser.mjs`, `test/game-demo-browser.mjs`, new trace fixtures under `test/fixtures/choreography/` | 5402 |
| 1 | **C1 Package entries** | `packages/runtime/src/{objects,prop-games,fluid}.{js,d.ts}`, `packages/runtime/package.json`, `tools/build-runtime-package.mjs`, `packages/runtime/test/consumer.mjs`, `createRuntimeEmbed` in `src/scene-export.js`, `test/runtime-embed.test.js` | 5403 |
| 1→2 | **K Graph kernel** (single owner, serial) | `src/behaviors.js`, `src/actor-behaviors.js`, `src/actor-signals.js`, `src/contacts.js`, `src/scene-objects.js`, `src/pointer-interactions.js`, `src/pointer-browser.js`, new `src/gaze.js`, `src/locomotion.js`, `src/illustration-core.js`, `src/scene.js`, `src/illustration-checkpoint.js`, `src/game-state.js`, `src/schema.js` (except the expressions block), `docs/actor-behaviors.md`, new `packages/runtime/src/locomotion.*` | 5404 |
| 3 | **S Studio UI** | `studio/behavior-tools.js`, `studio/actor-behavior-tools.js`, contact/interaction inspectors | 5405 |
| 3 | **Shop** | `examples/game-scene.js`, `examples/game-demo.js`, shop tests | 5406 |
| 3 | **Fire** | `examples/campfire.js`, `src/ensemble.js` (shrink to legacy/migration), campfire clip modules | 5407 |
| 4 | **Final** | package finalization (ensemble entry decision, sprite-puppet entry with cropped/shared atlas), `docs/demos.md`, budgets, full verification | orchestrator |

Campfire lands in three merges: fire/cooking → conversation/doze/meteor → sharing.

## Shared contract for new behavior primitives

Both `SceneController` (`src/scene.js`) and `IllustrationController` (`src/illustration-core.js`) implement every item through shared modules. Keep existing graph limits (32 states, 128 edges, 16 actions, 64 queued events, 8 transitions per tick), existing numeric/boolean variables and `$actor`. New capabilities are declared in `requiredFeatures` and validated before playback. Decisions use simulation ticks and the graph's seeded RNG only (no `Math.random`, wall clock or Promises in `tick`). Every new mutable field goes into checkpoints (`captureIllustrationState`), actor-behavior `stateKeys`, and semantic saves (`graphState`). Derived events (completions, satisfied contacts) are re-derived on replay, not logged; host acknowledgements are logged inputs. `frame()` must never advance choreography.

1. **Roles.** `behaviorGraph.roles: { [name]: { candidates?: actorId[], initial?: actorId|null } }` (≤16). Reference with the string `"$role.<name>"` anywhere an actor is accepted (action `actor`, object command `actor/from`, targets, contact endpoints). Conditions: `when: { role, op: 'eq'|'neq', value: actorId|null|'$actor'|'$role.<other>' }`. Actor graphs read `role.<name>` membership as a boolean signal; only the scene graph writes roles. Unbound mandatory references take the failure branch.
2. **Reserve/release.** `{type:'reserve', id, roles:[…1–4], pool?:actorId[], where?:{variable, op, value}, order?:'random'|'document', onSuccess?, onFailure?}` — evaluate from one tick snapshot, exclude preview/sleeping/physical/already-reserved actors, pick distinct actors with the graph RNG in stable order, commit atomically or assign nothing. `{type:'release', id}` releases that reservation; cancel/reset clears all.
3. **Gaze.** Optional `scene.gaze: [{actor, joint, maxAngle?, maxYaw?, maxPitch?, omega?}]`. Action `{type:'lookAt', actor, target: point|{type:'actor',actor}|{type:'joint',actor,joint}|{type:'prop',prop}|{type:'object',object}|{type:'anchor',name}|{type:'clear'}, duration?, weight?}`. Critically damped spring (`omega` default 8) at controller step, clamped to rig limits, applied after motion layers and before contacts; snaps under reduced motion; eases to neutral on clear/target loss; may run while walking. Emits `actor.look.completed` for timed looks.
4. **Locomotion.** Optional `scene.anchors: {[name]: point|target}` and `scene.locomotion: [{actor, mode:'ground-x'|'planar'|'arc', speed, clip?, clearance?, avoid?:{x,y,radius}}]` (independent of `scene.game`). Actions `{type:'moveTo', id?, actor, target: point|{type:'home'}|{type:'anchor',name}|{type:'actor',actor,standOff?,side?}|prop|object, stopDistance?, speed?, timeout?}` and `{type:'cancelMotion', actor}`. Reuse `RecoveryMotion`/`GameNavigationMotion` (no Planck) where the rig supports it; otherwise root interpolation plus an authored walk clip. Recheck actor targets at arrival. Emits `actor.arrived` or `actor.command.failed` (blocked, lost target, timeout).
5. **Switchable contacts and transfer.** Contacts gain `gate:'window'|'graph'` (default window), `threshold` (default 3 scene units), `onSatisfied` (default `contact.satisfied`), role endpoints. Action `{type:'contact', contact, enabled, target?}`; fades are relative to activation. `contact.satisfied` fires once per activation with `{actor, contact, error}`. Object commands resolve `$actor`/`$role.*`; transfer rechecks owner and distance at commit and keeps ownership on failure.
6. **Broadcast.** `{type:'broadcast', event, target:'all'|'others'|'one'|actorRef[], exclude?, delay?:{min,max}, stagger?:{min,max}, assignRole?}` — snapshot recipients, sample each delay once, deliver into the addressed actor scope ordered by (due tick, serial); reserve queue capacity or reject.
7. **Completion and speech.** Commands carry an optional authored `id` plus a runtime generation. Controllers route `actor.arrived`, `actor.action.completed`, `actor.look.completed`, `actor.command.failed`, `actor.command.cancelled`, `contact.satisfied` into scene and owning-actor graphs once (stale generations dropped) and to host listeners. Handlers/edges may filter on payload `actor`, `id`, `contact`. `{type:'say', id, actor, text(≤280, plain), awaitAck?}` emits `actor.speech.requested`; the host answers with `speech.continued` `{id}`.
8. **Prop/object click targets.** `interactions[]` take exactly one of `actor`, `prop`, `object`; prop/object allow `gesture:'click', response:'event'`, emitting the target id and scene coordinates; hit order is frontmost visible; SVG and Canvas pick identically; keyboard dispatch remains.
9. **IllustrationController parity.** Add `snapshot()`/`restore()` so migrated scenes save/restore on the package controller.

## Budgets

`index + features + reference scene` stays ≤ 100 KiB gzip (currently ~97.8 KiB): kernel growth inside `features` ≤ 3 KiB gzip; objects, locomotion, prop games, fluid, puppets ship as separate opt-in entries; `index.js` must not import them or Planck. Report gzip per entry. Sprite puppets are website-ready only after atlas cropping/sharing with a decoded-memory figure.

## Gates

Before each merge an independent reviewer checks: shared-system rule (no demo-specific branches in `src/` or `packages/runtime/`), Studio editability and JSON round-trip of every new primitive, export via `createRuntimeEmbed`, determinism (stepped vs cold seek vs cached seek at different cadences), checkpoint completeness, budget, and the affected suites on the integrated head. Final gate: `npm test`, `npm run test:types`, `npm run build:runtime`, `npm run test:runtime-consumer`, affected Edge suites, Studio round-trips, exported playback. Pre-existing failures must be reproduced on the baseline before being excluded.

Art: review full movements at embed size and quarter speed with contact sheets. Reviewers fix technical defects autonomously (clipping, pivots, floating feet, contact error > 3, unreadable silhouette at ~340 px, any visible Wwwzard face). Subjective acting choices (the 14 Wwwzard emotions, re-authored campfire share/toss beats) are flagged to the user with contact sheets; work continues meanwhile. Report visual quality, authoring/reuse, runtime correctness and website cost separately; physical-phone evidence stays pending unless obtained.

## Progress and deferred review follow-ups

Merged: Fire-1 campfire fire/cooking on graphs (d051b27), sprite-puppet entry with packed budgeted atlases (71c9736), C1 opt-in entries (c91624d), Studio picker without the original SVG wwwzard (c19207c), P0 behavioral baseline (69c9822), A Wwwzard recast (604c944). Kernel (K) merged after three reviews; the orchestrator fixed the last review's findings (contact `from` in saves, control bytes in game-state.js, frozen-clock sensors, restore start latch, cooldown validation) and changed overlapping reservations to fail with `role-held`.

Follow-ups for the final wave:
- Package consumer isolation check should also walk `dynamicImports`; add per-entry incremental gzip limits (C1 review).
- Recast art fix: blends excited→angry (wrist gap ≤18) and excited→scared (lit forearm ≤32) still separate visibly; the test bounds document the defect.
- Behavioral tests: remaining direct reads outside adapters (`campfire-browser.mjs` reads `doc.ensemble.*` in downloads, `game-demo-browser.mjs` reads `controller.frame()`, schema rejection test mutates `createCampfire().ensemble`) — move into adapters during the campfire/shop migrations.
- Kernel: remove the now-unused `meta` on queue items (src/graph-extensions.js); test `neq` against an actor without a graph, that `unbound-role` failures name the actor, and that SVG website exports omit canvas.js.
- Studio/gallery: the package kernel/locomotion/state entries now load lazily, but src/scene.js (SceneController) and src/schema.js still pull 9 kernel modules (~23.8 KiB gz) into the eager Studio/gallery graph; decouple after the campfire rework. Physics scenes (WorkerSceneController) lack live gaze/walk previews; kernel guides draw only in SVG mode.
- Art decision (user, 2026-11-30): re-author the quiet Wwwzard emotions (sad/sleepy/relieved/scared/hurt) so posture and hands carry them; worker "Re-author quiet Wwwzard emotions" (port 5408), contact sheets go to the user.
- Sprite puppets: tight cropping of a fresh uniform grid is an offline Python bake (`tools/pack-sprite-atlas.py`); Studio only downscales on website export. Move packing into Studio if new puppets are authored there. Website puppet JSON is 1.42 MiB raw / 1.0 MiB gzip (the WebP payload is 982 KiB).
- Website budget is tight: index+features+Wwwzard scene was 101,196 of 102,400 B gz after Fire-1 and is 100,921 B after Fire-2, which moved reduced-motion settling onto `BehaviorKernel.settle(round)` and ensemble occupancy/sync/drain into `CampfireEnsemble` (`occupancy`/`sync`/`drain`). `profile-band.js` still sits in shared core.
- Fire-2 (branch `t3/campfire-graph-migration`): conversations, dozing, stargazing and meteors run on the scene and camper graphs with two new kernel capabilities, `graph-timers` (`timer`/`cancelTimer`) and `graph-conditions` (handler `when`), plus broadcast `where`, reduced-motion delivery collapse and a spatial gaze facing fix (back-facing yaw sign, pitch up). `convertCampfireSocial` + Studio button migrate Fire-1 files; pre-cooking files keep the ensemble's social director. `CampfireEnsemble` keeps sharing/passing/tossing (part 3), cooking poses, cold/reaction poses, the meteor streak and social face/head beats read from the `social` input. Scene and Illustration controllers already differ by a tick on serve starts and cooking heat at 706bb60 (pre-existing; decisions and gaze agree).
- Locomotion facing is stored in profile-band space since Fire-1 while checkpoints/semantic saves stay `version: 1`; nothing persisted uses the old space today, but bump or migrate if facing ever ships in saves.
- Campfire acting note for the user: back-row relight helpers turn their backs to the camera (a stick hand-off would fix it).
