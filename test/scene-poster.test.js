import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import ona from '../examples/characters/ona.json' with {type:'json'};
import {createWwwzardHomeScene} from '../examples/wwwzard-home.js';
import {createWwwzardContactScene} from '../examples/wwwzard-contact.js';
import {createWwwzardStoriesScene} from '../examples/wwwzard-stories.js';
import {createWwwzardProjectsScene} from '../examples/wwwzard-projects.js';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {exportScenePoster,renderScenePoster,resolvePosterTheme,canonicalPosterSVG,scenePosterFrame,parsePosterMarkup,serializePosterMarkup,mergeScenePosterThemes,scenePosterPrefix} from '../src/scene-poster.js';
import {exportScenePosterFile as exportFromCli} from '../tools/export-scene-poster.mjs';
import {exportScenePosterFile as exportFromStudio} from '../studio/poster-export.js';
import {illustrationProviders} from '../src/illustration-entry.js';
import {renderSVG} from '../src/svg.js';

const scenes={home:createWwwzardHomeScene(),contact:createWwwzardContactScene(),stories:createWwwzardStoriesScene(),projects:createWwwzardProjectsScene()};
const ids=svg=>[...svg.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]);

for(const [name,scene] of Object.entries(scenes))test(`${name} poster merges both themes into one static SVG within budget`,async()=>{
  const poster=await exportScenePoster(scene,{idPrefix:`wwz-${name}`});
  assert.equal(poster.mode,'css');
  assert.doesNotMatch(poster.svg,/<script|<animate|<set\b|<foreignObject|\son\w+=|@keyframes|animation|\sdata-[\w-]+=/i);
  assert.ok(ids(poster.svg).every(id=>id.startsWith(`wwz-${name}-`)),'ids are prefixed');
  assert.equal(new Set(ids(poster.svg)).size,ids(poster.svg).length,'ids are unique');
  assert.match(poster.svg,new RegExp(`<style>:root,\\[data-theme=light\\]\\{--wwz-${name}-0:[^}]*\\}\\[data-theme=dark\\]\\{--wwz-${name}-0:`),'themed paint is inherited from the nearest themed ancestor');
  assert.doesNotMatch(poster.svg,/var\(--p\w*\)/,'custom properties are scoped by idPrefix');
  assert.ok(gzipSync(poster.svg,{level:9}).byteLength<=10*1024,'themed poster stays within 10 KB gzip');
  for(const theme of ['light','dark'])assert.equal(resolvePosterTheme(poster.svg,theme,{sorted:true}),resolvePosterTheme(poster.variants[theme],theme,{sorted:true}),`${theme} paint resolves to that theme's render`);
  assert.equal((await exportScenePoster(scene,{idPrefix:`wwz-${name}`})).svg,poster.svg,'deterministic bytes');
});

test('poster variants are the renderer output for the first frame with runtime-only markup removed',async()=>{
  const scene=scenes.home,providers=await illustrationProviders(scene),actor=scene.actors.find(a=>scene.packs[a.pack].inputs?.night).id;
  for(const [theme,night] of [['light',0],['dark',1]]){
    const {document,frame}=scenePosterFrame(scene,{providers,inputs:{[actor]:{night}}});
    assert.equal(frame.time,0);
    assert.equal(canonicalPosterSVG(renderSVG(document,frame,{validated:true}),{idPrefix:'p',sorted:true}),resolvePosterTheme(renderScenePoster(scene,{providers,idPrefix:'p'}).variants[theme],theme,{sorted:true}));
  }
});

test('several posters can share a page without id collisions',async()=>{
  const a=await exportScenePoster(scenes.home,{idPrefix:'wwz-home'}),b=await exportScenePoster(scenes.home,{idPrefix:'wwz-home-2'});
  assert.equal(ids(a.svg).filter(id=>ids(b.svg).includes(id)).length,0);
  assert.equal(a.svg.replaceAll('wwz-home','X'),b.svg.replaceAll('wwz-home-2','X'),'only the prefix changes');
});

