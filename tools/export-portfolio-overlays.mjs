// Split the four Wwwzard website scenes into a shared character library, a desk library and per-scene
// overlays, verify that each overlay resolves to its original scene byte for byte, and report sizes.
// Scenes listed in `resolved` ship as standalone full .scene.json files instead of overlays. They are
// produced by resolving their overlay against the same libraries, so the one Wwwzard library still
// defines them: edit it once, re-export, and all four scenes change.
//   node tools/export-portfolio-overlays.mjs [--from <dir>] [--out <dir>] [--props a,b,c] [--resolved stories,projects|none] [--json]
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {gzipSync} from 'node:zlib';
import {assertDocument} from '../src/schema.js';
import {resolveScene} from '../src/scene-compose.js';
import {splitScenes} from '../src/scene-overlay-export.js';

const root=fileURLToPath(new URL('../',import.meta.url));
export const PORTFOLIO_SCENES=['wwwzard','wwwzard-contact','wwwzard-stories','wwwzard-projects'];
export const PORTFOLIO_PLAN={
  character:{id:'wwwzard.character',pack:'wwzard',base:'wwwzard'},
  props:{id:'wwwzard.desk',packs:['desk','keyboard','sky','room','screen'],base:'wwwzard'},
};
/** Scenes emitted as resolved full scenes by default. A visitor who opens one of them alone downloads less
 * than its overlay, the character library and @posecraft/runtime/compose. Home and Contact share enough to gain. */
export const PORTFOLIO_RESOLVED=['wwwzard-stories','wwwzard-projects'];
const json=value=>JSON.stringify(value)+'\n';
const size=text=>({bytes:Buffer.byteLength(text),gzipBytes:gzipSync(text,{level:9}).byteLength});

export async function readScenes(dir){
  return Object.fromEntries(await Promise.all(PORTFOLIO_SCENES.map(async name=>[name,JSON.parse(await fs.readFile(path.join(dir,`${name}.scene.json`),'utf8'))])));
}

/** Gzip bytes of the opt-in @posecraft/runtime/compose entry (default zlib level, as the consumer test measures),
 * or null when packages/runtime/dist has not been built. */
export function composeGzipBytes(){
  try{return gzipSync(readFileSync(path.join(root,'packages/runtime/dist/compose.js'))).byteLength;}catch{return null;}
}

/** Split, verify and size; writes nothing. Returns `files` to write (libraries the overlay-mode scenes need,
 * their overlays, and a resolved `<name>.scene.json` for each scene in `resolved`), every scene's overlay text in
 * `overlays` whether written or not, each scene's `modes` entry and a size report per visitor path. */
