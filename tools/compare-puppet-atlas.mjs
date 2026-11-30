// Render before/after sprite-puppet atlases in Edge at 1x and 2x DPR,
// verify pivot/registration accuracy, compute pixel metrics, and write evidence.
// Usage: node tools/compare-puppet-atlas.mjs <before.puppet.json> <after.puppet.json> <outDir> [label]
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from '@playwright/test';
import {createServer} from 'vite';

const [beforePath,afterPath,outDir,label='after']=process.argv.slice(2);
if(!beforePath||!afterPath||!outDir)throw Error('Usage: node tools/compare-puppet-atlas.mjs <before.json> <after.json> <outDir> [label]');

const root=fileURLToPath(new URL('../',import.meta.url));
const beforeRaw=await readFile(beforePath,'utf8');
const afterRaw=await readFile(afterPath,'utf8');
const beforeDoc=JSON.parse(beforeRaw);
const afterDoc=JSON.parse(afterRaw);

function atlasStats(raw,doc){
  const a=doc.atlas;
  const width=a.rects?a.width:a.columns*a.tile;
  const height=a.rects?a.height:(a.height??Math.ceil(a.images.length/a.columns)*a.tile);
  const webpBytes=a.src.startsWith('data:')?Buffer.from(a.src.split(',')[1],'base64').length:0;
  return {
    width,height,
    decodedBytes:width*height*4,
    decodedMiB:Number((width*height*4/1024/1024).toFixed(2)),
    webpBytes,
    jsonBytes:Buffer.byteLength(raw,'utf8'),
    jsonGzipBytes:gzipSync(raw).length,
  };
}

const times=[0,0.65,1.3,1.85,2.7,3.2,4.0,4.35,5.15,6.7];
// Real website embed size: 340x386 CSS px (matching bounds aspect 44:50), at 1x and 2x DPR.
const viewports=[
  {name:'dpr1',cssWidth:340,cssHeight:386,dpr:1},
  {name:'dpr2',cssWidth:340,cssHeight:386,dpr:2},
];

await mkdir(outDir,{recursive:true});
const server=await createServer({configFile:false,root,publicDir:false,logLevel:'error',
  optimizeDeps:{noDiscovery:true,include:[]},server:{host:'127.0.0.1',port:0,open:false}});
