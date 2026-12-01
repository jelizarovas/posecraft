// Studio authoring for shared scene sets: content-hashed libraries plus per-scene overlays.
// Every scene is edited as the complete document resolveScene produces. A commit writes the edit back either
// into the shared library (every scene that inherits the changed values picks it up, and every overlay's hash
// is updated) or into the edited scene's overlay as $inherit references and merge patches.
// This module is for Studio, Node and tools; websites only need resolveScene from @posecraft/runtime/compose.
import {assertDocument} from './schema.js';
import {LIBRARY_FORMAT,OVERLAY_FORMAT,isSceneOverlay,libraryHash,resolveScene} from './scene-compose.js';
import {derivePack} from './scene-overlay-export.js';

/** A saved set: the unchanged library and overlay documents in one file, so Studio can reopen them together. */
export const SHARED_SCENES_FORMAT='posecraft-shared-scenes';
const plain=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const clone=value=>value===undefined?undefined:JSON.parse(JSON.stringify(value));
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
// Equal content with object keys in any order (arrays keep their order). Merge patches append keys a library item
// lacks, so a resolved item can list the same keys in a different order than the edit that produced it.
const sorted=value=>Array.isArray(value)?value.map(sorted):plain(value)?Object.fromEntries(Object.keys(value).sort().map(key=>[key,sorted(value[key])])):value;
const sameContent=(a,b)=>JSON.stringify(sorted(a))===JSON.stringify(sorted(b));
const json=value=>JSON.stringify(value)+'\n';
const has=(value,key)=>plain(value)&&Object.hasOwn(value,key);
const own=(value,key)=>has(value,key)?value[key]:undefined;
// Scene names and library ids are user data: keep them in maps without a prototype.
const dict=(entries=[])=>Object.assign(Object.create(null),Object.fromEntries(entries));
const withoutRevision=scene=>{const {revision,...rest}=scene;return rest;};
const sceneName=file=>String(file).replace(/^.*[\\/]/,'').replace(/\.overlay\.json$/i,'').replace(/\.json$/i,'');
const isInherit=value=>plain(value)&&value.$inherit===true&&Object.keys(value).length===1;

/** Whether a parsed file is a library, an overlay or a saved shared set. */
export function sharedSceneKind(doc){
  if(!plain(doc))return null;
  if(doc.format===LIBRARY_FORMAT)return 'library';
  if(doc.format===OVERLAY_FORMAT)return 'overlay';
  if(doc.format===SHARED_SCENES_FORMAT)return 'set';
  return null;
}

function checkLibrary(library,where){
  if(!plain(library)||library.format!==LIBRARY_FORMAT||library.version!==1)throw new Error(`${where}: expected a library {format:"${LIBRARY_FORMAT}",version:1}.`);
  if(typeof library.id!=='string'||!library.id)throw new Error(`${where}: library id must be a non-empty string.`);
  if(!plain(library.packs))throw new Error(`${where}: library "${library.id}" packs must be an object.`);
  if(library.hash!==libraryHash(library))throw new Error(`${where}: library "${library.id}" was edited after export: its hash does not match its content.`);
}

/** Build a workspace from files: `[{name, doc}]` where each doc is a library, an overlay or a saved set.
 * Complete `.scene.json` files (an export's resolved scenes) are skipped and listed in `skipped`.
 * Throws unless every library is valid with a matching hash and every overlay resolves to a valid scene. */
