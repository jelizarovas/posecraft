import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {demoThumbnailSources,staleThumbnails,thumbnailBox,thumbnailSize} from '../tools/demo-thumbnail-source.mjs';
import {demoCatalog} from '../examples/demo-catalog.js';
import manifest from '../examples/demo-thumbnails.json' with {type:'json'};

const file=id=>new URL('../public/assets/demos/'+id+'.webp',import.meta.url);
const size=id=>{try{return fs.statSync(file(id)).size;}catch{return 0;}};

test('baked gallery thumbnails match each demo\'s current first frame',()=>{
 const sources=demoThumbnailSources();
 assert.deepEqual(Object.keys(manifest).sort(),demoCatalog.filter(d=>d.kind!=='map').map(d=>d.id).sort());
 const stale=staleThumbnails(sources,manifest,size);
 assert.deepEqual(stale,[],'Run `npm run bake:thumbnails` to refresh: '+stale.join(', '));
 for(const s of sources){
  const entry=manifest[s.id];
  assert.deepEqual({width:entry.width,height:entry.height},thumbnailSize(s),s.id+' size follows the thumbnailBox scaling');
  assert.ok(entry.width<=thumbnailBox.width&&entry.height<=thumbnailBox.height,s.id+' fits the box');
  const bytes=fs.readFileSync(file(s.id));
  assert.ok(bytes.length>0&&bytes.length<8192,s.id+' is a small non-empty file');
  assert.equal(bytes.toString('latin1',0,4),'RIFF',s.id+' RIFF header');
  assert.equal(bytes.toString('latin1',8,12),'WEBP',s.id+' WebP header');
  assert.equal(bytes.readUInt32LE(4)+8,bytes.length,s.id+' RIFF size matches the file');
 }
});

test('the stale thumbnail check flags hash, size and file changes',()=>{
 const source={id:'a',hash:'h',width:800,height:450},ok={a:{hash:'h',...thumbnailSize(source)}};
 assert.deepEqual(staleThumbnails([source],ok,()=>10),[]);
 assert.deepEqual(staleThumbnails([source],{a:{...ok.a,hash:'x'}},()=>10),['a']);
 assert.deepEqual(staleThumbnails([source],{a:{...ok.a,width:ok.a.width+1}},()=>10),['a']);
 assert.deepEqual(staleThumbnails([source],ok,()=>0),['a']);
 assert.deepEqual(staleThumbnails([source],{},()=>10),['a']);
});
