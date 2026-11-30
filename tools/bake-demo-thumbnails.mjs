// Bake the gallery's card thumbnails: each demo's first frame, rasterized to a small WebP.
// `npm test` fails when a scene's first frame changes and its thumbnail was not re-baked.
import {chromium} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {demoThumbnailSources,thumbnailBox} from './demo-thumbnail-source.mjs';

const output=new URL('../public/assets/demos/',import.meta.url),manifestFile=new URL('../examples/demo-thumbnails.json',import.meta.url);
const sources=demoThumbnailSources();
const browser=await chromium.launch({headless:true,...(process.platform==='win32'?{channel:'msedge'}:{})});
const manifest={};
try{
 const page=await browser.newPage();
 await mkdir(output,{recursive:true});
 for(const source of sources){
  // Fit inside the box at the scene's own aspect; the card letterboxes with the demo color.
  const scale=Math.min(thumbnailBox.width/source.width,thumbnailBox.height/source.height);
  const width=Math.round(source.width*scale),height=Math.round(source.height*scale);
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
await writeFile(manifestFile,JSON.stringify(manifest,null,1)+'\n');
