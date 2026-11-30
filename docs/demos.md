# Showcase and site map

Every Posecraft page has the same site menu (the **posecraft** button at the top left). It is a native popover, grouped by what you came to do, and it marks the page you are on. Links resolve in the combined site and in the split `dist/studio` and `dist/demos` builds. The menu lives in `studio/site-nav.js`.

| Group | Page | Purpose |
| --- | --- | --- |
| Make | Character Studio (`index.html`) | Rig, animate, author behavior, compose scenes and export them |
| Make | Draw & Rig (`draw.html`) | Import or draw artwork and build its rig |
| Make | Sprite puppets (`puppet.html`) | Painted part puppets with drawing tracks and collision shapes |
| Make | Director (`director.html`) | Shots, cameras and episode sequencing |
| Make | Map editor (`map-editor.html`) | Paint Littlelands terrain, place props, then play the draft |
| Make | Native 3D Studio (`native-studio.html`) | The native 3D workout branch, kept compatible |
| See | Showcase (`demos.html`) | Every demo below |
| See | Wwwzard at work (`wwwzard.html`) | The living website illustration; `wwzard.html` redirects here |
| See | Littlelands (`play.html`) | Full-window town: villagers, swimming, ledges, audio and settings |
| See | Atlas in 3D (`atlas-3d.html`) | GPU-rendered comparison pilot |
| See | Original wwwzard (`wwwzard-legacy.html`) | The first React character demo, archived; the only page that still uses the original SVG wwwzard |
| Embed | Embed the runtime (`embed.html`) | `@posecraft/runtime` in plain JS, React and several embeds |
| Embed | Engine playground (`react-demo.html`) | The older full-engine React demo: ragdoll, crowds, props |

A `?demo=<id>` link opens the workspace that edits that entry. Studio forwards episodes to Director and maps to the map editor, and Director forwards scenes to Studio.

## Showcase sections

