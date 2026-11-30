// Scene overlays: a scene document whose packs may reference content-hashed libraries.
// resolveScene is pure and synchronous; its result is an ordinary scene for assertDocument.

export const OVERLAY_FORMAT='posecraft-scene-overlay',LIBRARY_FORMAT='posecraft-library';
const plain=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const fail=(where,message)=>{throw new Error(`Scene overlay ${where}: ${message}`);};
const clone=value=>value===undefined?value:JSON.parse(JSON.stringify(value));

/** 64-bit content hash (two 32-bit FNV-1a/Murmur-mixed lanes over UTF-16 code units), as `h64-<16 hex>`.
 * It detects a library edited or swapped after an overlay was exported. It is not a security boundary. */
export function contentHash(text){
  let a=0x811c9dc5,b=0x9747b28c;
  for(let i=0;i<text.length;i++){const c=text.charCodeAt(i);a=Math.imul(a^c,0x01000193);b=Math.imul(b^c,0x5bd1e995);b^=b>>>15;}
  a=Math.imul(a^a>>>16,0x85ebca6b);a=Math.imul(a^a>>>13,0xc2b2ae35);a^=a>>>16;
  b=Math.imul(b^b>>>16,0x85ebca6b);b=Math.imul(b^b>>>13,0xc2b2ae35);b^=b>>>16;
  return 'h64-'+(a>>>0).toString(16).padStart(8,'0')+(b>>>0).toString(16).padStart(8,'0');
}

/** The hash a library declares: contentHash of JSON.stringify(library) without its `hash` key. */
export function libraryHash(library){const {hash,...content}=library;return contentHash(JSON.stringify(content));}

function checkLibrary(library,where){
  if(!plain(library)||library.format!==LIBRARY_FORMAT||library.version!==1)fail(where,`expected {format:"${LIBRARY_FORMAT}",version:1}.`);
  if(typeof library.id!=='string'||!library.id)fail(where,'library id must be a non-empty string.');
  if(!plain(library.packs))fail(where,'library packs must be an object.');
  const actual=libraryHash(library);
  if(library.hash!==actual)fail(where,`library "${library.id}" declares hash ${library.hash} but its content hashes to ${actual}; it was edited after export.`);
  return library;
}

/** Wrap packs as a library and stamp its hash. */
export function createLibrary(id,packs,extra={}){
  const library={format:LIBRARY_FORMAT,version:1,id,...extra,packs};
  return {...library,hash:libraryHash(library)};
}

const isInherit=value=>plain(value)&&value.$inherit===true&&Object.keys(value).length===1;
const own=(value,key)=>plain(value)&&Object.hasOwn(value,key)?value[key]:undefined;
// Keys that could change an object's prototype or shadow Object.prototype members are never data.
const UNSAFE=new Set(['__proto__','constructor','prototype']),MAX_DEPTH=256;
function checkKey(key,where,patch){
  const tail=patch?' in a patch.':'.';
  if(UNSAFE.has(key))fail(where,`unsafe key "${key}"${tail}`);
  if(key.startsWith('$'))fail(where,`reserved key "${key}"${tail}`);
}
const deeper=(depth,where)=>{if(depth>MAX_DEPTH)fail(where,`nesting deeper than ${MAX_DEPTH} levels.`);return depth+1;};

// RFC 7386 merge patch, keeping the target's key order; null removes a key. Arrays in a patch are literal values.
function mergePatch(target,patch,where,depth=0){
  if(!plain(patch))return resolveValue(patch,undefined,where,depth);
  depth=deeper(depth,where);
  const out=plain(target)?clone(target):{};
  for(const [key,value] of Object.entries(patch)){
    checkKey(key,where,true);
    if(value===null)delete out[key];else out[key]=mergePatch(own(out,key),value,`${where}.${key}`,depth);
  }
  return out;
}

