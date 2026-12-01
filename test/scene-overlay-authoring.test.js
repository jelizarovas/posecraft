import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {resolveScene,libraryHash} from '../src/scene-compose.js';
import {assertDocument} from '../src/schema.js';
import {DocumentStore} from '../src/commands.js';
import {openSharedScenes,resolveSharedScene,commitSharedSceneEdit,saveSharedScenes,exportSharedScenes,hasSceneEdits,scenesUsingLibrary,sharedSceneReferences} from '../src/scene-overlay-authoring.js';

const dir=new URL('../releases/shared/',import.meta.url);
const read=name=>({name,doc:JSON.parse(fs.readFileSync(new URL(name,dir),'utf8'))});
const FILES=['wwwzard.character.library.json','wwwzard.desk.library.json','wwwzard.overlay.json','wwwzard-contact.overlay.json'];
const open=()=>openSharedScenes(FILES.map(read)).workspace;
const part=(scene,id)=>scene.packs.wwzard.parts.find(p=>p.id===id);
// Edit as Studio does: through DocumentStore commands, which also bump the revision.
const edit=(scene,commands)=>{const store=new DocumentStore(scene);store.transact(commands);return store.document;};
const partPath=(scene,id,...rest)=>['packs','wwzard','parts',scene.packs.wwzard.parts.findIndex(p=>p.id===id),...rest];

test('opens the two Wwwzard overlays with their libraries and resolves them to the shipped scenes',()=>{
  const ws=open();
  assert.deepEqual(Object.keys(ws.overlays),['wwwzard','wwwzard-contact']);
  for(const name of ['wwwzard','wwwzard-contact']){
    const shipped=resolveScene(read(`${name}.overlay.json`).doc,[read(FILES[0]).doc,read(FILES[1]).doc]);
    assert.equal(JSON.stringify(resolveSharedScene(ws,name)),JSON.stringify(shipped));
  }
  assert.deepEqual(scenesUsingLibrary(ws,'wwwzard.character'),['wwwzard','wwwzard-contact']);
  assert.deepEqual(sharedSceneReferences(ws,'wwwzard-contact')['wwwzard.character'],['wwzard']);
});

test('a shared-character edit committed to the library reaches both scenes and restamps every hash',()=>{
  const ws=open(),home=resolveSharedScene(ws,'wwwzard'),contactBefore=resolveSharedScene(ws,'wwwzard-contact');
  const edited=edit(home,[{op:'set',path:partPath(home,'hat-crown','fill'),value:'#123456'}]);
  assert.ok(hasSceneEdits(home,edited));
  const result=commitSharedSceneEdit(ws,'wwwzard',edited,{target:'library'});
  assert.deepEqual(result.changedLibraries,['wwwzard.character']);
  assert.deepEqual(result.changedScenes.sort(),['wwwzard','wwwzard-contact']);
  assert.equal(result.sceneOnly,false);
  const next=result.workspace,library=next.libraries['wwwzard.character'];
  assert.equal(part(library,'hat-crown').fill,'#123456');
  assert.equal(library.hash,libraryHash(library));
  assert.notEqual(library.hash,ws.libraries['wwwzard.character'].hash);
  for(const overlay of Object.values(next.overlays))assert.equal(overlay.libraries['wwwzard.character'],library.hash);
  // The desk library is untouched.
  assert.equal(next.libraries['wwwzard.desk'],ws.libraries['wwwzard.desk']);
  const exported=exportSharedScenes(next);
  assert.deepEqual(Object.keys(exported).sort(),['wwwzard-contact.overlay.json','wwwzard-contact.scene.json','wwwzard.character.library.json','wwwzard.desk.library.json','wwwzard.overlay.json','wwwzard.scene.json']);
  for(const name of ['wwwzard','wwwzard-contact']){
    const scene=JSON.parse(exported[`${name}.scene.json`]);
    assert.equal(part(scene,'hat-crown').fill,'#123456',`${name} picks up the shared edit`);
    // From the exported files alone, as a website loads them.
    const resolved=resolveScene(JSON.parse(exported[`${name}.overlay.json`]),[JSON.parse(exported['wwwzard.character.library.json']),JSON.parse(exported['wwwzard.desk.library.json'])]);
    assert.equal(JSON.stringify(resolved)+'\n',exported[`${name}.scene.json`]);
  }
  // Contact changed only in that part's fill.
  const contactAfter=JSON.parse(exported['wwwzard-contact.scene.json']);
  part(contactAfter,'hat-crown').fill=part(contactBefore,'hat-crown').fill;
  assert.equal(JSON.stringify(contactAfter),JSON.stringify(contactBefore));
  // Home's overlay keeps inheriting the parts, and its revision is not bumped by a library commit.
  assert.deepEqual(next.overlays.wwwzard.scene.packs.wwzard.parts,{$inherit:true});
  assert.equal(next.overlays.wwwzard.scene.revision,home.revision);
});

