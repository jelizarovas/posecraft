# Actor decision graphs

`scene.actorBehaviors` gives up to 32 actors their own variables, timers and seeded branches. Each actor has at most one graph. The scene-wide graph still coordinates shared events. Actor graphs use the existing state, edge, handler and effect format; they do not introduce executable expressions into scene files.

Each saved entry has an `id`, an `actor`, a `graph`, and optional `sensors`, `rates` and `outputs`:

```js
{
  id: 'ona-attention', actor: 'ona',
  sensors: [{ variable: 'engaged', source: 'input.engaged' }],
  rates: [{ variable: 'patience', perSecond: -0.1,
    when: { variable: 'engaged', op: 'eq', value: false } }],
  outputs: [{ variable: 'patience', source: 'input.patience' }],
  graph: {
    seed: 42, variables: { engaged: true, patience: 1 },
    variableBounds: { patience: { min: 0, max: 1 } },
    initial: 'waiting',
    states: { waiting: { actions: [] }, impatient: { actions: [] } },
    edges: [{ id: 'tired-of-waiting', from: 'waiting', to: 'impatient',
      after: { min: 0, max: 0 }, weight: 1,
      when: { variable: 'patience', op: 'lte', value: 0 } }]
  }
}
```

The actor's pack must declare the `engaged` and `patience` inputs used above. Sensors copy current input values into graph variables before integration. Rates use units per second and clamp to declared variable bounds. Outputs copy graph variables back to writable signals. Numeric outputs require bounds that fit their target. Bindings and rates are each limited to 16 entries.

Built-in signals are `time`, `input.<name>` and `scene.<variable>`. Only numeric and boolean actor inputs are exposed. Scene variables and time are read-only. Campfire members also expose `campfire.heating`, `campfire.distracted`, `campfire.busy`, and writable `campfire.heat`. `actorBehaviorSources(scene, actorId)` lists the supported signals for an inspector.

Effects can set local variables, change the owning actor's inputs, send events, control emitters and issue shared object commands. `$actor` resolves to the graph owner. Action recipes stay in the scene graph (scoped `activities` are rejected), but in kernel scenes an actor graph may `perform` a scene recipe whose `actor` is its owner (see below). Where multiple scopes control one emitter, later scopes in document order take precedence.

Controllers make actor signals current (sensors read, outputs written) before the scene graph ticks, on ordinary ticks and on dispatches, so a scene-graph decision sees the same values the actor graphs will read.

Controllers expose `setActorVariable(actor, name, value)` and `dispatchActor(actor, event, payload)`. These operations enter the replay history. A scoped event evaluates immediately without advancing its clock. Broadcast `dispatch(event)` reaches the scene graph and every actor graph; supplying an actor targets that actor's scope. Live snapshots are available in `frame.actorBehaviors`. Previewing an actor, directing a scene-level activity, reduced motion and paused animation stop its automatic scope clock.

The illustration runtime loads the optional `actorBehaviorFactory` provider only when needed. Full and illustration controllers use the same implementation and include scope queues, timers, variables and RNG state in replay checkpoints. `capture()` and `restore()` are runtime data snapshots, not portable scene exports.

## Graph command kernel

Roles, reservations, broadcasts, gaze, locomotion, switchable contacts, speech and routed completions form one opt-in kernel shared by `SceneController` and `IllustrationController` (`src/behavior-kernel.js`). A scene that declares any `graph-*` capability needs it; scenes without these capabilities keep the previous controller path unchanged. All decisions run on simulation ticks with the graph's seeded RNG. Every mutable field is plain data copied by replay checkpoints, actor-graph `stateKeys` and semantic saves.

| Capability | Data it enables |
| --- | --- |
| `graph-roles` | `behaviorGraph.roles`, `role`/`reserve`/`release` actions, role conditions, `$role.<name>` references, `role.<name>` actor signals |
| `graph-broadcast` | `broadcast` actions into actor graphs |
| `graph-commands` | command `id`s on `perform` and `object`, `say`, handler/edge `match`, `$actor` and `$role.*` in object commands |
| `graph-gaze` | `scene.gaze` rigs and `lookAt` |
| `graph-locomotion` | `scene.locomotion` profiles, `moveTo` and `cancelMotion` |
| `graph-anchors` | `scene.anchors` |
| `graph-contacts` | contact `gate`, `threshold`, `timeout`, `onSatisfied` and the `contact` action |
| `graph-timers` | `timer` and `cancelTimer` actions |
| `graph-conditions` | handler `when` conditions |
| `target-interactions` | prop and object click bindings (no kernel needed) |