export function openSharedScenes(files){
  const libraries=dict(),overlays=dict(),skipped=[];
  const addLibrary=(library,from)=>{
    checkLibrary(library,from);
    if(Object.hasOwn(libraries,library.id)&&!same(libraries[library.id],library))throw new Error(`Two different versions of library "${library.id}" were supplied (${from}).`);
    libraries[library.id]=clone(library);
  };
  const addOverlay=(name,overlay)=>{
    if(!name)throw new Error('Every overlay needs a scene name.');
    if(Object.hasOwn(overlays,name))throw new Error(`Scene "${name}" was supplied twice.`);
    if(!isSceneOverlay(overlay))throw new Error(`${name} is not a scene overlay.`);
    overlays[name]=clone(overlay);
  };
  for(const {name,doc} of files){
    const kind=sharedSceneKind(doc);
    if(kind==='library')addLibrary(doc,name);
    else if(kind==='overlay')addOverlay(sceneName(name),doc);
    else if(kind==='set'){
      if(doc.version!==1||!Array.isArray(doc.libraries)||!plain(doc.overlays))throw new Error(`${name}: expected {format:"${SHARED_SCENES_FORMAT}",version:1,libraries:[],overlays:{}}.`);
      doc.libraries.forEach((library,index)=>addLibrary(library,`${name} libraries[${index}]`));
      for(const [scene,overlay] of Object.entries(doc.overlays))addOverlay(scene,overlay);
    }else skipped.push(name);
  }
  if(!Object.keys(overlays).length)throw new Error('Open at least one scene overlay (.overlay.json) with its libraries.');
  for(const [name,overlay] of Object.entries(overlays)){
    try{assertDocument(resolveScene(overlay,libraries));}catch(error){throw new Error(`${name}: ${error.message}`);}
  }
  return {workspace:{libraries,overlays},skipped};
}

const overlayOf=(workspace,name)=>{
  if(!Object.hasOwn(workspace.overlays,name))throw new Error(`No shared scene "${name}".`);
  return workspace.overlays[name];
};
export const sharedSceneNames=workspace=>Object.keys(workspace.overlays);
/** The complete scene Studio edits. */
export const resolveSharedScene=(workspace,name)=>resolveScene(overlayOf(workspace,name),workspace.libraries);
/** Library ids the scene's overlay references, and which of its packs come from each. */
export function sharedSceneReferences(workspace,name){
  const packs=overlayOf(workspace,name).scene.packs,out=dict();
  for(const [id,pack] of Object.entries(packs))if(plain(pack)&&typeof pack.$library==='string')(out[pack.$library]??=[]).push(id);
  return out;
}
/** Scenes that reference a library. */
export const scenesUsingLibrary=(workspace,id)=>Object.keys(workspace.overlays).filter(name=>Object.hasOwn(workspace.overlays[name].libraries,id));
/** Whether the edited scene differs from the committed one. Studio bumps `revision` on every edit, so it is ignored,
 * and so is object key order. */
export const hasSceneEdits=(baseline,edited)=>!sameContent(withoutRevision(baseline),withoutRevision(edited));

// ---- Library commits ----------------------------------------------------------------------------------
// Only an edit of a value the scene inherits from the library goes to the library. The overlay tells which
// values those are: {$inherit:true}, a library joint or part listed by id, and the keys of an inherited item
// that its merge patch does not set. Values the overlay sets itself (literals, arrays, patched keys and
// scene-only items) stay in the overlay; `kept()` records that such a value was edited. New keys and items
// that the library does not have are added to it. Every library value is written literally, never merged,
// so null is kept as a value. Returns DELETE when an inherited value was removed from the scene.
const DELETE=Symbol('delete');
function put(out,key,value){if(value===DELETE)delete out[key];else out[key]=value;}