test('an overlay-only edit is stored as a patch in that overlay and changes no other scene or library',()=>{
  const ws=open(),contact=resolveSharedScene(ws,'wwwzard-contact'),homeText=JSON.stringify(ws.overlays.wwwzard);
  const edited=edit(contact,[{op:'set',path:partPath(contact,'hat-crown','fill'),value:'#abcdef'}]);
  const result=commitSharedSceneEdit(ws,'wwwzard-contact',edited,{target:'overlay'});
  assert.deepEqual(result.changedLibraries,[]);
  assert.deepEqual(result.changedScenes,['wwwzard-contact']);
  const next=result.workspace,parts=next.overlays['wwwzard-contact'].scene.packs.wwzard.parts;
  // A merge patch on the library part, not a copy of it.
  assert.deepEqual(parts.find(entry=>entry==='hat-crown'||entry.$inherit==='hat-crown'||entry.id==='hat-crown'),{$inherit:'hat-crown',fill:'#abcdef'});
  for(const id of Object.keys(ws.libraries))assert.equal(JSON.stringify(next.libraries[id]),JSON.stringify(ws.libraries[id]));
  assert.equal(JSON.stringify(next.overlays.wwwzard),homeText);
  assert.equal(part(resolveSharedScene(next,'wwwzard'),'hat-crown').fill,part(resolveSharedScene(ws,'wwwzard'),'hat-crown').fill);
  assert.equal(JSON.stringify(resolveSharedScene(next,'wwwzard-contact')),JSON.stringify(edited));
  // Untouched overlay entries are unchanged: the edit did not rewrite the rest of the overlay.
  const before=ws.overlays['wwwzard-contact'].scene.packs.wwzard,after=next.overlays['wwwzard-contact'].scene.packs.wwzard;
  assert.equal(JSON.stringify(after.joints),JSON.stringify(before.joints));
  assert.equal(after.parts.length,before.parts.length);
});

test('combined: shared edit then overlay edit; save and reopen keeps both; export resolves each scene correctly',()=>{
  let ws=open();
  const home=resolveSharedScene(ws,'wwwzard');
  ws=commitSharedSceneEdit(ws,'wwwzard',edit(home,[{op:'set',path:partPath(home,'hat-band','fill'),value:'#00ff88'}]),{target:'library'}).workspace;
  const contact=resolveSharedScene(ws,'wwwzard-contact');
  assert.equal(part(contact,'hat-band').fill,'#00ff88');
  ws=commitSharedSceneEdit(ws,'wwwzard-contact',edit(contact,[{op:'set',path:partPath(contact,'buckle-gold','fill'),value:'#ff0000'}])).workspace;
  const saved=JSON.parse(JSON.stringify(saveSharedScenes(ws)));
  const reopened=openSharedScenes([{name:'wwwzard.shared.json',doc:saved}]).workspace;
  assert.equal(JSON.stringify(reopened),JSON.stringify(ws));
  const files=exportSharedScenes(reopened),homeScene=JSON.parse(files['wwwzard.scene.json']),contactScene=JSON.parse(files['wwwzard-contact.scene.json']);
  assert.equal(part(homeScene,'hat-band').fill,'#00ff88');assert.equal(part(contactScene,'hat-band').fill,'#00ff88');
  assert.equal(part(contactScene,'buckle-gold').fill,'#ff0000');assert.notEqual(part(homeScene,'buckle-gold').fill,'#ff0000');
  assertDocument(homeScene);assertDocument(contactScene);
  // Exported files reopen as a set too; the resolved .scene.json files are skipped.
  const again=openSharedScenes(Object.entries(files).map(([name,text])=>({name,doc:JSON.parse(text)})));
  assert.deepEqual(again.skipped.sort(),['wwwzard-contact.scene.json','wwwzard.scene.json']);
  assert.equal(JSON.stringify(again.workspace),JSON.stringify(ws));
});

test('a library commit keeps scene-only values in the overlay and reports it',()=>{
  const ws=open(),home=resolveSharedScene(ws,'wwwzard');
  const clipId=Object.keys(home.packs.wwzard.clips).find(id=>!ws.libraries['wwwzard.character'].packs.wwzard.clips?.[id]);
  assert.ok(clipId,'Home has a scene-only clip');
  const edited=edit(home,[{op:'set',path:partPath(home,'hat-crown','fill'),value:'#222222'},{op:'set',path:['packs','wwzard','clips',clipId,'duration'],value:home.packs.wwzard.clips[clipId].duration+1}]);
  const result=commitSharedSceneEdit(ws,'wwwzard',edited,{target:'library'});
  assert.equal(result.sceneOnly,true);
  const library=result.workspace.libraries['wwwzard.character'],libraryPack=library.packs.wwzard;
  assert.equal(libraryPack.clips?.[clipId],undefined);
  assert.equal(part(library,'hat-crown').fill,'#222222');
  assert.equal(resolveSharedScene(result.workspace,'wwwzard-contact').packs.wwzard.clips[clipId]?.duration,resolveSharedScene(ws,'wwwzard-contact').packs.wwzard.clips[clipId]?.duration);
});