Open [the showcase](https://jelizarovas.github.io/posecraft/demos.html). Sections come from `demoGroups` and each catalog entry's `group` in `examples/showcase.js`. Each demo has a live preview, focused controls, a downloadable project and a link to its editor.

The columns mean:

- **Runtime** is what plays the demo in the showcase:
  - *Package* is `@posecraft/runtime`'s illustration controller on the main thread. The gallery chooses it whenever `supportsIllustration` accepts the scene with the providers from `studio/illustration-features.js`. Kernel, locomotion and state entries load lazily, only for scenes that declare `graph-*` capabilities. Studio's preview makes the same choice.
  - *Physics worker* is the full player (`WorkerSceneController`, `simulation-worker.js`).
- **Website entries** lists the `@posecraft/runtime` subpaths that `createRuntimeEmbed` imports for an install-and-mount website embed. `root` is `@posecraft/runtime`. Studio shows that embed under **Scene → Behaviors → Export**. "Not packaged" means `createRuntimeEmbed` reports the scene unsupported. Studio's **Download website HTML** still exports such a scene with the hosted full player.
- **Edit in** is the workspace that the demo's editor link opens. It uses a separate local copy; see [Opening and sharing](#opening-and-sharing).

`test/runtime-embed.test.js` checks that `createRuntimeEmbed` agrees with the package's `supportsIllustration` for every scene. For the measured cost of each entry, see [the runtime README](../packages/runtime/README.md#opt-in-feature-entries).

### Living illustrations

| Demo (id) | Demonstrates | Runtime | Website entries | Edit in |
| --- | --- | --- | --- | --- |
| Wwwzard reads (`wwwzard-stories`) | Page deformation, reading, thinking, visitor response | Package | root, `features` | Studio |
| Wwwzard at the workbench (`wwwzard-projects`) | Pencil contact, inspecting a model, quiet intervals | Package | root, `features` | Studio |
| A message for Wwwzard (`wwwzard-contact`) | Form-activity signals, immediate transitions, submission reactions | Package | root, `features` | Studio |
| Wwwzard at work (`wwzard-desk`) | Desk work, noticing a visitor, laptop interruptions, returning to work | Package | root, `features` | Studio |

These are the portfolio scenes. See [portfolio scenes](portfolio-scenes.md), [Wwwzard at work](wwzard.md) and its [performance check](wwzard-performance.md). Known limitations: they are tuned for one character, and a separately designed second character has not yet reused them. Physical-phone performance is unverified.

### Littlelands

The section also links three pages: **Littlelands, full window** (`play.html`), **Map editor** and **Sprite puppets** ([guide](sprite-puppets.md)).

| Demo (id) | Demonstrates | Runtime | Website entries | Edit in |
| --- | --- | --- | --- | --- |
| Woodland map (`littlelands-map`) | Seeded terrain, viewport culling, click-to-walk, save/restore | Map SDK (`mountMap`, map worker) | n/a (map document) | Map editor |

See [Littlelands map](#littlelands-map) below. Known limitation: the map character is a lightweight map sprite, not a Studio rig.

### Interactive scenes

| Demo (id) | Demonstrates | Runtime | Website entries | Edit in |
| --- | --- | --- | --- | --- |
| The corner shop (`corner-shop`) | A quest, dialogue, walking, gaze and prop clicks authored as behavior graphs, with save/restore | Package (kernel, locomotion, objects, state) | root, `objects`, `kernel`, `locomotion`; add `state` for `snapshot()`/`restore()` | Studio |
| A little handoff (`a-little-handoff`) | Object-target contacts and a graph-driven transfer of one shared parcel | Package | root, `features`, `objects` | Studio |
| A game of catch (`game-of-catch`) | Shared ball ownership, interception, misses and retrieval | Package | root, `prop-games` | Studio |
| Ship in a bottle (`ship-in-a-bottle`) | Contained water, buoyancy, wind, touch and phone motion | Package | root, `fluid` | Studio |
| One more flight (`loveseat-stairs`) | Shared hand contacts, planted steps, an arm rest | Package | root, `features` | Studio |
| One more rep (`gym-routine`) | Stat-driven action variations, fatigue, water breaks | Package (2D) | root, `features` | Studio |
| Campfire night (`campfire-night`) | Four campers on authored scene and camper graphs: cooking, conversation, dozing, meteors, sharing | Package, plus the repository's campfire drawing provider | Not packaged: the `CampfireEnsemble` drawing provider is not published | Studio |

Known limitations:

- **Corner shop.** Restore cancels interrupted dialogue. Older v1 saves in the `scene.game` format cannot be restored into the graph scene.
- **Handoff and loveseat.** These are authored exchanges and choreography. They are not a social planner or a shared rigid-body simulation.
- **Bottle.** The glass is layered vector artwork, not refraction.
- **Gym.** The workout is a deterministic authored sequence, not a physiological model. `demos.html?native=1#gym-routine` opens the separate native 3D player.
- **Campfire.** See [Campfire night](#campfire-night).

### Character studies

| Demo (id) | Demonstrates | Runtime | Website entries | Edit in |
| --- | --- | --- | --- | --- |
| Light & shade (`light-and-shade`) | Material lighting on Ona and Dummy in three saved looks, with cast shadows and floor reflections | Package | root, `features` | Studio |
| Turn & pose (`turn-and-pose`) | Depth rigs: yaw, pitch, depth order, shape morphs | Package | root | Studio |
| The expression lineup (`expression-ensemble`) | One direction across four performers: the new seated Wwwzard, Ona, Dummy and Rusty, with 14 expressions each | Package | root | Studio |

See [Light & shade](#light--shade) and [Wwwzard in the cast](#wwwzard-in-the-cast) below. Turn & pose has the visual limits recorded in [the depth-rig guide](spatial.md).

### Physics labs

| Demo (id) | Demonstrates | Runtime | Website entries | Edit in |
| --- | --- | --- | --- | --- |
| Shake & settle (`shake-and-settle`) | Phone motion, assisted get-up, walking back to marks (Ona, Rusty, Dummy) | Physics worker | Not packaged: physics | Studio |
| The drop lab (`drop-lab`) | A loose dummy and two protective rigs on collision platforms | Physics worker | Not packaged: physics | Studio |
| Zero gravity (`zero-gravity`) | Ona, Dummy and Rusty floating in a moving frame | Physics worker | Not packaged: physics | Studio |

Physical actor modes are outside `@posecraft/runtime`. The cast members do not collide with each other.

### Director episodes

| Demo (id) | Demonstrates | Runtime | Website entries | Edit in |
| --- | --- | --- | --- | --- |
| WWW after hours (`www-after-hours`) | Three shots: the new Wwwzard at his desk, with Ona and Rusty | Episode worker | n/a (episode) | Director |
| Neon rehearsal (`neon-rehearsal`) | Staggered choreography on two sets: Wwwzard, Ona, Dummy and Rusty | Episode worker | n/a (episode) | Director |
| Rusty in the park (`rusty-in-the-park`) | Reaction shots with Ona and Rusty | Episode worker | n/a (episode) | Director |

Episodes sample authored clips. They do not run live behavior graphs.

One more rep opens its 2D scene. **Native 3D version** (`demos.html?native=1#gym-routine`) opens the native workout player, and the 3D Studio and Atlas comparison links stay beside it. The drop lab authors its ragdoll and protective modes in the scene data, so Studio and exports load the physics player it needs. The woodland map honors `?renderer=webgl2`, plays the Littlelands audio mix behind the showcase's opt-in sound button, and accepts W A S D after the map has focus.

## Wwwzard in the cast

The cast Wwwzard (`examples/wwzard-cast.js`) is the approved seated character with his desk, keyboard and laptop as one unit. His hat conceals his face, so posture, hands and hat carry each of the 14 expressions. They are saved clips, states and additive expression offsets, editable in Studio and Director. His actions are `work`, `notice`, `curious`, `greet`, `frustrated`, `rest`, `celebrate` and `feel`. The lineup maps the shared action buttons onto these actions.

He appears in **The expression lineup**, **WWW after hours** and **Neon rehearsal**. The physics labs cast Ona, Dummy and Rusty. The original SVG wwwzard appears only on `wwwzard-legacy.html`. Studio's library no longer offers it, but it keeps the pack to upgrade older documents (`examples/library.js`).

Known limitations:

- The blends from excited to angry and from excited to scared still separate visibly at the wrist and forearm.
- The lit forearm briefly dips mid-blend into relieved or hurt.
- As stills, neutral, happy and focused look alike, and so do sad and angry.

Every demo has a fullscreen button beside the playback controls. Native browser fullscreen is used when available; unsupported browsers get a full-viewport player. Escape also exits the fallback, and mobile layouts account for safe areas and orientation changes.

## Opening and sharing

Episode demos have play/pause, a time slider and direct shot buttons. Interactive demos have a cast selector and their own controls. Reset restores the original demo. **Download project** exports the starting project; gallery interactions are temporary, except the Light & shade lighting look (material and receiver settings), which is included in its download. **Copy demo link** shares the selected demo, not the current playback time or live physics state.

**Edit in Director** and **Edit in Studio** open a separate local copy. Demo drafts use storage keys ending in `.demo.<id>`, so they do not overwrite your regular Studio or Director draft. Reopening that demo's editor restores your edited copy. Export it to a file to keep or share it. The regular editor link in the gallery header opens your ordinary draft.

On phones the demo cards form a horizontal strip. The preview and controls remain on one page without vertical scrolling at the tested 390×844 layout. On desktop the library scrolls within its column so every card stays readable. Thumbnails are static, and only the selected demo plays. Package-controller scenes run on the main thread, and worker scenes run one worker that is terminated when you switch demos. Hidden pages stop advancing and mute interaction sounds. Reduced-motion preference starts previews paused; Play explicitly starts them. No demo requests camera or microphone access.

## Reusable examples

`examples/showcase.js` exports `demoCatalog`, `findDemo(id)` and `createDemo(id)`. The factory returns a fresh scene or episode containing the required character packs. The `littlelands-map` entry (shown as Woodland map) has catalog kind `map` and returns a separate `format: 'posecraft-map'` document. Consume it with `mountMap` from `posecraft/map-browser`, not `SceneController` or the scene schema. Existing schema, episode, SVG, browser and React APIs consume the scene data. The factory does not share mutable actor inputs or artwork between calls.

The scenes reuse the existing owner-provided characters. Their original provenance remains inside the packs. Background sets and choreography are authored here as MIT example data. No assets or dialogue from an existing TV episode are included.

`npm test` validates every catalog project round trip, samples finite poses within joint limits, verifies factory isolation and proves all three lab dummies contact their platforms. `npm run test:demos` checks actual browser playback, shot/set changes, independent facial inputs, live physics, container dragging, opt-in sound, exports, a single active worker, separate editor storage and desktop/mobile layouts. Existing Studio and Director browser suites cover their entry points after adding the gallery links.

## Campfire night

Maple, Juniper, Ember and Clover stand around the fire at different depths and viewing angles. They cook, chat, doze, stargaze and watch meteors. A missed cooking moment burns a snack. Now and then a camper shares a treat with the neighbour on the same side of the fire. The evening keeps going with new event times; it is not a repeating loop.

All of this choreography is authored scene and camper behavior-graph data, built on the shared graph kernel: roles, reservations, broadcasts, timers, gaze, locomotion, switchable contacts and object transfer. The ensemble no longer decides anything. `CampfireEnsemble` only draws cooking, cold and reaction poses, faces and the meteor streak, and it narrates events for captions and sound. [Actor decision graphs](actor-behaviors.md) document the graphs: [cooking](actor-behaviors.md#campfire-cooking), [social life](actor-behaviors.md#campfire-social-life) and [sharing](actor-behaviors.md#campfire-sharing). The graphs and clips are editable in Studio. Studio's convert buttons migrate older campfire files, and files saved before the migration keep `LegacyCampfireEnsemble`.

**Controls.**

- **Conversation**, **Daydream**, **Meteor** and **Share a treat** become scene-graph events.
- **More reactions** offers **Missed offer**, **Friend calls out** and **Burned treat**.
- **Sound on** adds short synthesized cues.
- **New evening** changes the seed. Reset replays the same seed.
- You can click the fire to put it out and click the dark logs to have a camper relight it, drag a treat, or tug a head or hand.

Download includes the seed, graphs, artwork and editable clips.

Known limitations:

- `createRuntimeEmbed` cannot package the scene, because the drawing provider is not published. Studio's website HTML uses the hosted player.
- Campfire scenes do not support semantic saves.
- Director samples the clips without the live graphs.
- The campfire JSON is about 2.1 MB raw and 484 KB gzip.
- Some acting is open for review:
  - The toss barely reads at 400 px.
  - An aborted share makes the snack vanish.
  - Front-row walkers are drawn larger than their partners.
  - Back-row faces turned from the fire go dark under the point light.

The visual conversation uses authored gestures. It is not spoken dialogue or a language model.

## Light & shade

Light & shade (`examples/light-and-shade.js`) is a study of material lighting. The scene's `materialLighting` relights Ona's and Dummy's own authored colors and gradients. Receiver lighting adds only cast shadows, contact shadows and the floor reflection.

There are three saved looks: **Warm key**, **Moonlight** and **Desk lamp**, a point light with flicker. The `studio-light` actor's `key.bend` channel drives the light weight. **Unlit** dims to daylight colors, and **Jump** and **Turn** show the contact shadow and the relit turn.

The chosen look is ordinary scene data and is included in the download. Edit it in Studio under **Lighting → Authored material lighting**.

See [authored material lighting](material-lighting.md) for the model, its two-source limit and form shading on flat-fill rigs.

## Phone motion and returning to a mark

Open **Shake & settle** on your phone and tap **Enable phone**, then allow motion access if prompted. Shake or turn the device, then hold still. Acceleration and rotation-rate readings move the scene and toss the cast. Input fades when readings stop. The characters wait for support and a quiet moment, blend into an upright pose, and walk back to their original marks. **Shake scene** provides the same interaction on desktop without sensors.

The browser needs a secure page and device support. Permission is requested only from the enable button. Denied access, missing sensors or no readings leave the desktop control available. Pause, reset, changing demos and hiding the page turn sensors off; enable them again to resume. Readings stay in the browser. See [MDN's motion permission reference](https://developer.mozilla.org/en-US/docs/Web/API/DeviceMotionEvent/requestPermission_static).

**Walk around** moves the selected cast between random destinations on the floor. Tap the stage for a specific destination. A shake interrupts the walk; recovery returns to the original mark, not the last clicked destination. The caption identifies each character's phase. These are assisted get-up and walk animations with a straight-route support/obstacle check. They do not implement physical balance, foot planting, steps, climbing, crowd avoidance or dynamic pathfinding. Ona samples her saved `walk` clip; Dummy swings its legs and Rusty its paws procedurally. Characters can overlap each other.

`npm run test:motion` covers shaking, recovery, walking, sensor permission and synthetic readings, lifecycle cleanup and compact layouts. These checks do not replace testing on a physical phone.

The **Turn & pose** study adds rotation clips and manual controls to the same Ona and Dummy depth rigs used by the library. Existing saved scenes keep their authored data. **Edit in Studio** exposes keyable pose channels. Read [the depth-rig guide](spatial.md) for the data format and current visual limits.

Campfire gaze uses the graph kernel's critically damped head turn (see [gaze](actor-behaviors.md#gaze)). Each eye has its own curved placement on the head. Hair is an opaque projected cap with hidden geometry clipped away; it does not use the optional front/back fade.

## Studio and the shared rigs

The older gallery scenes now use the current Ona and Dummy depth artwork, scene folders and lighting. Ona has an opaque styled hair shell and separate forearms and wrists, using the same rounded limb renderer as the campfire. Dummy retains independent foot turns. These packs are also the defaults in the Studio library. Existing saved drafts keep their authored data; **More → Upgrade selected character rig** upgrades an older flat Ona or Dummy while retaining its clips, and Undo restores the previous rig. **Reload current demo** loads the latest demo data after downloading the previous draft as a backup.

In Studio, choose **Scene**, select a folder or actor, and use **Play scene** or the scene-time slider to review all actors together. Select **Animate character** to edit a rig. The pose channels now include **Position X** and **Position Y**, alongside rotation and the depth channels. Explicit scrubbing samples the requested pose even when playback is paused or the system requests reduced motion.

## Ship, stairs and gym

The ship uses 12-second calm, breeze and gust clips, with separate editable hull, mast, sail, wave and cloud joints. Glass, cork, stand and room are independent scene actors. The transparent appearance is layered vector artwork, not a physical refraction simulation.

The loveseat's 12-second climb contains two pauses. One mover releases an arm while the other three hands keep their handles, and the partner leans into the load. Feet plant on moving treads; the repeating staircase wraps outside the view. **Rest lower arm** and **Rest upper arm** select separate six-second studies. Every actor changes clip together, so the sofa, movers and stairs stay synchronized. The step-to gait clears a single riser, transfers weight onto the leading foot, then brings the trailing foot up. Supporting grips are editable live contacts. The furniture load remains authored choreography, not a shared rigid-body simulation.

Atlas's 180-second workout alternates three 60-second rounds: eight completed pull-ups, a stalled attempt after six, then a stalled attempt after seven. Reps slow with fatigue, with a held effort and an uneven failed attempt. Each round includes preparation, recovery, a planted walk, sitting and reclining onto the bench, three presses, sitting up, standing, and returning to the bar. The outcome buttons isolate one round. Hands stay on the stationary bar and moving barbell through two-bone contacts; effort marks, expressions and sweat follow the performance. The sequence is deterministic and editable, not a physiological fatigue model.

The three new demos export their chosen action variant in project JSON. They use ordinary scene packs and clips, so the runtime and Studio render the same data. Gallery controls restart each coordinated sequence from its beginning. The editor restores any existing draft for that demo; it does not overwrite it with gallery interactions.

`npm run test:new-demos` checks the actual gallery, supporting hand contacts, rest and failure controls, whole-scene Studio scrubbing, position-key editing, portable downloads, and desktop/phone layouts. Unit tests measure grip and foot contacts between authored keys, repetition counts, and loop continuity.

Use **Review**, **Speed**, **Loop action**, and the frame-step button on the gym and staircase to inspect transitions. Studio provides **Scene → actor → Contacts & grips** for saved hand and foot targets. Read [contact authoring](contacts.md) for timing, limits and the runtime API.

### Gym action variations

Pull-ups and bench presses include left-leading and right-leading reps. The weaker side pauses, then catches up or stalls; pull-up shoulders roll under fixed grips, while uneven presses tilt one rigid barbell. These variations become more likely as fatigue rises. All eight clips are available in **Action variations** and editable in Studio, including their grip contacts, speed ranges and fatigue-dependent selection weights.

In One more rep, choose **Action variations** to preview the left- or right-hand jump catch, one-hand release, or small celebration before dropping. Each preview has slow playback, frame stepping and a loop control. In the live workout, weighted prepare/recovery recipes choose these clips. Only failed pull-ups can select the celebration recovery. Holding-hand contacts use clip-local time, so changes to playback speed keep the grip attached. All four clips and their contact windows are editable in Studio and included in scene downloads and website exports.


**Tired breaths** previews three deliberate breath-outs over 4.8 seconds before pull-up preparation. Mouth and chest movement are editable in the `tired-breaths` clip. It uses the same slow playback, frame stepping and loop controls as the grip studies, without holding the hands to the bar. When fatigue reaches 40, the live scene can choose this preparation before reaching for the bar. Its branch weights and fatigue threshold are editable in Studio. Completing the breathing rest reduces fatigue by four without awarding reps.

The gym clips use joint yaw to fold elbows and knees toward the viewer while preserving hand and foot targets. Walking includes ankle turns and flexion. The chest and pelvis turn together during the bench recline; shorts and stripes attach to the pelvis. These are ordinary editable pose tracks, available in Studio and exported scene files. Use quarter-speed playback to inspect the walk, sit, recline and return to standing.


### A room to move through

The gym uses distinct Atlas drawings around a full turn, with authored views every 15 degrees and interpolation between them. Profile noses, one visible eye, rear hair and back anatomy replace the flat front-view projection. Shoes have their own directional silhouettes. These paths live in the project and follow yaw changes in Studio.

Walking travels across and into the floor. The bench, rack, weights and room use a shared two-vanishing-point projection; shadows are disabled. Atlas leaves his bottle on the table or either shelf, then fetches it from that location next time. Water breaks can include walking while sipping and checking the wrong spot first. Weighted action choices select where he leaves it. A single bottle persists through later exercises, and replaying the same seed reproduces the choices.

The live graph can choose a tilted one-hand rest and switch hands between pull-ups. Recovery can include sitting on the bench, wiping the forehead, looking through the window or flexing toward the mirror. Resting reduces fatigue through saved action completion effects. Use **Action variations** for the full turn, floor walk, hand switch, water trips and each rest action. All clips, contacts, weights and fatigue effects remain editable in Studio.


## A little handoff

Clover offers a wrapped gift, Moss reaches and takes it, then returns it. The ten-second live cycle uses editable give/receive clips, object-target contacts with a fade-in, and ordinary graph transfer commands. The parcel has one shared circle body; five attached rectangles form its box, lid and ribbon. Transfers require both grip points to meet within 0.5 scene units. Moving the recipient beyond reach leaves the gift with its current owner.

The gallery offers four paused acting beats and **Play exchange**. Open the demo in Studio to edit character contact windows, prop attachments or the event graph. The factory is `createHandoff()` in `examples/handoff.js`; the gallery ID is `a-little-handoff`. This is a repeatable authored exchange, not a general social planner.

## Littlelands map

The map demo creates a seeded 128 by 128 world with painted grass, paths, water and sand, three tree variations, two rock formations and a woodland inn. Original PNG artwork and optimized WebP copies are included in `public/assets/map`; their image references and anchors are stored in the map document. A chest, inn and blocked prop footprints support navigation and interactions. It renders visible tiles and props through a spatial index. The counter inside the viewport reports the current draw counts. Static offscreen props remain in the map document but are not submitted for drawing. The gallery thumbnail is a small static WebP, not another running map.

Click or tap to walk, drag to pan, and use the wheel, pinch gesture or zoom control. Center hero returns the camera to the character. Find chest and Visit inn use semantic object destinations; the runtime routes to an accessible interaction cell. Save stores the entire generated map and its runtime snapshot on this device. Restore restores that saved map even after generating another seed. Download project exports the map document for the map SDK, not a Studio scene.

Map generation and map editing are distinct from character Studio authoring. The preview's editor link opens the map editor, not Studio. The map is an SDK example and uses a lightweight map character, not the native gym rig.
