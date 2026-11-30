// Split the four Wwwzard website scenes into a shared character library, a desk library and per-scene
// overlays, verify that each overlay resolves to its original scene byte for byte, and report sizes.
//   node tools/export-portfolio-overlays.mjs [--from <dir with *.scene.json>] [--out <dir>] [--props a,b,c] [--json]
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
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
const json=value=>JSON.stringify(value)+'\n';
const size=text=>({bytes:Buffer.byteLength(text),gzipBytes:gzipSync(text,{level:9}).byteLength});

export async function readScenes(dir){
  return Object.fromEntries(await Promise.all(PORTFOLIO_SCENES.map(async name=>[name,JSON.parse(await fs.readFile(path.join(dir,`${name}.scene.json`),'utf8'))])));
}

/** Split, verify and size. Returns files keyed by name and a size report; writes nothing. */
export function exportPortfolioOverlays(scenes,plan=PORTFOLIO_PLAN){
  for(const scene of Object.values(scenes))assertDocument(scene);
  const {libraries,overlays}=splitScenes(scenes,plan),files={};
  for(const library of libraries)files[`${library.id}.library.json`]=json(library);
  for(const [name,overlay] of Object.entries(overlays))files[`${name}.overlay.json`]=json(overlay);
  // Verify from the serialized files, as a website would load them.
  const parsedLibraries=libraries.map(library=>JSON.parse(files[`${library.id}.library.json`]));
  for(const name of Object.keys(scenes)){
    const resolved=resolveScene(JSON.parse(files[`${name}.overlay.json`]),parsedLibraries);
    assert.deepStrictEqual(resolved,scenes[name]);
    assert.equal(JSON.stringify(resolved),JSON.stringify(scenes[name]),`${name} resolves to different JSON`);
    assert.deepEqual(resolved.packs.wwzard?.parts.map(part=>part.id),scenes[name].packs.wwzard?.parts.map(part=>part.id),`${name} part order`);
    assertDocument(resolved);
  }
  const sizes=Object.fromEntries(Object.entries(files).map(([file,text])=>[file,size(text)]));
  const fullSizes=Object.fromEntries(Object.entries(scenes).map(([name,scene])=>[`${name}.scene.json`,size(json(scene))]));
  const filesFor=name=>[`${name}.overlay.json`,...Object.keys(overlays[name].libraries).map(id=>`${id}.library.json`)];
  const paths={'Home only':['wwwzard'],'Home+Contact':['wwwzard','wwwzard-contact'],'All four':PORTFOLIO_SCENES,
    ...Object.fromEntries(PORTFOLIO_SCENES.slice(1).map(name=>[`${name.replace('wwwzard-','')} only`,[name]]))};
  const sum=(list,table,key)=>list.reduce((total,file)=>total+table[file][key],0);
  const visitorPaths=Object.fromEntries(Object.entries(paths).map(([label,names])=>{
    const shared=[...new Set(names.flatMap(filesFor))],full=names.map(name=>`${name}.scene.json`);
    return [label,{files:shared,bytes:sum(shared,sizes,'bytes'),gzipBytes:sum(shared,sizes,'gzipBytes'),fullBytes:sum(full,fullSizes,'bytes'),fullGzipBytes:sum(full,fullSizes,'gzipBytes')}];
  }));
  return {files,libraries:libraries.map(({id,hash})=>({id,hash})),sizes,fullSizes,visitorPaths};
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const arg=name=>{const index=process.argv.indexOf(name);return index>0?process.argv[index+1]:undefined;};
  const from=path.resolve(arg('--from')||path.join(root,'releases')),out=path.resolve(arg('--out')||path.join(root,'releases/shared'));
  const plan=arg('--props')?{...PORTFOLIO_PLAN,props:{...PORTFOLIO_PLAN.props,packs:arg('--props').split(',')}}:PORTFOLIO_PLAN;
  const result=exportPortfolioOverlays(await readScenes(from),plan);
  await fs.mkdir(out,{recursive:true});
  for(const [file,text] of Object.entries(result.files))await fs.writeFile(path.join(out,file),text);
  if(process.argv.includes('--json')){const {files,...report}=result;console.log(JSON.stringify({from,out,...report},null,2));}
  else{
    console.log(`from ${from}\nto   ${out}\n`);
    console.log('File                                  bytes   gzip');
    for(const [file,s] of [...Object.entries(result.sizes),...Object.entries(result.fullSizes).map(([f,s])=>[`(full) ${f}`,s])])console.log(`${file.padEnd(36)} ${String(s.bytes).padStart(7)} ${String(s.gzipBytes).padStart(6)}`);
    console.log('\nVisitor path          shared bytes  gzip   full bytes   gzip   gzip delta');
    for(const [label,p] of Object.entries(result.visitorPaths))console.log(`${label.padEnd(20)} ${String(p.bytes).padStart(12)} ${String(p.gzipBytes).padStart(6)} ${String(p.fullBytes).padStart(12)} ${String(p.fullGzipBytes).padStart(6)} ${String(p.gzipBytes-p.fullGzipBytes).padStart(+10)}`);
  }
}