// An overlay value (resolveValue semantics: the listed keys are exactly the scene's keys).
function valueToLibrary(lib,ov,old,next,kept,atPack=false){
  if(isInherit(ov))return next===undefined?DELETE:clone(next);
  if(sameContent(old,next))return lib;
  if(!plain(ov)||!plain(lib)||!plain(next)){kept();return lib;}
  const out=clone(lib);
  for(const key of Object.keys(ov)){
    const a=own(old,key),b=own(next,key);
    if(sameContent(a,b))continue;
    if(atPack&&(key==='joints'||key==='parts')&&Array.isArray(ov[key])&&Array.isArray(lib[key])&&Array.isArray(b))out[key]=itemsToLibrary(lib[key],ov[key],a||[],b,kept);
    else if(Object.hasOwn(lib,key))put(out,key,valueToLibrary(lib[key],ov[key],a,b,kept));
    else kept();
  }
  addNewKeys(out,lib,old,next,kept);
  return out;
}
// An inherited item's merge patch (mergePatch semantics: keys the patch does not set are inherited).
function patchToLibrary(lib,patch,old,next,kept){
  if(patch===undefined)return next===undefined?DELETE:clone(next);
  if(sameContent(old,next))return lib;
  if(!plain(patch)||!plain(lib)||!plain(next)){kept();return lib;}
  const out=clone(lib);
  for(const key of new Set([...Object.keys(lib),...Object.keys(old||{}),...Object.keys(next)])){
    const a=own(old,key),b=own(next,key);
    if(sameContent(a,b))continue;
    if(Object.hasOwn(patch,key)){
      // A patched key (including a scene-only key the patch adds, or removes with null) stays in the overlay.
      if(patch[key]!==null&&Object.hasOwn(lib,key))put(out,key,patchToLibrary(lib[key],patch[key],a,b,kept));
      else kept();
    }else if(Object.hasOwn(lib,key))put(out,key,b===undefined?DELETE:clone(b));
    else out[key]=clone(b);
  }
  return out;
}
function addNewKeys(out,lib,old,next,kept){
  for(const key of Object.keys(next))if(!has(old,key)){if(Object.hasOwn(lib,key))kept();else out[key]=clone(next[key]);}
}
// Joints and parts listed by id, {$inherit:id,...patch} or as scene-only items.
function itemsToLibrary(lib,entries,old,next,kept){
  const patches=new Map(),sceneOnly=new Set(),before=new Map(old.map(item=>[item.id,item])),after=new Map(next.map(item=>[item.id,item]));
  for(const entry of entries){
    if(typeof entry==='string')patches.set(entry,undefined);
    else if(plain(entry)&&typeof entry.$inherit==='string'){const {$inherit,...patch}=entry;patches.set($inherit,patch);}
    else if(plain(entry))sceneOnly.add(entry.id);
  }
  const out=[];
  for(const item of lib){
    if(!patches.has(item.id)){out.push(item);continue;}
    if(!after.has(item.id))continue;
    out.push(patchToLibrary(item,patches.get(item.id),before.get(item.id),after.get(item.id),kept));
  }
  for(const id of sceneOnly)if(!sameContent(before.get(id),after.get(id)))kept();
  const ids=new Set(out.map(item=>item.id));
  next.forEach((item,index)=>{
    if(before.has(item.id))return;
    // A library item this scene had left out and now lists again stays in this scene's overlay.
    if(lib.some(other=>other.id===item.id)){kept();return;}
    const previous=next.slice(0,index).reverse().find(other=>ids.has(other.id));
    out.splice(previous?out.findIndex(other=>other.id===previous.id)+1:0,0,clone(item));ids.add(item.id);
  });
  // The overlay keeps this scene's order; a changed order of library or scene-only items stays in the scene.
  const order=items=>items.filter(item=>after.has(item.id)&&before.has(item.id)).map(item=>item.id);
  if(!same(order(old),order(next)))kept();
  return out;
}

// After a library changed: point the overlay at the new hashes and drop its {$inherit:true} references to library
// values that no longer exist, keeping the overlay's own keys, so a shared deletion reaches every scene. A deleted
// joint or part the overlay lists by id alone is inherited, so it is dropped from the list too; one the overlay
// has its own patch for is refused instead of silently discarding that patch. A derived pack whose every listed key was deleted becomes an empty literal pack, never a whole-pack
// reference, so library keys the scene had left out do not come back; validation then decides.
function pruneValue(ov,lib){
  if(!plain(ov)||isInherit(ov))return ov;
  const base=plain(lib)?lib:{},out={};
  for(const [key,value] of Object.entries(ov)){
    if(isInherit(value)&&!Object.hasOwn(base,key))continue;
    out[key]=pruneValue(value,base[key]);
  }
  return out;
}
/** Update `overlay` for changed `libraries` (hashes and deleted library values). Bare-id listings of a deleted joint or
 * part are dropped; throws when the overlay has its own patch on one,
 * naming the scene `name` and the path. */
