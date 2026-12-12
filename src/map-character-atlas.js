import {AnimationMixer,Box3,Vector3,Scene,Group,HemisphereLight,DirectionalLight,OrthographicCamera,WebGLRenderer,ACESFilmicToneMapping,Mesh,MeshStandardMaterial,CylinderGeometry,SphereGeometry,BufferGeometry,BufferAttribute,Quaternion,Matrix4,Euler,MathUtils} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {mapActorGait} from './map-character.js';
import {defaultBlendMs} from './map-character-loader.js';
import {samplePose} from './map-pose.js';
import {sculptMesh} from './map-sculpt.js';
import {villagerMesh} from './map-villager-mesh.js';
import {workTool,workTools} from './map-work-tools.js';
import {mountedHero} from './map-horse.js';
import {villageRigs,villagePoseAge} from './map-village-rigs.js';
import {traversalPoser} from '../tools/adventurer-traversal-poses.mjs';

const clips={idle:'Idle_Neutral',walk:'Walk',run:'Run',roll:'Roll',social:'Wave',wave:'Wave',react:'Wave',till:'Interact',harvest:'Interact',catch:'Interact',hoe:'Interact'};
const tracks={jump:['jump',10],vault:['vault',13],hang:['hang',6],'climb-ledge':['climbLedge',11],'climb-up':['step',10],'climb-down':['step',10],swim:['swim',10]};
const width=128,height=176,pitch=144;

function blendJoints(model){
  const joints=[];
  model.traverse(node=>{
    if(node.isBone)joints.push({node,from:node.position.clone(),rotation:node.quaternion.clone(),target:node.position.clone(),orientation:node.quaternion.clone()});
  });
  return joints;
}

function bodyProfile(model,profile){
  const parts=['Head','Chest','UpperArmL','UpperArmR'].map(name=>{
    const node=model.getObjectByName(name);
    return {node,scale:node.scale.clone(),rotation:node.quaternion.clone()};
  });
  const [head,chest,left,right]=parts;
  return {
    restore(){
      for(const part of parts){part.node.scale.copy(part.scale);part.node.quaternion.copy(part.rotation);}
    },
    apply(offset,contact){
      for(const part of parts){part.scale.copy(part.node.scale);part.rotation.copy(part.node.quaternion);}
      head.node.scale.multiplyScalar((profile.head??100)/100);
      if(!contact)chest.node.scale.x*=(profile.width??100)/100;
      if(offset){
        head.node.rotateX(MathUtils.degToRad(offset.nod));
        head.node.rotateY(MathUtils.degToRad(offset.turn));
        left.node.rotateX(MathUtils.degToRad(offset.swing));
        right.node.rotateX(MathUtils.degToRad(-offset.swing));
      }
    }
  };
}

function poseBody(slot,motion,phase,actions,timeMs,reduced,offset){
  const {mixer,bone,rest}=slot,track=tracks[motion];
  const continuous=slot.root.visible&&!reduced&&!slot.reduced&&timeMs>slot.time&&(slot.motion==='idle'||timeMs-slot.time<180);
  const takeoff=motion==='jump'&&phase<.18;
  const start=continuous&&motion!==slot.motion&&(!track||takeoff)&&motion!=='roll'&&slot.blendMs>0;
  if(start||slot.blending)for(const {node,from,rotation,target,orientation} of slot.joints){
    if(start){from.copy(node.position);rotation.copy(node.quaternion);}
    if(slot.blending){node.position.copy(target);node.quaternion.copy(orientation);}
  }
  slot.modifier?.restore();
  if(start){slot.started=timeMs;slot.duration=takeoff?Math.min(55,slot.blendMs):slot.blendMs;}
  slot.blending=continuous&&(start||slot.blending&&slot.motion===motion)&&timeMs-slot.started<slot.duration;
  if(slot.motion!==motion){
    mixer.stopAllAction();
    if(tracks[slot.motion]&&!track)slot.pose(null,0);
    if(track&&!slot.pose){
      mixer.clipAction(actions.get(clips.idle)).play();mixer.setTime(0);
      slot.pose=traversalPoser({Vector3,Quaternion,Matrix4,Euler,MathUtils},mixer.getRoot());
      mixer.stopAllAction();
    }
    if(!track)mixer.clipAction(actions.get(clips[motion])).play();
  }
  if(track)slot.pose(track[0],track[1]*phase);
  else{
    mixer.setTime(Math.min(.99999,phase)*actions.get(clips[motion]).duration);
    bone.position.x=rest.x;bone.position.z=rest.z;
  }
  slot.modifier?.apply(offset,track&&motion!=='jump');
  if(slot.blending){
    const progress=(timeMs-slot.started)/slot.duration,weight=1-progress*progress*(3-2*progress);
    for(const {node,from,rotation,target,orientation} of slot.joints){
      target.copy(node.position);orientation.copy(node.quaternion);
      node.position.lerp(from,weight);node.quaternion.slerp(rotation,weight);
    }
  }
}