export function exportPortfolioOverlays(scenes,plan=PORTFOLIO_PLAN,{resolved=PORTFOLIO_RESOLVED,compose=composeGzipBytes()}={}){
  for(const scene of Object.values(scenes))assertDocument(scene);
  for(const name of resolved)if(!Object.hasOwn(scenes,name))throw new Error(`Unknown scene to resolve: ${name}.`);
  const {libraries,overlays}=splitScenes(scenes,plan);
  const overlayText=Object.fromEntries(Object.entries(overlays).map(([name,overlay])=>[name,json(overlay)]));
  const libraryFiles=Object.fromEntries(libraries.map(library=>[`${library.id}.library.json`,json(library)]));
  // Verify from the serialized files, as a website or the exporter's resolved output would load them.
  const parsedLibraries=libraries.map(library=>JSON.parse(libraryFiles[`${library.id}.library.json`])),modes={},emitted={};
  for(const name of Object.keys(scenes)){
    const scene=resolveScene(JSON.parse(overlayText[name]),parsedLibraries);
    assert.deepStrictEqual(scene,scenes[name]);
    assert.equal(JSON.stringify(scene),JSON.stringify(scenes[name]),`${name} resolves to different JSON`);
    assert.deepEqual(scene.packs.wwzard?.parts.map(part=>part.id),scenes[name].packs.wwzard?.parts.map(part=>part.id),`${name} part order`);
    assertDocument(scene);
    modes[name]=resolved.includes(name)?'resolved':'overlay';
    // A resolved scene is the overlay resolved against the libraries, not a copy of the input file.
    if(modes[name]==='resolved')emitted[`${name}.scene.json`]=json(scene);else emitted[`${name}.overlay.json`]=overlayText[name];
  }
  const needed=new Set(Object.keys(scenes).filter(name=>modes[name]==='overlay').flatMap(name=>Object.keys(overlays[name].libraries)));
  const files={...Object.fromEntries(libraries.filter(({id})=>needed.has(id)).map(({id})=>[`${id}.library.json`,libraryFiles[`${id}.library.json`]])),...emitted};
  const sizes=Object.fromEntries(Object.entries({...libraryFiles,...Object.fromEntries(Object.entries(overlayText).map(([name,text])=>[`${name}.overlay.json`,text]))}).map(([file,text])=>[file,size(text)]));
  const fullSizes=Object.fromEntries(Object.entries(scenes).map(([name,scene])=>[`${name}.scene.json`,size(json(scene))]));
  const table={...sizes,...fullSizes},overlayFiles=name=>[`${name}.overlay.json`,...Object.keys(overlays[name].libraries).map(id=>`${id}.library.json`)];
  // Per visit each file loads once (libraries are cached between scenes), plus compose.js when any overlay loads.
  const cost=list=>{const gzipBytes=list.reduce((total,file)=>total+table[file].gzipBytes,0),composeBytes=list.some(file=>file.endsWith('.overlay.json'))?compose:0;
    return {files:list,bytes:list.reduce((total,file)=>total+table[file].bytes,0),gzipBytes,composeGzipBytes:composeBytes,totalGzipBytes:composeBytes===null?null:gzipBytes+composeBytes};};
  const paths={'Home only':['wwwzard'],'Home+Contact':['wwwzard','wwwzard-contact'],'All four':PORTFOLIO_SCENES,
    ...Object.fromEntries(PORTFOLIO_SCENES.slice(1).map(name=>[`${name.replace('wwwzard-','')} only`,[name]]))};
  const visitorPaths=Object.fromEntries(Object.entries(paths).map(([label,names])=>{
    const chosen=cost([...new Set(names.flatMap(name=>modes[name]==='overlay'?overlayFiles(name):[`${name}.scene.json`]))]);
    const allOverlays=cost([...new Set(names.flatMap(overlayFiles))]),allFull=cost(names.map(name=>`${name}.scene.json`));
    return [label,{...chosen,allOverlaysTotalGzipBytes:allOverlays.totalGzipBytes,fullBytes:allFull.bytes,fullGzipBytes:allFull.gzipBytes}];
  }));
  return {files,overlays:overlayText,modes,libraries:libraries.map(({id,hash})=>({id,hash})),sizes,fullSizes,composeGzipBytes:compose,visitorPaths};
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const arg=name=>{const index=process.argv.indexOf(name);return index>0?process.argv[index+1]:undefined;};
  const from=path.resolve(arg('--from')||path.join(root,'releases')),out=path.resolve(arg('--out')||path.join(root,'releases/shared'));
  const plan=arg('--props')?{...PORTFOLIO_PLAN,props:{...PORTFOLIO_PLAN.props,packs:arg('--props').split(',')}}:PORTFOLIO_PLAN;
  const option=arg('--resolved'),resolved=option===undefined?PORTFOLIO_RESOLVED:option==='none'?[]:option.split(',').map(name=>name.startsWith('wwwzard')?name:`wwwzard-${name}`);
  const result=exportPortfolioOverlays(await readScenes(from),plan,{resolved});
  await fs.mkdir(out,{recursive:true});
  // Remove each scene's other form and libraries no longer emitted, so the directory matches this export.
  for(const file of await fs.readdir(out))if(/\.(overlay|scene|library)\.json$/.test(file)&&!Object.hasOwn(result.files,file))await fs.rm(path.join(out,file));
  for(const [file,text] of Object.entries(result.files))await fs.writeFile(path.join(out,file),text);
  if(process.argv.includes('--json')){const {files,overlays,...report}=result;console.log(JSON.stringify({from,out,...report},null,2));}
  else{
    console.log(`from ${from}\nto   ${out}\nwrote ${Object.keys(result.files).join(', ')}\n`);
    console.log('File                                  bytes   gzip');
    for(const [file,s] of [...Object.entries(result.sizes),...Object.entries(result.fullSizes).map(([f,s])=>[`(full) ${f}`,s])])console.log(`${file.padEnd(36)} ${String(s.bytes).padStart(7)} ${String(s.gzipBytes).padStart(6)}`);
    console.log(`\nModes: ${Object.entries(result.modes).map(([name,mode])=>`${name}=${mode}`).join(', ')}. compose.js: ${result.composeGzipBytes??'not built'} B gzip.`);
    console.log('Visitor path         files gzip  compose   total  all overlays  all full  vs full');
    const n=(value,width)=>String(value??'?').padStart(width);
    for(const [label,p] of Object.entries(result.visitorPaths))console.log(`${label.padEnd(20)} ${n(p.gzipBytes,10)} ${n(p.composeGzipBytes,8)} ${n(p.totalGzipBytes,7)} ${n(p.allOverlaysTotalGzipBytes,13)} ${n(p.fullGzipBytes,9)} ${n(p.totalGzipBytes===null?null:p.totalGzipBytes-p.fullGzipBytes,8)}`);
  }
}
