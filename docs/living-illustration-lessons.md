# Living illustration lessons

Recorded September 27, 2026 from the Wwwzard reviews on jelizarovas.com. These decisions extend the [product direction](product-direction.md) and [quality contract](engine-quality-reset.md). They describe shipped mechanisms and remaining limits separately.

## Shape and contact

A waving hand must read as an open hand at its actual website size. Shortening a stretched palm into a fist did not fix the gesture. Author the palm, fingers, wrist, sleeve and elbow together. Keep the elbow near the body; let the forearm swing, the torso lead and the head follow. Review the lift, greeting and return, including interruption. The latest wave uses saved contour morphs shared by Home and Contact in examples/wwzard-wave.js.

Rotation and translation alone cannot preserve a bent sleeve silhouette. Use compatible path contours with authored intermediate shapes and additive channels. Additional finger paths must inherit the hand's joint AND its local transform. A correct shape attached at the wrong origin can render elsewhere while schema validation still passes. Compound finger contours collapse to zero area at rest and unfold with the palm. Keep path topology compatible through every frame.

## Occlusion is part of the rig

A single arm-wide depth value cannot put a shoulder behind a torso and its hand above a keyboard. The shared depthSplit contract renders fragments of one continuous contour at independently authored depths. Keep the full torso behind furniture instead of cutting its source shape at the tabletop. Sleeve shading must inherit its surface's split and transforms.

Depth changes are authored animation channels. Move hands clear before crossing a lid or desk edge; retreat and tuck them with intermediate poses rather than swinging both arms outward. Check normal, angry and disappointed poses separately. Fixing one state does not establish the other states.

For a book grip, the palm belongs behind the cover while only curled fingers overlap the edge. A page-turn hand crosses depth deliberately and hands contact back to the resting grip on return. In Stories these are saved parts and pageHand.z / bookGrip.opacity tracks. A blanket increase in hand depth recreates the defect.

## Responsive behavior

