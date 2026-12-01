// Studio authoring for shared scene sets: content-hashed libraries plus per-scene overlays.
// Every scene is edited as the complete document resolveScene produces. A commit writes the edit back either
// into the shared library (every scene that inherits the changed values picks it up, and every overlay's hash
// is updated) or into the edited scene's overlay as $inherit references and merge patches.
// This module is for Studio, Node and tools; websites only need resolveScene from @posecraft/runtime/compose.
import {assertDocument} from './schema.js';
import {LIBRARY_FORMAT,OVERLAY_FORMAT,isSceneOverlay,libraryHash,resolveScene} from './scene-compose.js';
import {derivePack,patchFrom,applyMergePatch} from './scene-overlay-export.js';

/** A saved set: the unchanged library and overlay documents in one file, so Studio can reopen them together. */
export const SHARED_SCENES_FORMAT='posecraft-shared-scenes';
const plain=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const clone=value=>JSON.parse(JSON.stringify(value));
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const json=value=>JSON.stringify(value)+'\n';
const withoutRevision=scene=>{const {revision,...rest}=scene;return rest;};
const sceneName=file=>String(file).replace(/^.*[\\/]/,'').replace(/\.overlay\.json$/i,'').replace(/\.json$/i,'');

/** Whether a parsed file is a library, an overlay or a saved shared set. */
export function sharedSceneKind(doc){
  if(!plain(doc))return null;
  if(doc.format===LIBRARY_FORMAT)return 'library';
  if(doc.format===OVERLAY_FORMAT)return 'overlay';
  if(doc.format===SHARED_SCENES_FORMAT)return 'set';
  return null;
}

function check(workspace){
  for(const name of Object.keys(workspace.overlays))assertDocument(resolveScene(workspace.overlays[name],workspace.libraries));
  return workspace;
}

/** Build a workspace from files: `[{name, doc}]` where each doc is a library, an overlay or a saved set.
 * Complete `.scene.json` files (an export's resolved scenes) are skipped and listed in `skipped`.
 * Throws unless every overlay resolves, with matching hashes, to a valid scene. */
export function openSharedScenes(files){
  const libraries={},overlays={},skipped=[];
  const addLibrary=(library,from)=>{if(libraries[library.id]&&!same(libraries[library.id],library))throw new Error(`Two different versions of library "${library.id}" were supplied (${from}).`);libraries[library.id]=clone(library);};
  const addOverlay=(name,overlay)=>{if(!name)throw new Error('Every overlay needs a scene name.');if(overlays[name])throw new Error(`Scene "${name}" was supplied twice.`);overlays[name]=clone(overlay);};
  for(const {name,doc} of files){
    const kind=sharedSceneKind(doc);
    if(kind==='library')addLibrary(doc,name);
    else if(kind==='overlay')addOverlay(sceneName(name),doc);
    else if(kind==='set'){
      if(doc.version!==1||!Array.isArray(doc.libraries)||!plain(doc.overlays))throw new Error(`${name}: expected {format:"${SHARED_SCENES_FORMAT}",version:1,libraries:[],overlays:{}}.`);
      for(const library of doc.libraries)addLibrary(library,name);
      for(const [scene,overlay] of Object.entries(doc.overlays))addOverlay(scene,overlay);
    }else skipped.push(name);
  }
  if(!Object.keys(overlays).length)throw new Error('Open at least one scene overlay (.overlay.json) with its libraries.');
  for(const library of Object.values(libraries))if(library.hash!==libraryHash(library))throw new Error(`Library "${library.id}" was edited after export: its hash does not match its content.`);
  for(const [name,overlay] of Object.entries(overlays)){
    if(!isSceneOverlay(overlay))throw new Error(`${name} is not a scene overlay.`);
    try{assertDocument(resolveScene(overlay,libraries));}catch(error){throw new Error(`${name}: ${error.message}`);}
  }
  return {workspace:{libraries,overlays},skipped};
}

