# Posecraft runtime

Pre-alpha playback for authored 2D living illustrations. The package contains the shared animation engine and SVG/Canvas rendering. Studio, demos, character artwork, physics and native 3D are separate.

## Install the local pre-alpha

```sh
npm install ./posecraft-runtime-0.1.0-alpha.9.tgz
```

The archive is the installable release artifact. It does not require this repository, Vite, a hosted service or an account at playback time. No npm registry release has been made yet.

## Website integration

Export a scene JSON file from Studio and serve it with your website. Do not load untrusted project documents from arbitrary visitors.

```js
import { mountIllustration, assertDocument } from '@posecraft/runtime';
import { illustrationFeatures } from '@posecraft/runtime/features';

const response = await fetch('/illustrations/wwwzard.scene.json');
if (!response.ok) throw new Error(`Scene request failed: ${response.status}`);
const scene = assertDocument(await response.json());
const host = document.querySelector('#wwwzard');
const player = mountIllustration(host, scene, {
  ...illustrationFeatures,
  label: 'Wwwzard at work',
  onError: error => console.error(error),
});

document.querySelector('#open-laptop').onclick = () => player.dispatch('open-laptop');
document.querySelector('#close-laptop').onclick = () => player.dispatch('close-laptop');
// During route/component cleanup:
// player.dispose();
```

```css
#wwwzard { width: 100%; aspect-ratio: 1; }
#wwwzard svg, #wwwzard canvas { display: block; width: 100%; height: 100%; }
```

Use the scene's `bounds.width / bounds.height` for the host aspect ratio. The host must have a nonzero size. Mount after the host exists in the browser. Imports and `renderSVG` are safe on a server; browser mounting needs a DOM.

`mountIllustration` is synchronous. Host calls such as `setInput`, `setVariable` and `dispatch` render on the next animation frame while the scene plays, so driving an input from a tween does not drop animation time. The scene clock advances in fixed steps, 120 per second by default; pass `stepRate: 240` to advance every frame on displays faster than 120 Hz, at about twice the simulation cost. It supplies the behavior and pointer providers. It returns a player with `dispatch`, `setVariable`, `setInput`, `play`, `pause`, `reset`, `seek`, `previewClip`, `clearPreview`, `controller` and `dispose`.

