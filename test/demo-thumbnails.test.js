import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {demoThumbnailSources} from '../tools/demo-thumbnail-source.mjs';
import {demoCatalog} from '../examples/demo-catalog.js';
import manifest from '../examples/demo-thumbnails.json' with {type:'json'};

test('baked gallery thumbnails match each demo\'s current first frame',()=>{
 const sources=demoThumbnailSources();
 assert.deepEqual(Object.keys(manifest).sort(),demoCatalog.filter(d=>d.kind!=='map').map(d=>d.id).sort());
 const stale=sources.filter(s=>manifest[s.id]?.hash!==s.hash).map(s=>s.id);
 assert.deepEqual(stale,[],'Run `npm run bake:thumbnails` to refresh: '+stale.join(', '));
 for(const s of sources)assert.ok(fs.statSync(new URL('../public/assets/demos/'+s.id+'.webp',import.meta.url)).size<8192,s.id);
});