test('library edits that would break another scene are refused without changing the workspace',()=>{
  const ws=open(),home=resolveSharedScene(ws,'wwwzard'),snapshot=JSON.stringify(ws);
  // The shared state host-arrive-left would play Home's clip "work", which Contact does not have.
  const shared=edit(home,[{op:'set',path:['packs','wwzard','states','host-arrive-left','clip'],value:'work'}]);
  assert.throws(()=>commitSharedSceneEdit(ws,'wwwzard',shared,{target:'library'}),/would break shared scene "wwwzard-contact".*Nothing was committed/s);
  assert.equal(JSON.stringify(ws),snapshot);
  assert.equal(commitSharedSceneEdit(ws,'wwwzard',shared).workspace.overlays['wwwzard-contact'],ws.overlays['wwwzard-contact']);
  const parts=home.packs.wwzard.parts.filter(p=>p.id!=='hat-crown');
  const edited=edit(home,[{op:'set',path:['packs','wwzard','parts'],value:parts}]);
  // The same removal is fine as a Home-only overlay edit.
  const result=commitSharedSceneEdit(ws,'wwwzard',edited);
  assert.equal(part(resolveSharedScene(result.workspace,'wwwzard'),'hat-crown'),undefined);
  assert.ok(part(resolveSharedScene(result.workspace,'wwwzard-contact'),'hat-crown'));
});

test('opening refuses stale hashes, missing libraries and duplicate scenes',()=>{
  const [character,desk,home,contact]=FILES.map(read);
  assert.throws(()=>openSharedScenes([desk,home]),/wwwzard: .*"wwwzard\.character".*not supplied/);
  const stale={...character,doc:{...character.doc,packs:{...character.doc.packs,extra:{}}}};
  assert.throws(()=>openSharedScenes([stale,desk,home]),/edited after export/);
  assert.throws(()=>openSharedScenes([character,desk,home,{...home}]),/supplied twice/);
  assert.throws(()=>openSharedScenes([character,desk]),/at least one scene overlay/);
  assert.throws(()=>commitSharedSceneEdit(openSharedScenes([character,desk,home,contact]).workspace,'wwwzard',resolveScene(home.doc,[character.doc,desk.doc]),{target:'both'}),/target/);
});

// ---- Review regressions (4021b93) ----
const lib=ws=>ws.libraries['wwwzard.character'].packs.wwzard;
const libPart=(ws,id)=>lib(ws).parts.find(p=>p.id===id);
const contactEntry=(ws,id)=>ws.overlays['wwwzard-contact'].scene.packs.wwzard.parts.find(e=>e===id||e.$inherit===id||e.id===id);
const commitLibrary=(ws,name,doc)=>commitSharedSceneEdit(ws,name,doc,{target:'library'});

test('review 1: library deletions from Contact succeed and reach Home; the desk library can be dropped',async()=>{
  const {removeSceneEntity}=await import('../src/scene-graph.js');
  const ws=open(),contact=resolveSharedScene(ws,'wwwzard-contact');
  // Contact lists every part explicitly.
  const noCrown=structuredClone(contact);noCrown.packs.wwzard.parts=noCrown.packs.wwzard.parts.filter(p=>p.id!=='hat-crown');
  let result=commitLibrary(ws,'wwwzard-contact',noCrown);
  assert.equal(result.sceneOnly,false);assert.equal(libPart(result.workspace,'hat-crown'),undefined);
  for(const name of ['wwwzard','wwwzard-contact'])assert.equal(part(resolveSharedScene(result.workspace,name),'hat-crown'),undefined,name);
  // A shared state: Home's {$inherit:true} entry for it is pruned with the library value.
  const noState=structuredClone(contact);delete noState.packs.wwzard.states['host-depart-left'];
  result=commitLibrary(ws,'wwwzard-contact',noState);
  assert.equal(result.sceneOnly,false);assert.equal(lib(result.workspace).states['host-depart-left'],undefined);
  assert.equal(resolveSharedScene(result.workspace,'wwwzard').packs.wwzard.states['host-depart-left'],undefined);
  assert.equal(result.workspace.overlays.wwwzard.scene.packs.wwzard.states['host-depart-left'],undefined);
  // Removing every pack that uses wwwzard.desk (with what refers to them) drops the reference; Home keeps it.
  let noDesk=structuredClone(contact);const desk=['room','desk','keyboard','screen','sky'];
  // Detach the lighting, host transition and graph that use the desk actors first: removal refuses otherwise.
  for(const key of ['materialLighting','hostTransition','behaviorGraph','motionLayers'])delete noDesk[key];
  for(const id of desk)noDesk=removeSceneEntity(noDesk,'actor',id);
  for(const id of desk)delete noDesk.packs[id];
  assertDocument(noDesk);
  result=commitLibrary(ws,'wwwzard-contact',noDesk);
  assert.equal(result.sceneOnly,true);assert.deepEqual(result.changedLibraries,[]);
  assert.deepEqual(Object.keys(result.workspace.overlays['wwwzard-contact'].libraries),['wwwzard.character']);
  assert.equal(JSON.stringify(resolveSharedScene(result.workspace,'wwwzard-contact')),JSON.stringify({...noDesk,revision:contact.revision}));
  assert.ok(exportSharedScenes(result.workspace)['wwwzard.desk.library.json'],'Home still exports the desk library');
});