For limb interaction, reuse must preserve what the user grabbed. A wrist solver and a visible arm hit area do not by themselves support dragging an arbitrary point along the arm. The proposed Little Lands behavior is specified in the [limb dragging acceptance contract](contacts.md#limb-dragging-acceptance); it remains a requirement until verified.

A click should interrupt from the current displayed pose, including the current contour, rather than wait for an idle cycle or travel through an unrelated neutral pose. The shared action system captures interruption shapes and blends toward the requested action. Close and open are distinct commands; a visitor moving the laptop lid gets a different authored reaction from the character closing it himself. Repeated events must not restart a gesture endlessly.

Head attention and hand activity need independent channels. Physical keys select anatomical hands, not screen-left versus screen-right. Key repeat holds a contact until release. A held prop reserves its hand; the remaining hand handles every key. Blur, hidden tabs, submission and disposal release held input. The host supplies bounded offsets and semantic events, never field text.

Closed-laptop idle, anger and recovery belong to saved behavior with bounded state. Anger is expressed in posture and breathing, without a visible meter. Stillness is allowed. Particle bursts accompany actual typing rather than run continuously.

## Environment, lighting and host motion

Use the same authored plant and window across placements. Foliage bends from the soil under nearby pointer gusts and page inertia; the pot stays planted. The window is a recessed opening with a distant horizon. A contact plane passes through its open aperture. Success closes it; failure keeps the draft and retrieves another plane for retry.

Night lighting preserves dark local colors. Broad whitening made the character look ghostly. Saved material lighting separates moon highlights from laptop light and backlit keys, with laptop response tied to activity and lid state. Theme changes and window interaction stay synchronized with the host page.

Page movement drives a saved overlay from normalized host progress. It affects robe, shoulders, hat and foliage while retaining prop contacts. Reuse the existing outgoing renderer, coalesce updates into its frame, and clean up on cancellation. Do not compile a second scene for a sliding screenshot of the old page.

## Where this is enforced

| Contract | Shared implementation | Regression evidence |
| --- | --- | --- |
| Contour frames and layers | src/spatial.js, src/schema.js | test/morph-frames.test.js, test/morph-layers.test.js |
| Partial and animated depth | src/scene-depth.js, src/spatial.js, shared render evaluation | test/depth-split.test.js, test/scene-depth-schema.test.js, test/wwzard-layering.test.js |
| Interruptions and held channels | src/action-variations.js, src/motion-layers.js | test/action-interruption.test.js, test/wwzard-interruption.test.js, test/motion-layers.test.js |
| Pointer gusts | src/pointer-interactions.js, src/pointer-browser.js | test/pointer-proximity.test.js, test/pointer-proximity-studio.mjs |
| Host motion | src/host-transition.js, Studio Page motion panel | test/host-transition.test.js, test/studio-page-motion-browser.mjs |
| Material lighting | src/material-lighting.js, Studio lighting tools | test/material-lighting.test.js, test/wwwzard-night.test.js |
| Driven wrists and hand shapes | Joint `drivers` (src/index.js `jointOffset`, src/spatial.js, contacts, pose bindings, vector-authoring reparenting; validated in src/schema.js and `AnimationController`); Studio Pose inspector driver editor (studio/driver-tools.js); seated cast hand-shape layers | test/joint-drivers.test.js, test/joint-drivers-studio-browser.mjs, test/wwzard-cast.test.js (rendered-geometry attachment, wrist slip and clamp checks) |
| Expression crossfades | Pack `expressionBlend` seconds (default 0.25), Studio Motion inspector; src/expression-blend.js: `stepExpression` (SceneController, IllustrationController, Director live capture) and `keyedExpressionOffsets` (Director episodes and take review, a pure function of time); clip-preview guides take the live blend state | test/expression-blend.test.js, test/joint-drivers-studio-browser.mjs |
| Open-hand wave and book contact | Saved Wwwzard parts, morphs and clips | test/wwzard-wave.test.js, test/portfolio-wave-browser.mjs, test/wwwzard-stories-browser.mjs |
| Authoring and delivery | Studio documents, runtime package, scene exports | test/portfolio-scenes-studio.mjs, packages/runtime/test/consumer.mjs |

## Delivery and limits

Keep runtime code in @posecraft/runtime, artwork and behavior in scene documents, and website integration in the consumer. The portable runtime must contain no Wwwzard coordinates or website-specific gesture repairs. New source-authored data must survive Studio save/reopen and export. Character-specific poses remain artwork; they are not automatically generated by the engine.

Review full movement in day and night at embed size, then verify the exact live build. Do not blame caching when the screenshot already shows the latest flawed art. Automated numeric bounds cannot certify an expressive silhouette. Tests must intercept contact requests rather than send real messages.

The saved scenes and shared contracts are available now. A complete no-code authoring workflow and reuse on a separately designed second character remain acceptance work. Physical-phone performance remains unverified. Raw Home scene JSON has a 30 KiB gzip check; this is not the complete website transfer budget. Record complete host cost and equivalent one/multiple-embed frame timings separately. Preserve current performance evidence in [Wwwzard performance](wwzard-performance.md).

## Follow-up: night fingers and tucked sleeves

A day-approved open hand still read as dark spikes at night. The lighting evaluator sampled the collapsed rest contour of the finger part rather than its displayed morph. Runtime alpha.3 now samples the evaluated contour, including interruption blends, and invalidates its bounds cache when that shape changes. A generic regression compares unfolded geometry with identical static geometry. Finger silhouettes are shorter and rounder.

The near arm also collapsed into a thin strip when the retraction warp compressed its width along X. Its saved retraction target now has a deliberately drawn hanging sleeve and matching shadow while preserving the wrist and depth contracts. The day/night review checks resting and both emotional tucked poses, plus geometric sleeve width. Judge both themes and the entire retract/return, not only the wave peak.

Focus is a spatial target even without a mouse. Derive gaze from the focused element rectangle and a character anchor, not key names, fixed field indices or cursor position. Separate target direction from the authored attention envelope with a saved motion-layer weight. Remeasure after layout changes, stop work on blur/disposal, and keep the field text in the host form.

## Follow-up: quiet emotions and driven wrists

A hand keyed with x/y tracks beside a sleeve keyed with contour frames detaches whenever a state blend crosses a frame boundary, and its rotation pivots wherever the joint was left. Joint drivers now offset a joint from the same channels and stops as the sleeve contour, so hand and sleeve interpolate identically and rotation turns the hand about its drawn wrist. Hand shape (open, flat, fist, guard, pinch) is a separate morph channel from wrist placement. Expression offsets used to apply instantly when the emotion changed, popping the brim up to 28 px at 164 px; they now crossfade over the pack's `expressionBlend` (default 0.25 s, Wwwzard 0.45 s to match his emotion transitions) on both controllers, restart from the offsets showing when interrupted, live in checkpoints and seeks, and snap under reduced motion. Keep them inside every action's joint headroom and put the emotion's full posture in its own blended loop. Drivers are honored by contacts, pose bindings and Draw & Rig reparenting, and Studio's Pose inspector edits them. Don't synthesize counter-tracks for clips that key only sleeve channels: a residual computed against a driver the clip never keyed pins the hand while its cuff moves. A hand raised in front of a same-coloured robe needs a lit, outlined sleeve to read as attached; the foreshortened forearm mostly hides behind the hand.

Parking a hand on the wave sleeve's halfway contour does not make a held gesture: the forearm foreshortens behind the hand and the shoulder reads as a separate petal. Hurt and relieved now have sleeve drawings of their own (`clutchNear`: upper arm pressed to the side and forearm wrapped under the chest to a fist; `heartNear`: elbow out past the silhouette and forearm rising to a flat hand on the chest), each a morph layer with its wrist driver. The lit facet that separates a near arm from the robe is one value step above the robe's lit planes with no outline, shows only the forearm in held poses, and is clipped to the sleeve so no blend can carry it off the arm. A hand shape that grows fingers (the wink pinch) forms only over the last stretch of the raise, near the brim.
