import test from 'node:test';
import assert from 'node:assert/strict';
import {compileSpriteDrawList,compileSpritePuppet,sampleSpritePuppet,spriteAtlasDimensions,spriteDrawingTimes,spriteTileRect,validateSpritePuppet} from '../src/sprite-puppet.js';
import example from '../examples/characters/porch-zombie.puppet.json' with {type:'json'};
import webExample from '../examples/characters/porch-zombie.web.puppet.json' with {type:'json'};

const rig=compileSpritePuppet(example);
const pose=(seconds,part)=>sampleSpritePuppet(rig,seconds).find(p=>p.id===part);
const image=(seconds,part)=>example.atlas.images[pose(seconds,part).tile];
test('a turning parent projects a child in depth and selects art independently of the gesture track',()=>{
  const doc=structuredClone(example);
  doc.parts=['body','leftHand'].map((id,i)=>({
    id,parent:i?'body':null,x:i?4:0,y:0,size:1,pivot:0,depth:0,rotation:0,image:'palm',variants:[],
    space:i?{z:2,bearings:{range:[0,90],images:{palm:['palm','four']}}}:{},
  }));
  doc.clip.tracks={'body.yaw':[[0,0,'linear'],[1,90,'linear']]};
  const rig=compileSpritePuppet(doc),hand=t=>sampleSpritePuppet(rig,t)[1];
  assert.equal(hand(0).x,4);assert.equal(hand(0).z,2);
  assert.ok(Math.abs(hand(1).x-2)<1e-8&&Math.abs(hand(1).z+4)<1e-8);
  assert.equal(doc.atlas.images[hand(1).tile],'four');
  assert.ok(Math.abs(hand(.5).bearing-45)<1e-8);
  delete doc.parts[0].space;delete doc.parts[1].space;doc.clip.tracks={};
  assert.equal(sampleSpritePuppet(compileSpritePuppet(doc),0)[1].x,4);
});
test('the far wrist turns from its dorsal drawing to palm while the other hand counts',()=>{
  assert.ok(Math.abs(pose(0,'leftHand').bearing)>120);
  for(const t of [1.15,5.2]){
    const bearing=pose(t,'leftHand').bearing;
    assert.ok(bearing>50&&bearing<135,`thumb must turn toward the viewer at ${t}s, got ${bearing}°`);
  }
  assert.equal(image(3.2,'leftHand'),'palm');
  assert.ok(pose(0,'leftShoulder').z<pose(0,'rightShoulder').z);
  const head=sampleSpritePuppet(rig,0,{view:48}).find(p=>p.id==='head');
  assert.equal(head.bearing,0);
});
test('signed stops follow the permitted long arc and clamp both keyed and preview angles',()=>{
  const doc=structuredClone(example),body=doc.parts[0];
  body.space={limits:{yaw:[-120,120]}};delete body.skin;doc.parts=[body];
  doc.clip.tracks={'body.yaw':[[0,-200,'linear'],[1,200,'linear']]};
  const rig=compileSpritePuppet(doc);
  for(const [t,expected] of [[0,-120],[.25,-60],[.5,0],[.75,60],[1,120]])
    assert.ok(Math.abs(sampleSpritePuppet(rig,t)[0].bearing-expected)<1e-8);
  assert.ok(Math.abs(sampleSpritePuppet(rig,0,{'body.yaw':900})[0].bearing-120)<1e-8);
  body.space.limits.yaw=[80,-80];assert.throws(()=>validateSpritePuppet(doc),/limits/);
});
test('reassembling a joint cannot move its anatomical stops',()=>{
  const doc=structuredClone(example),body=doc.parts[0],arm=doc.parts.find(p=>p.id==='leftShoulder');
  delete body.skin;body.rotation=0;body.space={};
  delete arm.registration;arm.rotation=10;arm.space={limits:{rotation:[-30,40]}};
  doc.parts=[body,arm];doc.clip.tracks={};
  const bound=compileSpritePuppet(doc,{[body.id]:{},[arm.id]:{rotation:110}});
  const angle=offset=>sampleSpritePuppet(bound,0,{[arm.id+'.rotation']:offset})[1].rotation;
  assert.ok(Math.abs(angle(0)-50)<1e-8);
  assert.ok(Math.abs(angle(-200)+20)<1e-8);
});
test('pronation and supination rotate around the actual elbow-to-wrist line, with mirrored stops',()=>{
  for(const side of ['left','right']){
    const part=example.parts.find(p=>p.id===side+'Elbow');
    const [min,max]=part.space.limits.twist;
    assert.deepEqual([min,max],side==='left'?[-180,0]:[0,180]);
    const hand=v=>sampleSpritePuppet(rig,3.2,{[part.id+'.twist']:v}).find(p=>p.id===side+'Hand');
    const wrist=p=>{const r=p.rotation*Math.PI/180,d=example.parts.find(s=>s.id===p.id).pivot*p.size*p.stretch;return [p.x-Math.sin(r)*d,p.y+Math.cos(r)*d,p.z];};
    assert.deepEqual(hand(-300),hand(min));assert.deepEqual(hand(300),hand(max));
    assert.notEqual(hand(min).tile,hand(max).tile);
    const middle=hand((min+max)/2);
    assert.ok(middle.bearing>65&&middle.bearing<115,`${side} hand crosses the thumb-facing edge`);
    const a=wrist(hand(min)),b=wrist(hand(max));assert.ok(Math.hypot(...a.map((v,i)=>v-b[i]))<1e-7);
  }
});
test('direction, expression and hand drawings change independently of the waving arm',()=>{
  assert.equal(image(0,'head'),'profile');
  assert.equal(image(.585,'body'),'torsoQuarter');
  assert.equal(image(1.3,'head'),'front');
  assert.equal(image(2.6,'rightHand'),'fist');
  assert.equal(image(2.7,'rightHand'),'uncurl');
  assert.equal(image(3,'rightHand'),'four');
  const headAt=(seconds,overrides)=>sampleSpritePuppet(rig,seconds,overrides).find(p=>p.id==='head');
  const tiles=spriteDrawingTimes(example).map(t=>headAt(t).tile);
  assert.equal(new Set(tiles).size,49);
  const displayed=Array.from({length:47},(_,i)=>headAt(.2+i/60).tile);
  assert.ok(new Set(displayed).size>=44,'turn advances on nearly every 60 Hz refresh');
  for(let view=0;view<49;view++){
    const rest=headAt(0,{view});
    for(const channel of ['leftEyelid','rightEyelid','mouth']){
      const samples=Array.from({length:11},(_,level)=>headAt(0,{view,[channel]:level}));
      assert.equal(new Set(samples.map(p=>p.layers.find(l=>l.channel===channel).x)).size,11);
      assert.deepEqual(samples.map(p=>p.layers.find(l=>l.channel===channel).empty),[true,...Array(10).fill(false)]);
      for(const p of samples){
        assert.equal(p.tile,rest.tile);
        assert.deepEqual(p.layers.filter(l=>l.channel!==channel),rest.layers.filter(l=>l.channel!==channel));
      }
    }
  }
  assert.equal(image(4.35,'rightHand'),'four');
  assert.ok(Math.abs(pose(1.85,'leftHand').rotation-pose(2.17,'leftHand').rotation)>20);
  assert.deepEqual(sampleSpritePuppet(rig,0),sampleSpritePuppet(rig,example.clip.duration));
});
test('the trousers follow the pelvis and the supporting boot stays planted through the wave',()=>{
  for(const side of ['left','right']){
    assert.equal(example.parts.find(p=>p.id===side+'Hip').parent,'pelvis');
    const slots=['Hip','Knee','Foot','Shoulder','Elbow','Hand'].map(j=>image(0,side+j));
    assert.equal(new Set(slots).size,slots.length);
  }
  for(const t of [0,.55,5.9])assert.ok(pose(t,'leftHand').depth<pose(t,'leftHip').depth);
  assert.ok(pose(2.88,'leftHand').depth>pose(2.88,'leftHip').depth);
  for(const t of [0,.55,5.9])assert.ok(pose(t,'leftShoulder').depth<pose(t,'pelvis').depth);
  const foot=pose(0,'leftFoot');
  for(let i=0;i<408;i++){
    const sample=pose(i/60,'leftFoot');
    assert.ok(Math.hypot(sample.x-foot.x,sample.y-foot.y)<.03);
    assert.ok(Math.abs(sample.z-foot.z)<1e-8);
  }
  assert.ok(Math.abs(pose(3.18,'rightKnee').rotation-pose(0,'rightKnee').rotation)>8);
  assert.notEqual(image(0,'pelvis'),image(1.82,'pelvis'));
  assert.ok(Math.abs(pose(1,'pelvis').rotation-pose(2,'pelvis').rotation)>2);
  assert.ok(Math.abs(foot.y-18.7)<.05,'support boot retains the authored waistband-to-sole distance');
});
test('an independently held turn keeps the arm on the sleeve socket',()=>{
  const front=sampleSpritePuppet(rig,0,{view:48}),quarter=sampleSpritePuppet(rig,0,{view:24});
  const arm=pose=>pose.find(p=>p.id==='rightShoulder');
  assert.notEqual(arm(front).tile,arm(quarter).tile);
  assert.ok(arm(front).x-arm(quarter).x>.8);
  assert.equal(arm(front).rotation,arm(quarter).rotation);
});
test('pelvis contacts clear both arms without stretching the bones or losing the rear draw order',()=>{
  const unchecked={...rig,contacts:[]},penetrated=new Set(),overlaps=new Set();
  function socket(p){
    const offset=example.parts.find(part=>part.id===p.id).pivot*p.size*p.stretch,a=p.rotation*Math.PI/180;
    return [p.x-offset*Math.sin(a),p.y+offset*Math.cos(a),p.z];
  }
  function length(p,q){const a=socket(p);return Math.hypot(...socket(q).map((v,i)=>v-a[i]));}
  for(let frame=0;frame<=408;frame++){
    const sample=r=>Object.fromEntries(sampleSpritePuppet(r,frame/60,{},true).map(p=>[p.id,p]));
    const before=sample(unchecked),after=sample(rig);
    for(const side of ['left','right']){
      const sign=side==='left'?-1:1;
      for(const suffix of ['Elbow','Hand']){
        const id=side+suffix,parent=side+(suffix==='Hand'?'Elbow':'Shoulder');
        assert.ok(Math.abs(length(after[parent],after[id])-length(before[parent],before[id]))<1e-8);
        for(const pose of [before,after]){
          for(const a of pose[id].collision)for(const b of pose.pelvis.collision){
            const xy=Math.hypot(a.x-b.x,a.y-b.y),sum=a.r+b.r;
            const gap=Math.hypot(xy,Math.max(0,sign*(a.z-b.z)))-sum;
            if(pose===before){if(gap<-.001)penetrated.add(id);continue;}
            assert.ok(gap>=-1e-7,`${id} penetrates pelvis at frame ${frame}`);
            if(xy>=sum)continue;
            overlaps.add(id);assert.ok(sign*(pose[id].depth-pose.pelvis.depth)>0);
          }
        }
      }
    }
  }
  assert.ok(penetrated.has('leftElbow')&&penetrated.has('rightElbow'));
  assert.ok(overlaps.has('leftHand')&&overlaps.has('rightHand'));
});
test('an edited inward shoulder pose clears an actual hand penetration',()=>{
  const doc=structuredClone(example);doc.clip.tracks['leftShoulder.rotation']=[[0,-40]];
  const rig=compileSpritePuppet(doc);
  function handClearance(r){
    const pose=sampleSpritePuppet(r,3.2,{'leftElbow.rotation':20},true);
    const hand=pose.find(p=>p.id==='leftHand'),hip=pose.find(p=>p.id==='pelvis');
    return Math.min(...hand.collision.flatMap(a=>hip.collision.map(b=>
      Math.hypot(a.x-b.x,a.y-b.y,Math.max(0,b.z-a.z))-a.r-b.r)));
  }
  assert.ok(handClearance({...rig,contacts:[]})<-.5);
  assert.ok(handClearance(rig)>=0);
});
test('a second bind pose with one arm segment keeps its authored wrist position and bend at rest',()=>{
  const doc=structuredClone(example);
  doc.clip.tracks={};doc.clip.loop=false;
  const bindings={body:{x:1,y:2,rotation:30,size:1},leftShoulder:{x:-4,y:6,rotation:12,size:.8},
    leftHand:{x:-7,y:11,rotation:50,size:.6}};
  const result=sampleSpritePuppet(compileSpritePuppet(doc,bindings),0);
  for(const p of result)for(const field of ['x','y','rotation','size'])assert.ok(Math.abs(p[field]-bindings[p.id][field])<1e-9);
});
test('a malformed drawing key fails before replacing an open puppet',()=>{
  const doc=structuredClone(example);doc.clip.tracks.grip[0][1]=99;
  assert.throws(()=>validateSpritePuppet(doc),/grip/);
});
test('shirt deformation follows independent shoulder edits, including partial assemblies and legacy puppets',()=>{
  const doc=structuredClone(example);
  doc.clip.tracks={'view':[[0,48,'step']],'leftShoulder.rotation':[[0,82]],'rightShoulder.rotation':[[0,-16]]};
  const body=rig=>sampleSpritePuppet(rig,0).find(p=>p.id==='body');
  assert.deepEqual(body(compileSpritePuppet(doc)).deformation.angles,[82,-16]);
  const parts=Object.fromEntries(doc.parts.filter(p=>['body','rightShoulder'].includes(p.id)).map(p=>[p.id,p]));
  assert.deepEqual(body(compileSpritePuppet(doc,parts)).deformation.angles,[0,-16]);
  const skin=doc.parts[0].skin;
  delete doc.parts[0].skin;
  assert.equal(body(compileSpritePuppet(doc)).deformation,undefined);
  doc.parts[0].skin=skin;skin.views[48].weights='AQ==';
  assert.throws(()=>validateSpritePuppet(doc),/skin weights/);
});