### Roles and reservations

```js
behaviorGraph: {
  roles: { leader: { candidates: ['ona', 'ben', 'kit'], initial: null }, helper: {} },
  handlers: [
    { event: 'pick', actions: [{ type: 'reserve', id: 'duo', roles: ['leader', 'helper'],
      where: { variable: 'ready', op: 'eq', value: true }, order: 'random' }] },
    { event: 'done', actions: [{ type: 'release', id: 'duo' }] },
    { event: 'point', actions: [{ type: 'role', role: 'leader', actor: '$actor' }] }],
  edges: [{ id: 'lead', from: 'idle', to: 'talk', event: 'check', weight: 1,
    when: { role: 'leader', op: 'eq', value: 'ona' } }]
}
```

At most 16 roles. A `$role.<name>` string is accepted wherever an actor is: action `actor`, `target.actor`, object-command `actor`/`from`, contact endpoints and broadcast lists. Role conditions compare the holder with an actor ID, `null`, `$actor` or another `$role.*`. Only the scene graph writes roles; an actor graph reads its membership through a `role.<name>` boolean sensor.

`reserve` (1–4 roles) evaluates candidates from one snapshot: optional `pool`, the role's `candidates`, `where`, and it excludes previewed, sleeping, physical and already reserved actors. Candidates follow `pool` order when given, else document order; `order: 'random'` (default) picks with the graph RNG, `'document'` takes the first and `'reverse'` the last. It commits every role or none. `where` is one condition or a list of up to four, each `{variable, op, value}` (the candidate's actor-graph variable) or `{input, op, value}` (its numeric or boolean actor input). Every condition must hold; a candidate without that graph or input never matches.

```js
{ type: 'reserve', id: 'relight', roles: ['helper'], pool: ['camper-0', 'camper-1', 'camper-2', 'camper-3'], order: 'reverse',
  where: [{ input: 'busy', op: 'eq', value: false }, { variable: 'cooking', op: 'eq', value: false }] }
``` It dispatches `onSuccess` (default `reservation.succeeded`, payload `{id, actor}`) or `onFailure` (default `reservation.failed`, `{id}`) into the scene graph. Reserving again with the same `id` replaces that reservation only if the new pick succeeds. If a requested role is held by a different reservation, the request fails with `{id, reason: 'role-held'}` and the other reservation is left intact. `release` with an `id` releases one reservation; without it, all. A reset clears everything. An action whose role is unbound takes the failure branch: `actor.command.failed` with `reason: 'unbound-role'`.

### Broadcasts

`{type:'broadcast', event, target:'all'|'others'|'one'|[actorRef…], exclude?, where?, delay?:{min,max}, stagger?:{min,max}, assignRole?, id?}` delivers `event` to actor graphs. Recipients are snapshotted when the action runs; `where` keeps only recipients that meet every condition (the same one-to-four actor-graph variable or numeric/boolean input checks as `reserve`); `'one'` picks an available recipient with the graph RNG and may `assignRole` it. Each recipient's delay is sampled once; the n-th recipient adds n sampled staggers. Deliveries arrive in `(due time, serial)` order with payload `{actor, id?}`. A broadcast that would exceed 64 pending deliveries is rejected whole (`reason: 'queue-full'`). Under reduced motion there is no running clock, so pending deliveries arrive at once (a staggered cascade settles in one input); see [reduced motion](#activities-and-reduced-motion-in-kernel-scenes).

### Timers and handler conditions

```js
{ type: 'timer', id: 'meteor-clock', event: 'meteor', after: { min: 22, max: 48 } }      // restart
{ type: 'timer', id: 'social', event: 'social-beat', after: { min: 3, max: 6 }, keep: true } // start unless pending
{ type: 'cancelTimer', id: 'wake' }
{ event: 'wake', when: { variable: 'focus', op: 'eq', value: 2 }, actions: [ /* ... */ ] }
```

A named timer sends `event` into its own graph (scene or actor) after a delay sampled once with the graph RNG; the payload is `{id}` plus the owner as `actor` in actor graphs. Setting a timer again restarts it; `keep: true` leaves a pending timer running. At most 16 run per graph (`queue-full` otherwise). Timers count graph time, so they wait while reduced motion, a preview or a pause stops that clock (they are the reduced-motion hold primitive), and they fire before the tick handles its queue. `cancelTimer` names a timer the same graph starts. Pending timers are plain data in checkpoints (`timers`, actor-graph `stateKeys`) and semantic saves (remaining seconds).