function contactAnchor(slot,camera,motion){
  const {frame,root}=slot;
  if(!['vault','hang','climb-ledge'].includes(motion)){frame.hand=null;return;}
  const point=root.getObjectByName('WristL').getWorldPosition(new Vector3());
  if(motion!=='vault')point.lerp(root.getObjectByName('WristR').getWorldPosition(new Vector3()),.5);
  point.project(camera);
  frame.hand={x:(1+point.x)*frame.image.width/2-frame.x,y:(1-point.y)*frame.image.height/2-frame.y};
}

function batchBody(model,appearance,cache,material){
  const pack=!appearance||appearance.hat==='cap',parts=[];
  model.getObjectByName('Backpack').visible=pack;
  model.traverseVisible(part=>{if(part.isSkinnedMesh)parts.push(part);});
  if(appearance?.design){
    const [body,...unused]=parts;
    for(const part of unused)part.removeFromParent();
    body.geometry=villagerMesh(body.skeleton,appearance.design,appearance);
    body.material=material;body.frustumCulled=false;
    return body;
  }
  if(!cache.has(pack)){
    const meshes=parts.map(part=>{
      const geometry=new BufferGeometry();
      for(const name of ['position','normal','skinIndex','skinWeight'])geometry.setAttribute(name,part.geometry.attributes[name]);
      return geometry.setIndex(part.geometry.index);
    });
    cache.set(pack,mergeGeometries(meshes));
  }
  const shared=cache.get(pack),geometry=new BufferGeometry().setIndex(shared.index);
  for(const [name,attribute] of Object.entries(shared.attributes))geometry.setAttribute(name,attribute);
  const colors=new Float32Array(shared.attributes.position.count*3);
  let cursor=0;
  for(const part of parts){
    const {name,color}=part.material,tint=color.clone();
    if(appearance&&name==='Skin')tint.set(appearance.skin);
    if(appearance&&(name==='Green'||name==='LightGreen'))tint.set(appearance.palette);
    if(appearance&&name==='LightGreen')tint.offsetHSL(0,-.04,.12);
    const end=cursor+part.geometry.attributes.position.count*3;
    for(;cursor<end;cursor+=3)tint.toArray(colors,cursor);
    if(part!==parts[0])part.removeFromParent();
  }
  geometry.setAttribute('color',new BufferAttribute(colors,3));
  parts[0].geometry=geometry;parts[0].material=material;parts[0].frustumCulled=false;
  return parts[0];
}

function dress(model,{palette,hat}){
  if(!hat||hat==='none')return;
  const head=model.getObjectByName('Head'),center=head.getWorldPosition(new Vector3());
  function fit(geometry,color,level,forward=0,joint=head){
    const piece=new Mesh(geometry,new MeshStandardMaterial({color,flatShading:true}));
    piece.position.set(center.x,level,center.z+forward);
    joint.attach(piece);
  }
  if(hat==='straw'){
    const waist=model.getObjectByName('Body');
    fit(new CylinderGeometry(.262,.294,.028,14).rotateX(-.34),0xe2b251,1.749,-.036);
    fit(new CylinderGeometry(.122,.17,.121,12),0xc58f38,1.807,-.041);
    fit(new CylinderGeometry(.164,.175,.032,12),0x763c21,1.769,-.041);
    fit(new SphereGeometry(.106,9,6).scale(1,1.48,.82),0x51291e,1.568,-.109);
    fit(new CylinderGeometry(.145,.219,.11,12).scale(1,.95,.82),0xa63221,1.435,0,waist);
    fit(new CylinderGeometry(.173,.286,.384,14).scale(1,1,.82),0x27545b,.856,0,waist);
    fit(new CylinderGeometry(.285,.289,.036,14).scale(1,1,.82),0xffd480,.685,0,waist);
    fit(new CylinderGeometry(.19,.196,.068,12).scale(1,1,.88),0x673822,1.036,0,waist);
  }else if(hat==='cap'){
    fit(new CylinderGeometry(.14,.15,.025,10).scale(1,.9,.72),palette,1.735,.126);
    fit(new SphereGeometry(.182,12,6,0,Math.PI*2,0,Math.PI/2).scale(1,.75,1),palette,1.715);
  }else{
    fit(new SphereGeometry(.207,12,8).scale(1,1.22,.9),palette,1.625,-.126);
    fit(new CylinderGeometry(.15,.25,.15,10),palette,1.48,-.08);
  }
}