test('review 1: a part added from Contact goes to the library and is not reported as scene-only',()=>{
  const ws=open(),contact=resolveSharedScene(ws,'wwwzard-contact'),edited=structuredClone(contact);
  const at=edited.packs.wwzard.parts.findIndex(p=>p.id==='hat-band')+1;
  edited.packs.wwzard.parts.splice(at,0,{id:'star-pin',joint:'hat',d:'M0 0L6 0L3 6Z',fill:'#ffd34d'});
  const result=commitLibrary(ws,'wwwzard-contact',edited);
  assert.equal(result.sceneOnly,false);
  const ids=lib(result.workspace).parts.map(p=>p.id);assert.equal(ids[ids.indexOf('hat-band')+1],'star-pin');
  assert.equal(contactEntry(result.workspace,'star-pin'),'star-pin');
  assert.ok(part(resolveSharedScene(result.workspace,'wwwzard'),'star-pin'),'Home inherits the new part');
});

test('review 2a: an array Contact overrides is never copied into the library',()=>{
  const ws=open(),before=JSON.stringify(libPart(ws,'right-sleeve').spatial),contact=resolveSharedScene(ws,'wwwzard-contact');
  assert.ok(Array.isArray(contactEntry(ws,'right-sleeve').spatial.morph.layers),'Contact overrides right-sleeve morph layers');
  // An inherited key of the same part goes to the library; the overridden layers stay out of it.
  let result=commitLibrary(ws,'wwwzard-contact',edit(contact,[{op:'set',path:partPath(contact,'right-sleeve','fill'),value:'#335577'}]));
  assert.equal(result.sceneOnly,false);
  assert.equal(libPart(result.workspace,'right-sleeve').fill,'#335577');
  assert.equal(JSON.stringify(libPart(result.workspace,'right-sleeve').spatial),before);
  assert.match(before,/queryLift/);assert.match(before,/hostBody/);assert.match(before,/hostArms/);
  assert.equal(part(resolveSharedScene(result.workspace,'wwwzard'),'right-sleeve').fill,'#335577');
  // Editing the overridden array itself in library mode keeps it in Contact.
  const layers=structuredClone(part(contact,'right-sleeve').spatial.morph.layers);layers[0].frames[0].value=.4;
  result=commitLibrary(ws,'wwwzard-contact',edit(contact,[{op:'set',path:partPath(contact,'right-sleeve','spatial','morph','layers'),value:layers}]));
  assert.equal(result.sceneOnly,true);assert.deepEqual(result.changedLibraries,[]);
  assert.equal(JSON.stringify(libPart(result.workspace,'right-sleeve').spatial),before);
  assert.equal(part(resolveSharedScene(result.workspace,'wwwzard-contact'),'right-sleeve').spatial.morph.layers[0].frames[0].value,.4);
});

test('review 2b: Contact-only fields inside a library item do not leak into it',()=>{
  const ws=open(),contact=resolveSharedScene(ws,'wwwzard-contact');
  assert.equal(libPart(ws,'right-hand').spatial.morph.layers,undefined);
  assert.ok(part(contact,'right-hand').spatial.morph.layers,'Contact adds right-hand morph layers');
  const result=commitLibrary(ws,'wwwzard-contact',edit(contact,[{op:'set',path:partPath(contact,'right-hand','fill'),value:'#f0c0a0'}]));
  assert.equal(result.sceneOnly,false);
  const item=libPart(result.workspace,'right-hand'),original=libPart(ws,'right-hand');
  assert.equal(item.fill,'#f0c0a0');assert.equal(item.spatial.morph.layers,undefined);
  assert.equal(JSON.stringify({...item,fill:original.fill}),JSON.stringify(original));
});