export function rebaseOverlay(overlay,libraries,name='overlay'){
  const packs={};
  for(const [id,ref] of Object.entries(overlay.scene.packs)){
    const library=plain(ref)&&typeof ref.$library==='string'&&Object.hasOwn(libraries,ref.$library)?libraries[ref.$library]:null,base=library&&own(library.packs,ref.$pack);
    if(!plain(base)){packs[id]=ref;continue;}
    const {$library,$pack,...fields}=ref;
    if(!Object.keys(fields).length){packs[id]=ref;continue;}
    const out={};
    for(const [key,value] of Object.entries(fields)){
      if(isInherit(value)&&!Object.hasOwn(base,key))continue;
      if((key==='joints'||key==='parts')&&Array.isArray(value)){
        const ids=new Set((Array.isArray(base[key])?base[key]:[]).map(item=>item.id));
        out[key]=value.filter((entry,index)=>{
          const used=typeof entry==='string'?entry:plain(entry)&&typeof entry.$inherit==='string'?entry.$inherit:null;
          if(used===null||ids.has(used))return true;
          if(typeof entry!=='string'&&Object.keys(entry).length>1)throw new Error(`Shared scene "${name}" has its own patch for ${key==='joints'?'joint':'part'} "${used}" from library "${$library}" at packs.${id}.${key}[${index}]. Delete it from the library while editing "${name}" (Shared library), or remove it there first (This scene only). Nothing was committed.`);
          return false;
        });
      }else out[key]=pruneValue(value,base[key]);
    }
    packs[id]=Object.keys(out).length?{$library,$pack,...out}:{};
  }
  return {...overlay,libraries:Object.fromEntries(Object.keys(overlay.libraries).map(id=>[id,Object.hasOwn(libraries,id)?libraries[id].hash:overlay.libraries[id]])),scene:{...overlay.scene,packs}};
}

// Describe a complete scene against the libraries, keeping the library references the previous overlay made.
function deriveOverlay(scene,previous,libraries){
  const references=dict(),packs={},before=previous.scene.packs;
  for(const [id,pack] of Object.entries(scene.packs)){
    const ref=own(before,id),library=plain(ref)&&typeof ref.$library==='string'&&Object.hasOwn(libraries,ref.$library)?libraries[ref.$library]:null;
    if(library&&Object.hasOwn(library.packs,ref.$pack)){packs[id]=derivePack(pack,library.packs[ref.$pack],{library:library.id,pack:ref.$pack,deep:true});references[library.id]=library.hash;}
    else packs[id]=clone(pack);
  }
  const ordered=Object.fromEntries([...new Set([...Object.keys(previous.libraries),...Object.keys(references)])].filter(id=>Object.hasOwn(references,id)).map(id=>[id,references[id]]));
  return {...previous,libraries:ordered,scene:Object.fromEntries(Object.entries(scene).map(([key,value])=>[key,key==='packs'?packs:clone(value)]))};
}

/** Write an edited scene back into the workspace.
 * `target: 'overlay'` stores the edit in this scene's overlay only (as $inherit references and merge patches).
 * `target: 'library'` moves edits of values this scene inherits from a library into that library, restamps its
 * hash and updates every overlay that references it; edits of values the overlay sets itself stay in the overlay
 * (`sceneOnly` is then true). Returns the new workspace (the input is not changed) and the libraries and scenes
 * whose content changed. Throws, leaving nothing changed, unless every scene still resolves to a valid document
 * and the edited scene resolves to exactly `edited`. */
