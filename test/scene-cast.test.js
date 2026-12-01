import test from 'node:test';
import assert from 'node:assert/strict';
import {isCharacterActor,primaryActor,sceneCharacters} from '../src/scene-cast.js';
import {assertDocument,validateDocument} from '../src/schema.js';
import {DocumentStore} from '../src/commands.js';
import {createWwwzardStoriesScene} from '../examples/wwwzard-stories.js';
import {createWwwzardProjectsScene} from '../examples/wwwzard-projects.js';
import {createCampfire} from '../examples/campfire.js';
import {createBottle} from '../examples/bottle.js';
import {createLoveseat} from '../examples/loveseat.js';

const ids=doc=>sceneCharacters(doc).map(a=>a.id);

test('characters do not depend on lighting: unlit portfolio scenes still have Wwwzard', ()=>{
 const stories=createWwwzardStoriesScene(),projects=createWwwzardProjectsScene();
 assert.ok(stories.actors.every(a=>a.unlit),'the stories scene marks every actor unlit');
 assert.deepEqual(ids(stories),['wwzard'],'the plinth and the hinged book are props');
 assert.deepEqual(ids(projects),['wwzard'],'the desk, workbench and shadow are props');
 assert.equal(projects.actors[0].id,'environment');
 assert.equal(projects.actors.find(a=>a.layer==='characters').id,'shadow','the first actor on the characters layer is a prop');
 assert.equal(primaryActor(projects).id,'wwzard','Studio selects Wwwzard, not the shadow or the environment');
});

test('campfire: four campers, the fire on the characters layer is a prop', ()=>{
 const doc=createCampfire();
 assert.deepEqual(ids(doc),doc.actors.filter(a=>a.id.startsWith('camper-')).map(a=>a.id));
 assert.equal(isCharacterActor(doc.actors.find(a=>a.id==='fire')),false);
});

test('an articulated prop on the characters layer is not a character', ()=>{
 const bottle=createBottle(),loveseat=createLoveseat();
 assert.equal(bottle.actors.find(a=>a.id==='ship').role,'prop');
 assert.deepEqual(ids(bottle),[],'the ship in the bottle is a prop');
 assert.equal(primaryActor(bottle).id,'ship','with no characters the first actor on the characters layer is selected');
 assert.equal(primaryActor({actors:[{id:'bg',layer:'background'},{id:'fg',layer:'foreground'}]}).id,'bg','else the first actor');
 assert.deepEqual(ids(loveseat),['lower','upper'],'the loveseat is carried, not a carrier');
});

test('role is authored; without one the characters layer decides', ()=>{
 const one={joints:[{id:'root',parent:null}]};
 const doc={packs:{one},actors:[{id:'drawn',pack:'one'},{id:'lit',pack:'one',layer:'characters',unlit:true},{id:'bg',pack:'one',layer:'background'},{id:'box',pack:'one',role:'prop'},{id:'cameo',pack:'one',layer:'foreground',role:'character'}]};
 assert.deepEqual(ids(doc),['drawn','lit','cameo'],'a single-joint Draw & Rig character counts; an explicit role wins over the layer');
 assert.equal(primaryActor({actors:[]}),undefined);
 assert.equal(isCharacterActor(undefined),false);
});

test('schema: role is optional, character or prop, and survives save/reopen', ()=>{
 const doc=createBottle();
 assertDocument(doc);
 const reopened=new DocumentStore(JSON.parse(JSON.stringify(doc))).document;
 assert.equal(reopened.actors.find(a=>a.id==='ship').role,'prop');
 const bad=structuredClone(doc);bad.actors.find(a=>a.id==='ship').role='hero';
 assert.ok(validateDocument(bad).errors.some(e=>e.path==='actors.ship.role'));
});