test('review 2c: a value Contact overrides inside a shared state stays in Contact',()=>{
  let ws=open();
  const contact=resolveSharedScene(ws,'wwwzard-contact'),statePath=['packs','wwzard','states','host-arrive-left','transitions'];
  ws=commitSharedSceneEdit(ws,'wwwzard-contact',edit(contact,[{op:'set',path:statePath,value:[{to:'ready',duration:.2,when:{input:'action',equals:'ready'}}]}])).workspace;
  assert.deepEqual(lib(ws).states['host-arrive-left'].transitions,[]);
  const next=resolveSharedScene(ws,'wwwzard-contact');
  const result=commitLibrary(ws,'wwwzard-contact',edit(next,[{op:'set',path:[...statePath,0,'duration'],value:.3},{op:'set',path:['packs','wwzard','states','host-arrive-left','clip'],value:'host-arrive-right'}]));
  assert.equal(result.sceneOnly,true);
  assert.deepEqual(lib(result.workspace).states['host-arrive-left'],{clip:'host-arrive-right',transitions:[]},'only the inherited clip moved to the library');
  assert.equal(resolveSharedScene(result.workspace,'wwwzard-contact').packs.wwzard.states['host-arrive-left'].transitions[0].duration,.3);
  assert.deepEqual(resolveSharedScene(result.workspace,'wwwzard').packs.wwzard.states['host-arrive-left'],{clip:'host-arrive-right',transitions:[]});
});

test('review 3: null values are written as values, not RFC 7386 deletions',()=>{
  const ws=open(),home=resolveSharedScene(ws,'wwwzard'),index=home.packs.wwzard.joints.findIndex(j=>j.id==='torso');
  const result=commitLibrary(ws,'wwwzard',edit(home,[{op:'set',path:['packs','wwzard','joints',index,'parent'],value:null}]));
  const torso=lib(result.workspace).joints.find(j=>j.id==='torso');
  assert.ok(Object.hasOwn(torso,'parent'));assert.equal(torso.parent,null);
  for(const name of ['wwwzard','wwwzard-contact']){const joint=resolveSharedScene(result.workspace,name).packs.wwzard.joints.find(j=>j.id==='torso');assert.ok(Object.hasOwn(joint,'parent'),name);assert.equal(joint.parent,null);}
  // As an overlay-only edit too.
  const contact=resolveSharedScene(ws,'wwwzard-contact'),cIndex=contact.packs.wwzard.joints.findIndex(j=>j.id==='torso');
  const overlay=commitSharedSceneEdit(ws,'wwwzard-contact',edit(contact,[{op:'set',path:['packs','wwzard','joints',cIndex,'parent'],value:null}])).workspace;
  const joint=resolveSharedScene(overlay,'wwwzard-contact').packs.wwzard.joints.find(j=>j.id==='torso');
  assert.ok(Object.hasOwn(joint,'parent'));assert.equal(joint.parent,null);
  assert.equal(resolveSharedScene(overlay,'wwwzard').packs.wwzard.joints.find(j=>j.id==='torso').parent,'root');
});

test('review 5: prototype-named scenes and fully validated set libraries',()=>{
  const [character,desk,home]=FILES.map(read);
  const ws=openSharedScenes([character,desk,{...home,name:'toString.overlay.json'},{...home,name:'hasOwnProperty.overlay.json'}]).workspace;
  assert.deepEqual(Object.keys(ws.overlays),['toString','hasOwnProperty']);
  const scene=resolveSharedScene(ws,'toString');
  assert.deepEqual(commitSharedSceneEdit(ws,'toString',edit(scene,[{op:'set',path:partPath(scene,'hat-crown','fill'),value:'#010203'}])).changedScenes,['toString']);
  assert.throws(()=>commitSharedSceneEdit(ws,'valueOf',scene),/No shared scene "valueOf"/);
  assert.throws(()=>resolveSharedScene(ws,'constructor'),/No shared scene "constructor"/);
  assert.equal(JSON.stringify(openSharedScenes([{name:'set.json',doc:JSON.parse(JSON.stringify(saveSharedScenes(ws)))}]).workspace),JSON.stringify(ws));
  const set=saveSharedScenes(open());
  const bad=libraries=>()=>openSharedScenes([{name:'set.json',doc:{...set,libraries}}]);
  assert.throws(bad([null,...set.libraries]),/set\.json libraries\[0\]: expected a library/);
  const unused={...set.libraries[1],id:'unused'};
  assert.throws(bad([...set.libraries,unused]),/libraries\[2\]: library "unused" was edited after export/);
  assert.throws(bad([...set.libraries,{...unused,packs:[]}]),/libraries\[2\]: library "unused" packs must be an object/);
  assert.throws(bad([...set.libraries,{...unused,id:''}]),/libraries\[2\]: library id must be a non-empty string/);
  assert.throws(bad([...set.libraries,{...unused,version:2}]),/libraries\[2\]: expected a library/);
});

// ---- Second review regressions (6cde14c) ----
const partIndex=(scene,id)=>scene.packs.wwzard.parts.findIndex(p=>p.id===id);