export const sharedSceneNames=workspace=>Object.keys(workspace.overlays);
/** The complete scene Studio edits. */
export const resolveSharedScene=(workspace,name)=>{
  if(!Object.hasOwn(workspace.overlays,name))throw new Error(`No shared scene "${name}".`);
  return resolveScene(workspace.overlays[name],workspace.libraries);
};
/** Library ids the scene's overlay references, and which of its packs come from each. */
export function sharedSceneReferences(workspace,name){
  const packs=workspace.overlays[name].scene.packs,out={};
  for(const [id,pack] of Object.entries(packs))if(plain(pack)&&typeof pack.$library==='string')(out[pack.$library]??=[]).push(id);
  return out;
}
/** Scenes that reference a library. */
export const scenesUsingLibrary=(workspace,id)=>Object.keys(workspace.overlays).filter(name=>Object.hasOwn(workspace.overlays[name].libraries,id));
/** Whether the edited scene differs from the committed one. Studio bumps `revision` on every edit, so it is ignored. */
export const hasSceneEdits=(baseline,edited)=>!same(withoutRevision(baseline),withoutRevision(edited));

// Move the edited values of a library pack into the library. Only values the library defines change; a scene-only
// value (a clip or state the library does not have) stays in the scene's overlay. Joints and parts are matched by
// id: edited items receive the merge patch of their edit, removed items leave the library, added items are
// inserted after their predecessor, and a reorder of exactly the library's items reorders the library.
function itemsToLibrary(items,before,after){
  const old=new Map(before.map(item=>[item.id,item])),next=new Map(after.map(item=>[item.id,item]));
  const out=[];
  for(const item of items){
    if(!old.has(item.id)){out.push(clone(item));continue;}
    if(!next.has(item.id))continue;
    out.push(applyMergePatch(clone(item),patchFrom(old.get(item.id),next.get(item.id))));
  }
  const ids=new Set(out.map(item=>item.id)),known=new Set(items.map(item=>item.id));
  after.forEach((item,index)=>{
    if(ids.has(item.id)||old.has(item.id)||known.has(item.id))return;
    const previous=after.slice(0,index).reverse().find(other=>ids.has(other.id));
    out.splice(previous?out.findIndex(other=>other.id===previous.id)+1:0,0,clone(item));ids.add(item.id);
  });
  if(out.length===after.length&&after.every(item=>ids.has(item.id)))return after.map(item=>out.find(other=>other.id===item.id));
  return out;
}
function packToLibrary(base,before,after){
  const out={};
  for(const [key,value] of Object.entries(base)){
    const a=before[key],b=after[key];
    if(!Object.hasOwn(before,key)||same(a,b)){out[key]=clone(value);continue;}
    if(!Object.hasOwn(after,key))continue;
    if((key==='joints'||key==='parts')&&Array.isArray(value)&&Array.isArray(a)&&Array.isArray(b))out[key]=itemsToLibrary(value,a,b);
    else if(plain(value)&&plain(a)&&plain(b)){
      const patch=patchFrom(a,b);
      for(const entry of Object.keys(patch))if(!Object.hasOwn(value,entry)&&Object.hasOwn(a,entry))delete patch[entry];
      out[key]=applyMergePatch(clone(value),patch);
    }else out[key]=clone(b);
  }
  return out;
}

// Describe a complete scene against the libraries, keeping the library references the previous overlay made.
function deriveOverlay(scene,previous,libraries){
  const references={},packs={},before=previous.scene.packs;
  for(const [id,pack] of Object.entries(scene.packs)){
    const ref=before[id],library=plain(ref)&&typeof ref.$library==='string'?libraries[ref.$library]:null;
    if(library&&Object.hasOwn(library.packs,ref.$pack)){packs[id]=derivePack(pack,library.packs[ref.$pack],{library:library.id,pack:ref.$pack,deep:true});references[library.id]=library.hash;}
    else packs[id]=clone(pack);
  }
  const ordered=Object.fromEntries([...Object.keys(previous.libraries).filter(id=>references[id]),...Object.keys(references)].map(id=>[id,references[id]]));
  return {...previous,libraries:ordered,scene:Object.fromEntries(Object.entries(scene).map(([key,value])=>[key,key==='packs'?packs:clone(value)]))};
}

/** Write an edited scene back into the workspace.
 * `target: 'overlay'` stores the edit in this scene's overlay only (as $inherit references and merge patches).
 * `target: 'library'` moves edits of values the libraries define into those libraries, restamps their hashes and
 * updates every overlay that references them; edits the libraries do not define stay in this scene's overlay.
 * Returns the new workspace (the input is not changed), the libraries and scenes whose content changed and
 * whether part of a library-targeted edit stayed in the scene. Throws, leaving nothing changed, unless every
 * scene still resolves to a valid document and the edited scene resolves to exactly `edited`. */