To keep the mount itself DOM-only, build the controller ahead of time, for example in `requestIdleCallback`, and pass it as `controller`: `mountIllustration(host, scene, {...illustrationFeatures, controller: createIllustrationController(scene, illustrationFeatures)})`. It must come from the same scene object (unmutated since), with identical providers and the mount's effective `stepRate`, and must be fresh: not stepped, paused, mounted or disposed. Otherwise the mount throws `Invalid options.controller.` The controller ignores mount-only options, so the same options object works for both calls. An invalid `scroll` config or source throws before anything renders, leaving the host's existing children intact. The player owns it: `player.dispose()` disposes it, and so does a mount that fails after accepting it. Scenes that share a character can ship as overlays plus shared libraries; see [scene overlays](https://github.com/jelizarovas/posecraft/blob/main/docs/scene-overlays.md).

Reduced motion follows the system preference by default. Hidden and offscreen hosts suspend the animation clock. Set `autoplay: false` to start paused. For a static accessible fallback, render an illustration image alongside your page content rather than relying on animation to convey essential information.

## React

React is an optional peer dependency. Plain browser imports do not load it.

```jsx
import { useRef } from 'react';
import { PosecraftIllustration } from '@posecraft/runtime/react';
import { illustrationFeatures } from '@posecraft/runtime/features';

export function Wwwzard({ scene }) {
  const illustration = useRef(null);
  return <>
    <PosecraftIllustration ref={illustration} scene={scene} features={illustrationFeatures} label="Wwwzard at work" />
    <button onClick={() => illustration.current?.dispatch('open-laptop')}>Open laptop</button>
  </>;
}
```

Pass `features` with every provider the scene needs, spread from the [opt-in entries](#opt-in-feature-entries) below: `illustrationFeatures` for motion layers, contacts and actor behaviors (every Wwwzard scene uses it), and the objects, prop-games, fluid, kernel and locomotion providers for scenes that use them. Add `mountRenderer` from `@posecraft/runtime/canvas` for Canvas scenes. Without a required provider, mounting reports a missing-provider error. Keep `scene` and `features` referentially stable, such as an imported JSON document or a memoized fetch result. Replacing it remounts playback. The adapter disposes playback on unmount and React Strict Mode cleanup. It is a client component in frameworks that distinguish server and client components.

## Supported pre-alpha scope

The built-in providers cover animated 2D actors, clips, path deformation, animated depth, action interruption, scene behaviors, pointer events, scrolling, lighting and emitters. The root entry bundles the SVG renderer so SVG-only sites do not pay for Canvas code; scenes with `renderer: 'canvas'` opt into `@posecraft/runtime/canvas` (`mountRenderer`, `mountCanvas`, `renderCanvas`, `evaluateDrawing`). `supportsIllustration(scene, features)` checks the provider requirements of an already valid document. Call `assertDocument` for JSON validation.

### Opt-in feature entries

Optional capabilities ship as separate subpath entries so sites only download what their scenes use. Spread the needed frozen provider objects into `mountIllustration`, `createIllustrationController`, `supportsIllustration` or the React `features` prop:

| Subpath | Frozen provider | Provides | Named exports | Added gzip (measured / limit) |
|---|---|---|---|---|
| `@posecraft/runtime` (root) | — | Scene validation, illustration controller, SVG rendering, `mountIllustration` | See `index.d.ts` | 77,566 B / 82,850 B (whole entry) |
| `@posecraft/runtime/features` | `illustrationFeatures` | `contactSolver`, `motionLayerSolver`, `actorBehaviorFactory` | `applyMotionLayers`, `ActorBehaviorRuntime` | 201 B / 250 B |
| `@posecraft/runtime/canvas` | — | `mountRenderer` for `renderer: 'canvas'` | `mountRenderer`, `mountCanvas`, `renderCanvas`, `pickDrawing`, `drawingViewport`, `evaluateDrawing`, `CanvasCapabilityError` | 8,308 B / 9,150 B |
| `@posecraft/runtime/react` | — | React adapter (optional peer `react`) | `PosecraftIllustration` | 584 B / 650 B |
| `@posecraft/runtime/animation` | — | Low-level skeletal API for custom rigs | `AnimationController`, interpolation, forward kinematics, two-bone IK | 230 B / 250 B |
| `@posecraft/runtime/objects` | `objectFeatures` | `objectFactory` | `SceneObjects`, `objectGrip`, `validateObjectCommand`, `objectEventPayload` | 3,663 B / 4,050 B |
| `@posecraft/runtime/prop-games` | `propGameFeatures` | `objectFactory`, `gameFactory` (includes objects) | `PropGameRuntime`, `predictIntercept` | 10,437 B / 11,500 B |
| `@posecraft/runtime/fluid` | `fluidFeatures` | `fluidFactory`, `mountBottleControls` | `BottleFluid`, `mountBottleControls`, `BottleMotionSignal`, `polygonArea`, `clipWaterPolygon`, `waterSurface` | 9,022 B / 9,950 B |
| `@posecraft/runtime/kernel` | `kernelFeatures` | `kernelFactory`, `gazeFactory`: roles, reservations, broadcasts, timers, command completions, speech, switchable contacts, gaze | `BehaviorKernel`, `GazeRuntime`, `validateKernelDocument`, `assertKernelDocument` | 11,173 B / 11,350 B |
| `@posecraft/runtime/locomotion` | `locomotionFeatures` | `locomotionFactory` (use with `kernelFeatures`) | `LocomotionRuntime`, `validateLocomotion`, `assertLocomotion` | 7,050 B / 7,700 B |
| `@posecraft/runtime/state` | `stateFeatures` | `gameState` for `controller.snapshot()` / `restore()` | `captureGameState`, `restoreGameState`, `validateGameState`, `gameSceneSignature` | 5,811 B / 6,000 B |
| `@posecraft/runtime/compose` | — | Resolve a scene overlay and its shared, content-hashed libraries into a full scene before mounting | `resolveScene`, `isSceneOverlay`, `libraryHash`, `contentHash` | 1,842 B / 1,900 B |
| `@posecraft/runtime/sprite-puppet` | — | Standalone sprite-puppet playback with shared decoded atlases | `mountSpritePuppet`, `validateSpritePuppet`, `compileSpritePuppet`, `sampleSpritePuppet`, `drawSpritePuppet`, `drawSpriteFrame`, `spriteAtlasDimensions`, `spriteAtlasCacheStats`, `createSpritePuppetEmbed` and lower-level draw-list helpers | 10,729 B / 12,000 B |

**Added gzip** is the gzip size an entry adds on top of the root entry, as measured by `npm run test:runtime-consumer` (`packages/runtime/test/consumer.mjs`), which fails above the limit. Figures are for this release build. The root entry plus `features` and the reference Wwwzard scene must stay within 100 KiB gzip; it measured 102,265 of 102,400 B.

```js
import { mountIllustration, supportsIllustration } from '@posecraft/runtime';
import { illustrationFeatures } from '@posecraft/runtime/features';
import { objectFeatures } from '@posecraft/runtime/objects';

const providers = { ...illustrationFeatures, ...objectFeatures };
if (!supportsIllustration(scene, providers)) throw new Error('Unsupported scene');
const player = mountIllustration(host, scene, providers);
```

For autonomous prop-game scenes (such as catch), `propGameFeatures` already includes `objectFactory`:

```js
import { mountIllustration } from '@posecraft/runtime';
import { propGameFeatures } from '@posecraft/runtime/prop-games';

const player = mountIllustration(host, catchScene, { ...propGameFeatures });
```

For bottle-fluid scenes, `fluidFeatures` installs both the liquid simulation and pointer/keyboard/device-motion controls (`player.fluidInput`, `player.enableMotion`, `player.disableMotion`):

```js
import { mountIllustration } from '@posecraft/runtime';
import { fluidFeatures } from '@posecraft/runtime/fluid';

const player = mountIllustration(host, bottleScene, { ...fluidFeatures });
```

Scenes that declare `graph-*` capabilities need `kernelFeatures`. The root `assertDocument` keeps a size-budgeted check for these scenes (each construct needs its declared capability); call `assertKernelDocument(scene)` from `@posecraft/runtime/kernel` to report every kernel error up front. The kernel also validates when it is constructed, before playback:

```js
import { mountIllustration, assertDocument } from '@posecraft/runtime';
import { kernelFeatures, assertKernelDocument } from '@posecraft/runtime/kernel';
import { locomotionFeatures } from '@posecraft/runtime/locomotion';

const scene = assertKernelDocument(assertDocument(await response.json()));
const player = mountIllustration(host, scene, { ...kernelFeatures, ...locomotionFeatures });
player.controller.subscribe(event => { if (event.type === 'actor.speech.requested') showBubble(event); });
player.dispatch('speech.continued', { id: 'greeting' });
```

### Sprite puppets

Sprite puppets (`posecraft-sprite-puppet` v1 documents) ship as a separate opt-in entry (`@posecraft/runtime/sprite-puppet`) that the root `@posecraft/runtime` entry never imports. Use a website-packed puppet atlas (for example `examples/characters/porch-zombie.web.puppet.json`, 7.0 MiB decoded RGBA instead of the 16.9 MiB Studio authoring atlas). Multiple embeds referencing the same `atlas.src` share one decoded `HTMLImageElement` and one skinned-tile cache, releasing the shared entry when the last embed disposes:

```js
import { mountSpritePuppet, validateSpritePuppet } from '@posecraft/runtime/sprite-puppet';

const response = await fetch('/puppets/porch-zombie.web.puppet.json');
if (!response.ok) throw new Error(`Puppet request failed: ${response.status}`);
const puppet = validateSpritePuppet(await response.json());
const player = mountSpritePuppet(document.querySelector('#zombie'), puppet, {
  label: 'Four on the Porch',
  onError: error => console.error(error),
});
await player.ready;
// Controls: player.play(), player.pause(), player.seek(seconds), player.setOverrides(values, focus), player.dispose()
```

`mountSpritePuppet` follows system `prefers-reduced-motion` by default, suspends playback when hidden or scrolled offscreen, accepts either a container element or an existing `<canvas>`, and cleans up observers, listeners and shared atlas references on `dispose()`. Inspect active shared atlases with `spriteAtlasCacheStats()` or generate starter embed markup with `createSpritePuppetEmbed(puppet, { puppetURL })`.

Game bindings, physical actor modes and ensembles are outside the built-in package scope. Unsupported scenes fail explicitly; they do not silently lose their behavior. Existing advanced integrations can supply `IllustrationProviders` through the mount/controller options.

`createIllustrationController`, `IllustrationController`, `renderSVG` and `mountRenderer` support Studio previews and custom hosts. A custom host owns clock, visibility, reduced motion and disposal; prefer `mountIllustration` for website use.

`@posecraft/runtime/animation` preserves the low-level `AnimationController`, interpolation, forward kinematics and two-bone IK exports for existing custom rigs. It contains the same shared implementation, with no Studio or scene assets.

Scene documents use schema version 1. Pin runtime version `0.1.0-alpha.9` and test scene playback before upgrading.

## Material lighting

Saved `scene.materialLighting` settings shade existing fills and gradients in both SVG and Canvas. The weight and light gains read authored pose channels; an inverted lid channel can extinguish a screen light. Studio edits and exports these bindings. The runtime supports at most two sources and adds no filters or extra paths. Numeric input layers require `applyMotionLayers` from the optional features entry. The host owns its theme preference and sends input values without remounting the scene.