test('compiled crowd frames retain socket transforms and fall back for unbaked cloth',()=>{
  const parent={id:'body',x:10,y:20,rotation:90,size:1,tile:0};
  const child={...parent,id:'hand',x:13,y:24,rotation:90,size:2,stretch:.5,tile:1};
  const gridDoc={...example,atlas:{tile:example.atlas.tile,columns:20,images:example.atlas.images,src:example.atlas.src}};
  const packedGrid=compileSpriteDrawList(gridDoc,[[parent,child]],'body');
  assert.deepEqual([...packedGrid.offsets],[0,22]);
  const [sheet,sx,sy,w,h,a,b,c,d,x,y]=packedGrid.commands.slice(11);
  assert.deepEqual([sheet,sx,sy,w,h],[0,example.atlas.tile,0,example.atlas.tile,example.atlas.tile]);
  assert.ok(Math.abs(a-18)<1e-6&&Math.abs(b)<1e-6&&Math.abs(c)<1e-6&&Math.abs(d-9)<1e-6);
  assert.ok(Math.abs(x+5)<1e-6&&Math.abs(y+7.5)<1e-6);

  // Cropped/packed atlas maps each sub-rect back to its exact logical bounds in world space.
  const packed=compileSpriteDrawList(example,[[parent,child]],'body');
  const [psheet,psx,psy,pw,ph,pa,pb,pc,pd,px,py]=packed.commands.slice(11);
  const [rsx,rsy,rsw,rsh,rox,roy,rlw,rlh]=spriteTileRect(example.atlas,1);
  assert.deepEqual([psheet,psx,psy,pw,ph],[0,rsx,rsy,rsw,rsh]);
  const scale=18/example.atlas.tile;
  assert.ok(Math.abs(pa-rlw*scale)<1e-5&&Math.abs(pb)<1e-5&&Math.abs(pc)<1e-5&&Math.abs(pd-rlh*scale*.5)<1e-5);
  assert.ok(Math.abs(px-(4+rox*scale-9))<1e-5&&Math.abs(py-(-3+(roy*scale-9)*.5))<1e-5);

  const shirt={...parent,deformation:{view:0,angles:[30]}};
  assert.equal(compileSpriteDrawList(example,[[shirt]],'body'),null);
  assert.equal(compileSpriteDrawList(example,[[shirt]],'body',{'body/0/0/30':[1,2,3,4,5,6]}).commands[0],1);
});