export function commitSharedSceneEdit(workspace,name,edited,{target='overlay',baseline=resolveSharedScene(workspace,name)}={}){
  if(target!=='overlay'&&target!=='library')throw new Error('target must be "overlay" or "library".');
  assertDocument(edited);
  const overlay=workspace.overlays[name];
  if(!overlay)throw new Error(`No shared scene "${name}".`);
  // A library commit does not count Studio's revision bump as a scene edit.
  const scene=target==='library'?{...clone(edited),...(Object.hasOwn(baseline,'revision')?{revision:baseline.revision}:{})}:clone(edited);
  const libraries={...workspace.libraries},changedLibraries=[];
  if(target==='library'){
    const updates={};
    for(const [id,ref] of Object.entries(overlay.scene.packs)){
      if(!plain(ref)||typeof ref.$library!=='string'||!scene.packs[id]||!baseline.packs[id]||same(baseline.packs[id],scene.packs[id]))continue;
      const library=updates[ref.$library]??=clone(libraries[ref.$library]);
      library.packs[ref.$pack]=packToLibrary(library.packs[ref.$pack],baseline.packs[id],scene.packs[id]);
    }
    for(const [id,library] of Object.entries(updates)){
      const {hash,...content}=library;
      if(same(content,(({hash,...rest})=>rest)(workspace.libraries[id])))continue;
      libraries[id]={...content,hash:libraryHash(content)};changedLibraries.push(id);
    }
  }
  const overlays={};
  for(const [other,doc] of Object.entries(workspace.overlays))overlays[other]=Object.keys(doc.libraries).some(id=>changedLibraries.includes(id))
    ?{...clone(doc),libraries:Object.fromEntries(Object.keys(doc.libraries).map(id=>[id,libraries[id].hash]))}:doc;
  overlays[name]=deriveOverlay(scene,overlays[name],libraries);
  const next={libraries,overlays},changedScenes=[];
  for(const other of Object.keys(overlays)){
    let resolved;
    try{resolved=resolveScene(overlays[other],libraries);assertDocument(resolved);}
    catch(error){throw new Error(`This edit would break shared scene "${other}": ${error.message} Nothing was committed.`);}
    if(other===name&&JSON.stringify(resolved)!==JSON.stringify(scene))throw new Error(`The overlay for "${name}" does not reproduce the edited scene exactly. Nothing was committed.`);
    if(!same(resolved,other===name?baseline:resolveSharedScene(workspace,other)))changedScenes.push(other);
  }
  // Library edits the library does not define stay in the scene's own overlay.
  const sceneOnly=target==='library'&&hasSceneEdits(resolveScene({...overlay,libraries:overlays[name].libraries},libraries),scene);
  return {workspace:next,changedLibraries,changedScenes,sceneOnly};
}

/** One file holding the set's libraries and overlays, as they are. */
export function saveSharedScenes(workspace){
  return {format:SHARED_SCENES_FORMAT,version:1,libraries:Object.values(workspace.libraries).map(clone),overlays:clone(workspace.overlays)};
}

/** Files a website ships: `<id>.library.json`, `<scene>.overlay.json` and the resolved `<scene>.scene.json`,
 * serialized as the portfolio exporter writes them. Libraries no overlay references are left out.
 * Each overlay is verified to resolve, from the serialized text, to its resolved file and a valid document. */
export function exportSharedScenes(workspace){
  const files={},used=new Set(Object.values(workspace.overlays).flatMap(overlay=>Object.keys(overlay.libraries)));
  for(const [id,library] of Object.entries(workspace.libraries))if(used.has(id)){
    if(library.hash!==libraryHash(library))throw new Error(`Library "${id}" hash is stale.`);
    files[`${id}.library.json`]=json(library);
  }
  const parsed=Object.values(workspace.libraries).filter(({id})=>used.has(id)).map(library=>JSON.parse(files[`${library.id}.library.json`]));
  for(const [name,overlay] of Object.entries(workspace.overlays)){
    files[`${name}.overlay.json`]=json(overlay);
    const scene=resolveScene(JSON.parse(files[`${name}.overlay.json`]),parsed);
    assertDocument(scene);
    files[`${name}.scene.json`]=json(scene);
  }
  return files;
}
