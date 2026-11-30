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

Effects can set local variables, change the owning actor's inputs, send events, control emitters and issue shared object commands. `$actor` resolves to the graph owner. Action recipes currently stay in the scene graph; scoped `activities` are explicitly rejected. Where multiple scopes control one emitter, later scopes in document order take precedence.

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

`reserve` (1–4 roles) evaluates candidates from one snapshot: optional `pool`, the role's `candidates`, `where` against each candidate's actor-graph variable, and it excludes previewed, sleeping, physical and already reserved actors. It picks distinct actors in document order, randomly by default (`order: 'document'` takes the first), and commits every role or none. It dispatches `onSuccess` (default `reservation.succeeded`, payload `{id, actor}`) or `onFailure` (default `reservation.failed`, `{id}`) into the scene graph. Reserving again with the same `id` replaces that reservation only if the new pick succeeds. If a requested role is held by a different reservation, the request fails with `{id, reason: 'role-held'}` and the other reservation is left intact. `release` with an `id` releases one reservation; without it, all. A reset clears everything. An action whose role is unbound takes the failure branch: `actor.command.failed` with `reason: 'unbound-role'`.

### Broadcasts

`{type:'broadcast', event, target:'all'|'others'|'one'|[actorRef…], exclude?, delay?:{min,max}, stagger?:{min,max}, assignRole?, id?}` delivers `event` to actor graphs. Recipients are snapshotted when the action runs; `'one'` picks an available recipient with the graph RNG and may `assignRole` it. Each recipient's delay is sampled once; the n-th recipient adds n sampled staggers. Deliveries arrive in `(due time, serial)` order with payload `{actor, id?}`. A broadcast that would exceed 64 pending deliveries is rejected whole (`reason: 'queue-full'`).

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

Targets are `point`, `actor` (its gaze joint, else its root), `joint`, `prop`, `object`, `anchor` or `clear`. A critically damped spring (`omega` 0.5–60, default 8) advances on controller steps toward a goal clamped to the rig limits. It is applied after motion layers and locomotion and before contacts, so actors can look while walking. Reduced motion snaps. `clear`, a finished timed look (`actor.look.completed`) and a lost target (`actor.command.failed`, `lost-target`) ease back to neutral.

### Locomotion and anchors

```js
anchors: { stage: { type: 'point', x: 520, y: 300 } },
locomotion: [{ actor: 'ona', mode: 'planar', speed: 120, clip: 'walk', clearance: 8,
  avoid: { x: 250, y: 300, radius: 30 }, timeout: 10 }],
{ type: 'moveTo', id: 'go', actor: 'ona', target: { type: 'actor', actor: 'ben', standOff: 40, side: 'near' }, stopDistance: 0 }
{ type: 'cancelMotion', actor: 'ona' }
```

