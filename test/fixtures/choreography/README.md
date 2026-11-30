# Choreography reference traces

Captured from the bespoke baseline (`src/ensemble.js` `CampfireEnsemble`, `examples/game-demo.js` host quest) at `refresh/demo-pages` 9c60068, before the campfire and corner shop move to authored behavior graphs.

These files are **reference envelopes for review, not exact-match oracles.** The migration may change random draw order and tick timing. The tests do not compare against these files. They assert behavioural invariants (`test/ensemble*.test.js`, `test/actor-behaviors.test.js`, `test/campfire*-browser.mjs`, `test/game-demo-browser.mjs`). Use the traces to compare orders, phase durations, frequencies and contact distances side by side.

| File | Contents |
|---|---|
| `campfire-forced.json` | One trace per forced scenario (`forcedScenarios` in `test/helpers/choreography.js`): share, missed share, friend calls out, close handoff, interrupted share, meteor, unobserved meteor, burn, doze, conversation, fire out (default and 1 s recovery), retired relighter, two fire-out cycles, food throw, face shoo. |
| `campfire-natural.json` | 300 s of unprompted evening for seeds 20260917, 1, 2, 3, 7 and 42, each with a `summary` (counts, per-minute rates, share pairs/outcomes, worst transfer contact). |
| `corner-shop-quest.json` | Ordered controller completions and host-visible state for the repair quest (sign click → arrive → inspect → react → dialogue → ack → light → friend → open), captured in Edge with the worker controller. |

Each campfire trace records:

- `events`: `{t, type, actors, detail?}` in time order.
- `share`: changes of phase, owner or noticed state.
- `shares`: one entry per share, with phase start times, observer, `foodJump` at the offer start and `end`.
- `fire`: changes of `lit`, phase, helper and scene-graph state.
- `ownership`: owner changes with projected sharing-hand distances. `contact` is the larger of the last frame before the change and the first frame after it.
- `displacements`: intervals when a camper left the seat, with the maximum distance and a sparse path. `to: null` means the camper was still away when recording stopped.
- `activities`: `[t, actor, activity]` changes (forced scenarios only).

Regenerate the traces, or compare current behaviour with them:

```sh
node tools/capture-choreography.mjs            # campfire traces
node tools/capture-choreography.mjs --check    # print current vs baseline summaries
POSECRAFT_URL=http://127.0.0.1:5402 node tools/capture-choreography.mjs --shop-only   # corner shop (needs a dev server)
```

After the migration, update the adapter functions in `test/helpers/choreography.js` (`observeCampfire`, `sharingHands`, `setRecoveryDelay`) and `test/helpers/campfire-page.mjs` so they read the new frame shape. Do not re-capture over these files: keep them as the baseline record. Write new captures under a different name.