test('porch-zombie atlases stay within decoded-memory and transfer budgets with exact rig parity',()=>{
  const MiB=1024*1024;
  const studioAtlas=spriteAtlasDimensions(example.atlas);
  const webAtlas=spriteAtlasDimensions(webExample.atlas);
  // Baseline uncropped grid was 2560x3946 = 38.54 MiB decoded RGBA and 1,815 KiB WebP.
  assert.ok(studioAtlas.decodedBytes<=18*MiB,`Studio atlas decoded RGBA (${(studioAtlas.decodedBytes/MiB).toFixed(2)} MiB) exceeds 18 MiB budget`);
  assert.ok(webAtlas.decodedBytes<=8*MiB,`Website atlas decoded RGBA (${(webAtlas.decodedBytes/MiB).toFixed(2)} MiB) exceeds 8 MiB budget`);
  const webpBytes=Buffer.from(webExample.atlas.src.split(',')[1],'base64').length;
  assert.ok(webpBytes<=1024*1024,`Website atlas WebP (${(webpBytes/1024).toFixed(1)} KiB) exceeds 1024 KiB transfer budget`);

  const webRig=compileSpritePuppet(webExample);
  for(const t of [0,0.65,1.3,1.85,2.7,3.2,4.0,4.35,5.15,6.7]){
    const a=sampleSpritePuppet(rig,t),b=sampleSpritePuppet(webRig,t);
    assert.equal(a.length,b.length);
    for(let i=0;i<a.length;i++){
      for(const key of ['id','x','y','z','rotation','size','tile','depth','bearing','stretch'])assert.equal(a[i][key],b[i][key],`Mismatch at t=${t} ${a[i].id}.${key}`);
      if(a[i].layers){
        assert.equal(a[i].layers.length,b[i].layers.length);
        for(let j=0;j<a[i].layers.length;j++){
          assert.equal(a[i].layers[j].empty,b[i].layers[j].empty);
          if(!a[i].layers[j].empty){
            assert.ok(Math.abs(a[i].layers[j].left-b[i].layers[j].left)<1e-3);
            assert.ok(Math.abs(a[i].layers[j].top-b[i].layers[j].top)<1e-3);
          }
        }
      }
    }
  }
});

test('packed atlas validation rejects out-of-bounds rects, bad layer cells and unsafe atlas URLs',()=>{
  const badRect=structuredClone(example);
  badRect.atlas.rects[0]=[badRect.atlas.width,0,10,10,0,0];
  assert.throws(()=>validateSpritePuppet(badRect),/atlas rects/);

  const overlap=structuredClone(example);
  const used=overlap.atlas.rects.findIndex(r=>r&&r[2]>0&&r[3]>0),other=overlap.atlas.rects.findIndex((r,i)=>i>used&&r&&r[2]>0&&r[3]>0);
  overlap.atlas.rects[other]=[...overlap.atlas.rects[used]];
  assert.throws(()=>validateSpritePuppet(overlap),/atlas rects/,'two tiles may not sample the same atlas pixels');

  const badCell=structuredClone(example);
  const head=badCell.parts.find(p=>p.id==='head');
  head.layers[0].views[0].cells[1]=[0,badCell.atlas.height,10,10,0,0];
  assert.throws(()=>validateSpritePuppet(badCell),/layer cells/);

  const badSrc=structuredClone(example);
  badSrc.atlas.src='javascript:alert(1)';
  assert.throws(()=>validateSpritePuppet(badSrc),/atlas/);
});