let browser;
try{
  await server.listen();
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||(process.platform==='win32'?'msedge':undefined)});
  const page=await browser.newPage();
  await page.route('**/compare.html',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Compare</title>'}));
  await page.goto(new URL('compare.html',server.resolvedUrls.local[0]).href);

  const results=await page.evaluate(async ({beforeDoc,afterDoc,times,viewports})=>{
    const {compileSpritePuppet,drawSpritePuppet}=await import('/src/sprite-puppet.js');
    async function loadImage(src){const img=new Image();img.src=src;await img.decode();return img;}
    const [imgA,imgB]=await Promise.all([loadImage(beforeDoc.atlas.src),loadImage(afterDoc.atlas.src)]);
    const rigA=compileSpritePuppet(beforeDoc),rigB=compileSpritePuppet(afterDoc);

    function renderPose(img,rig,doc,w,h,t){
      const c=document.createElement('canvas');c.width=w;c.height=h;
      const ctx=c.getContext('2d',{willReadFrequently:true});
      const [left,top,bw,bh]=doc.bounds,scale=Math.min(w/bw,h/bh);
      ctx.setTransform(scale,0,0,scale,(w-scale*bw)/2-left*scale,(h-scale*bh)/2-top*scale);
      drawSpritePuppet(ctx,img,rig,t);
      return {canvas:c,data:ctx.getImageData(0,0,w,h).data};
    }

    function comparePixels(a,b,w,h){
      // Compare premultiplied RGBA so transparent/near-transparent fringe pixels are weighted
      // by their actual visual contribution rather than undefined RGB behind alpha=0.
      let sumAbs=0,sumSq=0,opaqueCount=0,over4=0,over12=0,maxDiff=0;
      let ax=0,ay=0,aw=0,bx=0,by=0,bw=0;
      const diffData=new Uint8ClampedArray(w*h*4);
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const i=(y*w+x)*4;
        const aa=a[i+3],ba=b[i+3];
        if(aa>0){ax+=x*aa;ay+=y*aa;aw+=aa;}
        if(ba>0){bx+=x*ba;by+=y*ba;bw+=ba;}
        if(aa===0&&ba===0)continue;
        opaqueCount++;
        const fa=aa/255,fb=ba/255;
        const dr=Math.abs(a[i]*fa-b[i]*fb),dg=Math.abs(a[i+1]*fa-b[i+1]*fb),db=Math.abs(a[i+2]*fa-b[i+2]*fb),da=Math.abs(aa-ba);
        const m=Math.max(dr,dg,db,da);
        if(m>maxDiff)maxDiff=m;
        if(m>4)over4++;
        if(m>12)over12++;
        sumAbs+=(dr+dg+db+da)/4;
        sumSq+=(dr*dr+dg*dg+db*db+da*da)/4;
        const amp=Math.min(255,Math.round(m*8));
        diffData[i]=amp;diffData[i+1]=Math.min(255,Math.round(da*8));diffData[i+2]=0;diffData[i+3]=amp>0?255:0;
      }
      const mae=opaqueCount?sumAbs/opaqueCount:0;
      const rmse=opaqueCount?Math.sqrt(sumSq/opaqueCount):0;
      const psnr=rmse>0?20*Math.log10(255/rmse):99;
      const dx=aw&&bw?Math.abs(ax/aw-bx/bw):0;
      const dy=aw&&bw?Math.abs(ay/aw-by/bw):0;
      return {
        opaquePixels:opaqueCount,
        mae:Number(mae.toFixed(3)),
        rmse:Number(rmse.toFixed(3)),
        psnrDb:Number(psnr.toFixed(2)),
        maxChannelDiff:Number(maxDiff.toFixed(1)),
        pctOver4:Number((100*over4/Math.max(1,opaqueCount)).toFixed(3)),
        pctOver12:Number((100*over12/Math.max(1,opaqueCount)).toFixed(3)),
        centroidDriftPx:Number(Math.hypot(dx,dy).toFixed(4)),
        diffData,
      };
    }

    const out={};
    for(const vp of viewports){
      const w=vp.cssWidth*vp.dpr,h=vp.cssHeight*vp.dpr;
      const frames=[];
      const sheetTimes=[0,1.3,3.2,4.35];
      const sheet=document.createElement('canvas');
      sheet.width=w*3;sheet.height=h*sheetTimes.length;
      const sctx=sheet.getContext('2d');
      sctx.fillStyle='#243030';sctx.fillRect(0,0,sheet.width,sheet.height);
      let row=0;
      for(const t of times){
        const ra=renderPose(imgA,rigA,beforeDoc,w,h,t);
        const rb=renderPose(imgB,rigB,afterDoc,w,h,t);
        const {diffData,...metrics}=comparePixels(ra.data,rb.data,w,h);
        frames.push({time:t,...metrics});
        if(sheetTimes.includes(t)){
          sctx.drawImage(ra.canvas,0,row*h);
          sctx.drawImage(rb.canvas,w,row*h);
          const dc=document.createElement('canvas');dc.width=w;dc.height=h;
          dc.getContext('2d').putImageData(new ImageData(diffData,w,h),0,0);
          sctx.drawImage(dc,w*2,row*h);
          row++;
        }
      }
      out[vp.name]={
        width:w,height:h,dpr:vp.dpr,
        avgMae:Number((frames.reduce((s,f)=>s+f.mae,0)/frames.length).toFixed(3)),
        minPsnrDb:Number(Math.min(...frames.map(f=>f.psnrDb)).toFixed(2)),
        maxCentroidDriftPx:Number(Math.max(...frames.map(f=>f.centroidDriftPx)).toFixed(4)),
        maxPctOver12:Number(Math.max(...frames.map(f=>f.pctOver12)).toFixed(3)),
        frames,
        sheetPng:sheet.toDataURL('image/png').split(',')[1],
      };
    }
    return out;
  },{beforeDoc,afterDoc,times,viewports});

  const summary={
    label,
    before:atlasStats(beforeRaw,beforeDoc),
    after:atlasStats(afterRaw,afterDoc),
    comparisons:{},
  };
  for(const [name,data] of Object.entries(results)){
    const {sheetPng,...metrics}=data;
    const pngPath=path.join(outDir,`compare-${label}-${name}.png`);
    await writeFile(pngPath,Buffer.from(sheetPng,'base64'));
    summary.comparisons[name]={...metrics,sheetPath:pngPath};
  }
  await writeFile(path.join(outDir,`compare-${label}.json`),JSON.stringify(summary,null,2)+'\n');
  console.log(JSON.stringify(summary,null,2));
}finally{await browser?.close();await server.close();}
