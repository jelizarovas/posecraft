# Posecraft

Posecraft is an MIT-licensed 2D animation library and browser studio. Build a reusable character scene, edit its keyframes and states, export JSON, and embed it in a web app. No account, paid editor, or AI service is required.

**[Open Studio](https://jelizarovas.github.io/posecraft/) · [Showcase](https://jelizarovas.github.io/posecraft/demos.html) · [Wwwzard at work](https://jelizarovas.github.io/posecraft/wwwzard.html) · [Embed the runtime](https://jelizarovas.github.io/posecraft/embed.html)** — every page shares one site menu; see [the site map](docs/demos.md).

## Run locally

```sh
npm ci
npm run dev
```

Open the localhost address printed by Vite. `npm run build` creates the static GitHub Pages site in `dist`. The Pages workflow publishes `main` after the unit checks and build pass.

## What works in 0.1

The next engine milestone follows the [quality reset](docs/engine-quality-reset.md): convincing motion, clear authoring and measured website performance. The [native 3D Studio](https://jelizarovas.github.io/posecraft/native-studio.html) now edits a bench sequence using authored GLB characters, world-space contacts and worker playback. Move the bench, change the character, save/reopen the project, and export a self-contained website. See the [workflow and current limits](docs/native-studio.md). This is a separate native workflow; the existing 2D scenes retain their current engine.

- [Timeline tools](docs/timeline.md): retime complete clips with matching contacts, edit event markers, and inspect nearby poses and joint paths.

- [A game of catch](https://jelizarovas.github.io/posecraft/demos.html#game-of-catch): shared ball ownership, catches, misses and retrieval. Author players, grips and skills in Studio.
- [Character decision graphs](docs/actor-behaviors.md), [motion layers](docs/motion-layers.md), [scroll bindings](docs/scroll.md), [replay checkpoints](docs/checkpoints.md), [optional Canvas rendering](docs/renderers.md), and [agent CLI/MCP tools](docs/agent-authoring.md).

- [Ship in a bottle](https://jelizarovas.github.io/posecraft/demos.html#ship-in-a-bottle), [One more flight](https://jelizarovas.github.io/posecraft/demos.html#loveseat-stairs), and [One more rep](https://jelizarovas.github.io/posecraft/demos.html#gym-routine): editable sailing, coordinated furniture carrying, and alternating pull-up/bench routines. Choose variations, scrub the whole scene, and open the same actors and clips in Studio.

- [Campfire night](https://jelizarovas.github.io/posecraft/demos.html#campfire-night): four Ona-based campers cooking, chatting, dozing, watching meteors and sharing treats, all authored as [behavior graphs](docs/actor-behaviors.md#campfire-cooking), with a flickering point light. Download the editable scene.
- [Light & shade](https://jelizarovas.github.io/posecraft/demos.html#light-and-shade): [material lighting](docs/material-lighting.md) relights the characters' own colors in three saved looks, with cast and contact shadows and a floor reflection. Edit it in Studio under **Lighting → Authored material lighting**.

- [Turn & pose](https://jelizarovas.github.io/posecraft/demos.html#turn-and-pose), an Ona/Dummy depth-rig study with curved facial projection, front/back visibility, depth ordering, continuous soft arms, independent elbows/wrists and keyable yaw/pitch. [Rig guide and limits](docs/spatial.md).

- [The showcase](https://jelizarovas.github.io/posecraft/demos.html), including [Shake & settle](https://jelizarovas.github.io/posecraft/demos.html#shake-and-settle) with opt-in phone motion, assisted get-up, return to marks and click-to-walk. [Demo guide](docs/demos.md).

- [Director](https://jelizarovas.github.io/posecraft/director.html) for reusable scenes, timed shots, camera/actor keys, seeded motion with baking, and local video-frame references. Read the [Director guide](docs/director.md).
- One-screen Studio with Material icons, selectable body parts, draggable rotation handles, joint-limit arcs and editable limits, keyframes, transition blending, undo/redo, local recovery, and JSON open/save/export.
- Ona (13 actions), the seated Wwwzard cast member (8 actions; hat, posture and hands carry the acting), Rusty (8 seated actions), and an original jointed Dummy (6 actions), each with 14 expressions. Ona includes six hair options. Appearance and input settings are independent per character.
- [Contacts & grips](docs/contacts.md) for planted feet and moving handles, with clip windows, bend direction, strength, reach guides, undo and export. Gym and staircase demos include slow playback, action loops and frame stepping.
- Shared portable scene compiler, SVG renderer, and fixed-step inertial response to a moving container.
- Floating and falling ragdolls, contact-driven protective poses, adjustable muscle strength, automatic facial responses, and opt-in synthesized sound effects. Read the [reaction guide](docs/reactions.md) and [authored support versus physical muscle resistance](docs/support-balance.md).
- Worker simulation with bounded queues and cancellable static-obstacle routing. The playground supports 1/4/8/16 avatars with timing diagnostics. Read [performance and routing](docs/performance.md).
- React and plain browser adapters with input/events, automatic sizing, reduced motion, offscreen/hidden suspension, and disposal.
- Agent SDK, CLI, [repo skill](skills/posecraft/SKILL.md), [API docs](docs/api.md), and TypeScript declarations for the new scene APIs.
- The original wwwzard example, archived on `wwwzard-legacy.html` with its original artwork, action layers, keyboard targets, and robe simulation. Studio no longer offers it for new scenes.

Use **Add Dummy** in the character library. Use **+** beside the Props selector to add a platform, then drag it into place. Its **Collision box** tab controls size, offset, friction, bounce, and whether it collides. Test falls through **Feel**. The React playground has a Platforms toggle.

The Studio includes [connected skinned surfaces](docs/skinned-mesh.md) with editable joint weights and pose corrections, authored limb rotation, contact constraints, live event graphs, [action variations and stats](docs/actions.md), and a [ship-in-a-bottle slosh model](docs/fluids.md). General fluid dynamics, full physical balance and quadruped locomotion remain later milestones. See the [scope and requirements mapping](docs/mvp-status.md) and [full product brief](POSECRAFT_REQUIREMENTS.md). The original wwwzard pack (`examples/characters/wwwzard.json`) remains only for older documents and the archived demo. Ukis has not been migrated.

## Game integration

The [corner shop example](https://jelizarovas.github.io/posecraft/demos.html#corner-shop) authors its quest, dialogue, walking, gaze and prop clicks as [behavior graphs](docs/actor-behaviors.md#graph-command-kernel) played by `@posecraft/runtime`; the host shows speech and saves progress with `snapshot()`/`restore()`. For host-driven game code, use `scene.actor(id)` from the browser/React player or `createGameScene` from `posecraft/game`. `posecraft describe scene.json` reports the actions and targets an agent can use.

Read the [game API and current limits](docs/game-api.md). This adapter uses existing illustrated scene documents with main-thread or worker execution. Semantic saves and per-actor sleep are available there; native 3D integration and quality tiers are separate follow-ups.

## Studio controls

Select a body part on the canvas or in the left list. Drag its purple handle or change Rotation, move the playhead, and press **+** to save keyframes for the parts you posed. The Pose tab exposes minimum/maximum angles and pivot coordinates. Tightening limits clamps existing rotation keys in the same undoable edit.

Use **Look** for hair and colors, **Motion** for spring settings, and **Feel** for physical modes, protective poses, face responses, sound, and interaction tests. Use the hand tool or drag empty card space to test container reactions. The motion selector shows whether device preferences have disabled motion; choose **Motion on** for an explicit preview. The timeline can remain paused while the spring reacts. On narrow screens, the top scene and inspector buttons reveal each panel.

Drafts use `posecraft.studio.v2`. The previous draft is preserved and can be opened from the **…** menu; a backup of the current project downloads first.

## Embed a scene

Install `@posecraft/runtime` in your website project. The four portfolio scenes, React adapters and stylesheets are available separately. [Download the runtime](https://jelizarovas.github.io/posecraft/releases/posecraft-runtime-0.1.0-alpha.8.tgz) · [Portfolio downloads and setup](releases/portfolio/characters-README.md)

```sh
npm install ./posecraft-runtime-0.1.0-alpha.8.tgz
```

```js
import {mountIllustration} from '@posecraft/runtime';
import {illustrationFeatures} from '@posecraft/runtime/features';
import scene from './wwwzard.scene.json';
const player = mountIllustration(document.querySelector('#wizard'), scene, illustrationFeatures);
player.dispatch('open-laptop');
// On page/component removal:
player.dispose();
```

Your host element needs dimensions. React consumers can use `@posecraft/runtime/react`. Scene artwork is exported separately and belongs with the consuming website. The npm archive excludes demos, Studio, map assets and native 3D assets. It is not yet published to the registry.

Build the installable editor with `npm run build:studio`, and demos with `npm run build:demos`. Studio supports direct local-file saving, remembered file access and offline recovery. See [the pre-alpha release guide](docs/pre-alpha-release.md), [package API](packages/runtime/README.md) and [Studio local files](docs/studio-local-files.md).

The private root project retains older SDK exports for compatibility and development. It is not the release package.

## Agent authoring

```sh
node tools/cli.mjs capabilities
node tools/cli.mjs inspect examples/characters/ona.json
node tools/cli.mjs validate examples/characters/ona.json
node tools/cli.mjs preview examples/characters/ona.json preview.svg 0.5
```

The command API used by Studio is also available as `posecraft/commands`. The CLI supports revision-checked edits and repeatable input/acceleration scenarios. Read [skills/posecraft/SKILL.md](skills/posecraft/SKILL.md) for the agent workflow.

## Run a skeleton

```js
import { AnimationController } from 'posecraft';

const runtime = new AnimationController({
	joints: [{
		id: 'root', parent: null, x: 0, y: 0,
		length: 10, rotation: 0, min: -180, max: 180
	}]
});

const frame = runtime.step(1 / 60);
console.log(frame.world.root.endX); // 10
```

## Runtime API

The package exports `AnimationController`, `clamp`, `lerp`, `wrapAngle`, `mixAngle`, `interpolate`, `sampleClip`, `forwardKinematics`, `constrainPose`, and `solveTwoBoneIK`.

Definitions contain parent-first `joints`, optional `defaults`, typed `inputs`, `clips`, `chains`, `layers`, `events`, and `eventInputs`. Angles use degrees. Time uses seconds. Coordinates use your renderer's units.

Layers contain `name`, `mode`, `weight`, `initial`, `mask`, `neutral`, and `states`. A state samples a clip, a callback, or a one-dimensional blend. Transitions respond to events or input predicates. Layers mix numeric channels, including channels your renderer uses for visibility and depth.

An IK chain contains `id`, `upper`, `lower`, and `bend`, either -1 or 1. Its optional `target({ pose, inputs, time })` callback returns `{ x, y, weight }`. Without a callback, the runtime reads `ik.<id>.x`, `ik.<id>.y`, and `ik.<id>.weight` from the pose.

`step(seconds)` returns `pose`, `world`, `targets`, `time`, and `layers`. The runtime does not schedule frames. `setInput`, `send`, `setLayerWeight`, and `setInterpolation` control playback. `subscribe` registers an event listener and returns an unsubscribe function.

`setJointLimit` changes constraints. `setKeyframe`, `removeKeyframe`, `seek`, `previewJoint`, `exportTake`, and `importTake` manage joint-rotation takes. Takes apply after IK. Imported takes have version 1 and durations between 0.1 and 60 seconds.

## Local development

Run `npm test` for the core, scene, and wwwzard regression suite. Browser suites take every server from the environment and name no port, so parallel worktrees can each run their own: start a dev server on a free port (`npm run dev -- --port <port> --strictPort`) and run, for example, `POSECRAFT_URL=http://127.0.0.1:<port> npm run test:browser` for the Studio and React browser checks. `POSECRAFT_URL` may also be a Pages project subpath; set `POSECRAFT_PREVIEW=1` when it serves a production build. Suites that can start their own Vite use `POSECRAFT_URL` when set, otherwise `POSECRAFT_PORT` or a free port, with a private deps cache under `node_modules/.vite-suites/`. Portfolio suites need the external site in `PORTFOLIO_URL` and skip without it. Windows uses installed Edge; on Linux install Playwright Chromium first. Run `npm run check:package` to inspect package contents without publishing.

The Career OS portfolio installs the runtime archive and owns its exported scene. Its production build does not require a sibling Posecraft checkout.

## License and attribution

MIT, copyright 2026 Arnas. Ona's original MIT notice is retained in `examples/ONA-LICENSE`. wwwzard source was reused from the owner's portfolio. The bundled Studio uses React, Vite, Playwright and TypeScript under their package licenses. Planck uses MIT and its notice ships with the site. Roboto uses the SIL Open Font License. Material Symbols uses Apache 2.0. Both fonts are self-hosted with their license notices. Rusty's source artwork is retained from the same owner-provided character library as Ona. User-imported artwork retains its own license.

Director now includes **Perform** for local webcam acting: calibration, face/hand tracking, recorded takes, review and pose/expression baking. Read [webcam capture](docs/capture.md). The optional vision SDK and WASM use Apache 2.0, with pinned official model sources in [the asset record](public/vision/README.md). Posecraft remains MIT.

## Try the demos

The [demo gallery](https://jelizarovas.github.io/posecraft/demos.html) includes WWW after hours, Neon rehearsal, Rusty in the park, a three-dummy drop lab, Zero gravity, and a four-character expression lineup. Demos can be downloaded as JSON and open in their editor where supported. See [the demo guide](docs/demos.md) for controls, limitations and reusable example factories.


Catch also has a [walking-around-obstacles variant](https://jelizarovas.github.io/posecraft/demos.html?obstacles=1#game-of-catch). Studio exposes its [walking area and route budget](docs/navigation-authoring.md). **Motion & website** includes optional [actor depth rendering](docs/renderers.md) and [physical-motion recording into editable clips](docs/physics-baking.md).

[A little handoff](https://jelizarovas.github.io/posecraft/demos.html#a-little-handoff) demonstrates one shared gift, contact-based transfers and attached artwork. Studio can author [moving grip targets and attachment offsets](docs/attachments.md), with contact fade windows and Undo.

## Isometric maps

The [Littlelands map](https://jelizarovas.github.io/posecraft/demos.html#littlelands-map) demonstrates seeded isometric terrain, obstacle-aware movement and object interactions. Its separate [map SDK](docs/map.md) draws only the viewport, with worker pathfinding and save/restore. Map documents can be downloaded from the gallery; map editing is not yet part of character Studio.

## Reusable native workout

[One More Rep](https://jelizarovas.github.io/posecraft/demos.html#gym-routine) now runs native movement mechanisms through a seeded workout director. [Author the same workout](https://jelizarovas.github.io/posecraft/native-studio.html?demo=gym-routine), save its equipment and decisions, or export it as a website. See the [workout contract](docs/workout.md) for named commands, completion events, safe cancellation and current limits.
