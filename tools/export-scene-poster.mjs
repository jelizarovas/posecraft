#!/usr/bin/env node
// Export a scene's first frame as a static SVG poster: the frame mountIllustration paints
// first, drawn by the runtime's SVG renderer, with light and dark paint in one file.
//   node tools/export-scene-poster.mjs <scene.json> --out <dir> [--prefix wwz-home]
//     [--name wwwzard-home] [--label "Wwwzard at work"] [--input night] [--light 0] [--dark 1]
//     [--light-selector "[data-theme=light]"] [--dark-selector "[data-theme=dark]"]
//     [--no-theme] [--variants]
// The default prefix is the shared scenePosterPrefix (from the scene id), as in Studio.
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {gzipSync} from 'node:zlib';
import {exportScenePoster} from '../src/scene-poster.js';

export function parsePosterArgs(argv){
  const options={variants:false,theme:{}},positional=[];
  const flags={'--out':'out','--prefix':'idPrefix','--name':'name','--label':'label','--input':'input','--light':'light','--dark':'dark','--light-selector':'lightSelector','--dark-selector':'darkSelector'};
  for(let i=0;i<argv.length;i++){
    const arg=argv[i];
    if(arg==='--variants')options.variants=true;
    else if(arg==='--no-theme')options.theme=false;
    else if(flags[arg]){const value=argv[++i];if(value===undefined)throw new Error(`${arg} needs a value.`);const key=flags[arg];if(['input','light','dark','lightSelector','darkSelector'].includes(key)){if(options.theme===false)continue;options.theme[key]=key==='light'||key==='dark'?Number(value):value;}else options[key]=value;}
    else if(arg.startsWith('--'))throw new Error(`Unknown option ${arg}.`);
    else positional.push(arg);
  }
  if(positional.length!==1)throw new Error('Usage: node tools/export-scene-poster.mjs <scene.json> --out <dir> [--prefix id] [--variants]');
  for(const key of ['light','dark'])if(options.theme&&key in options.theme&&!Number.isFinite(options.theme[key]))throw new Error(`--${key} must be a number.`);
  return {file:positional[0],...options};
}

export async function exportScenePosterFile({file,out,name,idPrefix,label,theme,variants}){
  const scene=JSON.parse(await fs.readFile(file,'utf8'));
  name??=path.basename(file).replace(/\.scene\.json$|\.json$/,'');
  const poster=await exportScenePoster(scene,{idPrefix,label,theme});
  const directory=path.resolve(out||'.');await fs.mkdir(directory,{recursive:true});
  const files=[],write=async(suffix,svg)=>{const target=path.join(directory,`${name}${suffix}`);await fs.writeFile(target,svg);files.push({file:target,bytes:Buffer.byteLength(svg),gzipBytes:gzipSync(svg,{level:9}).byteLength});};
  if(poster.svg)await write('.poster.svg',poster.svg);
  if(variants||!poster.svg)for(const [theme,svg] of Object.entries(poster.variants))await write(`.${theme}.svg`,svg);
  return {scene:scene.id,mode:poster.mode,idPrefix:poster.idPrefix,actors:poster.actors,...(poster.reason?{reason:poster.reason}:{}),files};
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{console.log(JSON.stringify(await exportScenePosterFile(parsePosterArgs(process.argv.slice(2))),null,2));}
  catch(error){console.error(error.message);process.exitCode=1;}
}