Modes: `ground-x` (horizontal, keeps the actor's height), `planar` (straight, or one corner around `avoid`) and `arc` (around `avoid` at a safe radius). Routes are checked against prop colliders, static shared objects and `avoid`; a blocked route fails at command time, or mid-walk when a static object appears. Targets are `point`, `home`, `anchor`, `actor`, `prop` and `object`. Actor targets are rechecked at arrival (up to three re-plans). The root moves by a plain offset; the authored `clip` (default `walk`) blends in with speed. Locomotion needs no Planck and no `scene.game`. Reduced motion arrives immediately. Facing and turn clips are not automatic yet.

### Switchable contacts

```js
{ id: 'reach', actor: '$role.leader', gate: 'graph', enabled: false, threshold: 3, timeout: 1,
  onSatisfied: 'contact.satisfied', fadeIn: .2, fadeOut: .2, start: 0, end: 180, … }
{ type: 'contact', id: 'take', contact: 'reach', enabled: true, target: { type: 'joint', actor: '$role.helper', joint: 'hand' } }
```

A `graph` gate is switched by the `contact` action; its window, period and fades count from activation, and switching off fades out over `fadeOut`. The contact emits `onSatisfied` once per activation with `{actor, contact, id, error}` when the error is within `threshold` (default 3 scene units). If it is not satisfied within `start + fadeIn + timeout` (default 1 s) it fails with `unreachable`, `lost-target` or `unbound-role`. Role-bound endpoints resolve the current holder each frame; every candidate rig must have the chain, clip and target joint. Object commands from graphs resolve `$actor`/`$role.*`; a `transfer` rechecks owner and distance at commit and keeps ownership on failure.

### Prop and object clicks

`interactions[]` bind exactly one of `actor`, `prop` or `object`. Prop and object bindings are `gesture: 'click', response: 'event'` and dispatch `{prop|object, x, y}` in scene coordinates. SVG and Canvas pick the frontmost visible entity the same way; `controller.pointer({binding, phase: 'click', x, y})` remains the keyboard and host path.

### Packages, validation and saves

`@posecraft/runtime/kernel` exports `kernelFeatures` (`kernelFactory`, `gazeFactory`); `@posecraft/runtime/locomotion` exports `locomotionFeatures`; `@posecraft/runtime/state` exports `stateFeatures` for `controller.snapshot()`/`restore()` on the package controller. `supportsIllustration` and `createRuntimeEmbed` require and import them for scenes that need them. In the repository `validateDocument` checks every kernel construct. Size-budgeted package and website builds use lite core checks (a kernel construct needs a declared `graph-*` capability, which makes the controller require the kernel); the kernel provider then runs `validateKernelDocument` before playback.

Semantic saves (`snapshot()`) add role holders, reservations, pending broadcast deliveries and a `kernel` record (gaze springs, walks and offsets, contact activations, pending speech). Older saves without these fields restore with initial roles and an idle kernel.

`test/graph-kernel.test.js` covers validation, every failure branch, both controllers, stepped/cold/cached seek at two cadences, checkpoint continuation, `frame()` purity and save round trips.

### Activities and reduced motion in kernel scenes

In scenes that use the kernel, a finished `perform` releases its actor: the activity entry is removed after `actor.action.completed` is routed, so the actor's own state machine resumes. `{type:'cancelActivity', actor}` (capability `graph-commands`) stops a running perform and emits `actor.command.cancelled`.

Reduced motion has no running clock. Active performs finish at once, timed `lookAt` commands complete immediately and keep their pose until the next look or clear, and `after` edges count as due on ticks that handled an event. The graph therefore settles forward after each input (a click, an arrival, an acknowledgement) and then waits, instead of stalling or cycling through ambient timers every frame. Scenes need no host-set "reduced motion" variable.

## Campfire cooking

New campfire scenes save four cooking graphs. Each graph controls its camper's heating rate, ready threshold, burn threshold, attention check and cold waiting. The default ready threshold is 0.72 and the burn threshold is 1.03. `food-ready` starts the existing preparation/eating animation. `burn` targets the graph owner and starts the existing startled response. A cold or disabled flame stops heat integration. Replacing food sends `cooking-reset` to that member's graph.

Old scenes without actor graphs retain their previous cooking behavior. `convertCampfireCooking(document)` returns a revised clone, preserving existing actor graphs and artwork. Studio can commit that result as one undoable edit; it must not replace a user's saved draft silently.

The saved graphs now own cooking decisions. Heat, distraction and busyness arrive through ordinary actor inputs (`input.heating`, `input.distracted`, `input.busy`); the numeric heat is still written back for the pose. Serving and burning play authored `serve` and `burn` clips. On a new campfire the scene graph also reserves a helper (reverse document order, skipping anyone cooking or reacting), walks them around the fire with `moveTo`, relights, and sends them home. Conversation, dozing, meteors and sharing still run through the ensemble. Older campfire files without a `helper` role keep the previous relight path.

`test/actor-behaviors.test.js` verifies independent actors, scoped events, bounded signals, modified cooking thresholds, cold heat, explicit migration, preview pause and cached full/illustration replay.
