// Bake the gallery's card thumbnails: each demo's first frame, rasterized to a small WebP.
// Edge's rasterizer and WebP encoder are not byte-deterministic, so only demos whose first
// frame, size or file changed are re-encoded; `--force` re-encodes every demo.
// `npm test` and `npm run build:demos` fail when a first frame changed without a re-bake.
import {chromium} from '@playwright/test';
import {mkdir,readFile,stat,writeFile} from 'node:fs/promises';
import {demoThumbnailSources,staleThumbnails,thumbnailSize} from './demo-thumbnail-source.mjs';

const output=new URL('../public/assets/demos/',import.meta.url),manifestFile=new URL('../examples/demo-thumbnails.json',import.meta.url);
const force=process.argv.includes('--force');
const sources=demoThumbnailSources();
const previousText=await readFile(manifestFile,'utf8').catch(()=>'{}'),previous=JSON.parse(previousText);
const sizes=new Map(await Promise.all(sources.map(async s=>[s.id,await stat(new URL(s.id+'.webp',output)).then(f=>f.size,()=>0)])));
const stale=new Set(force?sources.map(s=>s.id):staleThumbnails(sources,previous,id=>sizes.get(id)));
const manifest={};
for(const source of sources)if(!stale.has(source.id))manifest[source.id]=previous[source.id];
if(stale.size){
 const browser=await chromium.launch({headless:true,...(process.platform==='win32'?{channel:'msedge'}:{})});
 try{
  const page=await browser.newPage();
  await mkdir(output,{recursive:true});
  for(const source of sources.filter(s=>stale.has(s.id))){
   // Fit inside the box at the scene's own aspect; the card letterboxes with the demo color.
   const {width,height}=thumbnailSize(source);
   const data=await page.evaluate(async({svg,width,height})=>{
    const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'})),image=new Image();
    image.src=url;await image.decode();
    const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
    const context=canvas.getContext('2d');context.imageSmoothingQuality='high';context.drawImage(image,0,0,width,height);
    URL.revokeObjectURL(url);return canvas.toDataURL('image/webp',.86);
   },{svg:source.svg,width,height});
   if(!data.startsWith('data:image/webp'))throw new Error('This browser cannot encode WebP.');
   const bytes=Buffer.from(data.slice(data.indexOf(',')+1),'base64');
   await writeFile(new URL(source.id+'.webp',output),bytes);
   manifest[source.id]={hash:source.hash,width,height};
   console.log(source.id.padEnd(22),width+'x'+height,bytes.length+' B');
  }
 }finally{await browser.close();}
}
console.log(`${stale.size} of ${sources.length} thumbnails baked${stale.size<sources.length?'; the rest are current (--force re-bakes all)':''}.`);
// Catalog order keeps the manifest diff stable; an unchanged manifest is not rewritten.
const text=JSON.stringify(Object.fromEntries(sources.map(s=>[s.id,manifest[s.id]])),null,1)+'\n';
if(text!==previousText)await writeFile(manifestFile,text);