test('review2 1: short untouched siblings stay inherited, so a later library edit reaches the overlay',()=>{
  let ws=open();
  const contact=resolveSharedScene(ws,'wwwzard-contact');
  ws=commitSharedSceneEdit(ws,'wwwzard-contact',edit(contact,[{op:'set',path:['packs','wwzard','states','host-arrive-left','clip'],value:'host-arrive-right'}])).workspace;
  assert.deepEqual(ws.overlays['wwwzard-contact'].scene.packs.wwzard.states['host-arrive-left'],{clip:'host-arrive-right',transitions:{$inherit:true}});
  const home=resolveSharedScene(ws,'wwwzard'),transition={to:'host-depart-left',duration:.2,when:{input:'action',equals:'host-depart-left'}};
  const result=commitLibrary(ws,'wwwzard',edit(home,[{op:'set',path:['packs','wwzard','states','host-arrive-left','transitions'],value:[transition]}]));
  assert.deepEqual(result.changedScenes.sort(),['wwwzard','wwwzard-contact']);
  assert.deepEqual(resolveSharedScene(result.workspace,'wwwzard-contact').packs.wwzard.states['host-arrive-left'],{clip:'host-arrive-right',transitions:[transition]});
});

test('review2 2: a library key added after an overlay patch key never detaches the item from the library',()=>{
  let ws=open();
  let contact=resolveSharedScene(ws,'wwwzard-contact');
  ws=commitSharedSceneEdit(ws,'wwwzard-contact',edit(contact,[{op:'set',path:partPath(contact,'hat-crown','opacity'),value:.9}])).workspace;
  contact=resolveSharedScene(ws,'wwwzard-contact');
  let result=commitLibrary(ws,'wwwzard-contact',edit(contact,[{op:'set',path:partPath(contact,'hat-crown','stroke'),value:'#101010'}]));
  assert.equal(result.sceneOnly,false);ws=result.workspace;
  assert.equal(libPart(ws,'hat-crown').stroke,'#101010');assert.equal(libPart(ws,'hat-crown').opacity,undefined);
  assert.deepEqual(contactEntry(ws,'hat-crown'),{$inherit:'hat-crown',opacity:.9});
  // Studio sees no pending edit although the resolved item lists stroke before opacity.
  assert.equal(hasSceneEdits(resolveSharedScene(ws,'wwwzard-contact'),edit(contact,[{op:'set',path:partPath(contact,'hat-crown','stroke'),value:'#101010'}])),false);
  const home=resolveSharedScene(ws,'wwwzard');
  result=commitLibrary(ws,'wwwzard',edit(home,[{op:'set',path:partPath(home,'hat-crown','fill'),value:'#445566'}]));
  const crown=part(resolveSharedScene(result.workspace,'wwwzard-contact'),'hat-crown');
  assert.equal(crown.fill,'#445566');assert.equal(crown.stroke,'#101010');assert.equal(crown.opacity,.9);
});

test('review2 3a / review3 2: bare ids are inheritance; only another scene\u2019s own patch refuses a deletion',()=>{
  const ws=open(),home=resolveSharedScene(ws,'wwwzard'),snapshot=JSON.stringify(ws);
  const without=(scene,id)=>edit(scene,[{op:'set',path:['packs','wwzard','parts'],value:scene.packs.wwzard.parts.filter(p=>p.id!==id)}]);
  // magic-1: Contact lists it by id only, so deleting it from Home's library reaches Contact.
  const magic=commitLibrary(ws,'wwwzard',without(home,'magic-1'));
  assert.equal(magic.sceneOnly,false);assert.equal(libPart(magic.workspace,'magic-1'),undefined);
  assert.equal(part(resolveSharedScene(magic.workspace,'wwwzard-contact'),'magic-1'),undefined);
  assert.equal(contactEntry(magic.workspace,'magic-1'),undefined);
  // right-sleeve: Contact has its own patch, so Home's deletion is refused with the scene, path and the way out.
  const sleeve=ws.overlays['wwwzard-contact'].scene.packs.wwzard.parts.findIndex(e=>e.$inherit==='right-sleeve');
  assert.throws(()=>commitLibrary(ws,'wwwzard',without(home,'right-sleeve')),new RegExp(`Shared scene "wwwzard-contact" has its own patch for part "right-sleeve" from library "wwwzard\\.character" at packs\\.wwzard\\.parts\\[${sleeve}\\]\\. Delete it from the library while editing "wwwzard-contact" \\(Shared library\\).*Nothing was committed`));
  assert.equal(JSON.stringify(ws),snapshot);
  // That way out works: Contact deletes it in library mode and Home, inheriting every part, follows.
  const contact=resolveSharedScene(ws,'wwwzard-contact');
  const done=commitLibrary(ws,'wwwzard-contact',without(contact,'right-sleeve'));
  assert.equal(libPart(done.workspace,'right-sleeve'),undefined);
  assert.equal(part(resolveSharedScene(done.workspace,'wwwzard'),'right-sleeve'),undefined);
  // And the other way out: remove it from Contact only, then Home deletes it from the library.
  const step=commitSharedSceneEdit(ws,'wwwzard-contact',without(contact,'right-sleeve')).workspace;
  assert.equal(libPart(commitLibrary(step,'wwwzard',without(home,'right-sleeve')).workspace,'right-sleeve'),undefined);
});

