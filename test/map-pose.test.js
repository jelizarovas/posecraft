import test from 'node:test';
import assert from 'node:assert/strict';
import {samplePose,validProfile} from '../src/map-pose.js';
import {BoxGeometry,Mesh} from 'three';
import {sculptMesh} from '../src/map-sculpt.js';

test('sculpt regions and offsets are rig specific',()=>{
  assert.ok(validProfile({rig:'cow',sculpt:{muzzle:-25}}));
  assert.ok(validProfile({rig:'adventurer',sculpt:{jaw:25}}));
  for(const sculpt of [null,[],true,{muzzle:2},{jaw:26},{jaw:1.5},{jaw:'1'},{constructor:1}]){
    assert.equal(validProfile({rig:'adventurer',sculpt}),false);
  }
});

test('mesh sculpt always samples rest geometry and preserves shared data',()=>{
  const source=new BoxGeometry(.2,.1,.2).translate(0,1.09,0),mesh=new Mesh(source);
  const initial=source.attributes.position.array.slice();
  const reshape=sculptMesh(mesh,'human',undefined,true);
  reshape({waist:25});
  const wide=mesh.geometry.attributes.position.array.slice();
  assert.notDeepEqual(wide,initial);
  reshape({waist:-25});reshape({waist:25});
  assert.deepEqual(mesh.geometry.attributes.position.array,wide);
  assert.deepEqual(source.attributes.position.array,initial);
  reshape();assert.deepEqual(mesh.geometry.attributes.position.array,initial);
  assert.deepEqual(mesh.geometry.attributes.normal.array,source.attributes.normal.array);
});

const key={at:50,nod:20,turn:-12,swing:8};
test('pose curves return to neutral and reuse the output',()=>{
  const output={};
  assert.equal(samplePose([key],.25,output),output);
  assert.deepEqual(output,{nod:10,turn:-6,swing:4});
  assert.deepEqual(samplePose([key],.75),output);
  assert.deepEqual(samplePose([key],1),samplePose([key],0));
  assert.equal(samplePose([key],.5).turn,-12);
});
test('rig profiles reject invalid joints, intervals, ranges and contact edits',()=>{
  const profile={rig:'adventurer',blendMs:110};
  assert.ok(validProfile(profile));
  assert.ok(validProfile({...profile,poses:{jump:[key]}}));
  for(const patch of [{width:120},{head:null},{poses:{vault:[key]}},{rig:'cow',poses:{jump:[key]}}])assert.ok(!validProfile({...profile,...patch}));
  for(const walk of [[key,key],[key,{...key,at:40}],[{...key,turn:NaN}],[{...key,at:0}],[{...key,at:100}],Array.from({length:25},(_,index)=>({...key,at:index+1}))]){
    assert.ok(!validProfile({...profile,poses:{walk}}));
  }
});
