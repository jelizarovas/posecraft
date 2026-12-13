import assert from 'node:assert/strict';
import test from 'node:test';
import {createMapTerrainMasks} from '../src/map-terrain-masks.js';
import {terrainLight} from '../src/map-terrain.js';
import {createTownMap} from '../examples/town-map.js';
import {prepareFounding} from '../examples/settlement-life.js';
import {statSync} from 'node:fs';

function fixture(){const canvases=[];return{canvases,createElement(){const canvas={width:0,height:0,getContext(){return{createImageData(w,h){return{data:new Uint8ClampedArray(w*h*4)};},putImageData(image){canvas.data=image.data;}};}};canvases.push(canvas);return canvas;}};}
test('complementary terrain masks preserve coverage and solid centers at every LOD',()=>{
  const doc=fixture(),cache=createMapTerrainMasks(doc);
  for(const size of [24,48,96])for(let bits=0;bits<256;bits++){
    const first=cache.get(size,bits).data,second=cache.get(size,511^bits).data;
    assert.equal(first[4*(size/2*size+size/2)+3],bits&16?255:0);
    for(let index=3;index<first.length;index+=4)assert.ok(Math.abs(first[index]+second[index]-255)<=1);
  }
  assert.equal(cache.stats().masks,32);cache.clear();assert.ok(doc.canvases.every(c=>c.width===1&&c.height===1));
});

test('road verges vary along the edge but meet across adjacent tiles',()=>{
  const cache=createMapTerrainMasks(fixture());
  for(const size of [24,48,96]){
    const left=cache.get(size,0b100100100).data,right=cache.get(size,0b110110110).data;
    const edge=[];
    for(let row=0;row<size;row++){
      const near=left[4*(row*size+size-1)+3],far=right[4*row*size+3];
      assert.ok(far>=near&&far-near<=25);edge.push(near);
    }
    assert.ok(Math.max(...edge)-Math.min(...edge)>50);
  }
});

test('hill light reveals diagonal slopes while preserving flats and limiting contrast',()=>{
  assert.equal(terrainLight(0,0),0);
  assert.ok(terrainLight(.04,-.04)>.03);
  assert.equal(terrainLight(.04,-.04),-terrainLight(-.04,.04));
  assert.ok(terrainLight(5,5)<=.22);
});

test('terrain masks reuse repeating verge phases and release least-recently used surfaces',()=>{
  const doc=fixture(),cache=createMapTerrainMasks(doc,2),first=cache.get(48,42),second=cache.get(48,43);
  assert.equal(cache.get(48,42,4,8),first);assert.equal(cache.stats().maskBuilds,2);
  cache.get(96,42);assert.equal(second.width,1);assert.equal(first.width,48);cache.clear();assert.equal(first.width,1);
});

test('verges change along a lane without opening a gap or spilling paving onto grass',()=>{
  const masks=createMapTerrainMasks(fixture());
  for(const size of [24,48,96]){
    const profiles=new Set();
    for(let phase=0;phase<4;phase++){
      const grass=masks.get(size,0b100100100,3,phase).data;
      const road=masks.get(size,0b110110110,4,phase).data;
      const stone=masks.get(size,0b110110110,4,phase,true).data;
      const profile=[];
      for(let row=0;row<size;row++){
        const start=4*row*size+3;
        assert.ok(Math.abs(road[start]-grass[start+4*(size-1)])<=25);
        assert.equal(stone[start+4*(size/2)],255);
        assert.ok(stone[start]<12);
        profile.push(road[start]);
      }
      profiles.add(profile.join(','));
    }
    assert.equal(profiles.size,4);
  }
});

test('both towns retain a paved market, dirt approaches and a bounded material set',()=>{
  const map=createTownMap();
  const bytes=['road','roundel','setts'].reduce((total,id)=>total+statSync(new URL('../public/'+map.art.images[id].src,import.meta.url)).size,0);
  assert.ok(bytes<100000);
  for(const founding of [false,true]){
    if(founding)prepareFounding(map);
    assert.equal(map.groundPaint[64*128+64],'roundel');
    assert.equal(map.groundPaint[62*128+72],'setts');
    assert.equal(map.terrain[62*128+84],1);
    assert.equal(map.groundPaint[62*128+84],undefined);
    for(const index of Object.keys(map.groundPaint))assert.equal(map.terrain[index],1);
  }
});
