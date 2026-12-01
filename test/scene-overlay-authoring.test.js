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
  // Contact references hat-crown by id; removing it from the library would break Contact.
  const parts=home.packs.wwzard.parts.filter(p=>p.id!=='hat-crown');
  const edited=edit(home,[{op:'set',path:['packs','wwzard','parts'],value:parts}]);
  assert.throws(()=>commitSharedSceneEdit(ws,'wwwzard',edited,{target:'library'}),/would break shared scene "wwwzard-contact".*hat-crown/);
  assert.equal(JSON.stringify(ws),snapshot);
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