test('review2 3b: deleting a library object prunes nested inherit markers and keeps the scene’s own keys',()=>{
  let ws=open();
  const contact=resolveSharedScene(ws,'wwwzard-contact');
  ws=commitSharedSceneEdit(ws,'wwwzard-contact',edit(contact,[{op:'set',path:['packs','wwzard','provenance','author'],value:'Contact'}])).workspace;
  const home=resolveSharedScene(ws,'wwwzard');
  const result=commitLibrary(ws,'wwwzard',edit(home,[{op:'delete',path:['packs','wwzard','provenance']}]));
  assert.equal(lib(result.workspace).provenance,undefined);
  assert.equal(resolveSharedScene(result.workspace,'wwwzard').packs.wwzard.provenance,undefined);
  assert.deepEqual(resolveSharedScene(result.workspace,'wwwzard-contact').packs.wwzard.provenance,{author:'Contact'});
  assert.deepEqual(result.workspace.overlays['wwwzard-contact'].scene.packs.wwzard.provenance,{author:'Contact'});
});

test('review2 3c: a derived pack emptied by deletions is not turned into a whole-pack reference',async()=>{
  const {rebaseOverlay}=await import('../src/scene-overlay-authoring.js');
  const {createLibrary}=await import('../src/scene-compose.js');
  const ws=open(),desk=ws.libraries['wwwzard.desk'],{format,version,id,hash,packs,...extra}=desk;
  const {name,...room}=packs.room;
  const changed=createLibrary(id,{...packs,room},extra);
  const overlay=structuredClone(ws.overlays['wwwzard-contact']);overlay.scene.packs.room={$library:'wwwzard.desk',$pack:'room',name:{$inherit:true}};
  const rebased=rebaseOverlay(overlay,{...ws.libraries,'wwwzard.desk':changed},'wwwzard-contact');
  assert.deepEqual(rebased.scene.packs.room,{});
  assert.equal(rebased.libraries['wwwzard.desk'],changed.hash);
});

test('review2 4: edits that stay in the overlay are reported (scene-only key removal, re-added item, scene-only order)',()=>{
  let ws=open();
  // a) Removing Contact's own right-hand morph layers.
  let contact=resolveSharedScene(ws,'wwwzard-contact');
  let result=commitLibrary(ws,'wwwzard-contact',edit(contact,[{op:'delete',path:partPath(contact,'right-hand','spatial','morph','layers')}]));
  assert.equal(result.sceneOnly,true);assert.deepEqual(result.changedLibraries,[]);
  assert.equal(part(resolveSharedScene(result.workspace,'wwwzard-contact'),'right-hand').spatial.morph.layers,undefined);
  // b) Re-adding a desk-library room part that Contact leaves out.
  const libRoom=ws.libraries['wwwzard.desk'].packs.room.parts,omitted=libRoom.find(p=>!contact.packs.room.parts.some(q=>q.id===p.id));
  assert.ok(omitted,'Contact omits a room part');
  const roomParts=[...contact.packs.room.parts,omitted];
  result=commitLibrary(ws,'wwwzard-contact',edit(contact,[{op:'set',path:['packs','room','parts'],value:roomParts}]));
  assert.equal(result.sceneOnly,true);assert.deepEqual(result.changedLibraries,[]);
  assert.ok(resolveSharedScene(result.workspace,'wwwzard-contact').packs.room.parts.some(p=>p.id===omitted.id));
  // c) Reordering two scene-only parts.
  const notes=[{id:'note-a',joint:'hat',d:'M0 0L4 0L2 4Z',fill:'#ffffff'},{id:'note-b',joint:'hat',d:'M0 0L5 0L2 5Z',fill:'#eeeeee'}];
  ws=commitSharedSceneEdit(ws,'wwwzard-contact',edit(contact,[{op:'set',path:['packs','wwzard','parts'],value:[...contact.packs.wwzard.parts,...notes]}])).workspace;
  contact=resolveSharedScene(ws,'wwwzard-contact');
  result=commitLibrary(ws,'wwwzard-contact',edit(contact,[{op:'set',path:['packs','wwzard','parts'],value:[...contact.packs.wwzard.parts.slice(0,-2),notes[1],notes[0]]}]));
  assert.equal(result.sceneOnly,true);assert.deepEqual(result.changedLibraries,[]);
  assert.deepEqual(resolveSharedScene(result.workspace,'wwwzard-contact').packs.wwzard.parts.slice(-2).map(p=>p.id),['note-b','note-a']);
});