// joints and parts: ordered entries, each "id" (library item), {$inherit:"id",...patch} or a scene-only item.
function resolveItems(entries,base,where){
  const byId=new Map();
  if(Array.isArray(base))base.forEach((item,index)=>{if(!plain(item))fail(`${where} library item [${index}]`,'expected an object with an id.');byId.set(item.id,item);});
  const seen=new Set();
  return entries.map((entry,index)=>{
    const at=`${where}[${index}]`;let item;
    if(typeof entry==='string'||plain(entry)&&typeof entry.$inherit==='string'){
      const id=typeof entry==='string'?entry:entry.$inherit;
      if(!byId.has(id))fail(at,`library has no item "${id}".`);
      const {$inherit,...patch}=typeof entry==='string'?{}:entry;
      if(Object.hasOwn(patch,'id'))fail(at,'an inherited item cannot change its id.');
      item=mergePatch(byId.get(id),patch,at,1);
    }else if(plain(entry)&&typeof entry.id==='string'){item=resolveValue(entry,undefined,at,1);}
    else fail(at,'expected a library id, {$inherit:id,...patch} or an item with an id.');
    if(seen.has(item.id))fail(at,`duplicate id "${item.id}".`);
    seen.add(item.id);return item;
  });
}

// Overlay values are literal except {$inherit:true}, which copies the library value at the same path.
// Arrays are literal too, but their items are still checked for reserved and unsafe keys.
function resolveValue(value,base,where,depth=0){
  if(isInherit(value)){if(base===undefined)fail(where,'$inherit has no library value at this path.');return clone(base);}
  if(Array.isArray(value)){depth=deeper(depth,where);return value.map((item,index)=>resolveValue(item,undefined,`${where}[${index}]`,depth));}
  if(!plain(value))return clone(value);
  depth=deeper(depth,where);
  const out={};
  for(const [key,item] of Object.entries(value)){
    checkKey(key,where);
    out[key]=resolveValue(item,own(base,key),`${where}.${key}`,depth);
  }
  return out;
}

function resolvePack(id,pack,libraries){
  const where=`packs.${id}`;
  checkKey(id,'packs');
  if(!plain(pack)||pack.$library===undefined)return resolveValue(pack,undefined,where,1);
  const {$library,$pack,...fields}=pack,library=libraries.get($library);
  if(!library)fail(where,`references library "${$library}", which the overlay does not declare.`);
  if(typeof $pack!=='string'||!Object.hasOwn(library.packs,$pack))fail(where,`library "${$library}" has no pack "${$pack}".`);
  const base=library.packs[$pack];
  if(!Object.keys(fields).length)return clone(base);
  const out={};
  for(const [key,value] of Object.entries(fields)){
    checkKey(key,where);
    out[key]=(key==='joints'||key==='parts')&&Array.isArray(value)?resolveItems(value,own(base,key),`${where}.${key}`):resolveValue(value,own(base,key),`${where}.${key}`,1);
  }
  return out;
}

/** Whether a value is a scene overlay rather than a full scene document. */
export function isSceneOverlay(value){return plain(value)&&value.format===OVERLAY_FORMAT;}

/** Resolve an overlay and the libraries it names into a complete scene document.
 * `libraries` is an array or an object of library documents. Each library the overlay declares must be
 * supplied with the declared hash; extra libraries are ignored. The result shares no objects with its inputs. */
export function resolveScene(overlay,libraries=[]){
  if(!isSceneOverlay(overlay)||overlay.version!==1)fail('root',`expected {format:"${OVERLAY_FORMAT}",version:1}.`);
  if(!plain(overlay.libraries))fail('libraries','must map library ids to hashes.');
  if(!plain(overlay.scene)||!plain(overlay.scene.packs))fail('scene','must be a scene object with packs.');
  const supplied=new Map();
  for(const library of Array.isArray(libraries)?libraries:Object.values(libraries||{}))if(plain(library)&&typeof library.id==='string')supplied.set(library.id,library);
  const used=new Map();
  for(const [id,hash] of Object.entries(overlay.libraries)){
    const library=supplied.get(id);
    if(!library)fail('libraries',`library "${id}" (${hash}) was not supplied.`);
    checkLibrary(library,`library "${id}"`);
    if(library.hash!==hash)fail('libraries',`library "${id}" is ${library.hash}, but the overlay was exported against ${hash}.`);
    used.set(id,library);
  }
  const scene={};
  for(const [key,value] of Object.entries(overlay.scene)){
    checkKey(key,'scene');
    scene[key]=key==='packs'?Object.fromEntries(Object.entries(value).map(([id,pack])=>[id,resolvePack(id,pack,used)])):resolveValue(value,undefined,`scene.${key}`);
  }
  return scene;
}
