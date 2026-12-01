// Split full scene documents into shared libraries and per-scene overlays (Node, Studio and tools).
// The runtime only needs resolveScene; this module is never part of a website bundle.
import {OVERLAY_FORMAT,createLibrary,resolveScene} from './scene-compose.js';

const plain=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const INHERIT=Object.freeze({$inherit:true});

// Smallest RFC 7386 patch from base to value; the caller verifies that it reproduces the value. `eq` decides which
// values are unchanged: exact JSON for the exporter, content in any key order for Studio (`deep`).
function patchFrom(base,value,eq=same){
  if(!plain(base)||!plain(value))return value;
  const patch={};
  for(const key of Object.keys(base))if(!Object.hasOwn(value,key))patch[key]=null;
  for(const [key,item] of Object.entries(value))if(!eq(base[key],item))patch[key]=patchFrom(base[key],item,eq);
  return patch;
}
const empty=value=>plain(value)&&!Object.keys(value).length;
const merge=(base,patch)=>{if(!plain(patch))return patch;const out=plain(base)?{...base}:{};for(const [k,v] of Object.entries(patch)){if(v===null)delete out[k];else out[k]=merge(out[k],v);}return out;};
// JSON with object keys sorted at every depth; arrays keep their order.
const sorted=value=>Array.isArray(value)?value.map(sorted):plain(value)?Object.fromEntries(Object.keys(value).sort().map(key=>[key,sorted(value[key])])):value;
const sameContent=(a,b)=>JSON.stringify(sorted(a))===JSON.stringify(sorted(b));
// With `deep`, every equal value anywhere inside an object becomes {$inherit:true}, however short, so a later
// library edit of it still reaches the scene; differing objects are described recursively.
function deriveValue(value,base){
  if(sameContent(value,base))return INHERIT;
  if(plain(value)&&plain(base))return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,Object.hasOwn(base,k)?deriveValue(v,base[k]):v]));
  return value;
}

function itemEntries(items,baseItems,deep){
  const byId=new Map((baseItems||[]).map(item=>[item.id,item]));
  return items.map(item=>{
    const base=byId.get(item.id);
    if(!base)return item;
    const eq=deep?sameContent:same;
    if(eq(base,item))return item.id;
    const patch=patchFrom(base,item,eq);
    // Studio never writes an empty patch: an item equal to the library item in content is listed by id.
    if(deep&&empty(patch))return item.id;
    // Patching appends keys the library item lacks. The exporter falls back to the whole item when that would change
    // the key order; `deep` (Studio) keeps the item inherited and accepts the merge's key order, so a library key
    // added after a scene key never detaches the item from the library.
    return (deep?sameContent:same)(merge(base,patch),item)?{$inherit:item.id,...patch}:item;
  });
}

/** Describe `pack` against a library pack: inherit equal fields and map entries, reference equal joints and parts.
 * `deep: true` also inherits equal values deeper inside changed map entries (Studio overlay commits use it). */
export function derivePack(pack,base,{library,pack:packId,deep=false}){
  // Studio (`deep`) compares content in any key order, so a key deleted and restored does not detach anything.
  const eq=deep?sameContent:same;
  if(eq(pack,base))return {$library:library,$pack:packId};
  // A pack with no keys is written as an empty literal: a bare reference would mean the whole library pack.
  if(deep&&empty(pack))return {};
  const out={$library:library,$pack:packId};
  for(const [key,value] of Object.entries(pack)){
    if(Object.hasOwn(base,key)&&eq(base[key],value))out[key]=INHERIT;
    else if((key==='joints'||key==='parts')&&Array.isArray(value))out[key]=itemEntries(value,base[key],deep);
    else if(deep&&plain(value)&&plain(base[key]))out[key]=deriveValue(value,base[key]);
    else if(plain(value)&&plain(base[key]))out[key]=Object.fromEntries(Object.entries(value).map(([k,v])=>[k,Object.hasOwn(base[key],k)&&same(base[key][k],v)&&JSON.stringify(v).length>16?INHERIT:v]));
    else out[key]=value;
  }
  return out;
}

/** Split scenes that share packs.
 * `plan.character`: {id, pack, base}: the pack id the scenes share and the scene whose version is the library's base.
 *   The library keeps the base pack's metadata, spatial, joints and parts, plus the states and clips that every
 *   scene using the pack has identically. Each scene keeps its own clips, inputs, initial state and differences.
 * `plan.props` (optional): {id, packs, base}: packs taken whole from the base scene. A scene references this
 *   library only when it has every listed pack and at least one of them is identical to the base scene's version;
 *   it then derives the other listed packs from it. Otherwise it keeps all of them as scene-only packs. */
export function splitScenes(scenes,plan){
  const names=Object.keys(scenes),{character,props}=plan;
  const users=names.filter(name=>scenes[name].packs?.[character.pack]);
  const basePack=scenes[character.base]?.packs?.[character.pack];
  if(!basePack)throw new Error(`Base scene ${character.base} has no pack ${character.pack}.`);
  const shared=field=>Object.fromEntries(Object.entries(basePack[field]||{}).filter(([key,value])=>users.every(name=>same(scenes[name].packs[character.pack][field]?.[key],value))));
  const characterPack={};
  for(const key of Object.keys(basePack)){
    if(key==='clips'||key==='states'){const kept=shared(key);if(Object.keys(kept).length)characterPack[key]=kept;}
    else if(!['inputs','initial'].includes(key))characterPack[key]=basePack[key];
  }
  const libraries=[createLibrary(character.id,{[character.pack]:characterPack})];
  let propLibrary=null;
  if(props){
    const base=scenes[props.base];
    propLibrary=createLibrary(props.id,Object.fromEntries(props.packs.map(id=>{if(!base.packs[id])throw new Error(`Base scene ${props.base} has no pack ${id}.`);return [id,base.packs[id]];})));
    libraries.push(propLibrary);
  }
  const overlays={};
  for(const name of names){
    const scene=scenes[name],refs={},packs={};
    const useProps=propLibrary&&props.packs.every(id=>scene.packs[id])&&props.packs.some(id=>same(scene.packs[id],propLibrary.packs[id]));
    for(const [id,pack] of Object.entries(scene.packs)){
      if(id===character.pack){packs[id]=derivePack(pack,characterPack,{library:character.id,pack:id});refs[character.id]=libraries[0].hash;}
      else if(useProps&&props.packs.includes(id)){packs[id]=derivePack(pack,propLibrary.packs[id],{library:props.id,pack:id});refs[props.id]=propLibrary.hash;}
      else packs[id]=pack;
    }
    const overlay={format:OVERLAY_FORMAT,version:1,libraries:refs,scene:Object.fromEntries(Object.entries(scene).map(([key,value])=>[key,key==='packs'?packs:value]))};
    const resolved=resolveScene(overlay,libraries);
    if(JSON.stringify(resolved)!==JSON.stringify(scene))throw new Error(`Overlay for ${name} does not reproduce the scene exactly.`);
    overlays[name]=overlay;
  }
  return {libraries,overlays};
}
