# Scene overlays and shared libraries

Several website scenes can share one character. The character is defined once in a content-hashed **library**. Each scene is an **overlay**: its own props, clips, states and behavior, plus references to library parts and joints. `resolveScene(overlay, libraries)` turns an overlay back into an ordinary, complete scene document. The validator, controller, renderer, poster exporter and Studio all receive that complete document, so none of them knows about overlays.

Fixing the hat or a hand in the library fixes it in every scene that inherits that part. A scene that needs a different version of a part keeps a small patch for it, so the shared geometry still comes from the library.

## Files

| File | Contents |
| --- | --- |
| `<id>.library.json` | `{format:"posecraft-library", version:1, id, packs, hash}` |
| `<scene>.overlay.json` | `{format:"posecraft-scene-overlay", version:1, libraries:{id:hash}, scene}` |
| `<scene>.scene.json` | A complete scene the exporter resolved from its overlay and the same libraries, for scenes that are cheaper to ship whole |

`hash` is `contentHash(JSON.stringify(library without hash))`: `h64-` and 16 hex digits from two 32-bit FNV-1a lanes with Murmur mixing. It detects a library that was edited after export or that does not match an overlay. It is not a security boundary. Load overlays and libraries only from your own site.

### Overlay `scene`

`scene` is a scene document in its original key order. Its values are literal, except in `packs`:

- A plain pack object is a scene-only pack.
- `{"$library":"wwwzard.desk","$pack":"keyboard"}` with no other keys copies the whole library pack.
- `{"$library":"wwwzard.character","$pack":"wwzard", ...keys}` derives a pack. The result has exactly the listed keys, in the listed order. Library keys that are not listed are left out. For each key:
  - `{"$inherit":true}` copies the library value at the same path. It may appear at any depth inside an object, for example `"states":{"host-depart-left":{"$inherit":true}, "ready":{...}}`.
  - `joints` and `parts` are ordered arrays. **The array order is the result order**, and part order is paint order and occlusion. Each entry is one of:
    - `"robe-body"`: the library item unchanged.
    - `{"$inherit":"right-sleeve", "spatial":{"morph":{"layers":[...]}}}`: the library item with an [RFC 7386](https://www.rfc-editor.org/rfc/rfc7386) merge patch. Objects merge and keep the library's key order, arrays and other values replace, and `null` removes a key. The id cannot change.
    - An object with an `id` and no `$inherit`: a scene-only joint or part.
  - Any other value is literal.

Keys starting with `$` are reserved, including inside arrays: arrays are literal values, but their items are still checked, so `[{"$inherit":true}]` or `[{"$x":1}]` is an error rather than data. The keys `__proto__`, `constructor` and `prototype` are rejected anywhere in an overlay (scene, pack ids, packs, patches and nested values), so parsed JSON cannot change an object's prototype. `$inherit` reads only the library's own keys, never inherited members such as `toString`. Nesting deeper than 256 levels is rejected. A library `joints` or `parts` item that is not an object is an error naming the pack and index. Every error names the path, for example `Scene overlay packs.wwzard.parts[3]: library has no item "hat-crwn".`, `Scene overlay libraries: library "wwwzard.character" is h64-…, but the overlay was exported against h64-…` and `library "wwwzard.desk" (h64-…) was not supplied`.

The result shares no objects with the overlay or the libraries. For the Wwwzard website scenes it is byte-identical JSON to the original full scene.

## API

```js
// Website (opt-in entry; index.js does not import it)
import {resolveScene, isSceneOverlay} from '@posecraft/runtime/compose';
// Repository, Node, Studio and tools
import {resolveScene, isSceneOverlay, createLibrary, libraryHash, contentHash} from 'posecraft/scene-compose';
import {splitScenes, derivePack} from 'posecraft/scene-overlay-export';
```

- `resolveScene(overlay, libraries)`: `libraries` is an array or an object of library documents. Every library the overlay declares must be supplied with the declared hash; extra libraries are ignored. It is pure and synchronous and does not validate the scene. Pass the result to `assertDocument`, `mountIllustration` or `createIllustrationController`, which validate it.
- `splitScenes(scenes, plan)` builds libraries and overlays from full scenes and throws unless every overlay resolves to its scene's exact JSON. `plan.character` is `{id, pack, base}`. The library keeps the base scene's version of that pack's metadata, `spatial`, `joints` and `parts`, plus the states and clips that every scene has identically. `plan.props` (`{id, packs, base}`) is optional. Its packs are taken whole from the base scene. A scene uses that library only when it has every listed pack **and at least one of them is identical to the base scene's version**; it then derives the other listed packs from the library. Otherwise the scene keeps all of those packs as scene-only packs.

`@posecraft/runtime/compose` adds 1,842 B gzip over the root entry (limit 1,900 B). It was 1,643 B before the prototype-key, array, library-item and depth checks.

## Wwwzard website scenes

```sh
npm run export:portfolio-overlays                      # releases/*.scene.json -> releases/shared/
node tools/export-portfolio-overlays.mjs --from <dir> --out <dir> [--props desk,keyboard,sky] [--resolved stories,projects|none] [--json]
node tools/resolve-scene.mjs <overlay.json> <library.json...> --out <scene.json>
```

The exporter splits all four scenes into `wwwzard.character.library.json`, `wwwzard.desk.library.json` (desk, keyboard, sky, room and screen from Home) and an overlay per scene. It asserts that each overlay resolves to its full scene: deep-equal, byte-identical JSON and the same part order. It also validates each result and prints sizes.

It then writes each scene in one of two forms. `--resolved` (or `exportPortfolioOverlays(scenes, plan, {resolved})`) lists the scenes to ship as complete `<scene>.scene.json` files. The default, `PORTFOLIO_RESOLVED`, is Stories and Projects; Home and Contact ship as overlays. A resolved file is `resolveScene(overlay, libraries)`, not a copy of the input, and must equal the full scene byte for byte. All four scenes still come from one Wwwzard source: `examples/wwzard-artwork.js` builds every scene's character, and the library is split from them on each export. Edit the artwork once, run `npm run export:wwwzard`, `npm run export:portfolio` and `npm run export:portfolio-overlays`, and the library, the overlays and the resolved files all change. The exporter writes only the libraries that an overlay-form scene needs and removes the other form of each scene from the output directory. `--resolved none` writes four overlays.

`npm run build` copies `releases/shared/` into `dist/releases/portfolio/shared/`. It fails unless each scene has exactly one form there and that form resolves to, or equals, the full scene beside it. `pack:runtime` and `release:prealpha` regenerate the files.

Measured on the repository's release scenes (gzip level 9, each file compressed separately):

| File | Bytes | Gzip |
| --- | ---: | ---: |
| `wwwzard.character.library.json` | 28,796 | 7,395 |
| `wwwzard.desk.library.json` | 35,626 | 7,545 |
| `wwwzard.overlay.json` (Home) | 109,569 | 16,016 |
| `wwwzard-contact.overlay.json` | 69,312 | 12,697 |
| `wwwzard-stories.overlay.json` (not shipped by default) | 25,017 | 5,510 |
| `wwwzard-projects.overlay.json` (not shipped by default) | 25,560 | 6,193 |
| `wwwzard-stories.scene.json` | 30,685 | 6,663 |
| `wwwzard-projects.scene.json` | 34,669 | 8,098 |

Per visitor path, each file is loaded once and libraries are cached between scenes. A path that loads any overlay also loads `@posecraft/runtime/compose` (1,842 B gzip at the default zlib level, as `npm run test:runtime-consumer` measures). Every path also pays the root entry's cost for `options.controller` (it added 123 B gzip when introduced; the hardened mount is 46 B smaller than that version). That cost is inside the root website budget, not in these figures.

| Visitor path | Default files | Default + compose.js | All four as overlays + compose.js | Full scenes | Default vs full |
| --- | ---: | ---: | ---: | ---: | ---: |
| Home only | 30,956 | 32,798 | 32,798 | 30,316 | +2,482 |
| Home + Contact | 43,653 | 45,495 | 45,495 | 54,447 | −8,952 |
| All four | 58,414 | 60,256 | 57,198 | 69,208 | −8,952 |
| Contact only | 27,637 | 29,479 | 29,479 | 24,131 | +5,348 |
| Stories only | 6,663 | 6,663 | 14,747 | 6,663 | 0 |
| Projects only | 8,098 | 8,098 | 15,430 | 8,098 | 0 |

The default keeps the Home + Contact saving and removes the Stories and Projects penalties (+8,084 and +7,332 B as overlays). A visitor who opens all four pays 3,058 B more than with four overlays, because Stories and Projects no longer reuse the cached character library. Home alone and Contact alone still cost more than their full scenes. If most visits open only one of them, ship those as resolved scenes too.

## Mounting

```js
import {mountIllustration, createIllustrationController} from '@posecraft/runtime';
import {illustrationFeatures} from '@posecraft/runtime/features';
import {resolveScene} from '@posecraft/runtime/compose';

const scene = resolveScene(overlay, [character, desk]);
// Optional: build the controller in idle time, then mount without validating, cloning or compiling.
const controller = createIllustrationController(scene, illustrationFeatures);
const player = mountIllustration(host, scene, {...illustrationFeatures, controller});
// player.dispose() also disposes controller.
```

`options.controller` contract:

- It must come from `createIllustrationController` (or `new IllustrationController`) with **the same scene object** passed to `mountIllustration`. Do not mutate that scene between building the controller and mounting it. The controller has already validated and cloned it, and the mount, renderer, pointer and bottle hooks and scroll bindings all use `controller.document`.
- Its providers must equal the mount's providers **in both directions**: every provider key on either side must hold the identical value on the other. Mount-only options (`mountPointers`, `mountBottleControls`, `mountRenderer`, `host`, `scroll`, `label`, `autoplay`, `hostMotion`, `onEvent`, `onError`) and the `checkpoints` and `reducedMotion` options are not providers; the controller ignores them, so passing the same options object to both calls works.
- Its step rate must equal the mount's effective `stepRate` (120 when omitted). A mount `stepRate` that is not the controller's integer, such as `0`, `null` or `'120'`, is rejected.
- It must be an `IllustrationController` instance and fresh: never stepped (`time` and the sub-step `accumulator` are 0), not paused, never mounted and not disposed. Every mount clears `controller.source`, and `dispose()` is permanent (`play()` on a disposed controller does nothing), so a controller that belongs to a live or disposed player cannot be mounted again.
- Otherwise the mount throws `Invalid options.controller.` and leaves the controller untouched. Any provided value other than `undefined`, including `null`, `false` or a look-alike object, is validated and rejected the same way.
- `checkpoints` is a construction option; the mount ignores it when a controller is supplied. `mountRenderer`, `host`, `scroll` and the other mount options work as usual. The default `scroll` is `controller.document.scroll`.
- The scroll config and source are validated before anything renders. An invalid one throws without touching the host's existing children (a poster or fallback) or the supplied controller.
- The mount applies its own `reducedMotion` policy to the controller, so the controller need not be built with it. Its first frame and later steps equal those of a mount that builds its own controller. Calls recorded on the controller before mounting (`setInput`, `dispatch`, `interact`, `setVariable`, `fluidInput`) are kept when neither the controller nor the mount uses reduced motion; the first frame then equals a fresh mount followed by the same calls. **When either uses reduced motion and the controller has recorded calls, the mount refuses it** (`Invalid options.controller.`, controller untouched), because reduced motion settles each call differently (it steps on `setInput`, and coalesced fluid commands and speech requests would not replay faithfully). Under reduced motion, make those calls on the player after mounting: input set before the first frame paints synchronously.
- **Ownership passes to the player.** `player.dispose()` disposes the controller. **If the mount fails after accepting the controller** (the renderer or a pointer or bottle hook throws), it disposes everything it created, including the controller, and rethrows. A controller is not reusable after a failed mount; build a new one. A controller the mount built itself is disposed the same way.
- It added 123 B gzip to the root entry when introduced. The second hardening pass (permanent disposal, instance and sub-step checks, scroll validation before rendering through the same `checkScrollOptions` that `mountScrollBindings` uses, and refusing a reduced-motion controller with recorded calls) adds 113 B. The root entry plus `features` and the reference Wwwzard scene measure 102,265 of 102,400 B gzip; `compose.js` is 1,842 of 1,900 B.

Measured in headless Edge on a desktop for the resolved scenes, median of 7 runs:

| Scene | Resolve | Build controller | Mount, own controller | Mount, prebuilt |
| --- | ---: | ---: | ---: | ---: |
| Home | 7.7 ms\* | 7.7 ms | 11.3 ms | 3.7 ms |
| Contact | 3.1 ms\* | 5.9 ms | 9.6 ms | 3.8 ms |
| Stories | 1.0 ms\* | 1.5 ms | 3.0 ms | 1.6 ms |
| Projects | 0.8 ms\* | 1.5 ms | 3.7 ms | 1.9 ms |

\* A single first run, which includes JIT warm-up. Physical-phone timings were not measured.

## Posters

Posters accept any complete scene, so `exportScenePoster(resolveScene(overlay, libraries))` produces the same bytes as the poster of the full scene. `test/scene-compose.test.js` checks this for all four scenes.

## Studio

Studio opens and saves complete scenes. A resolved overlay is a complete scene, so it opens, edits, saves and exports like any other. Standalone full-scene export (**Export website illustration**) is unchanged. **Open project** refuses an overlay, library or saved set and points to **Open shared scenes**.

### Shared scene sets

**More › Open shared scenes…** takes several files at once: libraries, overlays (named `<scene>.overlay.json`) or a saved set. Resolved `.scene.json` files in the selection are skipped, so an export folder reopens as is. Studio refuses the selection unless every overlay resolves against the supplied libraries with matching hashes to a valid scene. A **Shared scenes** bar then lists the scenes, the libraries the active scene uses (with how many scenes use each and its hash) and these controls:

- **Scene**: the scene being edited. Studio loads the overlay resolved against the libraries; every Studio tool edits it as an ordinary scene. Switching scenes first commits uncommitted edits to the selected target.
- **Edits go to**:
  - **This scene only (overlay patch)**: the edit is written into this scene's overlay. Changed joints and parts become `{"$inherit":"id", ...merge patch}`, unchanged values stay `{"$inherit":true}` at any depth, and other overlays and the libraries do not change.
  - **Shared library (every scene)**: only edits of values this scene *inherits* from a library go to the library: a `{"$inherit":true}` value, a joint or part listed by id, or a key of an inherited item that its merge patch does not set. Values the overlay sets itself (literals, arrays, patched keys and scene-only items) stay in the overlay at every depth, so a scene's own array or field never leaks into the library. New keys and new joints or parts are added to the library (new items after their predecessor). Library values are written literally, so `null` stays a value. A deletion removes the value from the library and the other overlays' `{"$inherit":true}` references to it (their own keys stay), so it reaches every scene. A joint or part another overlay lists by id alone is inherited, so the deletion drops it from that list too. Deleting one that another overlay has its own patch for is refused with that scene and path, so the patch is never discarded silently: delete it from the library while editing that scene (it inherits the item, and scenes inheriting every part follow), or remove it there first (**This scene only**) and then delete it from the library. A derived pack whose listed keys were all deleted becomes an empty literal pack, never a whole-pack reference. The library is restamped (`libraryHash`), and every overlay that references it gets the new hash. When part of the edit stayed in the overlay, Studio says so. A library commit does not record Studio's `revision` bump.
- **Commit edits**: commit now. If switching scenes or closing the set cannot commit, Studio asks whether to stay (the edits remain uncommitted) or leave, in which case the edited scene is downloaded as `<scene>-uncommitted.posecraft.json` first. A commit that would leave any scene unresolvable or invalid (for example pointing a shared state at a clip another scene lacks) is refused with the scene and path, and nothing changes. The edited scene's overlay must resolve to exactly the edited document.
- **Save set**: downloads `<library>.posecraft-shared.json`, `{format:"posecraft-shared-scenes", version:1, libraries:[...], overlays:{scene:overlay}}`. It holds the library and overlay documents unchanged; it is a container for reopening, not a scene format.
- **Export files**: writes `<id>.library.json`, `<scene>.overlay.json` and the resolved `<scene>.scene.json` for every scene, serialized as the portfolio exporter writes them, to a chosen folder (or as downloads without the folder picker). Each overlay is resolved from its serialized text and validated before anything is written.
- **Close set**: returns to ordinary scene editing. An unsaved set is downloaded as a backup first, as it is when another project or demo replaces the scene.

The set, the active scene and the target are kept with the recovery draft, so a reload resumes them. A recovery set that no longer matches the draft is downloaded as a backup (if unsaved) before it is dropped.

API (Studio, Node and tools; not part of a website bundle):

```js
import {openSharedScenes,resolveSharedScene,commitSharedSceneEdit,saveSharedScenes,exportSharedScenes} from 'posecraft/scene-overlay-authoring';
const {workspace}=openSharedScenes([{name:'wwwzard.character.library.json',doc},...]);
const {workspace:next,changedLibraries,changedScenes,sceneOnly}=commitSharedSceneEdit(workspace,'wwwzard',editedScene,{target:'library'});
const files=exportSharedScenes(next); // {'wwwzard.character.library.json': text, 'wwwzard.overlay.json': text, 'wwwzard.scene.json': text, ...}
```

It reuses `resolveScene`, `libraryHash` and `derivePack`. Studio passes `deep: true`, which compares values ignoring object key order everywhere: every equal value inside a changed map entry becomes `{"$inherit":true}`, however short (the exporter's 16-character threshold applies only without `deep`); a joint or part equal in content to the library item is listed by id, never as an empty patch; a patched item stays inherited when the merge lists its keys in another order; and a pack with no keys derives to an empty literal pack. Without `deep` the exporter is unchanged and its output byte-identical. Studio also compares scenes ignoring object key order. `rebaseOverlay(overlay, libraries, name)` updates an overlay for changed libraries. Scene names and library ids are kept in maps without a prototype, and every library in a set is validated (format, version, id, packs and hash), including libraries no overlay uses.

**Limitations.** The repository's Wwwzard files are generated from `examples/wwzard-artwork.js`; `npm run export:portfolio-overlays` re-splits them from full scenes and replaces a Studio-edited library and overlays. Studio edits are a separate source until the artwork source is edited to match. A library commit cannot add a new pack to a library or move a scene-only pack into one. A new key added in library mode is added to the library but reaches other scenes only where their overlay inherits the containing value; a changed order of library parts stays in the edited scene. Export marks the set saved only if nothing was committed while it wrote, and a recovery restore that finishes after the draft was replaced backs the set up instead of reattaching it. Undo after a commit does not uncommit: the undone state shows as a new uncommitted edit. Only the four Wwwzard scenes have been exercised; a second character's library has not. A library joint or part that every scene has removed with **This scene only** stays in the library, because no scene shows it to delete; it is not drawn anywhere but still ships in the library file.

## Evidence

- `node --test test/scene-compose.test.js`: byte-identical round trips for all four scenes, including the portfolio repository's copies when present; one library edit reaches every scene; hash mismatches and malformed overlays; independence from inputs; identical posters; `options.controller` frames, reduced motion (including input set before mount), ownership, disposal, live-controller remount, effective step rate, two-way provider match, stepped and paused controllers, failed mounts and scroll bindings against `controller.document`; prototype keys, inherited members, reserved keys in arrays, malformed library items and depth limits with path-named errors, plus a seeded fuzz of hostile keys; and the exporter's resolved and overlay forms.
- `npm run test:scene-compose` (Edge, built package): for all four scenes, the full scene and the resolved scene mounted with a prebuilt controller must have identical DOM and PNG bytes in light and dark. This holds at t = 0 and after 0.5 s and 3 s of 240 Hz steps. It also holds for every Wwwzard clip at five times (occlusion), through behavior sequences (Home laptop and visitor; Contact compose, typing with keyboard variables, sending and sent; Stories visitor and page turn; Projects visitor and repeated `inspect-project`, the event the model click sends), and under reduced motion. The test also checks that the theme and each behavior sequence change the frame, so the comparisons are not vacuous. `PORTFOLIO_SCENES=<dir>` runs it on a website's files.
- `node --test test/scene-overlay-authoring.test.js`: opening the Home and Contact overlays with both libraries; a shared hat-part edit committed to the library reaches both scenes, restamps the hash in the library and both overlays and leaves the desk library unchanged; a Contact-only edit is stored as `{$inherit:"hat-crown",fill}` and changes nothing else; save, reopen and export round trips; scene-only values staying in the overlay; refused edits that would break another scene; stale hashes, missing libraries and duplicate scenes; review regressions on the shipped files: library deletions from Contact (an explicitly listed part, a shared state Home inherits, every desk pack), a new part reported as shared, Contact's overridden `right-sleeve` morph layers and Contact-only `right-hand` layers never reaching the library, an overridden transition inside a shared state staying in Contact, `null` kept as a value, prototype-named scenes and invalid set libraries.
- `npm run test:shared-scenes` (Edge, Studio on `POSECRAFT_URL`, default port 5322): the same flow through the Studio UI with real pivot edits on the head joint (library commit from Home, overlay commit from Contact), reload recovery, **Save set**, **Export files** (verified in Node: hashes, resolved files equal their overlays resolved, Home unaffected by the Contact patch) reopening the saved set in a fresh profile, a commit during a held export keeping the set unsaved, a recovery restore held until after a project import backing the set up instead of reattaching it, a held open overtaken by a project import not replacing it, a failed open not cancelling a pending restore, and an open over a restored unsaved set downloading it first.
- `npm run test:runtime-consumer`: the installed package resolves the four overlays, keeps `compose.js` out of `index.js`, and mounts with a prebuilt controller (first frame, playback, reduced motion, remount rejection and disposal).
