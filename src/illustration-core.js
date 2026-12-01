import {HostTransitionLayer,assertHostTransitionSample} from './host-transition.js';
import {actorBehaviorContext,tickActorBehaviors,tickSceneGraph,settleGraphs} from './actor-signals.js';
import {kernelNeeded} from './kernel-refs.js';
import {checkScrollOptions,mountScrollBindings} from './scroll-bindings.js';
import {ReplayCheckpoints} from './replay-checkpoints.js';
import {captureIllustrationState,restoreIllustrationState} from './illustration-checkpoint.js';
import {validateFluidCommand} from './bottle-validation.js';
import {AnimationController,clamp,constrainPose,forwardKinematics,sampleClip} from './index.js';
import {expressionOffsets,stepExpression} from './expression-blend.js';
import {assertDocument} from './schema.js';
import {poseDefaults,spatialChannels} from './spatial.js';
import {validateBehaviorEvent,validateBehaviorVariable} from './behaviors.js';

const objectPayload=event=>Object.fromEntries(Object.entries(event).filter(([key])=>['actor','object','game','x','y'].includes(key)));
function compile(pack){const defaults=poseDefaults(pack);return {joints:pack.joints,defaults,inputs:pack.inputs,clips:pack.clips,layers:[{name:'action',mode:'override',weight:1,initial:pack.initial,mask:Object.keys(defaults),neutral:defaults,states:Object.fromEntries(Object.entries(pack.states).map(([id,state])=>[id,{clip:state.clip,transitions:(state.transitions||[]).map(t=>({to:t.to,duration:t.duration,when:inputs=>inputs[t.when.input]===t.when.equals}))}]))}]};}

/** Authored animation and bounded scene effects, with optional feature providers.
 * It deliberately cannot switch to a physical simulation at runtime. */
