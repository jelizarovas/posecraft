import {spriteAtlasDimensions,spriteTileRect,validateSpritePuppet} from '../src/sprite-puppet.js';

const WEBSITE_DECODED_BUDGET_BYTES=8*1024*1024;
const align2=n=>n+(n%2);

function packShelves(items,maxWidth,gutter){
  const step=align2(gutter);
  const ordered=items.map((_,i)=>i).sort((a,b)=>items[b].h-items[a].h||items[b].w-items[a].w||a-b);
  const shelves=[],positions=new Array(items.length);
  let usedW=step,nextY=step;
  for(const idx of ordered){
    const {w,h}=items[idx];
    let best=null;
    for(const shelf of shelves){
      if(shelf.h>=h&&shelf.x+w+step<=maxWidth){
        const waste=shelf.h-h;
        if(!best||waste<best.waste)best={waste,shelf};
      }
    }
    if(best){
      positions[idx]=[best.shelf.x,best.shelf.y];
      best.shelf.x=align2(best.shelf.x+w+gutter);
      usedW=Math.max(usedW,best.shelf.x);
    }else{
      const shelf={x:align2(step+w+gutter),y:nextY,h};
      positions[idx]=[step,nextY];
      shelves.push(shelf);
      usedW=Math.max(usedW,shelf.x);
      nextY=align2(nextY+h+gutter);
    }
  }
  return {width:align2(usedW),height:align2(nextY),positions};
}

function choosePacking(items,gutter){
  const minW=Math.max(gutter*2,...items.map(it=>it.w+2*gutter));
  const area=items.reduce((sum,it)=>sum+(it.w+gutter)*(it.h+gutter),0);
  const ideal=Math.max(minW,Math.ceil(Math.sqrt(area)/16)*16);
  const candidates=new Set([minW,768,1024,1280,1536,2048]);
  for(const f of [0.85,0.95,1.0,1.1,1.25]){
    const w=Math.max(minW,Math.ceil(ideal*f/16)*16);
    if(w<=2048)candidates.add(w);
  }
  let best=null;
  for(const w of [...candidates].filter(n=>n>=minW).sort((a,b)=>a-b)){
    const packed=packShelves(items,w,gutter);
    const areaScore=packed.width*packed.height;
    if(!best||areaScore<best.areaScore)best={...packed,areaScore};
  }
  return best;
}

/**
 * Downscale a Studio-resolution sprite-puppet atlas for website embeds while
 * preserving exact logical tile coordinates so pivots and registration never drift.
 * Leaves already-budgeted documents unchanged.
 */
export async function optimizeSpritePuppetForWebsite(doc,{maxDecodedBytes=WEBSITE_DECODED_BUDGET_BYTES,scale=0.625,quality=0.85,gutter=2}={}){
  validateSpritePuppet(doc);
  const current=spriteAtlasDimensions(doc.atlas);
  if(current.decodedBytes<=maxDecodedBytes)return doc;
  const srcImg=new Image();
  srcImg.src=doc.atlas.src;
  await srcImg.decode();
  // Shrink until the packed atlas fits; packing overhead keeps bytes from scaling exactly with scale².
  let s=Math.min(scale,0.95),bytes=current.decodedBytes;
  for(let attempt=0;attempt<8&&s>0.05;attempt++){
    const out=packAtlasAtScale(doc,srcImg,s,quality,gutter);
    bytes=spriteAtlasDimensions(out.atlas).decodedBytes;
    if(bytes<=maxDecodedBytes)return validateSpritePuppet(out);
    s*=Math.min(0.9,Math.sqrt(maxDecodedBytes/bytes)*0.97);
  }
  throw new Error(`Sprite puppet atlas still decodes to ${(bytes/1048576).toFixed(2)} MiB at the smallest export scale; the website budget is ${(maxDecodedBytes/1048576).toFixed(2)} MiB.`);
}

