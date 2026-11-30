// Host bridge stays free of the optional decision-graph implementation.
export function actorBehaviorContext(controller){return {host:controller.kernel?.host(true),read(actor,source){if(source==='time')return controller.time;if(source.startsWith('role.'))return (controller.graph||controller.behaviors)?.roles?.[source.slice(5)]===actor;if(source.startsWith('campfire.'))return controller.ensemble?.actorSignal(actor,source.slice(9));if(source.startsWith('input.'))return controller.actors.find(a=>a.actor.id===actor)?.runtime.inputs[source.slice(6)];if(source.startsWith('scene.'))return (controller.graph||controller.behaviors)?.variables[source.slice(6)];},write(actor,source,value){if(source==='campfire.heat')controller.ensemble?.setActorHeat(actor,value);else if(source.startsWith('input.')){const previous=controller.applyingGraph;controller.applyingGraph=true;try{controller.setInput(actor,source.slice(6),value);}finally{controller.applyingGraph=previous;}}},apply:(action,payload)=>(controller.applyGraphAction||controller.applyBehavior).call(controller,action,payload)};}
export function tickActorBehaviors(controller,dt,disabledActors){if(!controller.actorBehaviors)return;for(const {event,...payload}of controller.ensemble?.drainActorEvents?.()||[])controller.actorBehaviors.dispatch(event,payload);controller.actorBehaviors.tick(dt,{disabledActors});}
/** What the scene currently asks of each actor: an active scene activity (clip and clip time), the reservation
 * and roles it holds, and whether it walks or stands away from home. Plain data for ensemble providers. */
export function sceneOccupancy(controller){const g=controller.graph||controller.behaviors,loco=controller.kernel?.locomotion?.state,out={},at=id=>out[id]??={};
 for(const [actor,a] of g?.activities?.actions||[])if(a.active)Object.assign(at(actor),{activity:a.activity,clip:a.variant.clip,clipTime:a.start+a.elapsed});
 for(const r of g?.reservations||[])for(const actor of r.actors)at(actor).reserved=r.id;
 for(const [name,actor] of Object.entries(g?.roles||{}))if(actor)(at(actor).roles??=[]).push(name);
 for(const actor of Object.keys(loco?.walks||{}))at(actor).moving=true;
 for(const [actor,o] of Object.entries(loco?.offsets||{}))if(Math.hypot(o.x,o.y)>1e-6)at(actor).away=true;
 return out;}
/** Advance the ensemble to the controller clock and queue what it reports for the scene graph. */
export function syncEnsemble(controller,cast){controller.ensemble.advance(controller.time,cast,sceneOccupancy(controller));drainEnsemble(controller);}
export function drainEnsemble(controller){const g=controller.graph||controller.behaviors;for(const {event,...payload} of controller.ensemble?.drainEvents?.()||[])g?.dispatch(event,payload);}
/** One scene-graph step: actor signals are made current first, so reservations see what actor graphs will read. */
export function tickSceneGraph(controller,dt,disabledActors){controller.actorBehaviors?.sense({disabledActors});(controller.graph||controller.behaviors)?.tick(dt);}
/** Reduced motion has no running clock, so one input settles forward through every scope it reaches:
 * deliveries, scoped performs and their completions run in up to four extra zero-time rounds. */
export function settleReduced(controller,disabledActors){if(!controller.reducedMotion)return;const g=controller.graph||controller.behaviors;
 for(let i=0;i<4;i++){const pending=(g?.queue.length||0)+(g?.deliveries?.length||0)+[...(g?.activities?.actions.values()||[])].filter(a=>a.active).length+(controller.actorBehaviors?.scopes.reduce((n,s)=>n+s.runtime.queue.length,0)||0);if(!pending&&i)break;tickActorBehaviors(controller,0,disabledActors);tickSceneGraph(controller,0,disabledActors);}}
