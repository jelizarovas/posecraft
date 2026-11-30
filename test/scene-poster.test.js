import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import ona from '../examples/characters/ona.json' with {type:'json'};
import {createWwwzardHomeScene} from '../examples/wwwzard-home.js';
import {createWwwzardContactScene} from '../examples/wwwzard-contact.js';
import {createWwwzardStoriesScene} from '../examples/wwwzard-stories.js';
import {createWwwzardProjectsScene} from '../examples/wwwzard-projects.js';
import {exportScenePoster,renderScenePoster,resolvePosterTheme,canonicalPosterSVG,scenePosterFrame,parsePosterMarkup,serializePosterMarkup} from '../src/scene-poster.js';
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
  assert.match(poster.svg,new RegExp(`^<svg [^>]*class="wwz-${name}"`));
  assert.match(poster.svg,new RegExp(`\\[data-theme=dark\\] \\.wwz-${name}\\{`));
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
  assert.match(poster.svg,/aria-label="Wwwzard at work"/);assert.match(poster.svg,/\.dark \.h\{/);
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
