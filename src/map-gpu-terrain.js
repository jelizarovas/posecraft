import {createMapTerrainPainter,terrainLight} from './map-terrain.js';
import {terrainTileCorners,terrainHeightOffset} from './map-cliffs.js';
import {projectMap} from './map.js';
import {artTerrainSelection} from './map-art-layout.js';

// Compile reusable flat materials and immutable world geometry separately.
// Camera scale never participates in either cache key. Elevation is geometry,
// so neither zoom nor hills require a new projected raster image.
export function createMapGpuTerrain(map,doc,art,{onUpdate}={}){
  const painter=createMapTerrainPainter(map,doc,art,{materialLimit:2048}),tiles=new Map(),chunks=new Map(),previews=new Map(),scheduler=doc.defaultView||globalThis;
  const colors=['#65804c','#baa781','#376a71','#c4b78e'],flat=colors.map(color=>{const c=doc.createElement('canvas');c.width=c.height=1;const ctx=c.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,1,1);return c;});
  let plan=[],handle=0,disposed=false,builds=0,workSlices=0,buildMs=0,pending=false,clock=0;
  function entry(tile){const id=tile.y*map.width+tile.x;let e=tiles.get(id);if(!e){
    const points=terrainTileCorners(map,tile.x,tile.y).map(p=>projectMap(map,p));let shade=0;
    if(map.elevations){const stride=map.width+1,i=tile.y*stride+tile.x,h=map.elevations,dx=(h[i+1]+h[i+stride+1]-h[i]-h[i+stride])/2,dy=(h[i+stride]+h[i+stride+1]-h[i]-h[i+1])/2;shade=terrainLight(dx,dy);}
    e={tile,points,image:null,shade,level:terrainHeightOffset(map,{x:tile.x+.5,y:tile.y+.5}),used:clock};tiles.set(id,e);
    const xs=points.map(point=>point.x),ys=points.map(point=>point.y);
    e.left=Math.min(...xs);e.right=Math.max(...xs);e.top=Math.min(...ys);e.bottom=Math.max(...ys);
    e.chunkX=tile.x&~7;e.chunkY=tile.y&~7;e.key=[e.chunkX,e.chunkY,e.level].join(':');
  }e.used=clock;return e;}
  const ready=e=>e.image&&e.image.width>1;
  function preview(e){const selected=artTerrainSelection(map,e.tile.terrain,e.tile.y*map.width+e.tile.x),source=art.image(selected?.id);if(!source)return flat[e.tile.terrain];if(previews.has(source))return previews.get(source);const c=doc.createElement('canvas');c.width=c.height=56;c.getContext('2d',{willReadFrequently:true}).drawImage(source,0,0,56,56);previews.set(source,c);return c;}
  function work(){handle=0;if(disposed)return;const started=performance.now();let progressed=false;painter.beginFrame(1);for(const e of plan){if(ready(e)||e.untextured)continue;if(performance.now()-started>=3)break;const image=painter.prepareMaterial(e.tile);if(image){e.image=image;builds++;progressed=true;}else if(!painter.stats().pending){e.untextured=true;progressed=true;}}
    workSlices++;buildMs+=performance.now()-started;pending=plan.some(e=>!ready(e)&&!e.untextured);if(progressed)onUpdate?.();if(pending)schedule();
  }
  function schedule(){if(!handle&&!disposed&&pending)handle=scheduler.setTimeout(work,0);}
  return{
    draw(gpu,visible,{view}={}){
      clock++;plan=[];pending=false;const wanted=new Map();
      for(const tile of visible){const e=entry(tile);if(view&&(e.right<view.x||e.left>view.x+view.width||e.bottom<view.y||e.top>view.y+view.height))continue;
        const {chunkX:x,chunkY:y,key}=e;if(wanted.has(key))continue;let chunk=chunks.get(key);
        if(!chunk){const entries=[];for(let gy=y;gy<Math.min(y+8,map.height);gy++)for(let gx=x;gx<Math.min(x+8,map.width);gx++){const candidate=entry({x:gx,y:gy,terrain:map.terrain[gy*map.width+gx]});if(candidate.level===e.level)entries.push(candidate);}
          chunk={x,y,level:e.level,entries,images:null,items:null};chunks.set(key,chunk);
        }chunk.used=clock;wanted.set(key,chunk);
      }
      for(const chunk of [...wanted.values()].sort((a,b)=>a.level-b.level||a.x+a.y-b.x-b.y)){
        plan.push(...chunk.entries);
        if(chunk.images&&chunk.entries.every((entry,index)=>ready(entry)&&entry.image===chunk.images[index])){gpu.drawQuads(chunk.items);continue;}
        const images=chunk.entries.map(entry=>{
          if(ready(entry))return entry.image;
          if(!entry.untextured)pending=true;
          return preview(entry);
        });
        if(!chunk.images||images.some((image,i)=>image!==chunk.images[i])){
          chunk.images=images;chunk.items=chunk.entries.map((e,i)=>{const shade=e.shade,tint=shade<0?[1+shade*.92,1+shade*.84,1+shade*.87,1]:[1+shade*.68,1+shade*.43,1+shade*.18,1];return{image:images[i],points:e.points,inset:ready(e)?4/e.image.width:0,tint};});
        }gpu.drawQuads(chunk.items);
      }
      schedule();
      // Retain nearby geometry across camera reversals, with a fixed upper cap.
      if(tiles.size>12000){for(const [key,chunk]of chunks)if(chunk.used<clock){chunks.delete(key);for(const e of chunk.entries)tiles.delete(e.tile.y*map.width+e.tile.x);if(tiles.size<=10000)break;}}
    },
    stats(){const s=painter.stats();return{tiles:tiles.size,chunks:tiles.size,pixels:s.materials*56*56,materials:s.materials,builds,completed:builds,pending,maxPixels:2048*56*56,rasterScale:1,tilePixels:0,tileBuilds:builds,visibleChunks:plan.length,workingSetPixels:plan.length*56*56,workSlices,buildMs,staging:0,swaps:builds,resamples:0,previewBuilds:0};},
    clear(){if(handle)scheduler.clearTimeout(handle);handle=0;tiles.clear();chunks.clear();for(const c of previews.values())c.width=c.height=1;previews.clear();plan=[];pending=false;painter.clear();},
    dispose(){if(disposed)return;disposed=true;this.clear();painter.dispose();for(const c of flat)c.width=c.height=1;}
  };
}