test('review2 6: without a committed revision, a library commit records the edited revision and reports it',()=>{
  const ws=open(),home=resolveSharedScene(ws,'wwwzard'),{revision,...baseline}=home;
  const edited=edit(home,[{op:'set',path:partPath(home,'hat-crown','fill'),value:'#0a0a0a'}]);
  const result=commitSharedSceneEdit(ws,'wwwzard',edited,{target:'library',baseline});
  assert.equal(result.sceneOnly,true);
  assert.equal(result.workspace.overlays.wwwzard.scene.revision,edited.revision);
  assert.equal(libPart(result.workspace,'hat-crown').fill,'#0a0a0a');
  // With a committed revision, Studio's bump is not recorded.
  const normal=commitLibrary(ws,'wwwzard',edited);
  assert.equal(normal.sceneOnly,false);assert.equal(normal.workspace.overlays.wwwzard.scene.revision,revision);
});

// ---- Third review regressions (830f2af) ----
test('review3 1A: deleting and restoring a nested key leaves no empty patch, so a later library deletion is shared',()=>{
  let ws=open();
  let contact=resolveSharedScene(ws,'wwwzard-contact');
  const depth=part(contact,'robe-wrinkle').spatial.sceneDepth;
  ws=commitSharedSceneEdit(ws,'wwwzard-contact',edit(contact,[{op:'delete',path:partPath(contact,'robe-wrinkle','spatial','sceneDepth')}])).workspace;
  contact=resolveSharedScene(ws,'wwwzard-contact');
  ws=commitSharedSceneEdit(ws,'wwwzard-contact',edit(contact,[{op:'set',path:partPath(contact,'robe-wrinkle','spatial','sceneDepth'),value:depth}])).workspace;
  assert.equal(contactEntry(ws,'robe-wrinkle'),'robe-wrinkle','listed by id, not {$inherit, spatial:{}}');
  contact=resolveSharedScene(ws,'wwwzard-contact');
  const result=commitLibrary(ws,'wwwzard-contact',edit(contact,[{op:'delete',path:partPath(contact,'robe-wrinkle','spatial')}]));
  assert.equal(result.sceneOnly,false);
  assert.equal(libPart(result.workspace,'robe-wrinkle').spatial,undefined);
  assert.equal(part(resolveSharedScene(result.workspace,'wwwzard'),'robe-wrinkle').spatial,undefined);
});

test('review3 1B: deleting and restoring a key in Home keeps every part inherited, so later additions reach Home',()=>{
  let ws=open();
  let home=resolveSharedScene(ws,'wwwzard');
  const transform=part(home,'hat-crown').transform;
  ws=commitSharedSceneEdit(ws,'wwwzard',edit(home,[{op:'delete',path:partPath(home,'hat-crown','transform')}])).workspace;
  home=resolveSharedScene(ws,'wwwzard');
  ws=commitSharedSceneEdit(ws,'wwwzard',edit(home,[{op:'set',path:partPath(home,'hat-crown','transform'),value:transform}])).workspace;
  assert.deepEqual(ws.overlays.wwwzard.scene.packs.wwzard.parts,{$inherit:true});
  assert.equal(JSON.stringify(ws.overlays.wwwzard),JSON.stringify(open().overlays.wwwzard).replace(/"revision":\d+/,`"revision":${ws.overlays.wwwzard.scene.revision}`));
  const contact=resolveSharedScene(ws,'wwwzard-contact'),edited=structuredClone(contact);
  edited.packs.wwzard.parts.splice(partIndex(edited,'hat-band')+1,0,{id:'star-pin',joint:'hat',d:'M0 0L6 0L3 6Z',fill:'#ffd34d'});
  const result=commitLibrary(ws,'wwwzard-contact',edited);
  assert.equal(result.sceneOnly,false);
  assert.ok(part(resolveSharedScene(result.workspace,'wwwzard'),'star-pin'),'Home picks up the shared part');
});

test('review3 1: deep derivation ignores key order; the exporter (non-deep) does not',async()=>{
  const {derivePack}=await import('../src/scene-overlay-export.js');
  const ws=open(),base=lib(ws),reordered=structuredClone(base);
  const crown=reordered.parts.find(p=>p.id==='hat-crown'),{transform}=crown;delete crown.transform;crown.transform=transform;
  assert.deepEqual(derivePack(reordered,base,{library:'wwwzard.character',pack:'wwzard',deep:true}),{$library:'wwwzard.character',$pack:'wwzard'});
  const exported=derivePack(reordered,base,{library:'wwwzard.character',pack:'wwzard'});
  assert.ok(Array.isArray(exported.parts),'the exporter still describes the exact key order');
});

test('review3 3: an empty pack derives to an explicit empty pack, not a whole-pack reference',async()=>{
  const {derivePack}=await import('../src/scene-overlay-export.js');
  const base=lib(open());
  assert.deepEqual(derivePack({},base,{library:'wwwzard.character',pack:'wwzard',deep:true}),{});
  assert.deepEqual(derivePack({},base,{library:'wwwzard.character',pack:'wwzard'}),{},'also without deep');
  assert.deepEqual(derivePack(base,base,{library:'wwwzard.character',pack:'wwzard',deep:true}),{$library:'wwwzard.character',$pack:'wwzard'});
});