export class IllustrationController {
  constructor(document,{stepRate=120,reducedMotion=false,ensembleFactory,contactSolver,behaviorFactory,pointerFactory,fluidFactory,objectFactory,gameFactory,motionLayerSolver,actorBehaviorFactory,checkpoints,mountPointers,mountBottleControls,mountRenderer,label,autoplay,hostMotion,onEvent,onError,scroll,host,controller,...kernel}={}){
    // Mount-only options (hooks, label, autoplay, hostMotion, onEvent, onError, scroll, host, controller) are not controller providers.
    // Simulation steps per second. 120 is the default; a host on a faster display can pass up to 240 so every frame advances.
    if(!Number.isInteger(stepRate)||stepRate<30||stepRate>240)throw new Error('stepRate must be an integer from 30 to 240.');
    if(stepRate!==120&&document.fluid)throw new Error('Bottle fluid runs at 120 steps per second.');
    this.stepRate=stepRate;this.stepSize=1/stepRate;this.source=document;
    this.document=structuredClone(assertDocument(document));
    if(this.document.actors.some(a=>(a.behavior?.mode||'animated')!=='animated'))throw new Error('This scene requires the physics runtime.');
    for(const [needed,provider,name] of [[kernelNeeded(document),kernel.kernelFactory,'behavior kernel'],[document.actorBehaviors?.length&&document.presentation!=='sequence',actorBehaviorFactory,'actor behaviors'],[document.motionLayers?.length,motionLayerSolver,'motion layers'],[document.objectGames?.length,gameFactory,'prop games'],[document.objects?.length,objectFactory,'scene objects'],[document.fluid,fluidFactory,'bottle fluid'],[document.ensemble,ensembleFactory,'ensemble'],[document.contacts?.length,contactSolver,'contacts'],[document.behaviorGraph&&document.presentation!=='sequence',behaviorFactory,'behaviors'],[document.interactions?.length,pointerFactory,'pointer interactions']])if(needed&&!provider)throw new Error(`Missing illustration provider: ${name}.`);
    this.providers={...kernel,ensembleFactory,contactSolver,behaviorFactory,pointerFactory,fluidFactory,objectFactory,gameFactory,motionLayerSolver,actorBehaviorFactory};this.checkpoints=new ReplayCheckpoints(checkpoints===false?{enabled:false}:checkpoints);this.checkpointRevision=this.document.revision;this.reducedMotion=reducedMotion;this.playing=true;this.animationPlaying=true;this.listeners=new Set();this.reset();
  }
  reset(){
    if(!this.replaying)this.checkpoints.clear();this.checkpointRevision=this.document.revision;
    this.hostTransitions=new HostTransitionLayer(this.document);this.log=[];this.time=0;this.accumulator=0;this.motion={ax:0,ay:0};this.baseline=null;
    this.actors=this.document.actors.map(actor=>{const pack=this.document.packs[actor.pack],runtime=new AnimationController(compile(pack));for(const [key,value] of Object.entries(actor.inputs||{}))runtime.setInput(key,value);runtime.subscribe(event=>this.emit({...event,actor:actor.id}));return {actor,pack,runtime,behavior:{mode:'animated',autoFace:true,...actor.behavior},response:{state:'calm',until:0},spring:{x:0,y:0,vx:0,vy:0},expression:{emotion:runtime.inputs.emotion,from:null,elapsed:0}};});
    this.objects=this.document.objects?.length?new this.providers.objectFactory(this.document,{onEvent:event=>{this.emit(event);this.behaviors?.dispatch(event.type,objectPayload(event));this.actorBehaviors?.dispatch(event.type,objectPayload(event));}}):null;
    this.propGames=this.document.objectGames?.length&&this.objects?new this.providers.gameFactory(this.document,this.objects,{onEvent:event=>{this.emit(event);this.behaviors?.dispatch(event.type,objectPayload(event));this.actorBehaviors?.dispatch(event.type,objectPayload(event));}}):null;
    this.fluid=this.document.fluid?new this.providers.fluidFactory(this.document):null;
    this.ensemble=this.document.ensemble?new this.providers.ensembleFactory(this.document):null;
    this.behaviors=null;this.actorBehaviors=null;this.kernel=kernelNeeded(this.document)?new this.providers.kernelFactory(this,this.providers):null;
    this.behaviors=this.document.behaviorGraph&&this.document.presentation!=='sequence'?new (this.kernel?.Runtime||this.providers.behaviorFactory)(this.document,{apply:(action,payload)=>this.applyBehavior(action,payload),host:this.kernel?.host(false)}):null;
    this.actorBehaviors=this.document.actorBehaviors?.length&&this.document.presentation!=='sequence'?new this.providers.actorBehaviorFactory(this.document,actorBehaviorContext(this)):null;
    this.pointers=this.document.interactions?.length?new this.providers.pointerFactory(this.document,{dispatch:(event,payload)=>this.dispatch(event,payload)}):null;this.kernel?.start();
    return this.frame();
  }
  invalidateCheckpoints(){this.checkpoints.clear();}
  checkpointStats(){return this.checkpoints.stats();}
  objectCommand(command){if(!this.objects)throw new Error('This scene has no shared objects.');const safe=structuredClone(command);this.objectResult=this.objects.command(safe,this.frame());this.record({type:'object',command:safe});return this.frame();}
  // Semantic saves use the opt-in `gameState` provider (@posecraft/runtime/state).
  snapshot(){return this.stateProvider().capture(this);}
  restore(snapshot){return this.stateProvider().restore(this,snapshot);}
  stateProvider(){const s=this.providers.gameState;if(!s)throw new Error('Missing illustration provider: state (@posecraft/runtime/state).');return s;}
  subscribe(fn){this.listeners.add(fn);return()=>this.listeners.delete(fn);}
  emit(event){if(this.replaying)return;for(const fn of this.listeners)fn({time:this.time,...event});}
  /** The emotion an actor shows: its input, or a response's face when autoFace allows. */
  face(a){const emotion={startled:'surprised',scared:'scared',falling:'scared',hurt:'hurt',relieved:'relieved',happy:'happy'}[a.response.state];return a.behavior.autoFace!==false&&emotion&&a.pack.inputs.emotion?.options.includes(emotion)?emotion:a.runtime.inputs.emotion;}
  respond(a,state,duration=0,strength=1){if(a.response.state!==state)this.emit({type:'response',actor:a.actor.id,from:a.response.state,to:state,strength});a.response={state,until:this.time+duration,strength};}
  actor(id){const actor=this.actors.find(a=>a.actor.id===id);if(!actor)throw new Error(`Missing actor ${id}.`);return actor;}
  record(event){if(this.replaying||this.applyingGraph||this.applyingPointer||this.time>180)return;this.checkpoints.invalidateFrom(this.time);while(this.log.length&&this.log.at(-1).time>this.time)this.log.pop();if(this.log.length>=20000)throw new Error('Replay recording is full. Reset to start a new recording.');this.log.push({time:this.time,...event});}
  setInput(id,name,value){const a=this.actor(id),previous=a.runtime.inputs[name];a.runtime.setInput(name,value);if(previous!==value)this.record({type:'input',actor:id,name,value});}
  applyBehavior(action,payload){const previous=this.applyingGraph;this.applyingGraph=true;try{
    if(action.type==='object'){this.objectCommand(action.command);if(action.id)this.kernel?.objectOutcome(action,this.objectResult);}
    else if(action.type==='input')this.setInput(action.actor,action.input,action.value);
    else if(action.type==='ensemble')this.triggerEnsemble(action.event,payload);
    else if(action.type==='emitter'){this.ensemble?.setEmitterEnabled?.(action.emitter,action.enabled);this.ensemble?.drain(this);}
    else if(action.type==='event')this.emit({type:action.event,...payload});
    else this.kernel?.action(action);
  }finally{this.applyingGraph=previous;}}
  dispatch(event,payload={}){const safe=validateBehaviorEvent(this.document,event,payload);if(!this.behaviors&&!this.actorBehaviors)return false;this.record({type:'dispatch',event,payload:safe});this.ensemble?.sync(this,this.excluded());const scoped=this.actorBehaviors?.dispatch(event,safe)||false,accepted=this.behaviors?.dispatch(event,safe)||false;settleGraphs(this);return accepted||scoped;}
  setActorVariable(actor,name,value){const spec=this.document.actorBehaviors?.find(s=>s.actor===actor);validateBehaviorVariable(spec?.graph,name,value);if(!this.actorBehaviors)return;this.actorBehaviors.setVariable(actor,name,value);this.record({type:'actor-variable',actor,name,value});}
  dispatchActor(actor,event,payload={}){return this.dispatch(event,{...payload,actor});}
  setVariable(name,value){validateBehaviorVariable(this.document.behaviorGraph,name,value);if(!this.behaviors)return;this.record({type:'variable',name,value});this.behaviors.setVariable(name,value);tickSceneGraph(this,0,this.idleActors());}
  fluidInput(command){
    if(!this.fluid)throw new Error('This scene has no bottle fluid.');const safe=validateFluidCommand(command);this.frame();this.fluid.command(safe);
    const manualStep=this.replaying?!!this.replayFluidManualStep:this.reducedMotion||!this.playing||!this.animationPlaying;if(manualStep)this.fluid.tick(this.stepSize);
    if(!this.replaying){const previous=this.log.at(-1);if(['move','motion','wind'].includes(safe.type)&&previous?.type==='fluid'&&previous.time===this.time&&previous.command.type===safe.type&&!manualStep&&!previous.manualStep){this.checkpoints.invalidateFrom(this.time);previous.command=safe;}else this.record({type:'fluid',command:safe,manualStep});}
    return this.frame();
  }
  pointer(command,reset=this.reducedMotion&&command?.phase==='click'){if(!this.pointers)throw new Error('This scene has no pointer interactions.');this.frame();this.applyingPointer=true;try{if(reset)this.pointers.cooldowns?.delete(command.binding);this.pointers?.input(command);}finally{this.applyingPointer=false;}this.record({type:'pointer',command:{...command},...reset&&{reset}});return this.frame();}
  triggerEnsemble(type,payload={}){payload=validateBehaviorEvent(this.document,type,payload);if(!this.ensemble)throw new Error('This scene has no ensemble.');this.ensemble.sync(this,this.excluded());this.ensemble.trigger(type,payload,this.applyingGraph);this.ensemble?.drain(this);this.record({type:'ensemble',event:type,payload});if(this.reducedMotion&&!this.applyingGraph)settleGraphs(this);}
  // Members another action owns (previewed or with a non-campfire action) sit out the ensemble.
  excluded(){return new Set(this.actors.filter(a=>a.preview||a.runtime.inputs.action&&a.runtime.inputs.action!=='campfire').map(a=>a.actor.id));}
  idleActors(){return new Set(this.actors.filter(a=>a.preview).map(a=>a.actor.id));}
  interact(id,type,strength=1){const a=this.actor(id),states={tap:'startled',pet:'happy',startle:'scared',drop:'falling',toss:'falling',hurt:'hurt',catch:'relieved'};if(!states[type]||!Number.isFinite(strength)||strength<0||strength>2)throw new Error('Invalid character interaction.');this.respond(a,states[type],['drop','toss'].includes(type)?0:type==='hurt'?1.25:.7,strength);this.emit({type:'interaction',actor:id,interaction:type,strength});this.record({type:'interaction',actor:id,interaction:type,strength});}
  setBehavior(id,value){this.actor(id);if(value.mode&&value.mode!=='animated')throw new Error('Physical motion requires the physics runtime.');Object.assign(this.actor(id).behavior,value);this.record({type:'behavior',actor:id,value:{...value}});}
  previewClip(id,clip,time,overrides={}){const a=this.actor(id);if(!a.pack.clips[clip]||!Number.isFinite(time)||time<0||time>a.pack.clips[clip].duration)throw new Error('Invalid clip preview.');for(const [key,value] of Object.entries(overrides))if(!Object.hasOwn(a.runtime.definition.defaults,key)||!Number.isFinite(value)||spatialChannels[key.split('.')[1]]&&(value<spatialChannels[key.split('.')[1]].min||value>spatialChannels[key.split('.')[1]].max))throw new Error('Invalid pose override.');a.preview={clip,time,overrides:{...overrides}};return this.frame();}
  clearPreview(id){this.actor(id).preview=null;}
  updateHostTransition(value){const sample=assertHostTransitionSample(value),previous=this.hostTransitions.sample;if(previous?.phase===sample.phase&&previous.direction===sample.direction&&previous.progress===sample.progress)return false;this.hostTransitions.set(sample);const last=this.log.at(-1);if(!this.replaying&&last?.type==='host-transition'&&last.time===this.time){this.checkpoints.invalidateFrom(this.time);last.sample=sample;}else this.record({type:'host-transition',sample});return true;}
  setHostTransition(value){this.updateHostTransition(value);return this.frame();}
  clearHostTransition(){if(this.hostTransitions.sample){this.hostTransitions.clear();this.record({type:'host-transition',sample:null});}return this.frame();}
  setAcceleration(ax,ay){if(![ax,ay].every(Number.isFinite))throw new Error('Acceleration must be finite.');const next={ax:clamp(ax,-6000,6000),ay:clamp(ay,-6000,6000)},changed=next.ax!==this.motion.ax||next.ay!==this.motion.ay;this.motion=next;if(changed)this.record({type:'acceleration',...next});}
  sampleHost({x,y,time,teleport=false}){if(![x,y,time].every(Number.isFinite))throw new Error('Host samples must be finite.');const old=this.baseline,dt=old?time-old.time:0;if(teleport||!old||dt<=0||dt>.1||Math.hypot(x-old.x,y-old.y)>300){this.baseline={x,y,time,vx:null,vy:null};this.setAcceleration(0,0);return;}const blend=1-Math.exp(-dt/.06),vx=old.vx===null?(x-old.x)/dt:old.vx+((x-old.x)/dt-old.vx)*blend,vy=old.vy===null?(y-old.y)/dt:old.vy+((y-old.y)/dt-old.vy)*blend;this.setAcceleration(old.vx===null?0:(vx-old.vx)/dt,old.vy===null?0:(vy-old.vy)/dt);this.baseline={x,y,time,vx,vy};}
  rebaseline(){this.baseline=null;this.setAcceleration(0,0);this.accumulator=0;}
  play(){if(this.disposed)return;this.playing=true;this.rebaseline();}pause(){this.playing=false;this.rebaseline();}
  step(dt){if(!Number.isFinite(dt)||dt<0)throw new Error('Time must be finite and nonnegative.');if(!this.playing)return this.frame();this.accumulator+=Math.min(dt,.1);while(this.accumulator+1e-10>=this.stepSize){this.tick();this.accumulator-=this.stepSize;}return this.frame();}
  tick(){
    this.time+=this.stepSize;if(this.objects&&!this.reducedMotion&&this.animationPlaying)this.objects.tick(this.stepSize,this.frame());if(this.propGames&&!this.reducedMotion&&this.animationPlaying)this.propGames.tick(this.stepSize,this.frame());if(this.fluid&&!this.reducedMotion&&this.animationPlaying)this.fluid.tick(this.stepSize);const dt=this.reducedMotion||!this.animationPlaying?0:this.stepSize,idle=this.idleActors();this.ensemble?.sync(this,this.excluded());tickSceneGraph(this,dt,idle);if(this.actorBehaviors)tickActorBehaviors(this,dt,idle);this.kernel?.tick(dt);this.pointers?.step(this.stepSize);
    for(const a of this.actors){const directed=this.behaviors?.hasActivity(a.actor.id)||this.ensemble&&!a.preview&&(a.actor.unlit||a.runtime.inputs.action==='campfire'&&a.runtime.layers[0].state==='campfire');if(!directed)a.runtime.step(this.reducedMotion||!this.animationPlaying?0:this.stepSize);if(this.reducedMotion){a.runtime.layers.forEach(layer=>layer.transition=null);a.runtime.frame=a.runtime.evaluate();}if(this.time>=a.response.until){const moving=Math.hypot(this.motion.ax,this.motion.ay)>1800;this.respond(a,moving?'startled':'calm',moving?.25:0);}const r=a.pack.reaction,s=a.spring;if(r&&!this.reducedMotion)for(const axis of ['x','y']){const v='v'+axis;s[v]+=(-this.motion['a'+axis]*.6*r.strength-r.stiffness*s[axis]-r.damping*s[v])*this.stepSize;s[axis]=clamp(s[axis]+s[v]*this.stepSize,-15,15);if(Math.abs(s[axis])===15)s[v]=0;}stepExpression(a.pack,a.expression,this.face(a),this.stepSize,this.reducedMotion||!this.animationPlaying);}
  }
  frame(){
    let frame={time:this.time,effectsTime:this.reducedMotion?0:this.time,actors:this.actors.map(a=>{const {actor,pack,runtime,preview,spring,response,expression}=a;
      const action=!preview?this.behaviors?.actionPose?.(actor.id):null;let pose=preview?{...runtime.definition.defaults,...sampleClip({...pack.clips[preview.clip],loop:false},preview.time),...preview.overrides}:{...(action?.pose||runtime.frame.pose)};const inputs={...runtime.inputs},emotion=this.face(a);if(emotion!==inputs.emotion)inputs.emotion=emotion;for(const [key,value] of Object.entries(expressionOffsets(pack,expression,emotion,this.reducedMotion||!this.animationPlaying)))pose[key]+=value;if(pack.reaction&&!this.reducedMotion){const key=pack.reaction.joint;pose[key+'.rotation']+=spring.x;pose[key+'.x']+=spring.x*1.2;pose[key+'.y']+=spring.y;}pose=constrainPose(runtime.joints,pose);const clip=preview?.clip||action?.clip||pack.states[runtime.layers[0].state]?.clip,definition=pack.clips[clip],elapsed=preview?.time??action?.clipTime??runtime.layers[0].time;return {id:actor.id,clip,clipTime:preview||action?elapsed:definition?.loop?elapsed%definition.duration:Math.min(elapsed,definition?.duration??elapsed),...(action?{activity:action.activity,...(action.shapeBlend?{shapeBlend:action.shapeBlend}:{})}:{}),pose,inputs,world:forwardKinematics(runtime.joints,pose),response:response.state,physics:null,recovery:null,state:preview?.clip||action?.activity||runtime.layers[0].state,spring:{...spring}};
    })};
    if(this.ensemble)frame=this.ensemble.apply(frame,this.excluded());if(this.fluid)frame=this.fluid.apply(frame,{disabledActors:this.idleActors()});if(this.behaviors){frame.behavior=this.behaviors.snapshot();frame.emitterOverrides={...this.behaviors.emitterOverrides,...frame.emitterOverrides};}if(this.providers.motionLayerSolver)frame=this.providers.motionLayerSolver(this.document,frame,{disabledActors:this.idleActors()});if(this.actorBehaviors){frame.actorBehaviors=this.actorBehaviors.snapshot();frame.emitterOverrides={...frame.emitterOverrides,...this.actorBehaviors.emitterOverrides()};}frame=this.hostTransitions.apply(frame,{reducedMotion:this.reducedMotion});if(this.propGames)frame=this.propGames.apply(frame,{disabledActors:this.idleActors()});if(this.kernel){frame=this.kernel.apply(frame);if(this.kernel.probing)return frame;}if(this.pointers)frame=this.pointers.apply(frame);if(this.objects&&(this.kernel||this.document.contacts?.some(c=>['object','prop'].includes(c.target.type))))frame=this.objects.apply(frame);if(this.providers.contactSolver)frame=this.providers.contactSolver(this.document,frame,{activations:this.kernel?.contactActivations()});frame=this.behaviors?.bindFrame?.(frame,{disabledActors:this.idleActors()})||frame;return this.objects?this.objects.apply(frame):frame;
  }
  seek(time){
    if(!Number.isFinite(time)||time<0||time>180)throw new Error('Seek range is 0..180 seconds.');
    const log=structuredClone(this.log),playing=this.playing,reduced=this.reducedMotion,animating=this.animationPlaying,pool=this.checkpoints;
    if(this.checkpointRevision!==this.document.revision)pool.clear();pool.syncHistory(log);const checkpoint=pool.enabled?pool.find(time):null;
    this.replaying=true;this.reducedMotion=false;this.animationPlaying=true;this.reset();let cursor=0,lastCheckpoint=0,replayedTicks=0;
    try{
      if(checkpoint){restoreIllustrationState(this,checkpoint.state);cursor=checkpoint.cursor;lastCheckpoint=checkpoint.time;}
      const apply=()=>{while(cursor<log.length&&log[cursor].time<=this.time+1e-9)this.replay(log[cursor++]);};
      while(this.time+this.stepSize<=time+1e-9){apply();this.tick();replayedTicks++;if(pool.enabled&&this.time-lastCheckpoint>=pool.interval-1e-9){try{pool.store(this.time,cursor,captureIllustrationState(this));}catch(error){pool.reason=error.message;}lastCheckpoint=this.time;}}apply();
    }finally{this.log=log;this.replaying=false;this.reducedMotion=reduced;this.playing=playing;this.animationPlaying=animating;pool.replayedTicks=replayedTicks;}
    return this.frame();
  }
  replay(e){if(e.type==='actor-variable')this.setActorVariable(e.actor,e.name,e.value);else if(e.type==='object')this.objectCommand(e.command);else if(e.type==='fluid'){this.replayFluidManualStep=e.manualStep;this.fluidInput(e.command);this.replayFluidManualStep=false;}else if(e.type==='input')this.setInput(e.actor,e.name,e.value);else if(e.type==='pointer')this.pointer(e.command,!!e.reset);else if(e.type==='dispatch')this.dispatch(e.event,e.payload);else if(e.type==='variable')this.setVariable(e.name,e.value);else if(e.type==='ensemble')this.triggerEnsemble(e.event,e.payload);else if(e.type==='interaction')this.interact(e.actor,e.interaction,e.strength);else if(e.type==='behavior')this.setBehavior(e.actor,e.value);else if(e.type==='host-transition'){if(e.sample)this.setHostTransition(e.sample);else this.clearHostTransition();}else this.setAcceleration(e.ax,e.ay);}
  // A disposed controller stays paused and can never be adopted by a mount.
  dispose(){this.disposed=true;this.source=null;this.hostTransitions.clear();this.pause();this.listeners.clear();this.checkpoints.clear();}
}

