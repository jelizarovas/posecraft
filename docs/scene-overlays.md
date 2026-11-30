# Scene overlays and shared libraries

Several website scenes can share one character. The character is defined once in a content-hashed **library**. Each scene is an **overlay**: its own props, clips, states and behavior, plus references to library parts and joints. `resolveScene(overlay, libraries)` turns an overlay back into an ordinary, complete scene document. The validator, controller, renderer, poster exporter and Studio all receive that complete document, so none of them knows about overlays.

Fixing the hat or a hand in the library fixes it in every scene that inherits that part. A scene that needs a different version of a part keeps a small patch for it, so the shared geometry still comes from the library.

## Files

| File | Contents |
| --- | --- |
| `<id>.library.json` | `{format:"posecraft-library", version:1, id, packs, hash}` |
| `<scene>.overlay.json` | `{format:"posecraft-scene-overlay", version:1, libraries:{id:hash}, scene}` |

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

Keys starting with `$` are reserved. Every error names the path, for example `Scene overlay packs.wwzard.parts[3]: library has no item "hat-crwn".`, `Scene overlay libraries: library "wwwzard.character" is h64-…, but the overlay was exported against h64-…` and `library "wwwzard.desk" (h64-…) was not supplied`.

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
- `splitScenes(scenes, plan)` builds libraries and overlays from full scenes and throws unless every overlay resolves to its scene's exact JSON. `plan.character` is `{id, pack, base}`. The library keeps the base scene's version of that pack's metadata, `spatial`, `joints` and `parts`, plus the states and clips that every scene has identically. `plan.props` (`{id, packs, base}`) is optional. Its packs are taken whole from the base scene, and a scene uses that library only when it has every listed pack.

`@posecraft/runtime/compose` adds 1,643 B gzip over the root entry (limit 1,900 B).

## Wwwzard website scenes

```sh
npm run export:portfolio-overlays                      # releases/*.scene.json -> releases/shared/
node tools/export-portfolio-overlays.mjs --from <dir> --out <dir> [--props desk,keyboard,sky] [--json]
node tools/resolve-scene.mjs <overlay.json> <library.json...> --out <scene.json>
```

The exporter writes `wwwzard.character.library.json`, `wwwzard.desk.library.json` (desk, keyboard, sky, room and screen from Home) and an overlay per scene. It asserts that each overlay resolves to its full scene: deep-equal, byte-identical JSON and the same part order. It also validates each result and prints sizes. `npm run build` copies `releases/shared/` into `dist/releases/portfolio/shared/` and fails if an overlay no longer resolves to the full scene beside it. `pack:runtime` and `release:prealpha` regenerate the overlays.

Measured on the repository's release scenes (gzip level 9, each file compressed separately):

| File | Bytes | Gzip |
| --- | ---: | ---: |
| `wwwzard.character.library.json` | 28,796 | 7,395 |
| `wwwzard.desk.library.json` | 35,626 | 7,545 |
| `wwwzard.overlay.json` (Home) | 109,569 | 16,016 |
| `wwwzard-contact.overlay.json` | 69,312 | 12,697 |
| `wwwzard-stories.overlay.json` | 25,017 | 5,510 |
| `wwwzard-projects.overlay.json` | 25,560 | 6,193 |

| Visitor path | Shared gzip | Full scenes gzip | Difference |
| --- | ---: | ---: | ---: |
| Home only | 30,956 | 30,316 | +640 |
| Home + Contact | 43,653 | 54,447 | −10,794 |
| All four | 55,356 | 69,208 | −13,852 |
| Contact only | 27,637 | 24,131 | +3,506 |
| Stories only | 12,905 | 6,663 | +6,242 |
| Projects only | 13,588 | 8,098 | +5,490 |

Each library is loaded once per visit and cached for the next scene. A visitor who opens one scene pays for library content that scene does not use, such as the other scenes' sleeves and hands. Only the character library is loaded on Stories and Projects.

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

- It must come from `createIllustrationController` (or `new IllustrationController`) with **the same scene object** passed to `mountIllustration`, the same providers (every provider key given to the mount must be identical on the controller) and the same `stepRate`. It must not have been mounted or disposed. Otherwise the mount throws `options.controller: use a new controller of this document, providers and stepRate.`
- `checkpoints` is a construction option; the mount ignores it when a controller is supplied. `mountRenderer`, `host`, `scroll` and the other mount options work as usual.
- The mount applies its own `reducedMotion` policy to the controller, so the controller need not be built with it. Its first frame and later steps equal those of a mount that builds its own controller. Inputs set on the controller before mounting are kept.
- **Ownership passes to the player.** `player.dispose()` disposes the controller. A controller can be mounted once. Disposing it yourself first makes the mount throw.
- It adds 123 B gzip to the root entry.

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

Studio opens and saves complete scenes. A resolved overlay is a complete scene, so it opens, edits, saves and exports like any other. Standalone full-scene export (**Export website illustration**) is unchanged. If you open an overlay or a library file, Studio refuses it with a message naming its libraries and the `tools/resolve-scene.mjs` command.

**Not yet supported:** editing the shared character library in Studio and saving the edit back to the library and every overlay. Until then, edit a resolved scene, export the full scenes and rerun `npm run export:portfolio-overlays`. Edits to inherited parts then move into the library through the base scene (Home). Edits made in other scenes become per-scene patches.

## Evidence

- `node --test test/scene-compose.test.js`: byte-identical round trips for all four scenes, including the portfolio repository's copies when present; one library edit reaches every scene; hash mismatches and malformed overlays; independence from inputs; identical posters; and `options.controller` frames, reduced motion, ownership, disposal and rejection.
- `npm run test:scene-compose` (Edge, built package): for all four scenes, the full scene and the resolved scene mounted with a prebuilt controller must have identical DOM and PNG bytes in light and dark. This holds at t = 0 and after 0.5 s and 3 s of 240 Hz steps. It also holds for every Wwwzard clip at five times (occlusion), through behavior sequences (Home laptop and visitor; Contact compose, typing with keyboard variables, sending and sent; Stories visitor), and under reduced motion. The test also checks that the theme and each behavior sequence change the frame, so the comparisons are not vacuous. `PORTFOLIO_SCENES=<dir>` runs it on a website's files.
- `npm run test:runtime-consumer`: the installed package resolves the four overlays, keeps `compose.js` out of `index.js`, and mounts with a prebuilt controller (first frame, playback, reduced motion, remount rejection and disposal).