Handlers take an optional `when`: one condition or a list of up to four that must all hold, on the graph's own variables (`{variable, op, value}`) or, in the scene graph only, role holders (`{role, op, value}` as on edges). One event may have several handlers that differ by `match` or `when`. They run in list order, and each handler's `match` and `when` are judged when its turn comes, after the earlier handlers' actions: a `set`, `role`, `reserve` or `release` in one handler changes what the next one sees, so a handler that moves a role can enable a later handler on the same event (the campfire's per-giver `share-retry` handlers rely on this order). This is current kernel behavior, recorded as an open issue rather than a guarantee; give such handlers distinct events when they must not chain. Handlers are a graph's second layer: they react in any state, so an actor graph can run its cooking cycle in states while its attention (dozing, watching, talking) lives in variables, timers and conditional handlers. Studio edits timers in the action list and conditions under each handler (Events in any state).

### Commands, completions and speech

Commands (`lookAt`, `moveTo`, `contact`, `say`, and `perform`/`object` with an `id`) carry an optional authored `id` plus a runtime generation. Outcomes are routed once into the scene graph, the owning actor graph and host listeners: `actor.arrived`, `actor.look.completed`, `actor.action.completed`, `actor.command.failed` (`reason`: `blocked`, `lost-target`, `timeout`, `unreachable`, `unbound-role`, `unavailable`, `queue-full`, `no-recipient`, `object-command`, `invalid-target`), `actor.command.cancelled` and `contact.satisfied`. A completion whose command was replaced before the graph handled it is dropped. Handlers and event edges filter with `match: {actor?, id?, contact?}`; one event may have several handlers with different filters.

```js
{ type: 'say', id: 'greeting', actor: '$role.leader', text: 'Over here.', awaitAck: true }
// host: player.controller.subscribe(e => e.type === 'actor.speech.requested' && show(e));
//       player.dispatch('speech.continued', { id: 'greeting' });
{ id: 'next', from: 'talk', to: 'walk', event: 'speech.continued', match: { id: 'greeting' }, weight: 1 }
```

`text` is plain (≤280 characters, no markup or control characters). Pending acknowledgements appear in `frame.speech`; the host's `speech.continued` is an ordinary logged dispatch, so replay reproduces it.

### Gaze

```js
gaze: [{ actor: 'ona', joint: 'head', maxAngle: 30, omega: 8 }]   // maxYaw/maxPitch need a spatial rig; forward offsets the face axis
{ type: 'lookAt', id: 'notice', actor: 'ona', target: { type: 'actor', actor: '$role.helper' }, duration: 1.5, weight: 1 }
```

