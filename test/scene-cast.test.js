import test from 'node:test';
import assert from 'node:assert/strict';
import {isCharacterActor,rigDepth,sceneCharacters} from '../src/scene-cast.js';
import {createWwwzardStoriesScene} from '../examples/wwwzard-stories.js';
import {createWwwzardProjectsScene} from '../examples/wwwzard-projects.js';
import {createCampfire} from '../examples/campfire.js';

const ids=doc=>sceneCharacters(doc).map(a=>a.id);

test('characters do not depend on lighting: unlit portfolio scenes still have Wwwzard', ()=>{
 const stories=createWwwzardStoriesScene(),projects=createWwwzardProjectsScene();
 assert.ok(stories.actors.every(a=>a.unlit),'the stories scene marks every actor unlit');
 assert.deepEqual(ids(stories),['wwzard'],'the plinth and the hinged book stay scenery');
 assert.deepEqual(ids(projects),['wwzard'],'the desk, workbench and shadow stay scenery');
});

test('campfire: four campers, the unlit fire on the characters layer is scenery', ()=>{
 const doc=createCampfire();
 assert.deepEqual(ids(doc),doc.actors.filter(a=>a.id.startsWith('camper-')).map(a=>a.id));
 assert.equal(isCharacterActor(doc,doc.actors.find(a=>a.id==='fire')),false);
});

test('layers and rig depth', ()=>{
 const rig={joints:[{id:'root',parent:null},{id:'arm',parent:'root'},{id:'hand',parent:'arm'}]},prop={joints:[{id:'root',parent:null},{id:'lid',parent:'root'}]};
 assert.equal(rigDepth(rig),2);assert.equal(rigDepth(prop),1);assert.equal(rigDepth(undefined),0);
 assert.equal(rigDepth({joints:[{id:'a',parent:'b'},{id:'b',parent:'a'}]})<=2,true,'cycles terminate');
 const doc={packs:{rig,prop},actors:[{id:'hero',pack:'rig'},{id:'lit',pack:'rig',layer:'characters',unlit:true},{id:'bg',pack:'rig',layer:'background'},{id:'box',pack:'prop'}]};
 assert.deepEqual(ids(doc),['hero','lit']);
});