export function commitSharedSceneEdit(workspace,name,edited,{target='overlay',baseline}={}){
  if(target!=='overlay'&&target!=='library')throw new Error('target must be "overlay" or "library".');
  const overlay=overlayOf(workspace,name);
  baseline??=resolveSharedScene(workspace,name);
  assertDocument(edited);
  const libraries=dict(Object.entries(workspace.libraries)),changedLibraries=[];
  let sceneOnly=false;const kept=()=>{sceneOnly=true;};
  // A library commit does not count Studio's revision bump as a scene edit. Without a committed revision to keep,
  // the edited one is recorded in the overlay and reported like any other edit that stays in the scene.
  const scene=clone(edited);
  if(target==='library'){
    if(Object.hasOwn(baseline,'revision'))scene.revision=baseline.revision;
    else if(Object.hasOwn(scene,'revision'))kept();
    for(const key of new Set([...Object.keys(baseline),...Object.keys(scene)]))if(key!=='packs'&&key!=='revision'&&!sameContent(own(baseline,key),own(scene,key)))kept();
    const updates=dict(),refs=overlay.scene.packs;
    for(const id of new Set([...Object.keys(baseline.packs),...Object.keys(scene.packs)])){
      const ref=own(refs,id),before=own(baseline.packs,id),after=own(scene.packs,id);
      if(sameContent(before,after))continue;
      if(!plain(ref)||typeof ref.$library!=='string'||!before||!after){kept();continue;}
      const library=updates[ref.$library]??=clone(libraries[ref.$library]);
      const {$library,$pack,...fields}=ref;
      const result=Object.keys(fields).length?valueToLibrary(library.packs[$pack],fields,before,after,kept,true):clone(after);
      library.packs[$pack]=result;
    }
    for(const [id,library] of Object.entries(updates)){
      const {hash,...content}=library;
      if(sameContent(library,workspace.libraries[id]))continue;
      libraries[id]={...content,hash:libraryHash(content)};changedLibraries.push(id);
    }
  }
  const overlays=dict();
  for(const [other,doc] of Object.entries(workspace.overlays))overlays[other]=other!==name&&Object.keys(doc.libraries).some(id=>changedLibraries.includes(id))
    ?rebaseOverlay(clone(doc),libraries,other):doc;
  overlays[name]=deriveOverlay(scene,overlays[name],libraries);
  const changedScenes=[];
  for(const other of Object.keys(overlays)){
    let resolved;
    try{resolved=resolveScene(overlays[other],libraries);assertDocument(resolved);}
    catch(error){throw new Error(`This edit would break shared scene "${other}": ${error.message} Nothing was committed.`);}
    if(other===name&&!sameContent(resolved,scene))throw new Error(`The overlay for "${name}" does not reproduce the edited scene exactly. Nothing was committed.`);
    if(!sameContent(resolved,other===name?baseline:resolveSharedScene(workspace,other)))changedScenes.push(other);
  }
  return {workspace:{libraries,overlays},changedLibraries,changedScenes,sceneOnly:target==='library'&&sceneOnly};
}

/** One file holding the set's libraries and overlays, as they are. */
export function saveSharedScenes(workspace){
  return {format:SHARED_SCENES_FORMAT,version:1,libraries:Object.values(workspace.libraries).map(clone),overlays:clone(workspace.overlays)};
}

/** Files a website ships: `<id>.library.json`, `<scene>.overlay.json` and the resolved `<scene>.scene.json`,
 * serialized as the portfolio exporter writes them. Libraries no overlay references are left out.
 * Each overlay is verified to resolve, from the serialized text, to its resolved file and a valid document. */
export function exportSharedScenes(workspace){
  const files=dict(),used=new Set(Object.values(workspace.overlays).flatMap(overlay=>Object.keys(overlay.libraries)));
  for(const [id,library] of Object.entries(workspace.libraries))if(used.has(id)){
    checkLibrary(library,`library "${id}"`);
    files[`${id}.library.json`]=json(library);
  }
  const parsed=[...used].filter(id=>Object.hasOwn(files,`${id}.library.json`)).map(id=>JSON.parse(files[`${id}.library.json`]));
  for(const [name,overlay] of Object.entries(workspace.overlays)){
    files[`${name}.overlay.json`]=json(overlay);
    const scene=resolveScene(JSON.parse(files[`${name}.overlay.json`]),parsed);
    assertDocument(scene);
    files[`${name}.scene.json`]=json(scene);
  }
  return {...files};
}
