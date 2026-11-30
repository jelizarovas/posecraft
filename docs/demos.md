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
| See | Original wwwzard (`wwwzard-legacy.html`) | The first React character demo, archived |
| Embed | Embed the runtime (`embed.html`) | `@posecraft/runtime` in plain JS, React and several embeds |
| Embed | Engine playground (`react-demo.html`) | The older full-engine React demo: ragdoll, crowds, props |

A `?demo=<id>` link opens the workspace that edits that entry. Studio forwards episodes to Director and maps to the map editor, and Director forwards scenes to Studio.

## Showcase sections

Open [the showcase](https://jelizarovas.github.io/posecraft/demos.html). Sections come from `demoGroups` and each catalog entry's `group` in `examples/showcase.js`. Each demo has a live preview, focused controls, a downloadable project and a link to its editor.

**Runtime** says what plays the demo in the showcase. *Package* is `@posecraft/runtime`'s illustration controller. The showcase uses it whenever `supportsIllustration` accepts the scene with the providers an export would load (`studio/illustration-features.js`); Studio's preview makes the same choice. *Worker* is the full physics player, used for scenes with physical actors. **npm embed** says whether `createRuntimeEmbed` can produce an install-and-mount embed for a website that installs the package. Studio shows that embed under **Scene → Behaviors → Export**.

| Section | Demo (id) | Runtime | npm embed |
| --- | --- | --- | --- |
| Living illustrations | Wwwzard reads (`wwwzard-stories`) | Package | Yes, with `features` |
| Living illustrations | Wwwzard at the workbench (`wwwzard-projects`) | Package | Yes, with `features` |
| Living illustrations | A message for Wwwzard (`wwwzard-contact`) | Package | Yes, with `features` |
| Living illustrations | Wwwzard at work (`wwzard-desk`) | Package | Yes, with `features` |
| Littlelands | Littlelands, full window · Map editor · Sprite puppets | Their own pages | n/a |
| Littlelands | Woodland map (`littlelands-map`) | Map SDK | n/a (map document) |
| Interactive scenes | The corner shop (`corner-shop`) | Game demo | No: game commands |
| Interactive scenes | A little handoff (`a-little-handoff`) | Package | No: shared objects |
| Interactive scenes | A game of catch (`game-of-catch`) | Package | No: objects, prop games |
| Interactive scenes | Campfire night (`campfire-night`) | Package | No: ensemble director |
| Interactive scenes | Ship in a bottle (`ship-in-a-bottle`) | Package | No: bottle fluid |
| Interactive scenes | One more flight (`loveseat-stairs`) | Package | Yes, with `features` |
| Interactive scenes | One more rep (`gym-routine`) | Package (2D) | Yes, with `features` |
| Character studies | Light & shade (`light-and-shade`) | Package | Yes, with `features` |
| Character studies | Turn & pose (`turn-and-pose`) | Package | Yes |
| Character studies | The expression lineup (`expression-ensemble`) | Package | Yes |
| Physics labs | Shake & settle (`shake-and-settle`) | Worker | No: physics |
| Physics labs | The drop lab (`drop-lab`) | Worker | No: physics |
| Physics labs | Zero gravity (`zero-gravity`) | Worker | No: physics |
| Director episodes | WWW after hours · Neon rehearsal · Rusty in the park | Episode worker | n/a (episodes) |

"No" in the npm embed column means the showcase plays the scene through the package controller with extra providers from this repository, which are not published in the package yet. Studio's **Download website HTML** still exports these scenes with the hosted full player. `test/runtime-embed.test.js` checks that `createRuntimeEmbed` agrees with the package's `supportsIllustration` for every scene.

One more rep opens its 2D scene. **Native 3D version** (`demos.html?native=1#gym-routine`) opens the native workout player, and the 3D Studio and Atlas comparison links stay beside it. The drop lab authors its ragdoll and protective modes in the scene data, so Studio and exports load the physics player it needs. The woodland map honors `?renderer=webgl2`, plays the Littlelands audio mix behind the showcase's opt-in sound button, and accepts W A S D after the map has focus.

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

Maple, Juniper, Ember and Clover stand around the fire at different depths and viewing angles. A seeded event controller tracks each camper's attention and roasting heat. They chat, watch the fire, stargaze and doze; missing the right cooking moment can burn a snack. A meteor's first observer briefly raises a hand, lowers it, and keeps following with their head. The others look after a delay. There is no added finger. Occasionally one camper offers another a treat. The giver presents it and waits for a response. A distant recipient notices, turns and walks over before reaching; the marshmallow transfers only when the projected hands meet. They eat and return to their original place. An unnoticed offer can end in disappointment and a throw into the fire, or another friend can call attention to it before it is too late. Burned snacks trigger a brief startled hop, wide eyes and drawn reaction marks. The evening continues beyond the first minute with new event times; it is not a repeated 24-second scene.

**Conversation**, **Daydream**, **Meteor** and **Share a treat** request events immediately. **More reactions** lets you inspect **Missed offer**, **Friend calls out** and **Burned treat**. **Sound on** adds short synthesized reaction cues; the callout is a visual gesture, without spoken dialogue. **New evening** changes the seed. Reset replays the same seed, and the slider replays its first minute, including requested events. Play/pause and hiding the page pause scene time. Sharing temporarily occupies both participants; another sharing request is ignored until they finish. The request button makes sharing easy to inspect; spontaneous sharing is much less frequent.

The cast uses separate two-segment arms with hand contact, a planted roasting stick, snack removal, biting and replacement clips. Near-side campers show rear-quarter views. Draw order puts the fire between the far and near characters. Each camper has a ground line for contact shadows. Meteor paths and streak angles use the same straight trajectory, with a tapered, fading trail.

Download includes the seed, ensemble descriptor, artwork and editable clips. `SceneController` and the browser/React worker path run the same ensemble, so the downloaded scene retains live behavior when played with this runtime. Studio's explicit clip preview overrides the selected camper for key editing. Director currently samples authored clips and does not run this live director; movie baking remains future work. Opening the editor restores its existing separate draft, so older edited campfire drafts retain their earlier scene data.

This is an example-specific rules controller with visual conversation and authored gestures. It does not generate spoken dialogue, reason with a language model, simulate gripping, or implement general crowd behavior. See [the ensemble API](api.md#campfire-ensemble).

## Phone motion and returning to a mark

Open **Shake & settle** on your phone and tap **Enable phone**, then allow motion access if prompted. Shake or turn the device, then hold still. Acceleration and rotation-rate readings move the scene and toss the cast. Input fades when readings stop. The characters wait for support and a quiet moment, blend into an upright pose, and walk back to their original marks. **Shake scene** provides the same interaction on desktop without sensors.

The browser needs a secure page and device support. Permission is requested only from the enable button. Denied access, missing sensors or no readings leave the desktop control available. Pause, reset, changing demos and hiding the page turn sensors off; enable them again to resume. Readings stay in the browser. See [MDN's motion permission reference](https://developer.mozilla.org/en-US/docs/Web/API/DeviceMotionEvent/requestPermission_static).

**Walk around** moves the selected cast between random destinations on the floor. Tap the stage for a specific destination. A shake interrupts the walk; recovery returns to the original mark, not the last clicked destination. The caption identifies each character's phase. These are assisted get-up and walk animations with a straight-route support/obstacle check. They do not implement physical balance, foot planting, steps, climbing, crowd avoidance or dynamic pathfinding. Ona has a small shuffle; wwwzard and Dummy have articulated walk cycles. Characters can overlap each other.

`npm run test:motion` covers shaking, recovery, walking, sensor permission and synthetic readings, lifecycle cleanup and compact layouts. These checks do not replace testing on a physical phone.

The **Turn & pose** study adds rotation clips and manual controls to the same Ona and Dummy depth rigs used by the library. Existing saved scenes keep their authored data. **Edit in Studio** exposes keyable pose channels. Read [the depth-rig guide](spatial.md) for the data format and current visual limits.

Campfire gaze changes use a damped turn sampled between fixed simulation steps. Each eye has its own curved placement on the head. Hair is an opaque projected cap with hidden geometry clipped away; it does not use the optional front/back fade.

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