test('scenes without a theme input export one static poster',async()=>{
  const poster=await exportScenePoster(ona,{idPrefix:'ona'});
  assert.equal(poster.mode,'static');assert.equal(poster.variants.light,poster.svg);assert.doesNotMatch(poster.svg,/<style/);
  assert.equal((await exportScenePoster(scenes.stories,{idPrefix:'s',theme:false})).mode,'static');
});

test('a theme that moves geometry inside groups falls back to separate variants',async()=>{
  const scene=structuredClone(scenes.home);
  scene.motionLayers.push({id:'night-clouds',actor:'sky',joint:'clouds',channel:'x',type:'input',amplitude:20,frequency:1,phase:0,seed:0,input:'night',range:[0,1]});
  const poster=await exportScenePoster(scene,{idPrefix:'moved'});
  assert.equal(poster.mode,'variants');assert.equal(poster.svg,null);assert.match(poster.reason,/structure|emit theme variants/);
  assert.notEqual(poster.variants.light,poster.variants.dark);
});

test('host inputs, labels and theme selectors are options',async()=>{
  const poster=await exportScenePoster(scenes.home,{idPrefix:'h',label:'Wwwzard at work',theme:{darkSelector:'.dark'}});
  assert.match(poster.svg,/aria-label="Wwwzard at work"/);assert.match(poster.svg,/<style>:root,\[data-theme=light\]\{[^}]*\}\.dark\{--h-0:/);
  assert.match((await exportScenePoster(scenes.home,{idPrefix:'h',theme:{lightSelector:'.light',darkSelector:'.dark'}})).svg,/<style>:root,\.light\{[^}]*\}\.dark\{/);
  await assert.rejects(exportScenePoster(scenes.home,{theme:{lightSelector:'a;b'}}),/lightSelector/);
  const working=await exportScenePoster(scenes.home,{idPrefix:'h'}),resting=await exportScenePoster(scenes.home,{idPrefix:'h',inputs:{wwzard:{action:'rest'}}});
  assert.equal(working.svg,(await exportScenePoster(scenes.home,{idPrefix:'h',inputs:{wwzard:{action:'work'}}})).svg);
  assert.ok(resting.svg,'input-driven first frames render');
  await assert.rejects(exportScenePoster(scenes.home,{idPrefix:'1bad'}),/idPrefix/);
  await assert.rejects(exportScenePoster(scenes.home,{theme:{darkSelector:'}body{'}}),/darkSelector/);
});

test('poster markup parser round-trips renderer and DOM serializations',()=>{
  const markup='<svg xmlns="http://www.w3.org/2000/svg"><g a="1&amp;2" b=\'x\'><path d="M0 0"></path><title>A &lt;b&gt;</title></g></svg>';
  assert.equal(serializePosterMarkup(parsePosterMarkup(markup)),'<svg xmlns="http://www.w3.org/2000/svg"><g a="1&amp;2" b="x"><path d="M0 0"/><title>A &lt;b&gt;</title></g></svg>');
  assert.throws(()=>parsePosterMarkup('<svg><g></svg>'),/Mismatched/);
});

const themeRenders=async scene=>{
  const providers=await illustrationProviders(scene),actor=scene.actors.find(a=>scene.packs[a.pack].inputs?.night).id;
  return [0,1].map(night=>{const {document,frame}=scenePosterFrame(scene,{providers,inputs:{[actor]:{night}}});return renderSVG(document,frame,{validated:true});});
};

test('visibility="visible" is kept so host CSS hides the poster exactly as it hides the runtime',async()=>{
  const [light]=await themeRenders(scenes.home),poster=await exportScenePoster(scenes.home,{idPrefix:'v'});
  const count=svg=>(svg.match(/visibility="visible"/g)||[]).length,canonical=canonicalPosterSVG(light,{idPrefix:'v'});
  assert.ok(count(light)>0,'the renderer marks parts visible');
  assert.equal(count(poster.variants.light),count(canonical));
  // Only parts inside pruned display="none" subtrees can lose it.
  const kept=parsePosterMarkup(light);let shown=0;const visit=(node,hidden)=>{const own=node.attrs?.find(([k])=>k==='display')?.[1]==='none';if(!hidden&&!own&&node.attrs?.some(([k,v])=>k==='visibility'&&v==='visible'))shown++;for(const child of node.children||[])visit(child,hidden||own);};visit(kept,false);
  assert.equal(count(canonical),shown);
});