Targets are `point`, `actor` (its gaze joint, else its root), `joint`, `prop`, `object`, `anchor` or `clear`. On spatial rigs a positive `maxYaw` turn moves the face toward the target on screen whether the body faces the camera or away from it (the sign follows the head's forward depth, so a back-facing actor never turns past its back toward a target), and `maxPitch` raises the face toward targets above. A critically damped spring (`omega` 0.5–60, default 8) advances on controller steps toward a goal clamped to the rig limits. It is applied after motion layers and locomotion and before contacts, so actors can look while walking. Reduced motion snaps the pose and completes a timed look at once while holding its pose until the next look or clear (hold a look on screen with a named timer). `clear`, a finished timed look (`actor.look.completed`) and a lost target (`actor.command.failed`, `lost-target`) ease back to neutral.

### Locomotion and anchors

```js
anchors: { stage: { type: 'point', x: 520, y: 300 } },
locomotion: [{ actor: 'ona', mode: 'planar', speed: 120, clip: 'walk', clearance: 8,
  avoid: { x: 250, y: 300, radius: 30 }, timeout: 10 }],
{ type: 'moveTo', id: 'go', actor: 'ona', target: { type: 'actor', actor: 'ben', standOff: 40, side: 'near' }, stopDistance: 0 }
{ type: 'cancelMotion', actor: 'ona' }
```

`face: 'keep'` walks without turning toward the heading: the walker keeps the facing it left home with (backing away, sidestepping). If a cancelled activity left it turned elsewhere, it first turns back to that facing at its turn rate, so an aborted beat never walks the actor home showing the pose the beat had turned it to. It still turns back to its authored yaw at home, and the walk record carries `keep: 1` in checkpoints and saves. Studio: the moveTo action's Facing field.

Modes: `ground-x` (horizontal, keeps the actor's height), `planar` (straight, or one corner around `avoid`) and `arc` (around `avoid` at a safe radius). Routes are checked against prop colliders, static shared objects and `avoid`; a blocked route fails at command time, or mid-walk when a static object appears. Targets are `point`, `home`, `anchor`, `actor`, `prop` and `object`; `stopDistance` stops short along the line from the start. Actor targets are rechecked at arrival (up to three re-plans). By default (`space: 'pose'`) the root moves by a plain offset. With `space: 'placement'` the frame `placement` and `groundY` move instead, and positions (targets, `home`, `avoid`) are ground points: the actor's feet (`groundY`, else its root). The authored `clip` (default `walk`) blends in with speed. Optional `posture` names a clip whose first frame eases in (0.35 s) while the actor walks or stands away from home and eases out once it is back; `turn` (degrees per second, spatial rigs) steers the root yaw toward the walking heading, keeps turning toward it while the actor stands away, and turns back to the authored yaw at home before the posture eases out. Posture and facing yield to a playing activity, which is a full pose override. Previewed, sleeping, physical and recovering actors are not moved. Locomotion needs no Planck and no `scene.game`. Reduced motion arrives immediately.

```js
locomotion: [{ actor: 'camper-3', mode: 'arc', space: 'placement', speed: 70, clip: 'stroll', posture: 'carry', turn: 300,
  clearance: 4, avoid: { x: 400, y: 352, radius: 56 }, timeout: 8, spots: { fire: { x: 452, y: 418 } } }]
```

`spots` names this walker's own place for an anchor: a `moveTo` to `{type:'anchor', name:'fire'}` walks there instead, and the command's `stopDistance` does not apply. Use it when several actors share one anchor but must stand in different, authored places (Studio: Locomotion → Anchor spots, at most 16 per walker). Every spot must name an existing anchor; removing an anchor, in Studio or through `removeSceneEntity`, removes its spots.

With `turn`, a spatial rig never rests edge-on. Facing is steered in a space where the ±22° profile band is compressed (`src/profile-band.js`): outside the band it turns at the `turn` rate, and a turn through profile sweeps the band on an eased curve in about 0.08 s (at 300°/s: at most about 11° per 1/60 s frame, edge-on for 4–5 frames). Walking headings inside the band hold the nearest three-quarter view on the side already shown. A front-facing walker turns its back only when the heading is more than 32° past profile, and any heading toward the camera brings the front back, so short arcs near the band do not flip facing. A turn of more than 160° goes round through the camera-facing side. Walks shorter than 8 units do not turn. Reduced motion snaps to the target facing. Facing starts from the yaw on screen and is not mixed with the posture weight. Locomotion never changes the yaw of a running activity. When an activity finishes or is cancelled, the walker keeps the yaw the activity left on screen and turns on from there. Activity transitions blend a spatial root's yaw in the same compressed space, so a transition through profile does not linger edge-on either.

### Switchable contacts

```js
{ id: 'reach', actor: '$role.leader', gate: 'graph', enabled: false, threshold: 3, timeout: 1,
  onSatisfied: 'contact.satisfied', fadeIn: .2, fadeOut: .2, start: 0, end: 180, … }
{ type: 'contact', id: 'take', contact: 'reach', enabled: true, target: { type: 'joint', actor: '$role.helper', joint: 'hand' } }
```

A `graph` gate is switched by the `contact` action; its window, period and fades count from activation, and switching off fades out over `fadeOut`. The contact emits `onSatisfied` once per activation with `{actor, contact, id, error}` when the error is within `threshold` (default 3 scene units). If it is not satisfied within `start + fadeIn + timeout` (default 1 s) it fails with `unreachable`, `lost-target` or `unbound-role`. Under reduced motion an activation is already faded in, is checked in the same settle rounds as the graphs and fails at once if it is not satisfied; a release drops its weight at once. Role-bound endpoints resolve the current holder each frame; every candidate rig must have the chain, clip and target joint. Object commands from graphs resolve `$actor`/`$role.*`; a `transfer` rechecks owner and distance at commit (the held object is measured at its owner's grip on that frame, which also holds under reduced motion, when objects do not tick) and keeps ownership on failure. An object may carry `path` (SVG path data in object space, up to 2000 characters) and `stroke` (outline color): SVG and Canvas draw that artwork instead of the circle or box, and the collider keeps its shape.

### Prop and object clicks

`interactions[]` bind exactly one of `actor`, `prop` or `object`. Prop and object bindings are `gesture: 'click', response: 'event'` and dispatch `{prop|object, x, y}` in scene coordinates. SVG and Canvas pick the frontmost visible entity the same way; `controller.pointer({binding, phase: 'click', x, y})` remains the keyboard and host path.

### Packages, validation and saves

`@posecraft/runtime/kernel` exports `kernelFeatures` (`kernelFactory`, `gazeFactory`); `@posecraft/runtime/locomotion` exports `locomotionFeatures`; `@posecraft/runtime/state` exports `stateFeatures` for `controller.snapshot()`/`restore()` on the package controller. `supportsIllustration` and `createRuntimeEmbed` require and import them for scenes that need them. In the repository `validateDocument` checks every kernel construct. Size-budgeted package and website builds use lite core checks (a kernel construct needs a declared `graph-*` capability, which makes the controller require the kernel); the kernel provider then runs `validateKernelDocument` before playback.

Semantic saves (`snapshot()`) add role holders, reservations, pending broadcast deliveries and a `kernel` record (gaze springs, walks, offsets and eased posture/facing, contact activations, pending speech). Older saves without these fields restore with initial roles and an idle kernel.

The lightweight `IllustrationController` (`src/illustration.js`) imports no kernel, locomotion or ensemble code; hosts pass `kernelFactory`, `gazeFactory`, `locomotionFactory` and the other providers (`illustrationProviders` in `src/illustration-entry.js`, or the package feature entries).

Ensemble providers are advanced by the controller through `ensemble.sync(controller, retired)`, which builds a plain occupancy snapshot (`occupancy(controller)`: per actor the active scene activity with its clip and clip time, the reservation and roles it holds, whether it walks or stands away from home, and its `social` input) and then queues what the ensemble reports for the scene graph (`drain`). The ensemble module owns this code, so scenes without an ensemble do not load it. Frames never advance an ensemble.

`test/graph-kernel.test.js` covers validation, every failure branch, both controllers, stepped/cold/cached seek at two cadences, checkpoint continuation, `frame()` purity and save round trips.

### Activities and reduced motion in kernel scenes

In scenes that use the kernel, a finished `perform` releases its actor: the activity entry is removed after `actor.action.completed` is routed, so the actor's own state machine resumes. A recipe with `hold: true` keeps its final pose instead, until the actor's next perform or `cancelActivity` (Studio: recipe → When it finishes → Hold the final pose; it needs `graph-commands`). The actor still counts as performing, so locomotion moves a held pose without changing its facing; use it for beats that wait on someone else (an offer held out) and for reduced-motion stills, where performs finish at once. Activity blends snap under reduced motion as well. Graphs hold up to 64 activity recipes. `{type:'cancelActivity', actor}` (capability `graph-commands`) stops a running perform and routes `actor.command.cancelled` (with the perform's `id` and `reason: 'cancelActivity'`) to the scene graph, the owning actor graph and host listeners. Studio edits it as an actor picker limited to actors that a scene recipe animates. An ensemble never poses over an activity it does not read itself (the campfire reads only `serve` and `burn`), so an authored greeting keeps its whole pose, head included, through cold fire, reactions and meteors.

An actor graph may `perform` a scene recipe that animates its own actor (`graph-commands`). The scene graph plays it; with an `id`, `actor.action.completed` (or `actor.command.failed`, `unavailable`) returns to that actor graph and to the scene graph. A recipe with `transition: {duration}` blends from the previous activity, or, when none is playing, from the pose on screen (locomotion posture and facing included).

```js
// actor graph of camper-0                                    // scene graph
serving: { actions: [{ type: 'perform', activity: 'serve-camper-0', id: 'serve' }] }   activities: { 'serve-camper-0': { actor: 'camper-0', ... } }
{ id: 'served', from: 'serving', to: 'roasting', event: 'actor.action.completed', match: { id: 'serve' }, weight: 1 }
```

Reduced motion has no running clock and one rule: **named timers are the only thing that waits for time; every other duration collapses.** Motion snaps. When an input arrives, the work it starts settles at once: broadcast delays and staggers (they stage who reacts first inside one beat), performs (they finish), `moveTo` (it arrives), timed `lookAt` (the pose snaps and holds; `actor.look.completed` is routed at once so nothing awaiting it stalls) and `after` edges (due on ticks that handled an event, each at most once per tick, so a retry loop settles instead of spinning). A dispatch settles forward across scopes in zero-time rounds (broadcast deliveries, actor-graph performs, contact results and their completions; `BehaviorKernel.settle`) until only named timers are waiting, stopping after 32 rounds with a `behavior.settle-limit` event `{rounds, waiting}`. Named timers (`timer`) keep counting graph time, so they wait until motion resumes.

Authoring consequence: **hold a beat that must stay on screen with a named timer**, not with an `after` edge or a timed look. The settled still then shows the beat (a conversation turn, a meteor watch) until the next input or until motion resumes, when the timer finishes it normally. A graph that reacts to `actor.look.completed` by looking elsewhere shows only the second look under reduced motion. Scenes need no host-set "reduced motion" variable.

## Campfire cooking

New campfire scenes save four cooking graphs. Each graph controls its camper's heating rate, ready threshold, burn threshold, attention check and cold waiting. The default ready threshold is 0.72 and the burn threshold is 1.03. `food-ready` starts the existing preparation/eating animation. `burn` targets the graph owner and starts the existing startled response. A cold or disabled flame stops heat integration. Replacing food sends `cooking-reset` to that member's graph.

Old scenes without actor graphs retain their previous cooking behavior. `convertCampfireCooking(document)` returns a revised clone, preserving existing actor graphs and artwork. Studio can commit that result as one undoable edit; it must not replace a user's saved draft silently.

The saved graphs now own cooking decisions. Each cooking graph reads the campfire signals (`campfire.heating`, `campfire.distracted`, `campfire.busy`; busy also covers any reaction) and publishes them as the camper's ordinary inputs (`input.heating`, `input.distracted`, `input.busy`); the numeric heat is still written back for the pose. When the scene graph has `serve-<id>` and `burn-<id>` recipes, the graph performs them and resets the snack on their completion; the ensemble only reads their progress (no clock of its own) and, when a share or a stolen snack takes a camper's cycle over, sends `cooking-interrupted` so the scene graph cancels that activity. Older scenes without those recipes keep the ensemble's own serving cycle.

On a new campfire the scene graph handles a cold fire: after the authored delay it reserves the last free camper in pool order (`order: 'reverse'`, not `busy`, not `cooking`), walks them (placement space, carry posture, turning at 300°/s) to their own `fire` hearth spot (back campers lean in a step; front campers kneel low in front of the fire's near corner so the back row stays in view), broadcasts `start-relight` so their graph performs the `relight-<id>` recipe, lights the fire (`fire-on` with the helper) and sends them home, releasing the reservation when that helper arrives (an earlier helper's arrival never releases a newer reservation). The relight turns so the fire is on the free hand's side. Dousing again mid-errand, or a flame that becomes unavailable, cancels the relight activity and the walk, sends the helper home upright in the carry posture and releases the reservation. If the helper leaves the ensemble (`helper-retired`) the activity and walk are cancelled and another camper is reserved. A flame that is disabled or has no rate or opacity sends `fire-blocked`: the helper goes home and the graph waits in `blocked` until the flame is enabled again; an authored-off flame never sends anyone. Sharing, passing and tossing food run on the graphs too (see Campfire sharing). `convertCampfireCooking` also adds the pack inputs, and Studio's conversion commits them with the graphs in one undoable edit; older campfire files without a `helper` role keep the previous relight path.

`test/actor-behaviors.test.js` verifies independent actors, scoped events, bounded signals, modified cooking thresholds, cold heat, explicit migration, preview pause and cached full/illustration replay.

## Campfire social life

New campfire scenes author conversations, dozing, stargazing and meteors in the same graphs. Each camper's pack declares a string `social` input (`none`, `talking`, `listening`, `dozing`, `roused`, `stars`, `pointing`, `watching`) and has a `scene.gaze` head rig (`maxYaw` 50, `maxPitch` 22). The scene graph keeps two named clocks that run across its fire states: a social beat every 7–16 s (first after 3–6 s) and the meteor clock every 22–48 s (first after 8–20 s). In `warm`, a beat chooses a conversation (weight 50), a doze (22), stargazing (18) or nothing (10).

- **Conversation.** `reserve` picks `chatA` and `chatB` among campers whose graph has `focus` 0, is not cooking and is not `busy`; `broadcast chat-begin` tells their graphs. A turns to B (`lookAt` its head) and talks while B listens; B turns back; `chat-a` and `chat-b` alternate the `social` inputs every 2–3.6 s for up to five turns, and either may wind it down. `chat-close` broadcasts `chat-end` with a small stagger, and each partner's own graph returns its face, attention and eyes to the flames. A startle of either partner (`camper-startled`, sent by the food-throw and shoo handlers and by every `burn-<id>` recipe's `onStart`) aborts it, and the other keeps looking at them for 1.2–1.8 s. A meteor hushes it. Dousing ends it and everyone huddles (`chill`, looking at a neighbour).
- **Dozing.** `broadcast drowsy target:'one'` with the same `where` picks a free camper. Its graph sets `focus` 2 and `distracted`, shows `dozing` (eyes close, the head sinks in two stages with one caught nod and breathes), clears its look and starts a `wake` timer (9–14 s). Waking on the timer returns to the flames. Noise wakes it with a start (`roused`): `broadcast noise target:'others'` from any startle, a hover or drag on the dozer, a thrown snack, or its own burning snack (a dozing camper misses its ready snack, so it burns).
- **Meteors.** The `meteor` handler clears the `noticer` role, broadcasts `meteor-notice` to one awake, free camper after 0.45 s with `assignRole: 'noticer'`, broadcasts `meteor-follow` to everyone else awake and not busy after 1.05–1.2 s with a 0.08–0.28 s stagger per receiver, asks the ensemble to draw the streak (`meteor-0`), and restarts the meteor clock. The noticer points for 1.5 s and tracks the streak (`lookAt` the `night` actor's `meteor-0` joint for 3.4 s); followers track it for 2.6 s; a completed or lost look returns them to the flames. Dozers sleep through it. If nobody can notice first, the failure branch still sends the followers.
- **Stargazing.** A free camper looks up at its own star point for 5–9 s.

Each camper graph tracks what holds its attention in `focus` (0 fire, 1 conversation, 2 doze, 3 meteor, 4 stars) and sets `distracted` itself, so a conversation, doze, meteor or star keeps it from noticing its snack. It starts in `settle` (eyes on the `flames` anchor, glance clock running) and glances at a neighbour for 1.6 s every 6–13 s while attentive. The ensemble no longer schedules or decides any of this: in scenes whose campers declare `social`, it poses faces and the doze, listen and talk head beats from that input, points the noticer's free hand at its first sighting, draws the streak and narrates `conversation`, `doze`, `wake`, `stars`, `point` and `follow-gaze` for captions and traces. Host requests (`triggerEnsemble('conversation' | 'doze' | 'meteor')`) become scene-graph events of the same name. Authored looks add to a playing activity's head; ensemble beats never replace an activity's pose.

Older files keep working. Campfires without the `helper` role (before cooking graphs) keep the built-in social director; their explicit cooking conversion leaves the fire graph as authored. Campfires saved after the fire and cooking moved to graphs open unchanged; Studio's **Convert campfire conversations, dozing and meteors** button (`convertCampfireSocial`) adds the `social` inputs, gaze rigs, `flames` anchor, roles, clocks, states and camper handlers in one undoable edit without touching artwork or clips.

`test/graph-kernel-timers.test.js` covers the timer, condition and broadcast-`where` contracts on both controllers, reduced motion, checkpoints, saves and gaze facing; `test/campfire-social.test.js` covers turn-taking, interruptions, wake-ups, the meteor cascade, replay across controllers, cadences and seeks, reduced motion and both migration paths.

## Campfire sharing

New campfires author sharing as data. Shares happen between the two campers on the same side of the fire (the scene layout pairs them when the scene is built or converted); the front-row camper always walks, so it keeps its back to the camera and its face to the flames both ways (`moveTo` the back-row partner with `standOff: 90` and `face: 'keep'`), and at the spot both cheat toward the camera with the fire in front of them. Each camper pack has eight clips baked from the layout: `share-give` (lower the stick, slide the marshmallow off into the take hand), `share-offer`, `share-wait` (a slow breath in the arm and a questioning head tilt while waiting), `share-take`, `share-bite`, `share-chew` (chew and nod thanks), `share-release` (withdraw, reload the stick, settle) and `share-toss` (disappointment, an underhand lob into the flames, reload). Clips that meet the partner end with the take hand on the pair's meeting point. Every camper has one `share-<clip>-<camper>` recipe per clip; give, offer, wait, take and bite are held.

- **Scene graph.** A `share-clock` timer and the host requests `share`, `share-missed` and `share-help` lead from `warm` to `share-pick`, which reserves a free `giver`; one handler per pair (role conditions that rule out every other camper) reserves the neighbour as `receiver` from the pair's two campers, where the giver's own reservation leaves only its partner. When that neighbour is busy, the other pair gets one chance (`share-retry`: a free giver there, then its neighbour) before the attempt ends. Retry handlers stay one per giver: a retry moves the `giver` role while the event's handlers run, and later handlers are judged against the new holder, so the per-giver order decides whether the new giver retries again. Scenes saved with one receiver handler per giver get the per-pair form when converted again; edited handlers are kept. Removing a scene item (`removeSceneEntity`, Studio's Delete) removes what named it and never rewrites the remaining actors' behavior. Lists lose a literally named removed actor: reserve pools and broadcast `target` and `exclude` (an empty `exclude` is dropped). A role condition naming the removed actor is dropped when it now always holds (`neq`) and takes its edge or handler when it never can (`eq`); so do `match` filters on a removed actor or contact. A role that loses its last candidate is deleted with the commands, contacts, sensors and literal-value conditions that name it, but where it still decides something at runtime the removal is refused: a `reserve` that includes it (reservations are atomic), a broadcast's `assignRole`, `target` or `exclude`, and a condition comparing it with `$actor` or `$role.*` (which can be null at runtime). In the campfire every role lists all four campers, so removing the last camper is refused until those reservations and broadcasts are changed. Commands, contact actions and anchor targets whose subject is gone go, and so do `release`/`cancelTimer` actions whose reserve or timer went. A broadcast goes only when nobody is left to address. If two handlers would end up with the same event and filter, or if material lighting (weight, a light's actor or gain) or another activity's transition match depends on the actor, the removal is refused with a message and the document is unchanged; Studio shows it and keeps undo intact. A removal from an invalid scene is refused with its errors, and one whose result would not validate is refused. The clock first fires after 30–50 s; a beat that starts no share (the fire is out, a conversation holds the scene graph, nobody is free) tries again in 8–14 s, and a share that starts sets the next beat 65–100 s later, so unprompted offers stay at one to three per five minutes. The gift becomes the shared `snack` object in the giver's take hand when `share-give` completes (`enable`, `attach`). After the offer the receiver is sent `share-offered` (with `shareAttend` 1 only an attentive receiver, `focus` 0, notices; 2 always; 0 never), a `give-up` timer runs for 6 s and a `help-check` timer may send `share-call` to a free third camper (`caller` role, `social: 'calling'`), which rouses the receiver and offers again. When the receiver's own contact is satisfied (`share-reached`), both hands hold the snack for a named 0.35 s timer, then the object `transfer` (`maxDistance` 4) commits it to the receiver or fails and keeps it with the giver. Success sends `share-thanks`/`share-given`, failure `share-refused`/`share-over`. A meteor makes sharing campers glance up (`meteor-glance`, `focus` 5); a startle or a partner leaving the ensemble (`share-abort`, reported by the ensemble) and a doused or blocked fire end the share, hide the snack and send both home.
- **Camper graphs.** Share states sit beside the cooking states: giving, carrying (front row: walking over), offering, holding, noticing, taking (front row), reaching (switches on `share-reach-<camper>`), biting (hides the snack), chewing, releasing, tossing, homeward or rest, and quit. `focus` 5 marks a sharing camper.
- **Contacts.** `share-reach-<camper>` is a graph-gated contact from that camper's take arm to the `snack` object, `threshold` 3, `onSatisfied: 'share-reached'`, with the elbow bend of its own clips.
- **Reduced motion.** Performs and walks settle at once; the still rests on the waiting offer (its give-up timer waits) or on both hands holding the snack (its let-go timer waits).

The drawing ensemble (`CampfireEnsemble`) poses cooking, cold and reaction beats, faces and the meteor streak and narrates `share`, `offer`, `notice`, `handoff`, `toss`, `help` and `share-cancelled` from roles, share clips and the snack's owner. Files saved before sharing moved into graphs load `LegacyCampfireEnsemble` (`src/ensemble-legacy.js`, the earlier built-in relight, social and share directors) until Studio's **Convert campfire sharing** button (`convertCampfireSharing`) adds the clips, recipes, contacts, snack object and graph states in one undoable edit; artwork and existing clips are untouched. Campfire scenes do not support semantic saves yet.

`test/campfire-share.test.js` covers validation, JSON round trip, rendering of the snack artwork, staging, both controllers, 60 and 40 Hz, cold and cached seeks, checkpoints, reduced motion, interruptions and migration; `test/ensemble.test.js` keeps the behavioural invariants of offers, hand-offs, tosses and calls.