export async function createMapCharacterAtlas(map,cast,url,invalidate,editable=false){
  const canvas=document.createElement('canvas');
  const context=canvas.getContext('webgl2',{alpha:true,antialias:true,preserveDrawingBuffer:true});
  if(!context)throw Error('Character WebGL2 unavailable');
  const renderer=new WebGLRenderer({canvas,context,alpha:true,antialias:true,preserveDrawingBuffer:true});
  const scene=new Scene(),slots=new Map(),frames=new Map();
  let updates=0,paintMs=0,disposed=false;
  function dispose(){
    if(disposed)return;
    disposed=true;frames.clear();slots.clear();
    canvas.removeEventListener('webglcontextlost',lost);
    const resources=new Set();
    scene.traverse(part=>{if(part.isMesh){resources.add(part.geometry);resources.add(part.material);if(part.skeleton)resources.add(part.skeleton);if(part.isInstancedMesh)resources.add(part);}});
    for(const resource of resources)resource.dispose();
    scene.clear();renderer.dispose();if(!context.isContextLost())renderer.forceContextLoss();
  }
  function lost(){dispose();invalidate();}
  try{
    const needsModel=cast.some(actor=>!['child','cow','sheep','chicken'].includes(actor.npc?.species));
    const asset=needsModel?await new GLTFLoader().loadAsync(url):null;
    if(context.isContextLost())throw Error('Character context lost');
    const bounds=asset&&new Box3().setFromObject(asset.scene),scale=asset&&1.8/(bounds.max.y-bounds.min.y);
    const rows=Math.ceil(cast.length/9),columns=Math.ceil(cast.length/rows),span=columns*pitch*1.3/height;
    renderer.setSize(columns*pitch,rows*height,false);renderer.toneMapping=ACESFilmicToneMapping;
    const sheet=document.createElement('canvas');sheet.width=canvas.width;sheet.height=canvas.height;
    const blit=sheet.getContext('2d');blit.globalCompositeOperation='copy';
    const camera=new OrthographicCamera(-span,span,rows*1.3,-rows*1.3,.1,40);
    camera.position.set(4,4.166,4);camera.lookAt(0,.9,0);camera.updateMatrixWorld();
    const key=new DirectionalLight(0xffe2ae,3.2),fill=new DirectionalLight(0xb5c2c9,.6);
    key.position.set(-3,6,4);fill.position.set(4,2,-3);
    scene.add(new HemisphereLight(0xe3deca,0x33372a,2.1),key,fill);
    const cache=new Map(),tools=new Map(),material=new MeshStandardMaterial({vertexColors:true,roughness:.5});
    const createRig=villageRigs();
    for(const definition of cast){
      const spec=map.art.images[(map.art.actors[definition.id]??map.art.actors.hero).idle.image];
      const root=new Group(),index=slots.size,column=index%columns,row=Math.floor(index/columns);
      const frame={image:sheet,x:column*pitch+(pitch-width)/2,y:row*height,width,height,spec};
      const rig=createRig(root,definition,frame,editable),slot={root,frame,rig,profile:definition.motion,sample:{}};
      if(!rig&&definition.appearance?.kind==='livestock')continue;
      scene.add(root);slots.set(definition.id,slot);
      if(!rig){
        const model=clone(asset.scene);
        model.scale.multiplyScalar(scale);model.position.y=-bounds.min.y*scale;
        root.add(model);root.updateMatrixWorld(true);
        const body=batchBody(model,definition.appearance,cache,material);
        if(definition.appearance&&!definition.appearance.design)dress(model,definition.appearance);
        root.userData.reshape=sculptMesh(body,'human',definition.motion?.sculpt,editable);
        if(editable&&definition.appearance?.design)slot.redesign=design=>{
          body.geometry.dispose();
          body.geometry=villagerMesh(body.skeleton,design,definition.appearance);
          root.userData.reshape=sculptMesh(body,'human',definition.motion.sculpt,true);
        };
        const bone=model.getObjectByName('Root');
        if(definition.motion)slot.modifier=bodyProfile(model,definition.motion);
        Object.assign(slot,{bone,rest:bone.position.clone(),mixer:new AnimationMixer(model),joints:blendJoints(model),blendMs:definition.motion?.blendMs??defaultBlendMs});
      }
      root.position.set((column+.5)*pitch*2.6/height-span,(rows-1-2*row)*1.3,0).applyQuaternion(camera.quaternion);
      root.visible=false;
    }
    scene.updateMatrixWorld(true);scene.matrixWorldAutoUpdate=false;
    const actions=new Map(asset?.animations.filter(clip=>Object.values(clips).includes(clip.name)).map(clip=>[clip.name,clip]));
    canvas.addEventListener('webglcontextlost',lost);
    function prepare(actors,reduced,zoom,timeMs,presentations,refresh=false){
      if(disposed)return;
      const start=performance.now();let dirty=false;
      const poseTick=zoom<1?Math.floor(timeMs*.03):null;
      frames.clear();
      for(const actor of actors){
        const slot=slots.get(actor.id);
        if(!slot)continue;
        frames.set(actor.id,slot.frame);
        const gait=mapActorGait(actor,reduced);
        const state=presentations?.get(actor.id),action=reduced||gait!=='idle'?'idle':state?.action??'idle';
        const special=actor.traversalAction||(actor.jumping?'jump':actor.rolling?'roll':actor.swimDepth>0?'swim':null);
        const tool=slot.rig||special?null:workTool(state);
        const mounted=actor.id==='hero'&&!slot.rig&&!special&&!tool&&state?.mounted===true;
        const waving=tool==='hoe'&&action==='social';
        const motion=mounted||slot.rig||(tool&&!waving)?gait:special||(Object.hasOwn(clips,action)&&action!=='idle'?action:gait);
        if(actor.id!==map.actors[0].id&&!special&&!slot.blending&&poseTick!==null&&slot.tick===poseTick&&slot.root.visible&&slot.action===action&&slot.motion===motion&&slot.frame.tool===tool)continue;
        slot.tick=poseTick;
        const working=tool==='hoe'&&(action==='hoe'||action==='till');
        const elapsed=state?Math.max(0,timeMs/1000-state.since):0;
        const age=working?elapsed:slot.rig?villagePoseAge(action,elapsed):0;
        let phase=gait==='idle'?0:((actor.phase??0)/(2*Math.PI)%1+1)%1;
        if(!slot.rig){
          if(actor.traversalAction)phase=motion==='climb-down'?1-actor.traversalProgress:motion==='hang'&&reduced?0:actor.traversalProgress;
          else if(motion==='jump')phase=actor.jumpProgress;
          else if(motion==='roll')phase=actor.rollProgress;
          else if(motion==='swim')phase=reduced?0:(timeMs*(actor.walking?.00085:.00042))%1;
          else if(motion!==gait)phase=Math.max(0,timeMs/1000-state.since)/actions.get(clips[motion]).duration%1;
        }
        if(!refresh&&slot.mounted===mounted&&!slot.blending&&slot.frame.tool===tool&&slot.motion===motion&&slot.phase===phase&&slot.facing===actor.facing&&slot.action===action&&slot.age===age&&slot.reduced===reduced){slot.time=timeMs;slot.reduced=reduced;continue;}
        if(slot.frame.tool)slot.tools.restore();
        if(slot.mounted&&!mounted){slot.frame.spec=slot.horse.restore();slot.motion='idle';}
        slot.frame.tool=tool;
        slot.action=action;slot.age=age;
        const keys=slot.profile?.poses?.[motion];
        const offset=keys?.length&&!reduced?samplePose(keys,phase,slot.sample):null;
        if(mounted){
          if(!slot.mounted){
            slot.time=timeMs;
            poseBody(slot,'idle',0,actions,timeMs,reduced,null);
            slot.horse??=mountedHero(slot.root,slot.mixer.getRoot(),material,slot.frame.spec,actor.stride??2.4);
          }
          slot.frame.spec=slot.horse.pose(gait,phase*2%1);
        }else if(slot.rig)slot.rig(gait,phase,action,age,offset);
        else poseBody(slot,motion,phase,actions,timeMs,reduced,offset);
        slot.mounted=mounted;slot.frame.mounted=mounted;
        slot.time=timeMs;slot.reduced=reduced;
        slot.motion=motion;slot.phase=phase;slot.facing=actor.facing;
        slot.root.rotation.y=Math.PI/2-actor.facing;
        if(tool){
          slot.tools??=workTools(slot.root,slot.mixer.getRoot(),material,tools);
          slot.tools.pose(tool,age,phase,working,waving);
        }
        slot.root.updateMatrixWorld(true);
        contactAnchor(slot,camera,motion);
        dirty=true;
      }
      for(const [id,slot] of slots){
        const visible=frames.has(id);
        if(visible!==slot.root.visible){slot.root.visible=visible;dirty=true;}
      }
      if(dirty&&frames.size){renderer.render(scene,camera);blit.drawImage(canvas,0,0);updates++;}
      paintMs=performance.now()-start;
      for(const slot of slots.values())if(slot.root.visible&&slot.blending)return true;
    }
    function sculpt(id,design){
      const slot=slots.get(id);
      if(!editable||!slot)return;
      if(design)slot.redesign(design);
      else slot.root.userData.reshape(slot.profile.sculpt);
    }
    return {prepare,sculpt,frame:id=>frames.get(id),dispose,stats:()=>({mode:disposed?'sprites':'3d',active:frames.size,updates,paintMs,drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles})};
  }catch(error){dispose();throw error;}
}