test('a theme change to a gradient stop offset falls back to variants that equal the runtime renders',async()=>{
  const [light,dark]=await themeRenders(scenes.home);
  let edited=0;const moved=dark.replace(/<stop offset="([^"]+)"/,(all,offset)=>{edited++;return `<stop offset="${Number(offset)===.5?.25:.5}"`;});
  assert.equal(edited,1);
  const poster=mergeScenePosterThemes(light,moved,{idPrefix:'g'});
  assert.equal(poster.mode,'variants');assert.equal(poster.svg,null);assert.match(poster.reason,/offset of <stop> inside a gradient/);
  assert.equal(poster.variants.light,canonicalPosterSVG(light,{idPrefix:'g'}),'light variant is the runtime render');
  assert.equal(poster.variants.dark,canonicalPosterSVG(moved,{idPrefix:'g'}),'dark variant is the runtime render');
  // A stop-color change alone is paint, so it still merges and resolves to the render.
  const recolored=dark.replace(/(<stop offset="[^"]+" stop-color=")([^"]+)"/,(all,head,color)=>head+(color==='#123456'?'#654321':'#123456')+'"');
  const merged=mergeScenePosterThemes(light,recolored,{idPrefix:'g'});assert.equal(merged.mode,'css');
  assert.equal(resolvePosterTheme(merged.svg,'dark',{sorted:true}),canonicalPosterSVG(recolored,{idPrefix:'g',sorted:true}));
  // Geometry inside a clip and display on a stop fall back; a top-level shape is toggled.
  const clip='<svg xmlns="http://www.w3.org/2000/svg"><defs><clipPath id="c"><path d="M0 0H1"/></clipPath><linearGradient id="l"><stop offset=".5" stop-color="#000"/></linearGradient></defs><path clip-path="url(#c)" fill="url(#l)" d="M0 0"/></svg>';
  assert.equal(mergeScenePosterThemes(clip,clip.replace('M0 0H1','M0 0H2')).mode,'variants');
  assert.equal(mergeScenePosterThemes(clip.replace('<stop ','<stop display="inline" '),clip.replace('<stop ','<stop display="none" ')).mode,'variants');
  assert.equal(mergeScenePosterThemes(clip,clip.replace('d="M0 0"/></svg>','d="M0 1"/></svg>')).mode,'css');
});

test('Studio and the CLI default to the same prefix and bytes when the file name differs from the scene id',async()=>{
  const scene=scenes.home,directory=await fs.mkdtemp(path.join(os.tmpdir(),'poster-prefix-')),file=path.join(directory,'wwwzard.scene.json');
  try{
    assert.notEqual('wwwzard',scene.id);
    await fs.writeFile(file,JSON.stringify(scene));
    const cli=await exportFromCli({file,out:directory,theme:{}});
    const downloads=[];await exportFromStudio(JSON.parse(await fs.readFile(file,'utf8')),{download:(name,svg)=>downloads.push([name,svg]),notify:()=>{}});
    assert.equal(cli.idPrefix,scenePosterPrefix(scene));assert.equal(cli.idPrefix,'pc-'+scene.id);
    assert.equal(downloads.length,1);assert.equal(downloads[0][0],scene.id+'.poster.svg');
    assert.equal(await fs.readFile(cli.files[0].file,'utf8'),downloads[0][1],'identical bytes');
    assert.equal((await exportScenePoster(scene)).svg,downloads[0][1],'the API default matches too');
  }finally{await fs.rm(directory,{recursive:true,force:true});}
});