// options.controller (see docs/scene-overlays.md): an unmounted, undisposed controller built from this document object,
// not stepped or paused, with exactly the mount's providers and effective stepRate. Any mount clears `source`, so a
// mounted or disposed controller is never adopted again. Validation failures (controller, scroll config or source) leave it
// and the host untouched; a later mount failure disposes it.
const adopt=(c,document,{stepRate=120,checkpoints,mountRenderer,...p})=>{const k=c?.providers;if(!(c instanceof IllustrationController)||c.source!==document||c.stepRate!==stepRate||c.time||c.accumulator||!c.playing||Object.keys({...p,...k}).some(x=>p[x]!==k[x]))throw Error('Invalid options.controller.');return c;};
export function mountIllustrationWithRenderer(element,document,renderMount,{host=element,hostMotion=true,reducedMotion='system',onEvent,onError,label,autoplay=true,scroll,mountPointers,mountBottleControls,controller:prebuilt,...providers}={}){
  const controller=prebuilt!==undefined?adopt(prebuilt,document,providers):new IllustrationController(document,providers),media=matchMedia('(prefers-reduced-motion: reduce)'),reduced=reducedMotion==='system'?media.matches:!!reducedMotion;
  // Reduced motion settles recorded calls differently, so a controller with calls is refused (untouched) rather than replayed.
  if(controller.log.length&&(reduced||controller.reducedMotion))throw Error('Invalid options.controller.');
  if(scroll===undefined)scroll=controller.document.scroll;if(scroll)checkScrollOptions(controller.document,scroll);
  let renderer,unsubscribe,disposed=false,raf=0,last=null,visible=true,scrollBinding,bottle,pointers,observer,size;
  function dispose(){scrollBinding?.dispose();disposed=true;cancelAnimationFrame(raf);observer?.disconnect();size?.disconnect();media.removeEventListener('change',policy);globalThis.document.removeEventListener('visibilitychange',visibility);if(typeof pointers==='function')pointers();else pointers?.dispose?.();bottle?.dispose();unsubscribe?.();renderer?.dispose();controller.dispose();}
  const resetClock=()=>{last=null;controller.rebaseline();};
  function schedule(){if(!disposed&&!raf&&visible&&!globalThis.document.hidden&&controller.playing&&!controller.reducedMotion)raf=requestAnimationFrame(tick);}
  function tick(now){raf=0;if(disposed||!visible||globalThis.document.hidden||!controller.playing||controller.reducedMotion){last=null;return;}try{if(hostMotion){const rect=host.getBoundingClientRect();controller.sampleHost({x:rect.x,y:rect.y,time:now/1000});}renderer.update(controller.step(last===null?0:(now-last)/1000));last=now;schedule();}catch(error){controller.pause();onError?.(error);if(!onError)throw error;}}
  const refresh=()=>{renderer.update(controller.frame());resetClock();schedule();};
  // Host input while playing renders on the next scheduled frame, which advances by the real
  // elapsed time. Rendering synchronously and resetting the clock here dropped a frame of
  // animation for every input, so a 30 Hz host tween starved the pose. Before that frame
  // (last===null: it steps 0) or when not playing, input renders synchronously, so inputs a
  // host sets right after mount are already in the first painted frame.
  const invalidate=()=>{if(last===null||disposed||!visible||globalThis.document.hidden||!controller.playing||controller.reducedMotion)renderer.update(controller.frame());schedule();};
  function policy(){controller.reducedMotion=reducedMotion==='system'?media.matches:!!reducedMotion;scrollBinding?.refresh();refresh();}
  function visibility(){resetClock();schedule();}
  try{
    // Calls made on a prebuilt controller before mount are replayed under the mount's reduced-motion policy, stepping after
    // each recorded input as player.setInput does, so the first frame equals a fresh mount followed by the same calls.
    controller.source=null;controller.reducedMotion=reduced;
    renderer=renderMount(element,controller.document,controller.frame(),{label,validated:true});
    unsubscribe=onEvent&&controller.subscribe(onEvent);
    bottle=mountBottleControls?.(element,controller.document,controller,{isEnabled:()=>!disposed,onUpdate:()=>renderer.update(controller.frame())});
    pointers=mountPointers?.(element,controller.document,controller,{isEnabled:()=>!disposed,onUpdate:()=>renderer.update(controller.frame())});
    observer=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;visibility();}):null;observer?.observe(element);
    size=typeof ResizeObserver==='function'?new ResizeObserver(resetClock):null;size?.observe(element);
    media.addEventListener('change',policy);globalThis.document.addEventListener('visibilitychange',visibility);if(!autoplay)controller.pause();
    scrollBinding=scroll?mountScrollBindings(element,controller.document,controller,scroll,{onUpdate:frame=>renderer.update(frame),onError}):null;schedule();
  }catch(error){dispose();throw error;}
  return {setHostTransition(sample){if(!controller.updateHostTransition(sample)||controller.reducedMotion)return;if(controller.playing&&visible&&!globalThis.document.hidden)schedule();else renderer.update(controller.frame());},clearHostTransition(){renderer.update(controller.clearHostTransition());},previewClip(actor,clip,time,overrides){controller.previewClip(actor,clip,time,overrides);controller.pause();cancelAnimationFrame(raf);raf=0;refresh();},clearPreview(actor){controller.clearPreview(actor);refresh();},controller,objectCommand(command){controller.objectCommand(command);renderer.update(controller.frame());},refreshScroll(){scrollBinding?.refresh();},fluidInput(command){renderer.update(controller.fluidInput(command));},enableMotion(){if(!bottle)throw new Error('This scene has no bottle controls.');return bottle.enableMotion();},disableMotion(){bottle?.disableMotion();},setVariable(name,value){controller.setVariable(name,value);invalidate();},pointer(command){renderer.update(controller.pointer(command));},setInput(actor,name,value){controller.setInput(actor,name,value);if(controller.reducedMotion)controller.tick();invalidate();},dispatch(event,payload){controller.dispatch(event,payload);invalidate();},interact(actor,type,strength){controller.interact(actor,type,strength);invalidate();},play(){if(scroll?.mode==='authored'){scrollBinding?.refresh();return;}controller.play();refresh();},pause(){controller.pause();cancelAnimationFrame(raf);raf=0;},reset(){controller.reset();scrollBinding?.refresh();refresh();},seek(time){controller.seek(time);refresh();},dispose};
}