function packAtlasAtScale(doc,srcImg,scale,quality,gutter){
  const out=structuredClone(doc);
  const items=[],tileEntries=[],layerRecords=[];
  const {tile}=doc.atlas;

  for(let i=0;i<doc.atlas.images.length;i++){
    const [sx,sy,sw,sh,ox,oy,lw,lh]=spriteTileRect(doc.atlas,i);
    if(sw<=0||sh<=0||lw<=0||lh<=0){tileEntries.push(null);continue;}
    const tw=Math.max(1,Math.round(lw*scale)),th=Math.max(1,Math.round(lh*scale));
    const item=items.length;
    items.push({w:tw,h:th,draw(ctx,dx,dy){ctx.drawImage(srcImg,sx,sy,sw,sh,dx,dy,tw,th);}});
    tileEntries.push({item,tw,th,ox,oy,lw,lh});
  }

  for(let pIdx=0;pIdx<out.parts.length;pIdx++){
    const part=out.parts[pIdx],srcPart=doc.parts[pIdx];
    for(let lIdx=0;lIdx<(part.layers?.length??0);lIdx++){
      const layer=part.layers[lIdx],srcLayer=srcPart.layers[lIdx];
      const nOpts=out.channels[layer.channel].length;
      for(let vIdx=0;vIdx<srcLayer.views.length;vIdx++){
        const srcView=srcLayer.views[vIdx],rowCells=[];
        let rowX=0,rowH=0;
        for(let opt=0;opt<nOpts;opt++){
          if(opt===layer.emptyValue){rowCells.push(null);continue;}
          let csx,csy,csw,csh,cleft,ctop,clw,clh;
          if(srcView.cells){
            const c=srcView.cells[opt];
            if(!c||c[2]<=0||c[3]<=0){rowCells.push(null);continue;}
            [csx,csy,csw,csh,cleft,ctop]=c;clw=c[6]??csw;clh=c[7]??csh;
          }else{
            csx=srcView.x+opt*layer.width;csy=srcView.y;csw=layer.width;csh=layer.height;
            cleft=srcView.left;ctop=srcView.top;clw=layer.width;clh=layer.height;
          }
          const tw=Math.max(1,Math.round(clw*scale)),th=Math.max(1,Math.round(clh*scale));
          if(rowX>0)rowX=align2(rowX+gutter);
          rowCells.push({dx:rowX,csx,csy,csw,csh,tw,th,left:cleft,top:ctop,lw:clw,lh:clh});
          rowX+=tw;rowH=Math.max(rowH,th);
        }
        let item=null;
        if(rowX>0&&rowH>0){
          item=items.length;
          items.push({w:rowX,h:rowH,draw(ctx,dx,dy){
            for(const c of rowCells)if(c)ctx.drawImage(srcImg,c.csx,c.csy,c.csw,c.csh,dx+c.dx,dy,c.tw,c.th);
          }});
        }
        layerRecords.push({pIdx,lIdx,vIdx,item,rowCells});
      }
    }
  }

  const packed=choosePacking(items,gutter);
  const canvas=document.createElement('canvas');
  canvas.width=packed.width;canvas.height=packed.height;
  const ctx=canvas.getContext('2d');
  ctx.imageSmoothingEnabled=true;
  ctx.imageSmoothingQuality='high';
  for(let i=0;i<items.length;i++){
    const [px,py]=packed.positions[i];
    items[i].draw(ctx,px,py);
  }
  let dataUrl=canvas.toDataURL('image/webp',quality);
  // Browsers without a WebP encoder fall back to PNG: larger transfer, same decoded budget.
  if(!dataUrl.startsWith('data:image/webp;base64,'))dataUrl=canvas.toDataURL('image/png');
  if(!dataUrl.startsWith('data:image/png;base64,')&&!dataUrl.startsWith('data:image/webp;base64,'))throw new Error('This browser could not encode the website sprite atlas.');

  out.atlas={
    tile,
    width:packed.width,
    height:packed.height,
    images:doc.atlas.images,
    rects:tileEntries.map(e=>{
      if(!e)return null;
      const [px,py]=packed.positions[e.item];
      return e.lw===e.tw&&e.lh===e.th?[px,py,e.tw,e.th,e.ox,e.oy]:[px,py,e.tw,e.th,e.ox,e.oy,e.lw,e.lh];
    }),
    src:dataUrl,
  };
  for(const rec of layerRecords){
    const views=out.parts[rec.pIdx].layers[rec.lIdx].views;
    if(rec.item===null){views[rec.vIdx]={cells:rec.rowCells.map(()=>null)};continue;}
    const [px,py]=packed.positions[rec.item];
    views[rec.vIdx]={cells:rec.rowCells.map(c=>{
      if(!c)return null;
      return c.lw===c.tw&&c.lh===c.th?[px+c.dx,py,c.tw,c.th,c.left,c.top]:[px+c.dx,py,c.tw,c.th,c.left,c.top,c.lw,c.lh];
    })};
  }
  return out;
}
